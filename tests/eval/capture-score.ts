import type { CaptureField, CaptureTask } from '../../src/main/ai/quick-capture';

/** 快速收集评测的标注格式和计分（tests/fixtures/capture-notices.json） */
export interface LabelTask { course: string | null; task: string[]; dueAt: string | null; submit: string[] | null }
export interface CaptureSample { id: string; text: string; tasks: LabelTask[] }
export interface CaptureDataset { datasetId: string; referenceNow: string; samples: CaptureSample[] }

const FIELDS: CaptureField[] = ['course', 'task', 'dueAt', 'submitMethod'];
const sq = (s: string) => s.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();

export function fieldHits(l: LabelTask, p: CaptureTask): Record<CaptureField, boolean> {
  return {
    course: l.course === p.course,
    task: !!p.task && l.task.some((k) => sq(p.task!).includes(sq(k))),
    dueAt: l.dueAt === null ? p.dueAt === null : !!p.dueAt && Date.parse(p.dueAt) === Date.parse(l.dueAt),
    submitMethod: l.submit === null ? p.submitMethod === null : !!p.submitMethod && l.submit.some((k) => sq(p.submitMethod!).includes(sq(k))),
  };
}

export interface SampleScore {
  id: string; correct: number; total: number;
  /** 每个字段：标注任务和多抽出来的任务都算一次 */
  fields: Record<CaptureField, { correct: number; total: number }>;
  misses: string[];
}

/** 一条通知的字段准确率：标注任务和预测任务按命中字段数贪心配对；漏抽、多抽的任务四个字段都算错；不该抽任务的通知没抽算对 1 分 */
export function scoreSample(s: CaptureSample, pred: CaptureTask[]): SampleScore {
  const fields = Object.fromEntries(FIELDS.map((f) => [f, { correct: 0, total: 0 }])) as SampleScore['fields'];
  const misses: string[] = [];
  if (!s.tasks.length && !pred.length) return { id: s.id, correct: 1, total: 1, fields, misses };
  const left = [...pred];
  let correct = 0;
  for (const label of s.tasks) {
    let best = -1, bestHits: Record<CaptureField, boolean> | undefined;
    left.forEach((p, i) => {
      const hits = fieldHits(label, p);
      const n = FIELDS.filter((f) => hits[f]).length;
      if (!bestHits || n > FIELDS.filter((f) => bestHits![f]).length) { best = i; bestHits = hits; }
    });
    const matched = best >= 0 ? left.splice(best, 1)[0] : undefined;
    for (const f of FIELDS) {
      fields[f].total++;
      if (matched && bestHits![f]) { fields[f].correct++; correct++; } else misses.push(`${f}: 期望 ${JSON.stringify(f === 'task' ? label.task : f === 'submitMethod' ? label.submit : label[f])}，得到 ${JSON.stringify(matched ? matched[f] : '（漏抽）')}`);
    }
  }
  for (const extra of left) {
    for (const f of FIELDS) fields[f].total++;
    misses.push(`多抽了一项：${JSON.stringify(extra.task)}`);
  }
  return { id: s.id, correct, total: 4 * Math.max(s.tasks.length, pred.length), fields, misses };
}

export function summarize(scores: SampleScore[]) {
  const correct = scores.reduce((n, s) => n + s.correct, 0);
  const total = scores.reduce((n, s) => n + s.total, 0);
  const byField = Object.fromEntries(FIELDS.map((f) => {
    const c = scores.reduce((n, s) => n + s.fields[f].correct, 0), t = scores.reduce((n, s) => n + s.fields[f].total, 0);
    return [f, { correct: c, total: t, accuracy: t ? c / t : null }];
  }));
  return { correct, total, accuracy: total ? correct / total : 0, byField };
}
