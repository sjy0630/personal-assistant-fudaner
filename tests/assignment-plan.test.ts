import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppContext } from '../src/main/app-context';
import { assignmentToPlan, remindTime } from '../src/main/ai/assignment-plan';
import { ModelRouter, type LlmClient, type LlmMessage } from '../src/main/ai/llm';
import { ChatAgent } from '../src/main/ai/agent';
import { inShanghai } from '../src/main/ai/query-context';
import { TicketExecutor } from '../src/main/engine/executor';
import { DemoElearningClient, DemoMailClient, demoLateMail, seedDemoProfile } from '../src/main/demo/demo';
import { nullChannels } from '../src/main/engine/channels';

/** 决赛主线：「帮我安排 Lab 5」→ 结构化计划 → 整理清单和提醒 → 交作业后自动收尾 */
const NOW = new Date('2026-12-03T10:30:00+08:00');
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); });
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.useRealTimers(); });

async function demo() {
  const elearning = new DemoElearningClient(() => NOW);
  const mail = new DemoMailClient(() => NOW);
  mail.inject(demoLateMail(NOW));
  const ctx = new AppContext({ dbPath: ':memory:', channels: nullChannels, elearning: () => elearning, mail: () => mail });
  cleanups.push(() => ctx.close());
  ctx.repo.setSettings({ demoMode: true });
  seedDemoProfile(ctx.repo);
  await ctx.start();
  await ctx.syncAll(NOW);
  const lab5 = ctx.repo.listItems({ kind: 'assignment', query: 'Lab 5' })[0]!;
  return { ctx, elearning, lab5 };
}

const steps = [
  { title: '完成双向链表与栈源码', start: '2026-12-03 15:10', end: '2026-12-03 17:00', reason: '作业要求提交源码' },
  { title: '写 PDF 实验报告并补测试截图', start: '2026-12-03 19:00', end: '2026-12-03 20:15', reason: '助教邮件要求另交 PDF 报告' },
  { title: '打包 zip 提交', start: '2026-12-03 20:15', end: '2026-12-03 20:45', reason: '源码和报告要打包上传' },
];

/** 依次给出 drafts 里的计划 JSON，之后按 calls 调一轮工具，最后给出总结 */
function planner(ctx: AppContext, opts: { drafts?: string[]; calls?: { name: string; arguments: string }[]; answer?: string } = {}) {
  const drafts = [...opts.drafts ?? [JSON.stringify({ tasks: steps })]];
  let calls = opts.calls;
  const asked: LlmMessage[][] = [];
  const llm: LlmClient = {
    label: 'cloud:fixture',
    chat: async (messages, o) => {
      if (o?.json) { asked.push(structuredClone(messages)); return { content: drafts.shift() ?? '', toolCalls: [] }; }
      if (calls) { const now = calls; calls = undefined; return { content: '', toolCalls: now.map((c, n) => ({ id: `x${n}`, ...c })) }; }
      return { content: opts.answer ?? '安排好了。', toolCalls: [] };
    },
  };
  const router = new ModelRouter(() => ctx.repo.getSettings());
  router.for = (task) => task === 'chat' ? llm : null;
  return { agent: new ChatAgent(ctx.repo, router, ctx.hub, nullChannels), asked };
}

