import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppContext } from '../src/main/app-context';
import { ModelRouter, type LlmClient } from '../src/main/ai/llm';
import { ChatAgent } from '../src/main/ai/agent';
import { registerIpc } from '../src/main/ipc';
import { DemoElearningClient, DemoMailClient, demoLateMail, seedDemoProfile } from '../src/main/demo/demo';
import { nullChannels } from '../src/main/engine/channels';
import { ToolStepList } from '../src/renderer/src/pages/chat/tool-steps';
import {
  TaskCard,
  buildReminderPresets,
  extractMessageDeliverables,
  inferStepSourceBadge,
  parseDeliverableSource,
  type ReminderPreset,
} from '../src/renderer/src/pages/chat/task-card';
import type { ChatMessage, ReferenceOpenResult } from '../src/shared/types';

const ipcHandlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => Promise<unknown>>());
vi.mock('electron', () => ({
  ipcMain: {
    handle: (name: string, fn: (...args: unknown[]) => Promise<unknown>) => ipcHandlers.set(name, fn),
  },
}));

const NOW = new Date('2026-12-03T10:30:00+08:00');
const cleanups: (() => Promise<void>)[] = [];

beforeEach(() => {
  ipcHandlers.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
  vi.useRealTimers();
});

async function setupDemoContext() {
  const elearning = new DemoElearningClient(() => NOW);
  const mail = new DemoMailClient(() => NOW);
  mail.inject(demoLateMail(NOW));
  const updatedMessages: ChatMessage[] = [];
  const ctx = new AppContext({ dbPath: ':memory:', channels: nullChannels, elearning: () => elearning, mail: () => mail });
  cleanups.push(() => ctx.close());
  ctx.repo.setSettings({ demoMode: true });
  seedDemoProfile(ctx.repo);
  await ctx.start();
  await ctx.syncAll(NOW);
  registerIpc(ctx, {
    auth: { requestLogin: async () => undefined } as never,
    window: () => null,
    demo: { elearning, mail },
    secrets: { setMailPassword: () => undefined, hasMailPassword: () => false },
    restartScheduler: () => undefined,
    onMessageUpdated: (msg) => updatedMessages.push(msg),
  });
  const lab5 = ctx.repo.listItems({ kind: 'assignment', query: 'Lab 5' })[0]!;
  return { ctx, elearning, mail, lab5, updatedMessages };
}

const PLAN_STEPS = [
  { title: '完成双向链表与栈源码', start: '2026-12-03 15:10', end: '2026-12-03 17:00', reason: '作业要求提交源码' },
  { title: '撰写 PDF 实验报告并补测试截图', start: '2026-12-03 19:00', end: '2026-12-03 20:15', reason: '助教邮件要求另交 PDF 报告' },
  { title: '打包源码与报告 zip 上传', start: '2026-12-03 20:15', end: '2026-12-03 20:45', reason: '源码和报告打包上传' },
];

function createFixtureAgent(ctx: AppContext) {
  const llm: LlmClient = {
    label: 'cloud:fixture',
    chat: async (_messages, opts) => opts?.json
      ? { content: JSON.stringify({ tasks: PLAN_STEPS }), toolCalls: [] }
      : { content: 'Lab 5 已按空闲时段排好 3 步计划，提交清单正在后台整理。', toolCalls: [] },
  };
  const router = new ModelRouter(() => ctx.repo.getSettings());
  router.for = (task) => task === 'chat' ? llm : null;
  return new ChatAgent(ctx.repo, router, ctx.hub, nullChannels);
}

