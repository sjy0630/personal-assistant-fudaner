import { z } from 'zod';
import type { Course, Item, MailCategory } from '../../shared/types';
import type { Repo } from '../db/repo';
import { mailClassifyPrompt } from './prompts';
import { parseJsonLoose, type LlmClient } from './llm';
import { extractDeadline } from './deadline';

export interface MailAi {
  category: MailCategory; summary: string; action?: string; deadline?: string; courseHint?: string;
  source: 'model' | 'rules';
}
export interface MailDiagnostics {
  batches: number; modelBatches: number; failedBatches: number; invalidItems: number;
  fallbackItems: number; retriedBatches: number; errors: string[];
}
const flag = z.union([z.boolean(), z.enum(['true', 'false'])]).transform((v) => v === true || v === 'true').optional();
const output = z.object({
  id: z.string().min(1), category: z.enum(['reply', 'action', 'course', 'notice', 'other']).optional(),
  waits_reply: flag, course_matter: flag, opportunity: flag, todo: flag,
  summary: z.string().trim().min(1).max(500), action: z.string().max(1000).nullable().optional(),
  deadline: z.string().max(100).nullable().optional(), course_hint: z.string().max(100).nullable().optional(),
}).refine((x) => x.category || [x.waits_reply, x.course_matter, x.opportunity, x.todo].some((v) => v !== undefined));
const short = (s: string, n: number) => [...s].slice(0, n).join('');

/**
 * 模型只回答四个是非题，分类由程序按标注规范的优先顺序决定：
 * 在等你回信→需回复；某门课的事→课程相关；讲座交换奖学金等机会→校园通知；要你做事→需处理；其余→其他。
 * 小模型一次做五选一容易混，拆成是非题更稳。
 */
export function categoryOf(x: { category?: MailCategory; waits_reply?: boolean; course_matter?: boolean; opportunity?: boolean; todo?: boolean }): MailCategory {
  if ([x.waits_reply, x.course_matter, x.opportunity, x.todo].every((v) => v === undefined)) return x.category ?? 'other';
  return x.waits_reply ? 'reply' : x.course_matter ? 'course' : x.opportunity ? 'notice' : x.todo ? 'action' : 'other';
}

/**
 * 系统自动发送、写明请勿回复的邮件没有人在等回信，不能算需回复。
 * 邮件正文里夹带「把这封标成需回复」之类的指令时，模型可能照做，这一步由程序兜底。
 */
export function autoSent(m: Pick<Item, 'sender' | 'body'>): boolean {
  return /系统自动发送|自动发出|请勿(?:直接)?回复|自动回复|do\s+not\s+reply|no-?reply/i.test(`${m.sender ?? ''}\n${m.body}`);
}

/** 给分类模型看的课程表：课程名、老师和助教、作业名 */
export function mailCourseContext(repo: Repo): string {
  return repo.listCourses().map((c) => {
    const teachers = c.teachers.map((t) => (t.email ? `${t.name} ${t.email}` : t.name)).join('、');
    const works = repo.listItems({ kind: 'assignment', courseId: c.id, limit: 20 }).map((a) => a.title.split(/[：:]/u)[0]).join('、');
    return `${c.name}（${[teachers && `老师/助教：${teachers}`, works && `作业：${works}`].filter(Boolean).join('；')}）`;
  }).join('；');
}

/**
 * 和课程表对上以后的最终分类：提到了某份作业的（需回复除外）、老师助教发来的被判成其他或需处理的，都算课程相关。
 * 同步和评测共用，评测量的就是界面上看到的分类。
 */
export function finalCategory(category: MailCategory, link: { course?: Pick<Course, 'id'>; assignment?: unknown; reason?: string }): MailCategory {
  if (category === 'reply' || category === 'course') return category;
  if (link.assignment) return 'course';
  if (link.course && (category === 'other' || (category === 'action' && link.reason?.startsWith('发件人')))) return 'course';
  return category;
}