describe('帮我安排 Lab 5', () => {
  it('六个步骤依次可见，计划带时间、依据、提醒和工单，并写入课程目标', async () => {
    const { ctx, lab5 } = await demo();
    const { agent, asked } = planner(ctx);
    const reply = await agent.handleUserMessage('这周 Lab 5 要交，帮我安排一下。');

    expect(reply.toolCalls.map((t) => [t.name, t.ok])).toEqual([
      ['get_assignment', true], ['search_mail', true], ['get_today', true],
      ['plan_assignment', true], ['start_background_task', true], ['schedule_followup', true],
    ]);
    const card = reply.toolCalls.find((t) => t.name === 'plan_assignment')!.deliverable!;
    expect(card).toMatchObject({
      title: '数据结构 Lab 5 按时提交计划', itemId: lab5.id,
      steps: [
        { time: '15:10–17:00', title: steps[0].title, source: steps[0].reason },
        { time: '19:00–20:15', title: steps[1].title, source: steps[1].reason },
        { time: '20:15–20:45', title: steps[2].title, source: steps[2].reason },
      ],
      checklist: { title: 'Lab 5 提交清单 + 报告提纲', source: 'eLearning + 学生邮箱' },
      reminder: { kind: 'followup', at: '2026-12-03T20:59:00+08:00', label: '截止前 3 小时（12-03 20:59）' },
      sources: expect.arrayContaining(['eLearning：Lab 5：链表与栈', '学生邮箱：关于 Lab 5 提交要求的补充说明', '课表：课表与空闲时段']),
    });
    // 模型看得到这个参数：写成 UTC 会被它说成「12:59 提醒你」
    expect(reply.toolCalls.at(-1)!.args).toMatchObject({ at: '2026-12-03T20:59:00+08:00' });
    expect(ctx.repo.getTicket(card.checklist!.ticketId!)).toMatchObject({ title: 'Lab 5 提交清单 + 报告提纲', status: 'queued' });
    expect(ctx.repo.getGoal(card.goalId!)?.title).toBe('数据结构');
    expect(reply.cards.filter((c) => c.type === 'task' && c.undoToken)).toHaveLength(3);
    // 模型一次就拿到空闲时段、作业要求和助教邮件
    expect(asked).toHaveLength(1);
    expect(asked[0][0].content).toContain('2026-12-03 15:10–23:59');
    expect(asked[0][0].content).toContain('关于 Lab 5 提交要求的补充说明');
    // 保存到数据库后计划仍然完整，重开应用也能显示任务卡
    expect(ctx.repo.getMessage(reply.id)!.toolCalls.find((t) => t.deliverable)!.deliverable).toEqual(JSON.parse(JSON.stringify(card)));
  });

  it('允许读邮件正文时，直接读关联的助教邮件', async () => {
    const { ctx } = await demo();
    ctx.repo.setSettings({ allowSensitiveToCloud: true });
    const { agent, asked } = planner(ctx);
    const reply = await agent.handleUserMessage('帮我安排 Lab 5');
    expect(reply.toolCalls.map((t) => t.name).slice(0, 3)).toEqual(['get_assignment', 'get_mail', 'get_today']);
    expect(asked[0][0].content).toContain('源码和报告打包为 zip 上传');
  });

  it('作业交了以后，计划里的步骤自动完成', async () => {
    const { ctx, elearning, lab5 } = await demo();
    const reply = await planner(ctx).agent.handleUserMessage('把数据结构 Lab 5 按时交上去');
    const ids = reply.toolCalls.find((t) => t.deliverable)!.deliverable!.steps.map((s) => s.taskId!);
    expect(ids.map((id) => ctx.repo.getTask(id)!.status)).toEqual(['todo', 'todo', 'todo']);
    elearning.submit(lab5.sourceId);
    await ctx.syncAll(new Date(NOW.getTime() + 60_000));
    expect(ids.map((id) => ctx.repo.getTask(id)!.status)).toEqual(['done', 'done', 'done']);
  });

  it('模型重复安排同一份作业的整理和提醒时不再执行，用户另外要求的照常', async () => {
    const { ctx } = await demo();
    const { agent } = planner(ctx, { calls: [
      { name: 'fudaner_local__start_background_task', arguments: JSON.stringify({ title: 'Lab 5 清单', request: '整理 Lab 5' }) },
      { name: 'fudaner_local__start_background_task', arguments: JSON.stringify({ title: '数分复习提纲', request: '整理数学分析复习提纲' }) },
    ] });
    await agent.handleUserMessage('帮我安排 Lab 5，再整理一份数分复习提纲');
    expect(ctx.repo.listTickets('queued').map((t) => t.title).sort()).toEqual(['Lab 5 提交清单 + 报告提纲', '数分复习提纲']);
  });

  it('模型排的时间撞课时带着原因重排，用户只看到成功的计划；没有总结时用计划说明结果', async () => {
    const { ctx } = await demo();
    const clash = JSON.stringify({ tasks: [{ ...steps[0], start: '2026-12-03 13:00', end: '2026-12-03 14:00' }] });
    const { agent, asked } = planner(ctx, { drafts: ['好的，我来安排', clash, JSON.stringify({ tasks: steps })], answer: '' });
    const reply = await agent.handleUserMessage('帮我安排 Lab 5');
    expect(asked).toHaveLength(3);
    expect(asked[2].at(-1)!.content).toContain('撞课');
    expect(reply.toolCalls.filter((t) => t.name === 'plan_assignment').map((t) => t.ok)).toEqual([true]);
    expect(reply.content).toContain('12-03 15:10 完成双向链表与栈源码');
    expect(reply.content).toContain('12-03 20:59 会提醒你');
  });

  it('用户说不用提醒、不用整理清单时不做', async () => {
    const { ctx } = await demo();
    const reply = await planner(ctx).agent.handleUserMessage('帮我安排 Lab 5，不用提醒我，也不用整理清单');
    expect(reply.toolCalls.map((t) => t.name)).not.toEqual(expect.arrayContaining(['schedule_followup']));
    expect(ctx.repo.listTickets('queued')).toHaveLength(0);
  });
});

