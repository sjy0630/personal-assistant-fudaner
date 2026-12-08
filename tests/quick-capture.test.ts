import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppContext } from '../src/main/app-context';
import type { LlmClient, LlmMessage } from '../src/main/ai/llm';
import { captureRequest, extractCapture, findDates, groundCapture, resolveDue, ruleCapture, type CaptureContext } from '../src/main/ai/quick-capture';
import { DemoElearningClient, DemoMailClient, demoCourses, seedDemoProfile } from '../src/main/demo/demo';
import { nullChannels } from '../src/main/engine/channels';

// 周一上午
const NOW = new Date('2026-12-07T10:00:00+08:00');
const at = NOW.getTime();
const ctx: CaptureContext = { courses: demoCourses().map((c) => ({ id: c.id, name: c.name, code: c.courseCode })) };
const first = (text: string) => findDates(text, at)[0]?.at;

/** 按顺序返回 JSON 的假模型，记下每次收到的通知 */
function fakeLlm(...replies: unknown[]): LlmClient & { seen: string[] } {
  const seen: string[] = [];
  return {
    label: 'local:fake', seen,
    chat: async (messages: LlmMessage[]) => {
      seen.push(String(messages[0]?.content ?? ''));
      const next = replies.shift();
      if (next instanceof Error) throw next;
      return { content: JSON.stringify(next), toolCalls: [] };
    },
  };
}

describe('时间换算（上海时间）', () => {
  it.each([
    ['周五晚上10点前', '2026-12-11T22:00:00+08:00'],
    ['明晚24:00前', '2026-12-08T23:59:00+08:00'],
    ['下周三中午12点截止', '2026-12-16T12:00:00+08:00'],
    ['下午5点半前', undefined],
    ['周四下午5点半前交到讲台', '2026-12-10T17:30:00+08:00'],
    ['Dec 12, 11:59 PM', '2026-12-12T23:59:00+08:00'],
    ['due next Monday by 9am', '2026-12-14T09:00:00+08:00'],
    ['１２月１８日 ２３:５９', '2026-12-18T23:59:00+08:00'],
    ['下周日晚上 11 点 59 分', '2026-12-20T23:59:00+08:00'],
    ['12.14 前交', '2026-12-14T23:59:00+08:00'],
    ['1月5日前', '2027-01-05T23:59:00+08:00'],
    ['12月17日晚十一点前', '2026-12-17T23:00:00+08:00'],
  ])('%s → %s', (text, expected) => {
    expect(first(text)).toBe(expected);
  });

  it('只认带截止语气的日期，答疑、上课时间不算', () => {
    expect(resolveDue('周三晚7点在H3108有Lab 6答疑。Lab 6本身还是下周五晚12点截止', at, { requireEvidence: true })?.at).toBe('2026-12-18T23:59:00+08:00');
    expect(resolveDue('大物期中答疑安排：周四下午3点-5点，H2201', at, { requireEvidence: true })).toBeUndefined();
    // 「后天上课前交，就是周三上午八点之前」：用同一天带钟点的说法
    expect(resolveDue('作业7后天上课前交，就是周三上午八点之前', at, { requireEvidence: true })?.at).toBe('2026-12-09T08:00:00+08:00');
  });
});

