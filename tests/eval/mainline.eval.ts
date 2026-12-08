import { writeFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { AppContext } from '../../src/main/app-context';
import { DemoElearningClient, DemoMailClient, demoLateMail, seedDemoProfile } from '../../src/main/demo/demo';
import { nullChannels } from '../../src/main/engine/channels';
import type { ModelConfig } from '../../src/shared/types';

/**
 * 决赛主线稳定性：用真实模型把「帮我安排 Lab 5」连跑多次，每次都是全新的演示库。
 * 运行：EVAL_MAINLINE=次数，EVAL_KIND=local|cloud，EVAL_BASE_URL、EVAL_MODEL，云端另需 EVAL_API_KEY（只放环境变量）。
 */
const runs = Number(process.env.EVAL_MAINLINE ?? 0);
const PROMPTS = ['这周 Lab 5 要交，帮我安排一下。', '帮我规划一下数据结构 Lab 5，今晚要交', '把数据结构 Lab 5 按时交上去'];
const STEPS = [/get_assignment/, /get_mail|search_mail/, /get_today/, /plan_assignment/, /start_background_task/, /schedule_followup/];

function config(): { kind: 'local' | 'cloud'; model: ModelConfig } {
  const kind = process.env.EVAL_KIND === 'cloud' ? 'cloud' : 'local';
  const { EVAL_BASE_URL: baseURL, EVAL_MODEL: model, EVAL_API_KEY: apiKey } = process.env;
  if (!baseURL || !model || (kind === 'cloud' && !apiKey)) throw new Error('需要 EVAL_BASE_URL、EVAL_MODEL，云端另需 EVAL_API_KEY');
  return { kind, model: { baseURL, model, apiKey: kind === 'cloud' ? apiKey! : '' } };
}

it.runIf(runs > 0)('主线「按时交 Lab 5」连续运行', async () => {
  const { kind, model } = config();
  const results = [];
  for (let i = 0; i < runs; i++) {
    const now = new Date('2026-12-11T10:00:00+08:00');
    vi.useFakeTimers({ toFake: ['Date'], now, shouldAdvanceTime: true });
    const mail = new DemoMailClient(() => now);
    mail.inject(demoLateMail(now));
    const ctx = new AppContext({ dbPath: ':memory:', channels: nullChannels, elearning: () => new DemoElearningClient(() => now), mail: () => mail });
    ctx.repo.setSettings({ demoMode: true, [kind]: model, allowSensitiveToCloud: true });
    seedDemoProfile(ctx.repo);
    await ctx.start();
    await ctx.syncAll(now);

    const prompt = PROMPTS[i % PROMPTS.length]!;
    let started = performance.now();
    const reply = await ctx.agent.handleUserMessage(prompt);
    const planMs = Math.round(performance.now() - started);
    const ok = reply.toolCalls.filter((t) => t.ok).map((t) => t.name);
    const card = reply.toolCalls.find((t) => t.deliverable)?.deliverable;
    started = performance.now();
    const ticket = card?.checklist?.ticketId ? await ctx.executor.runNext() : null;
    const resource = ticket?.resultResourceId ? ctx.repo.getResource(ticket.resultResourceId)?.text ?? '' : '';
    const checks = {
      sixSteps: STEPS.every((step) => ok.some((name) => step.test(name))),
      // 助教的补充邮件要求另交 PDF 报告：计划里要有对应的一步
      followsMail: !!card?.steps.some((t) => /报告|PDF/i.test(t.title)),
      answered: !!reply.content.trim() && !/回复未完成|步骤有点多|没有返回正文/.test(reply.content),
      // 提醒 20:59、截止 23:59；说成 12:59 / 15:59 就是把 UTC 当成了上海时间
      times: !/12:59|15:59/.test(reply.content + resource),
      checklist: /PDF|报告/i.test(resource) && /zip|打包|压缩/i.test(resource),
    };
    results.push({
      prompt, passed: Object.values(checks).every(Boolean), checks, planMs, ticketMs: Math.round(performance.now() - started),
      retries: reply.toolCalls.filter((t) => t.name === 'plan_assignment' && !t.ok).map((t) => t.summary),
      card, reply: reply.content, ticket: ticket?.status, resource,
    });
    console.log(`第 ${i + 1} 次：${results.at(-1)!.passed ? '通过' : '未通过'}，计划 ${Math.round(planMs / 1000)} 秒，工单 ${Math.round(results.at(-1)!.ticketMs / 1000)} 秒 ${JSON.stringify(checks)}`);
    await ctx.close();
    vi.useRealTimers();
  }
  const passed = results.filter((r) => r.passed).length;
  console.log(`${kind}:${model.model} 通过 ${passed}/${runs}，计划平均 ${Math.round(results.reduce((n, r) => n + r.planMs, 0) / runs / 1000)} 秒`);
  const tag = (process.env.EVAL_OUTPUT_TAG ?? '').replace(/[^\w.-]/g, '');
  await writeFile(new URL(`./mainline-results-${kind}${tag ? `-${tag}` : ''}.json`, import.meta.url), JSON.stringify({ model: model.model, runs, passed, results }, null, 2));
  expect(passed / runs).toBeGreaterThanOrEqual(0.9);
}, 3_600_000);