describe('后台整理提交清单', () => {
  it('程序先读好作业和助教邮件；模型只把清单写在回复里时代为保存', async () => {
    const { ctx, lab5 } = await demo();
    ctx.repo.setSettings({ allowSensitiveToCloud: true });
    ctx.repo.addTicket({ title: 'Lab 5 提交清单', request: `整理提交清单（作业 id：${lab5.id}）`, mandate: 'explicit', status: 'queued' });
    const asked: LlmMessage[][] = [];
    const router = new ModelRouter(() => ctx.repo.getSettings());
    router.for = () => ({ label: 'cloud:fixture', chat: async (messages) => { asked.push(structuredClone(messages)); return { content: '- [ ] 源码\n- [ ] PDF 报告', toolCalls: [] }; } });
    const ticket = await new TicketExecutor(ctx.repo, router, ctx.executorHub, nullChannels).runNext();
    expect(asked[0].map((m) => m.content).join()).toContain('源码和报告打包为 zip 上传');
    expect(asked[0].map((m) => m.content).join()).toContain('2026-12-03T23:59:00+08:00');
    expect(ticket?.status).toBe('done');
    expect(ctx.repo.getResource(ticket!.resultResourceId!)!.text).toContain('- [ ] PDF 报告');
  });
});

describe('plan_assignment 核对时间', () => {
  const call = async (ctx: AppContext, id: string, tasks: object[]) => ctx.hub.call('fudaner_local__plan_assignment', { assignment_id: id, tasks });

  it.each([
    ['撞课', { start: '2026-12-03 13:00', end: '2026-12-03 14:00' }],
    ['晚于截止时间', { start: '2026-12-04 09:00', end: '2026-12-04 10:00' }],
    ['已经过去', { start: '2026-12-03 09:45', end: '2026-12-03 10:15' }],
    ['时间写反', { start: '2026-12-03 17:00', end: '2026-12-03 16:00' }],
  ])('%s：拒绝并给出可用时段，不写入任何步骤', async (_name, time) => {
    const { ctx, lab5 } = await demo();
    const r = await call(ctx, lab5.id, [{ ...steps[0] }, { ...steps[1], ...time }]);
    expect(r.ok).toBe(false);
    expect(r.text).toContain('可用时段');
    expect(ctx.repo.listTasks().filter((t) => t.source === 'assistant')).toHaveLength(0);
  });

  it('重新安排时替换之前没做完的步骤', async () => {
    const { ctx, lab5 } = await demo();
    await call(ctx, lab5.id, steps);
    await call(ctx, lab5.id, steps.slice(0, 1));
    expect(ctx.repo.listTasks({ status: 'todo' }).filter((t) => t.source === 'assistant')).toHaveLength(1);
  });
});

describe('截止前提醒', () => {
  it('和系统自带的「截止前 3 小时」撞在一起时不重复打扰；用户关掉那类提醒时单独建跟进', async () => {
    const { ctx, lab5 } = await demo();
    const args = { topic: 'Lab 5 交了吗', at: '2026-12-03T20:59:00+08:00', assignment_item_id: lab5.id };
    await ctx.hub.call('fudaner_local__schedule_followup', args);
    expect(ctx.repo.listFollowupsForItem(lab5.id)).toHaveLength(0);
    ctx.repo.setKv('muted_kinds', ['deadline_3h']);
    await ctx.hub.call('fudaner_local__schedule_followup', args);
    expect(ctx.repo.listFollowupsForItem(lab5.id)).toHaveLength(1);
  });

  it('来不及提前 3 小时就提前半小时，再晚不提醒', () => {
    const due = Date.parse('2026-12-03T23:59:00+08:00');
    const at = (h: number) => due - h * 3_600_000;
    expect(remindTime(at(10), due)).toBe(at(3));
    expect(remindTime(at(2), due)).toBe(at(0.5));
    expect(remindTime(at(0.5), due)).toBeUndefined();
  });
});

it('给模型看的 UTC 时间换成上海时间，其他内容不变', () => {
  expect(inShanghai('{"id":"a-2026","dueAt":"2026-12-03T15:59:00.000Z","at":"2026-12-03T20:00:00+08:00"}'))
    .toBe('{"id":"a-2026","dueAt":"2026-12-03T23:59:00+08:00","at":"2026-12-03T20:00:00+08:00"}');
});

describe('识别要安排哪份作业', () => {
  it('按名字或引用识别；问句、多份作业和说了不要写入的交给模型', async () => {
    const { ctx, lab5 } = await demo();
    const find = (text: string, refs: Parameters<typeof assignmentToPlan>[3] = []) => assignmentToPlan(ctx.repo, text, NOW.toISOString(), refs)?.title;
    expect(find('帮我规划一下 lab5')).toBe('Lab 5：链表与栈');
    expect(find('数分作业 6 特别急，帮我安排')).toBe('数分作业 6');
    expect(find('帮我安排一下', [{ type: 'item', id: lab5.id, title: lab5.title }])).toBe('Lab 5：链表与栈');
    expect(find('Lab 5 什么时候截止？')).toBeUndefined();
    expect(find('帮我安排 Lab 5 和 Lab 6')).toBeUndefined();
    expect(find('帮我安排 Lab 50')).toBeUndefined();
    expect(find('帮我看看 Lab 5 怎么规划，先不要写入任务')).toBeUndefined();
  });
});