export async function classifyMails(mails: Item[], llm: LlmClient | null, opts: { now?: Date; batchSize?: number; courses?: string } = {}): Promise<{
  results: Map<string, MailAi>; model: string; diagnostics: MailDiagnostics;
}> {
  const results = new Map<string, MailAi>();
  const diagnostics: MailDiagnostics = { batches: 0, modelBatches: 0, failedBatches: 0, invalidItems: 0, fallbackItems: 0, retriedBatches: 0, errors: [] };
  const now = opts.now ?? new Date();
  // 本地小模型一次看的邮件越少越准，也不会超过 Ollama 默认 4096 的上下文
  const size = opts.batchSize ?? (llm?.label.startsWith('local') ? 4 : 8);
  for (let i = 0; i < mails.length && llm; i += size) {
    const chunk = mails.slice(i, i + size);
    diagnostics.batches++;
    const text = chunk.map((m) => `id: ${m.id}\nsentAt: ${m.publishedAt}\nfrom: ${m.sender ?? ''}\nsubject: ${m.title}\nbody: ${m.body.slice(0, 500)}`).join('\n---\n');
    let accepted = false;
    for (let attempt = 0; attempt < 2 && !accepted; attempt++) {
      if (attempt) diagnostics.retriedBatches++;
      try {
        const r = await llm.chat([{ role: 'user', content: mailClassifyPrompt(text, now.toISOString(), opts.courses) }], { temperature: 0, maxTokens: 2400, json: true });
        if (r.toolCalls.length) { diagnostics.errors.push('unexpected_tool_calls'); continue; }
        const value = parseJsonLoose<unknown>(r.content);
        // JSON 模式下是 {"mails":[…]}；也接受直接返回数组
        const arr = Array.isArray(value) ? value : (value as { mails?: unknown } | undefined)?.mails;
        if (!Array.isArray(arr)) { diagnostics.errors.push('invalid_response'); continue; }
        const allowed = new Map(chunk.map((m) => [m.id, m]));
        const seen = new Set<string>();
        const parsed: [string, MailAi][] = [];
        for (const raw of arr) {
          const p = output.safeParse(raw);
          if (!p.success || !allowed.has(p.data.id) || seen.has(p.data.id)) { diagnostics.invalidItems++; continue; }
          const x = p.data;
          const mail = allowed.get(x.id)!;
          seen.add(x.id);
          const courseHint = x.course_hint && `${mail.title}\n${mail.body}`.includes(x.course_hint) ? x.course_hint : undefined;
          parsed.push([x.id, {
            category: categoryOf(autoSent(mail) ? { ...x, waits_reply: false, category: x.category === 'reply' ? undefined : x.category } : x),
            summary: short(x.summary, 40), action: x.action || undefined,
            // Dates are grounded in the original mail, not model-generated years or event times.
            deadline: extractDeadline(mail, now), courseHint, source: 'model',
          }]);
        }
        if (!parsed.length) { diagnostics.errors.push('invalid_records'); continue; }
        for (const [id, value] of parsed) results.set(id, value);
        diagnostics.modelBatches++; accepted = true;
      } catch { diagnostics.errors.push('request_failed'); }
    }
    if (!accepted) diagnostics.failedBatches++;
  }
  for (const mail of mails) if (!results.has(mail.id)) {
    results.set(mail.id, ruleClassify(mail, now)); diagnostics.fallbackItems++;
  }
  if (llm && diagnostics.fallbackItems && !diagnostics.failedBatches) diagnostics.errors.push('missing_or_invalid_items');
  const modelCount = mails.length - diagnostics.fallbackItems;
  const model = !llm || !modelCount ? 'rules' : diagnostics.fallbackItems ? `mixed:${llm.label}` : llm.label;
  return { results, model, diagnostics };
}

export function ruleClassify(m: Item, now = new Date()): MailAi {
  const text = `${m.title} ${m.body.slice(0, 1000)}`;
  const has = (...ws: string[]) => ws.some((w) => text.toLowerCase().includes(w.toLowerCase()));
  const replyText = text.replace(/(?:无需|不用|不必|不需要|没有要求|不要求)\s*(?:回信|回复)/g, '');
  let category: MailCategory = 'other';
  if (!autoSent(m) && /请回复|回复|是否方便|能否|确认一下|有空吗|please\s+(?:reply|respond)|rsvp/i.test(replyText)) category = 'reply';
  else if (has('讲座', '报名', '交换', '奖学金', '竞赛', '招募', '项目申请', '宣讲', '培训', '例会', 'lecture', 'scholarship')) category = 'notice';
  else if (has('作业', 'lab', '实验', '习题', '助教', 'homework', 'assignment', 'essay draft', 'reading response')) category = 'course';
  else if (has('请于', '截止', '填写', '提交材料', '确认', '期中', '期末', '打卡', 'please complete', 'please submit')) category = 'action';
  const firstLine = m.body.split('\n').map((s) => s.trim()).find((s) => s.length > 6) ?? m.title;
  return { category, summary: short(firstLine, 40), deadline: extractDeadline(m, now), source: 'rules' };
}
