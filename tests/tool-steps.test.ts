import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { AppContext } from '../src/main/app-context';
import { runAgentLoop } from '../src/main/ai/agent';
import type { LlmClient } from '../src/main/ai/llm';
import { DemoElearningClient, DemoMailClient, demoLateMail, seedDemoProfile } from '../src/main/demo/demo';
import { nullChannels } from '../src/main/engine/channels';
import {
  TOOL_LABELS,
  ToolLine,
  ToolStepList,
  buildToolSteps,
  describeToolStep,
  type StepToolCall,
  type StepView,
} from '../src/renderer/src/pages/chat/tool-steps';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
});

describe('执行步骤条（12/3 主线可视化标准）', () => {
  it('内置 4 个 MCP 服务的全部注册工具均具备中文人话标签与明确来源', async () => {
    const ctx = new AppContext({
      dbPath: ':memory:',
      channels: nullChannels,
      elearning: () => null,
      mail: () => null,
      fetchText: async () => ({ url: '', status: 200, text: '' }),
      library: { search: async () => ({ total: 0, records: [], searchUrl: '' }) } as never,
      treehole: () => null,
    });
    cleanups.push(() => ctx.close());
    await ctx.start();
    const tools = ctx.hub.llmTools();
    expect(tools.length).toBeGreaterThan(35);
    for (const tool of tools) {
      const qualified = tool.function.name;
      const [rawServer, name] = qualified.split('__');
      const server = rawServer.replace(/_/g, '-');
      expect(TOOL_LABELS[name], `缺少中文标签：${qualified}`).toMatch(/[\u4e00-\u9fff]/);
      const step = describeToolStep({ server, name, args: {}, ok: true, summary: '{}' });
      expect(step.label).toMatch(/[\u4e00-\u9fff]/);
      expect(step.source).toBeTruthy();
      expect(step.result).not.toMatch(/^[\[{]/);
    }
  });

  it('主线「把数据结构 Lab 5 按时交上去」6 个步骤均显示中文标签、平台来源与一行人话结果，原始 JSON 收进默认折叠的详情', async () => {
    const calls: StepToolCall[] = [
      {
        id: 's1',
        server: 'fudan-elearning',
        name: 'get_assignment',
        args: { id: 'item-5001' },
        ok: true,
        summary: JSON.stringify({
          id: 'item-5001',
          title: 'Lab 5：链表与栈',
          dueAt: '2026-12-03T15:59:00.000Z',
          body: '实现双向链表和基于链表的栈，提交源码。',
        }),
      },
      {
        id: 's2',
        server: 'fudan-mail',
        name: 'get_mail',
        args: { id: 'mail-99' },
        ok: true,
        summary: JSON.stringify({
          id: 'mail-99',
          from: '李助教 <li.zhujiao@m.fudan.edu.cn>',
          subject: '关于 Lab 5 提交要求的补充说明',
          summary: '除源码外还需提交含测试截图的 PDF 实验报告，打包 zip 上传',
        }),
      },
      {
        id: 's3',
        server: 'fudaner-local',
        name: 'get_today',
        args: {},
        ok: true,
        summary: JSON.stringify({
          date: '2026-12-03',
          weekNo: 13,
          courses: [{ name: '数学分析 III' }, { name: '数据结构' }],
          freeSlots: [{ start: '09:40', end: '13:30' }, { start: '15:10', end: '22:00' }],
        }),
      },
      {
        id: 's4a',
        server: 'fudaner-local',
        name: 'add_task',
        args: { goal_id: 'g-ds', title: '15:10–17:00 完成双向链表与栈源码' },
        ok: true,
        summary: JSON.stringify({ id: 't1', title: '15:10–17:00 完成双向链表与栈源码', goalTitle: '数据结构' }),
      },
      {
        id: 's4b',
        server: 'fudaner-local',
        name: 'add_task',
        args: { goal_id: 'g-ds', title: '19:00–20:15 撰写 PDF 实验报告并补测试截图' },
        ok: true,
        summary: JSON.stringify({ id: 't2', title: '19:00–20:15 撰写 PDF 实验报告并补测试截图', goalTitle: '数据结构' }),
      },
      {
        id: 's4c',
        server: 'fudaner-local',
        name: 'add_task',
        args: { goal_id: 'g-ds', title: '20:15–20:45 打包源码与报告 zip 上传' },
        ok: true,
        summary: JSON.stringify({ id: 't3', title: '20:15–20:45 打包源码与报告 zip 上传', goalTitle: '数据结构' }),
      },
      {
        id: 's5',
        server: 'fudaner-local',
        name: 'start_background_task',
        args: { title: 'Lab 5 提交清单 + 报告提纲', request: '根据作业要求与助教邮件整理提交清单和实验报告提纲' },
        ok: true,
        summary: JSON.stringify({ ticketId: 'tk-1', status: '已加入后台队列' }),
      },
      {
        id: 's6',
        server: 'fudaner-local',
        name: 'schedule_followup',
        args: { topic: '检查 Lab 5 是否已交', at: '2026-12-03T12:59:00.000Z', assignment_item_id: 'item-5001' },
        ok: true,
        summary: JSON.stringify({ id: 'fu-1', topic: '检查 Lab 5 是否已交', dueAt: '2026-12-03T12:59:00.000Z' }),
      },
    ];

    const steps: StepView[] = buildToolSteps(calls);
    expect(steps).toHaveLength(6);
    expect(steps.map((s: StepView) => s.label)).toEqual([
      '读取作业要求',
      '读取邮件正文',
      '查看今日课表与空闲时段',
      '把计划拆成 3 步写入目标',
      '启动后台工单',
      '安排截止前提醒',
    ]);
    expect(steps.map((s: StepView) => s.source)).toEqual([
      'eLearning',
      '学生邮箱',
      '课程与课表',
      '目标',
      '后台工单',
      '提醒',
    ]);
    expect(steps[0].result).toContain('Lab 5：链表与栈');
    expect(steps[0].result).toContain('12月3日 23:59 截止');
    expect(steps[1].result).toContain('李助教');
    expect(steps[1].result).toContain('关于 Lab 5 提交要求的补充说明');
    expect(steps[2].result).toContain('空闲时段 09:40–13:30、15:10–22:00');
    expect(steps[3].result).toContain('已写入 3 项');
    expect(steps[4].result).toContain('Lab 5 提交清单 + 报告提纲');
    expect(steps[5].result).toContain('12月3日 20:59');
    expect(steps[5].result).toContain('交作业后自动取消');
    for (const s of steps) {
      expect(s.result).not.toMatch(/[{}]/);
    }

    const html = renderToStaticMarkup(createElement(ToolStepList, { tools: calls }));
    expect(html).toContain('已完成 6 个步骤');
    expect(html).toContain('<details class="step-raw"><summary>详情（3）</summary>');
    expect(html).not.toContain('<details class="step-raw" open');
    expect(html).toContain('fudan-elearning/get_assignment');
    expect(html).not.toContain('class="tool"');
  });

  it('在真实 runAgentLoop 截断 120 字符 JSON 的情况下，主线 6 步依然稳定产出中文标签与非 JSON 结果', async () => {
    const now = new Date('2026-12-03T10:30:00+08:00');
    const elearning = new DemoElearningClient(() => now);
    const mail = new DemoMailClient(() => now);
    mail.inject(demoLateMail(new Date(now.getTime() + 60_000)));
    const ctx = new AppContext({ dbPath: ':memory:', channels: nullChannels, elearning: () => elearning, mail: () => mail });
    cleanups.push(() => ctx.close());
    ctx.repo.setSettings({ demoMode: true });
    seedDemoProfile(ctx.repo);
    await ctx.start();
    await ctx.syncAll(new Date(now.getTime() + 120_000));

    const lab5 = ctx.repo.listItems({ kind: 'assignment', query: 'Lab 5' })[0]!;
    const dsGoal = ctx.repo.listGoals().find((g) => g.title === '数据结构')!;
    let turn = 0;
    const llm: LlmClient = {
      label: 'cloud:fixture',
      chat: async () => {
        turn++;
        if (turn === 1) {
          return {
            content: '',
            toolCalls: [
              { id: 'c1', name: 'fudan_elearning__get_assignment', arguments: JSON.stringify({ id: lab5.id }) },
              { id: 'c2', name: 'fudan_mail__search_mail', arguments: JSON.stringify({ query: 'Lab 5' }) },
              { id: 'c3', name: 'fudaner_local__get_today', arguments: '{}' },
              { id: 'c4a', name: 'fudaner_local__add_task', arguments: JSON.stringify({ goal_id: dsGoal.id, title: '15:10 完成双向链表与栈代码' }) },
              { id: 'c4b', name: 'fudaner_local__add_task', arguments: JSON.stringify({ goal_id: dsGoal.id, title: '19:00 补测试截图并写 PDF 报告' }) },
              { id: 'c4c', name: 'fudaner_local__add_task', arguments: JSON.stringify({ goal_id: dsGoal.id, title: '20:30 打包 zip 提交 eLearning' }) },
              { id: 'c5', name: 'fudaner_local__start_background_task', arguments: JSON.stringify({ title: 'Lab 5 提交清单 + 报告提纲', request: '生成提交清单与报告提纲' }) },
              { id: 'c6', name: 'fudaner_local__schedule_followup', arguments: JSON.stringify({ topic: '交 Lab 5', at: '2026-12-03T20:59:00+08:00', assignment_item_id: lab5.id }) },
            ],
          };
        }
        return { content: '已为你排好 Lab 5 计划。', toolCalls: [] };
      },
    };

    const loop = await runAgentLoop({ llm, hub: ctx.hub, tools: ctx.hub.llmTools(), messages: [{ role: 'user', content: '帮我安排 Lab 5' }] });
    const steps = buildToolSteps(loop.toolCalls);
    expect(steps).toHaveLength(6);
    for (const step of steps) {
      expect(step.state).toBe('done');
      expect(step.label).toMatch(/[\u4e00-\u9fff]/);
      expect(step.source).toMatch(/eLearning|学生邮箱|课程与课表|目标|后台工单|提醒/);
      expect(step.result).toMatch(/[\u4e00-\u9fff]/);
      expect(step.result).not.toMatch(/^[\[{]/);
    }
    expect(steps[1].result).toContain('李助教');
    expect(steps[3].label).toBe('把计划拆成 3 步写入目标');
    expect(steps[4].result).toContain('Lab 5 提交清单 + 报告提纲');
  });

  it('流式逐步点亮、全部完成等待正文、失败提示及 AI 侧显式扩展字段均可正确展示', () => {
    const streamingCalls: StepToolCall[] = [
      { id: '1', server: 'fudan-elearning', name: 'list_assignments', args: { course_code: 'COMP130004.01' }, ok: true, summary: '复用本轮查询结果：[{"title":"Lab 5：链表与栈","course":"数据结构"}]' },
      { id: '2', server: 'fudan-mail', name: 'search_mail', args: { query: 'Lab 5' } },
    ];
    const streamingHtml = renderToStaticMarkup(createElement(ToolStepList, { tools: streamingCalls, streaming: true }));
    expect(streamingHtml).toContain('正在执行：查找相关邮件（2/2）');
    expect(streamingHtml).toContain('step-node--done');
    expect(streamingHtml).toContain('step-node--running');
    expect(streamingHtml).toContain('正在搜索包含「Lab 5」的邮件…');

    const postToolsHtml = renderToStaticMarkup(createElement(ToolStepList, {
      tools: streamingCalls.map((c) => ({ ...c, ok: true, summary: '[]' })),
      streaming: true,
    }));
    expect(postToolsHtml).toContain('已完成 2 个步骤，正在整理回答…');

    const failedAndCustom: StepToolCall[] = [
      { id: 'f', server: 'ext-ehall', name: 'venue_free', args: {}, ok: false, summary: '服务未启动' },
      { id: 'x', server: 'fudaner-local', name: 'custom_step', args: {}, ok: true, label: '生成结构化提交计划', source: '智能规划', humanSummary: '已输出 3 步时间安排与平台依据' },
    ];
    const steps = buildToolSteps(failedAndCustom);
    expect(steps[0]).toMatchObject({ state: 'failed', source: '扩展服务 · ehall', result: '服务未启动' });
    expect(steps[1]).toMatchObject({ state: 'done', label: '生成结构化提交计划', source: '智能规划', result: '已输出 3 步时间安排与平台依据' });
    expect(renderToStaticMarkup(createElement(ToolLine, { tool: failedAndCustom[0] }))).toContain('step-node--failed');

    const goalPlusTasks: StepToolCall[] = [
      { id: 'g0', server: 'fudaner-local', name: 'create_goal', args: { title: '按时提交 Lab 5' }, ok: true, summary: '{"id":"g1","title":"按时提交 Lab 5"}' },
      { id: 't1', server: 'fudaner-local', name: 'add_task', args: { title: '完成代码' }, ok: true, summary: '{"id":"t1","title":"完成代码"}' },
      { id: 't2', server: 'fudaner-local', name: 'add_task', args: { title: '撰写报告' }, ok: true, summary: '{"id":"t2","title":"撰写报告"}' },
      { id: 't3', server: 'fudaner-local', name: 'add_task', args: { title: '打包上传' }, ok: true, summary: '{"id":"t3","title":"打包上传"}' },
    ];
    const merged = buildToolSteps(goalPlusTasks);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      state: 'done',
      label: '把计划拆成 3 步写入目标',
      source: '目标',
      callCount: 4,
    });
    expect(merged[0].result).toContain('目标「按时提交 Lab 5」· 已写入 3 项：完成代码、撰写报告、打包上传');
  });
});