describe('任务卡（12/4 主线交付与交互标准）', () => {
  it('主线结束时步骤条自动收折，渲染完整任务卡（计划、清单、提醒时间、平台依据及三个按钮）', async () => {
    const { ctx } = await setupDemoContext();
    const reply = await createFixtureAgent(ctx).handleUserMessage('这周 Lab 5 要交，帮我安排一下。');

    const { deliverables, sourceRefs, extraCards } = extractMessageDeliverables(reply);
    expect(deliverables).toHaveLength(1);
    expect(extraCards).toHaveLength(0);

    // 若用户同一句话还安排了别的工单，不相关的卡片依然保留在 extraCards 中
    const withUnrelated = extractMessageDeliverables({
      toolCalls: reply.toolCalls,
      cards: [...reply.cards, { type: 'ticket', id: 'tk-other', title: '数分复习提纲' }],
    });
    expect(withUnrelated.extraCards).toEqual([{ type: 'ticket', id: 'tk-other', title: '数分复习提纲' }]);

    const stepHtml = renderToStaticMarkup(
      createElement(ToolStepList, { tools: reply.toolCalls, defaultCollapsed: deliverables.length > 0 }),
    );
    const cardHtml = renderToStaticMarkup(
      createElement(TaskCard, {
        messageId: reply.id,
        toolIndex: deliverables[0]!.toolIndex,
        card: deliverables[0]!.card,
        sourceRefs,
        open: () => undefined,
        busy: false,
      }),
    );

    // 1. 步骤条收折为一行摘要，保留「展开步骤」入口
    expect(stepHtml).toContain('step-rail-card--collapsed');
    expect(stepHtml).toContain('已完成 6 个步骤');
    expect(stepHtml).toContain('展开步骤');
    expect(stepHtml).not.toContain('<ol class="step-rail">');

    // 2. 任务卡核心信息齐全：标题、3 步计划、清单、提醒时间、3 个平台依据来源
    expect(cardHtml).toContain('数据结构 Lab 5 按时提交计划');
    expect(cardHtml).toContain('15:10–17:00');
    expect(cardHtml).toContain('完成双向链表与栈源码');
    expect(cardHtml).toContain('撰写 PDF 实验报告并补测试截图');
    expect(cardHtml).toContain('助教邮件要求另交 PDF 报告');
    expect(cardHtml).toContain('Lab 5 提交清单 + 报告提纲');
    expect(cardHtml).toContain('综合依据：eLearning + 学生邮箱');
    expect(cardHtml).toContain('截止前 3 小时（12-03 20:59）');
    expect(cardHtml).toContain('eLearning');
    expect(cardHtml).toContain('学生邮箱');
    expect(cardHtml).toContain('关于 Lab 5 提交要求的补充说明');
    expect(cardHtml).toContain('课表与空闲时段');

    // 3. 三个要求按钮全部存在且可用
    expect(cardHtml).toContain('>打开清单</button>');
    expect(cardHtml).toContain('>查看目标</button>');
    expect(cardHtml).toContain('>改提醒</button>');
  });

  it('「打开清单」在工单排队时立即执行并跳转到资源库，同时回写 resourceId；「查看目标」精准定位课程目标', async () => {
    const { ctx, updatedMessages } = await setupDemoContext();
    const reply = await createFixtureAgent(ctx).handleUserMessage('这周 Lab 5 要交，帮我安排一下。');
    const card = reply.toolCalls.find((t) => t.deliverable)!.deliverable!;
    expect(card.checklist?.ticketId).toBeTruthy();
    expect(card.checklist?.resourceId).toBeUndefined();

    // 模拟点击「打开清单」：即使定时调度器还没跑，IPC 也会立即完成工单并返回资源 ID
    const openChecklist = ipcHandlers.get('chat.openChecklist')!;
    const resourceId = await openChecklist(undefined, reply.id, card.checklist!.ticketId, undefined) as string;
    expect(resourceId).toBeTruthy();
    expect(ctx.repo.getResource(resourceId)?.title).toBe('Lab 5 提交清单 + 报告提纲');
    expect(ctx.repo.getResource(resourceId)?.text).toContain('PDF');

    // 消息里的 deliverable.checklist.resourceId 已持久化，重开对话可直接秒开
    const savedCard = ctx.repo.getMessage(reply.id)!.toolCalls.find((t) => t.deliverable)!.deliverable!;
    expect(savedCard.checklist?.resourceId).toBe(resourceId);
    expect(updatedMessages.at(-1)?.id).toBe(reply.id);

    // 验证「打开清单」与「查看目标」通过 references.open 均跳转到对应副页面并定位
    const openRef = ipcHandlers.get('references.open')!;
    const libTarget = await openRef(undefined, { type: 'resource', id: resourceId }) as ReferenceOpenResult;
    expect(libTarget).toEqual({ kind: 'page', page: 'library', id: resourceId });

    const goalTarget = await openRef(undefined, { type: 'goal', id: card.goalId! }) as ReferenceOpenResult;
    expect(goalTarget).toEqual({ kind: 'page', page: 'goals', id: card.goalId });
  });

  it('「改提醒」支持从系统默认提醒新建跟进、二次改期、校验非法时间及关闭提醒', async () => {
    const { ctx, lab5, updatedMessages } = await setupDemoContext();
    const reply = await createFixtureAgent(ctx).handleUserMessage('这周 Lab 5 要交，帮我安排一下。');
    const toolIndex = reply.toolCalls.findIndex((t) => !!t.deliverable);
    expect(reply.toolCalls[toolIndex]!.deliverable!.reminder?.id).toBeUndefined();

    const updateReminder = ipcHandlers.get('chat.updateDeliverableReminder')!;

    // 1. 首次从默认 3 小时提醒改为截止前 2 小时（21:59）：创建真实 followup 记录并带闭环校验
    const afterFirst = await updateReminder(undefined, reply.id, toolIndex, '2026-12-03T21:59:00+08:00') as ChatMessage;
    const rem1 = afterFirst.toolCalls[toolIndex]!.deliverable!.reminder!;
    expect(rem1).toMatchObject({
      kind: 'followup',
      at: '2026-12-03T21:59:00+08:00',
      label: '截止前 2 小时（12-03 21:59）',
    });
    expect(rem1.id).toBeTruthy();
    expect(ctx.repo.getFollowup(rem1.id!)).toMatchObject({
      status: 'pending',
      itemId: lab5.id,
      dueAt: '2026-12-03T21:59:00+08:00',
    });

    // 2. 再次改到截止前 1 小时（22:59）：复用同一条 followup，不产生重复待办跟进
    const afterSecond = await updateReminder(undefined, reply.id, toolIndex, '2026-12-03T22:59:00+08:00') as ChatMessage;
    const rem2 = afterSecond.toolCalls[toolIndex]!.deliverable!.reminder!;
    expect(rem2.id).toBe(rem1.id);
    expect(rem2.label).toBe('截止前 1 小时（12-03 22:59）');
    expect(ctx.repo.listFollowupsForItem(lab5.id).filter((f) => f.status === 'pending')).toHaveLength(1);

    // 3. 拒绝过去时间与晚于作业截止时间的提醒
    await expect(updateReminder(undefined, reply.id, toolIndex, '2026-12-03T09:00:00+08:00')).rejects.toThrow('将来');
    await expect(updateReminder(undefined, reply.id, toolIndex, '2026-12-04T01:00:00+08:00')).rejects.toThrow('不能晚于作业截止时间');

    // 4. 关闭提醒：数据库 followup 标为 cancelled，卡片提醒清空
    const afterCancel = await updateReminder(undefined, reply.id, toolIndex, null) as ChatMessage;
    expect(afterCancel.toolCalls[toolIndex]!.deliverable!.reminder).toBeUndefined();
    expect(ctx.repo.getFollowup(rem1.id!)?.status).toBe('cancelled');
    expect(updatedMessages.length).toBeGreaterThanOrEqual(3);
  });

  it('未配置大模型时，演示模式下说「帮我安排 Lab 5」同样跑通 6 步并生成任务卡与结构化清单', async () => {
    const { ctx } = await setupDemoContext();
    const reply = await ctx.agent.handleUserMessage('这周 Lab 5 要交，帮我安排一下。');
    expect(reply.toolCalls.map((t) => [t.name, t.ok])).toEqual([
      ['get_assignment', true],
      ['get_mail', true],
      ['get_today', true],
      ['plan_assignment', true],
      ['start_background_task', true],
      ['schedule_followup', true],
    ]);
    const card = reply.toolCalls.find((t) => t.deliverable)?.deliverable;
    expect(card).toBeDefined();
    expect(card!.steps.length).toBeGreaterThanOrEqual(2);
    expect(card!.checklist?.title).toBe('Lab 5 提交清单 + 报告提纲');
    expect(card!.sources).toEqual(expect.arrayContaining([
      'eLearning：Lab 5：链表与栈',
      '学生邮箱：关于 Lab 5 提交要求的补充说明',
      '课表：课表与空闲时段',
    ]));

    const ticket = await ctx.executor.runNext();
    expect(ticket?.status).toBe('done');
    const resource = ctx.repo.getResource(ticket!.resultResourceId!)!;
    expect(resource.text).toContain('## 一、提交清单');
    expect(resource.text).toContain('PDF');
    expect(resource.text).toContain('## 二、报告提纲');
  });

  it('依据来源解析与快捷提醒预设辅助函数覆盖各平台与截止窗口', () => {
    expect(parseDeliverableSource('eLearning：Lab 5：链表与栈')).toEqual({
      raw: 'eLearning：Lab 5：链表与栈',
      platform: 'eLearning',
      platformKind: 'elearning',
      title: 'Lab 5：链表与栈',
    });
    expect(parseDeliverableSource('学生邮箱：关于 Lab 5 提交要求的补充说明').platformKind).toBe('mail');
    expect(parseDeliverableSource('课表：课表与空闲时段').platformKind).toBe('schedule');
    expect(inferStepSourceBadge('助教邮件要求另交 PDF 报告')).toEqual({ label: '学生邮箱', kind: 'mail' });
    expect(inferStepSourceBadge('依据 eLearning 作业要求')).toEqual({ label: 'eLearning', kind: 'elearning' });

    const presets = buildReminderPresets('2026-12-03T23:59:00+08:00', NOW.getTime());
    expect(presets.map((p: ReminderPreset) => p.label)).toEqual(['截止前 6 小时', '截止前 3 小时', '截止前 2 小时', '截止前 1 小时']);
  });
});
