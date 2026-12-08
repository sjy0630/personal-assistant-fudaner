import { readFile, writeFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { OpenAiCompatClient } from '../../src/main/ai/llm';
import { extractCapture, ruleCapture, type CaptureContext } from '../../src/main/ai/quick-capture';
import { demoCourses } from '../../src/main/demo/demo';
import { scoreSample, summarize, type CaptureDataset } from './capture-score';

/**
 * 快速收集抽取评测：20 条虚构群通知，按字段算准确率（目标 ≥ 85%）。
 * 不设 EVAL_* 时只跑规则；EVAL_KIND=local|cloud、EVAL_BASE_URL、EVAL_MODEL（云端另需 EVAL_API_KEY，只放环境变量）时加跑模型。
 * 结果写入 capture-results-<rules|local|cloud>.json。
 */
// EVAL_CAPTURE_SET=holdout 用留出集（写完后不再据此改提示词和规则）
const holdout = process.env.EVAL_CAPTURE_SET === "holdout";
const kind = process.env.EVAL_KIND === 'cloud' ? 'cloud' : process.env.EVAL_KIND === 'local' ? 'local' : null;

it('快速收集：20 条群通知的字段准确率', async () => {
  const data = JSON.parse(await readFile(new URL(holdout ? '../fixtures/capture-notices.holdout.json' : '../fixtures/capture-notices.json', import.meta.url), 'utf8')) as CaptureDataset;
  expect(data.samples).toHaveLength(20);
  const now = new Date(data.referenceNow);
  const ctx: CaptureContext = { courses: demoCourses().map((c) => ({ id: c.id, name: c.name, code: c.courseCode })) };
  const llm = kind ? (() => {
    const { EVAL_BASE_URL: baseURL, EVAL_MODEL: model, EVAL_API_KEY: apiKey } = process.env;
    if (!baseURL || !model || (kind === 'cloud' && !apiKey)) throw new Error('需要 EVAL_BASE_URL、EVAL_MODEL，云端另需 EVAL_API_KEY');
    return new OpenAiCompatClient({ baseURL, model, apiKey: kind === 'cloud' ? apiKey! : '' }, kind);
  })() : null;

  const rows = [];
  let ms = 0;
  for (const s of data.samples) {
    const started = performance.now();
    const result = llm ? await extractCapture({ text: s.text }, { llm, ctx, now }) : { tasks: ruleCapture(s.text, now.getTime(), ctx), source: 'rules' as const };
    const elapsed = performance.now() - started;
    ms += elapsed;
    const score = scoreSample(s, result.tasks);
    rows.push({ id: s.id, source: result.source, error: 'error' in result ? result.error : undefined, filled: 'filled' in result ? result.filled : undefined, ms: Math.round(elapsed), score, tasks: result.tasks });
    console.log(`${s.id} ${score.correct}/${score.total} ${result.source}${score.misses.length ? ` ✗ ${score.misses.join('；')}` : ''}`);
  }
  const summary = summarize(rows.map((r) => r.score));
  const out = {
    generatedAt: new Date().toISOString(), dataset: data.datasetId, mode: llm ? llm.label : 'rules',
    accuracy: summary.accuracy, correct: summary.correct, total: summary.total, byField: summary.byField,
    fallbacks: rows.filter((r) => r.source === 'rules').length, filledByRules: rows.reduce((n, r) => n + (r.filled ?? 0), 0), avgMs: Math.round(ms / rows.length), rows,
  };
  await writeFile(new URL(`./capture-results-${holdout ? 'holdout-' : ''}${kind ?? 'rules'}.json`, import.meta.url), `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  console.log(`${holdout ? '留出集 ' : ''}${out.mode}：字段准确率 ${(summary.accuracy * 100).toFixed(1)}%（${summary.correct}/${summary.total}），平均 ${out.avgMs} ms/条，回退规则 ${out.fallbacks} 条，规则补字段 ${out.filledByRules} 处`);
  console.table(Object.fromEntries(Object.entries(summary.byField).map(([f, v]) => [f, `${v.correct}/${v.total}`])));
}, 900_000);