describe('核对模型给的字段', () => {
  it('通知里没提到的课程不采用，星期算错时按原话重算，提交方式要在原文里有依据', () => {
    const t = groundCapture(
      { course: '数学分析 III', task: '本周作业', due_text: '周四下午5点半前', due: '2026-12-11 17:30', submit: '纸质版交到讲台' },
      '提醒：本周的作业周四下午5点半前交到办公室信箱。', at, ctx,
    );
    expect(t.course).toBeNull();
    expect(t.dueAt).toBe('2026-12-10T17:30:00+08:00');
    expect(t.submitMethod).toBeNull();
    expect(t.pending).toEqual(['course', 'submitMethod']);
  });

  it('课程简称换成课程表里的全名；用户确认过的字段不再要求出现在原文', () => {
    expect(groundCapture({ course: '大物', task: '习题9' }, '大物习题9 下周三截止', at, ctx).course).toBe('大学物理 B');
    const t = groundCapture({ course: '数学分析 III', task: '作业', due: '2026-12-11 22:00', submit: 'eLearning' }, '作业已经布置了。', at, ctx, { trusted: true });
    expect(t).toMatchObject({ course: '数学分析 III', dueAt: '2026-12-11T22:00:00+08:00', submitMethod: 'eLearning', pending: [] });
  });

  it('对上已同步的作业：通知没写截止时间时按 eLearning 补上', () => {
    const withAssignments: CaptureContext = { ...ctx, assignments: [{ id: 'a7', title: '线代 HW 7', courseId: '1004', dueAt: '2026-12-12T15:59:00.000Z' }] };
    const t = groundCapture({ course: '线性代数', task: 'HW7', submit: null }, '线代HW7 记得交', at, withAssignments);
    expect(t).toMatchObject({ assignmentId: 'a7', dueAt: '2026-12-12T23:59:00+08:00', dueFrom: 'eLearning' });
  });
});

describe('抽取', () => {
  it('规则：编号列出的两件事分开抽，课程从标题带过来', () => {
    const tasks = ruleCapture('【近代史】1. 读书报告 12月20日前提交到eLearning；2. 下周二展示的小组请在周日晚8点前把PPT发到群文件。', at, ctx);
    expect(tasks.map((t) => [t.course, t.dueAt, t.submitMethod])).toEqual([
      ['中国近现代史纲要', '2026-12-20T23:59:00+08:00', 'eLearning'],
      ['中国近现代史纲要', '2026-12-13T20:00:00+08:00', '群文件'],
    ]);
    expect(ruleCapture('通知：本周四的数分习题课停一次，补课时间另行通知。', at, ctx)).toEqual([]);
  });

  it('模型：编号的几件事分开问；模型漏了提交方式时按原文补上', async () => {
    const llm = fakeLlm(
      { tasks: [{ course: '中国近现代史纲要', task: '读书报告', due_text: '12月20日前', due: '2026-12-20 23:59', submit: 'eLearning' }] },
      { tasks: [{ course: '中国近现代史纲要', task: '展示PPT', due_text: '周日晚8点前', due: '2026-12-13 20:00', submit: '群文件' }] },
    );
    const r = await extractCapture({ text: '【近代史】1. 读书报告 12月20日前提交到eLearning；2. 下周二展示的小组请在周日晚8点前把PPT发到群文件。' }, { llm, ctx, now: NOW });
    expect(llm.seen).toHaveLength(2);
    expect(llm.seen[1]).toContain('【近代史】');
    expect(r.tasks).toHaveLength(2);

    const single = await extractCapture({ text: '线代HW7 明晚24:00前交到助教邮箱 xd_ta@m.fudan.edu.cn' }, {
      llm: fakeLlm({ tasks: [{ course: '线性代数', task: 'HW7', due_text: '明晚24:00前', due: '2026-12-08 23:59', submit: null }] }), ctx, now: NOW,
    });
    expect(single).toMatchObject({ source: 'model', filled: 1, tasks: [{ submitMethod: '发邮件到 xd_ta@m.fudan.edu.cn', pending: [] }] });
  });

  it('模型说没有任务但原文写了截止：按规则补；模型失败：整条改用规则并说明原因', async () => {
    const text = '数据结构：周三晚7点有Lab 6答疑。Lab 6还是下周五晚12点截止，eLearning提交。';
    const empty = await extractCapture({ text }, { llm: fakeLlm({ tasks: [] }), ctx, now: NOW });
    expect(empty.tasks[0]).toMatchObject({ course: '数据结构', dueAt: '2026-12-18T23:59:00+08:00' });
    const failed = await extractCapture({ text }, { llm: fakeLlm(new Error('down'), new Error('down')), ctx, now: NOW });
    expect(failed).toMatchObject({ source: 'rules', error: 'request_failed' });
    expect(failed.tasks[0]?.dueAt).toBe('2026-12-18T23:59:00+08:00');
  });

  it('提示词里给了今后两周的日期对照和课程简称', async () => {
    const llm = fakeLlm({ tasks: [] });
    await extractCapture({ text: '大物习题9 下周三截止' }, { llm, ctx, now: NOW });
    expect(llm.seen[0]).toContain('12-07 周一（今天）');
    expect(llm.seen[0]).toContain('12-16 周三');
    expect(llm.seen[0]).toMatch(/大学物理 B（[^）]*大物/u);
  });

  it('识别「帮我记一下」', () => {
    expect(captureRequest('帮我记一下：数分作业6 周五交')).toBe('数分作业6 周五交');
    expect(captureRequest('收集这条通知 Lab 6 下周五截止')).toBe('Lab 6 下周五截止');
    expect(captureRequest('帮我安排一下 Lab 5')).toBeUndefined();
  });
});

describe('接进对话', () => {
  let app: AppContext | undefined;
  afterEach(async () => { await app?.close(); app = undefined; vi.useRealTimers(); });

  async function demo() {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    app = new AppContext({ dbPath: ':memory:', channels: nullChannels, elearning: () => new DemoElearningClient(() => NOW), mail: () => new DemoMailClient(() => NOW) });
    app.repo.setSettings({ demoMode: true });
    seedDemoProfile(app.repo);
    await app.start();
    await app.syncAll(NOW);
    return app;
  }

  it('没接模型时：字段齐了直接记进课程目标，并关联到已同步的作业', async () => {
    const ctx = await demo();
    const reply = await ctx.agent.handleUserMessage('帮我记一下：线代HW7 明晚24:00前交到助教邮箱 xd_ta@m.fudan.edu.cn');
    expect(reply.content).toContain('记下了');
    const card = reply.cards?.find((c) => c.type === 'task');
    const task = ctx.repo.getTask(card!.id)!;
    expect(task.title).toContain('HW7');
    expect(task.dueAt).toBe('2026-12-08T15:59:00.000Z');
    expect(ctx.repo.getGoal(task.goalId!)?.title).toContain('线性代数');
    expect(task.verify).toEqual({ type: 'assignment_submitted', itemId: ctx.repo.listItems({ kind: 'assignment' }).find((i) => i.title === '线代 HW 7')!.id });
  });

  it('没接模型时：有待确认的字段先列出来，不写入', async () => {
    const ctx = await demo();
    const before = ctx.repo.listTasks({}).length;
    const reply = await ctx.agent.handleUserMessage('帮我记一下：作业已经布置了，下周一之前做完。');
    expect(reply.content).toContain('课程、提交方式还没写清');
    expect(ctx.repo.listTasks({}).length).toBe(before);
  });

  it('save_capture：待确认时不写入；用户确认补充后写入', async () => {
    const ctx = await demo();
    const notice = '作业已经布置了，下周一之前做完。';
    const draft = await ctx.hub.call('fudaner_local__save_capture', { notice, tasks: [{ task: '作业', due_text: '下周一之前', due: '2026-12-14 23:59' }] });
    expect(JSON.parse(draft.text)).toMatchObject({ saved: [], drafts: [{ course: '待确认', due: '2026-12-14 23:59', submit: '待确认', pending: ['课程', '提交方式'] }] });
    const done = await ctx.hub.call('fudaner_local__save_capture', { notice, confirmed: true, tasks: [{ course: '数学分析 III', task: '数分作业 7', due: '2026-12-14 23:59', submit: '纸质版课上交' }] });
    const saved = JSON.parse(done.text).saved[0];
    expect(ctx.repo.getTask(saved.id)?.title).toBe('数分作业 7（纸质版课上交）');
  });
});
