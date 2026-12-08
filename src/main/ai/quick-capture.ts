import { z } from 'zod';
import type { Course, Item, VerifyCondition } from '../../shared/types';
import type { Repo } from '../db/repo';
import { parseJsonLoose, type LlmClient } from './llm';
import { EXTERNAL_RULE, externalData } from './prompts';
import { shanghaiTime } from './query-context';

/**
 * 快速收集：把群通知（文字或截图）抽成任务字段，用户确认后写进计划。
 * 模型只负责读懂通知；时间由程序按原文说法重新换算，对不上课程表的课程、没写的截止时间和提交方式都标「待确认」，不让模型猜。
 */

export type CaptureField = 'course' | 'task' | 'dueAt' | 'submitMethod';
export const CAPTURE_FIELD_LABEL: Record<CaptureField, string> = { course: '课程', task: '任务', dueAt: '截止时间', submitMethod: '提交方式' };

export interface CaptureTask {
  /** 课程表里的课程全名；通知没提到或对不上时为 null */
  course: string | null;
  courseId?: string;
  /** 匹配到的已同步作业，交了以后计划里的这一项会自动完成 */
  assignmentId?: string;
  task: string | null;
  /** 上海时间，如 2026-12-11T22:00:00+08:00 */
  dueAt: string | null;
  /** 通知里的时间原话 */
  dueText: string | null;
  /** notice：通知里写的；eLearning：通知没写，按同步到的作业截止时间补上 */
  dueFrom?: 'notice' | 'eLearning';
  submitMethod: string | null;
  /** 需要用户确认的字段 */
  pending: CaptureField[];
}

export interface CaptureResult {
  tasks: CaptureTask[];
  source: 'model' | 'rules';
  model?: string;
  /** 模型失败、改用规则时的原因 */
  error?: string;
  /** 模型漏掉、由规则补上的字段或任务数（评测时单独报告） */
  filled?: number;
}

export interface CaptureContext {
  courses: Pick<Course, 'id' | 'name' | 'code'>[];
  /** 没交的作业，用来关联和补截止时间 */
  assignments?: Pick<Item, 'id' | 'title' | 'courseId' | 'dueAt'>[];
}

export function captureContext(repo: Repo): CaptureContext {
  return { courses: repo.listCourses(), assignments: repo.listItems({ kind: 'assignment', done: false, limit: 200 }) };
}

const DAY = 86_400_000;
const SH = 8 * 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');
const WEEK = '一二三四五六日';

/** 上海时间的年月日、星期（周一为 0） */
function shDay(ms: number) {
  const d = new Date(ms + SH);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: (d.getUTCDay() + 6) % 7 };
}
const dayStart = (ms: number) => { const s = shDay(ms); return Date.UTC(s.y, s.m - 1, s.d) - SH; };
const iso = (y: number, m: number, d: number, h: number, min: number) => `${y}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(min)}:00+08:00`;

function cnNum(s: string): number {
  if (/^\d+$/u.test(s)) return Number(s);
  const digit: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  if (!s.includes('十')) return s.length === 1 ? digit[s] ?? NaN : NaN;
  const [a, b] = s.split('十');
  return (a ? digit[a] ?? NaN : 1) * 10 + (b ? digit[b] ?? NaN : 0);
}

const normalize = (text: string) => text
  .replace(/[０-９]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  .replace(/：/gu, ':').replace(/ /gu, ' ');
const squash = (text: string) => normalize(text).replace(/\s+/gu, '').toLowerCase();

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DATE_RE = new RegExp([
  String.raw`(?:(20\d{2})\s*[年\-/.]\s*)?(\d{1,2})\s*(?:月|[\-/.](?=\s*\d))\s*(\d{1,2})(?!\d)\s*[日号]?`,
  String.raw`(?<![\d.])(\d{1,2})\s*[日号](?![楼线门])`,
  String.raw`(大后天|后天|明天|明日|明晚|明早|今天|今日|今晚|今早|今夜|tonight|tomorrow|today)`,
  String.raw`(下下|下个?|本|这个?)?\s*(?:周|星期|礼拜)\s*([一二三四五六日天1-7])`,
  String.raw`\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b`,
  String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b`,
  String.raw`\b(next\s+|this\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b`,
].join('|'), 'giu');
const TIME_AFTER = /^[\s,，、(（]*(?:(?:周|星期)[一二三四五六日天]|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?)?[\s,，)）]*(?:(?:by|at|before)\s+)?(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|晚)?\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})\s*(?::(\d{2})|点|时|(?=am|pm|a\.m\.|p\.m\.))(?:(半|整)|\s*(\d{1,2})\s*分|(\d{1,2})(?![\d字]))?\s*(am|pm|a\.m\.|p\.m\.)?/iu;
const TIME_BEFORE = /(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:on\s+)?$/iu;

interface DateHit { at: string; text: string; index: number; end: number; hasTime: boolean }

/** 找出文字里所有能换算成具体日期的说法（上海时间），没写钟点的按当天 23:59 */
export function findDates(raw: string, anchorMs: number): DateHit[] {
  const text = normalize(raw);
  const today = shDay(anchorMs);
  const hits: DateHit[] = [];
  for (const m of text.matchAll(DATE_RE)) {
    const index = m.index!;
    let y = today.y, mo = 0, d = 0;
    let impliedPeriod = '';
    if (m[2]) {
      mo = Number(m[2]); d = Number(m[3]);
      if (m[1]) y = Number(m[1]);
      // 12 月说「1 月 5 日」指明年
      else if (Date.UTC(y, mo - 1, d) - SH < dayStart(anchorMs) - 60 * DAY) y++;
    } else if (m[4]) {
      d = Number(m[4]); mo = today.m;
      if (d < today.d) { mo++; if (mo > 12) { mo = 1; y++; } }
    } else if (m[5]) {
      const w = m[5].toLowerCase();
      const offset = /大后天/u.test(w) ? 3 : /后天/u.test(w) ? 2 : /明|tomorrow/u.test(w) ? 1 : 0;
      if (/晚|夜|tonight/u.test(w)) impliedPeriod = '晚';
      if (/早/u.test(w)) impliedPeriod = '早上';
      const s = shDay(anchorMs + offset * DAY);
      y = s.y; mo = s.m; d = s.d;
    } else if (m[7]) {
      const target = /\d/u.test(m[7]) ? Number(m[7]) - 1 : WEEK.indexOf(m[7] === '天' ? '日' : m[7]);
      const prefix = m[6] ?? '';
      let offset = target - today.wd;
      if (prefix.startsWith('下下')) offset += 14;
      else if (prefix.startsWith('下')) offset += 7;
      else if (!prefix && offset < 0) offset += 7;
      const s = shDay(anchorMs + offset * DAY);
      y = s.y; mo = s.m; d = s.d;
    } else if (m[8] || m[11]) {
      mo = MONTHS.indexOf((m[8] ?? m[11]).toLowerCase().slice(0, 3)) + 1;
      d = Number(m[9] ?? m[10]);
      if (Date.UTC(y, mo - 1, d) - SH < dayStart(anchorMs) - 60 * DAY) y++;
    } else if (m[13]) {
      const target = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].indexOf(m[13].toLowerCase());
      let offset = target - today.wd;
      if (/next/iu.test(m[12] ?? '')) offset += 7;
      else if (!m[12] && offset < 0) offset += 7;
      const s = shDay(anchorMs + offset * DAY);
      y = s.y; mo = s.m; d = s.d;
    }
    const valid = new Date(Date.UTC(y, mo - 1, d));
    if (!mo || valid.getUTCMonth() + 1 !== mo || valid.getUTCDate() !== d) continue;
    let end = index + m[0].length;
    let h = 23, min = 59, hasTime = false;
    const t = TIME_AFTER.exec(text.slice(end, end + 24));
    const tb = t ? null : TIME_BEFORE.exec(text.slice(Math.max(0, index - 16), index));
    if (t) {
      const period = t[1] ?? impliedPeriod;
      let hour = cnNum(t[2]);
      const minute = t[3] ? Number(t[3]) : t[4] === '半' ? 30 : t[5] ?? t[6] ? Number(t[5] ?? t[6]) : 0;
      const ampm = t[7]?.toLowerCase().replace(/\./gu, '');
      if (ampm === 'pm' && hour < 12) hour += 12;
      if (ampm === 'am' && hour === 12) hour = 0;
      if (/下午|傍晚|晚|夜/u.test(period) && hour < 12) hour += 12;
      if (period === '中午' && hour < 11) hour += 12;
      // 「晚 12 点」「24:00」指当天结束
      const endOfDay = hour === 24 || (/晚|夜/u.test(period) && hour === 12);
      const mm = endOfDay ? 59 : minute;
      if (endOfDay) hour = 23;
      if (hour <= 23 && mm <= 59) { h = hour; min = mm; hasTime = true; end += t[0].length; }
    } else if (tb) {
      let hour = Number(tb[1]);
      const ampm = tb[3]?.toLowerCase().replace(/\./gu, '');
      if (ampm === 'pm' && hour < 12) hour += 12;
      if (ampm === 'am' && hour === 12) hour = 0;
      if (hour <= 23 && Number(tb[2]) <= 59) { h = hour; min = Number(tb[2]); hasTime = true; }
    }
    hits.push({ at: iso(y, mo, d, h, min), text: text.slice(index, end).trim(), index, end, hasTime });
  }
  return hits;
}

const DEADLINE_BEFORE = /(?:截止|截至|ddl|due|deadline|最晚|不晚于|最迟)[^。；;\n]{0,8}$|(?:请于|务必于|务必在|需于|须于|需在|须在|于|在|by)\s*$/iu;
const DEADLINE_AFTER = /^[^。；;!！?\n]{0,8}?(?:之前|以前|前|为止|截止|截至)|^[^。；;!！?\n]{0,12}?(?:交|提交|上传|填写|填完|完成|报名|发到|发给|发送|due)/iu;
const EVENT_AFTER = /^[^。；;!！?\n]{0,10}?(?:上课|答疑|考试|测验|举行|开讲|集合|见面|习题课|讲座|开会|停课|调课|补课)/u;

/** 规则版：取第一个带截止语气的日期；只有上课、答疑这类时间时返回 undefined */
export function resolveDue(raw: string, anchorMs: number, opts: { requireEvidence?: boolean } = {}): { at: string; text: string } | undefined {
  const text = normalize(raw);
  const hits = findDates(text, anchorMs);
  if (!opts.requireEvidence) return hits[0] && { at: hits[0].at, text: hits[0].text };
  for (const hit of hits) {
    const before = text.slice(Math.max(0, hit.index - 14), hit.index);
    const after = text.slice(hit.end, hit.end + 24);
    if (EVENT_AFTER.test(after) && !/^[^。；;\n]{0,8}?(?:之前|以前|前|截止)/u.test(after)) continue;
    if (!DEADLINE_BEFORE.test(before) && !DEADLINE_AFTER.test(after)) continue;
    // 「后天上课前交，就是周三上午八点之前」：同一天后面写了钟点的，用带钟点的说法
    const exact = hit.hasTime ? hit : hits.find((h) => h.hasTime && h.index > hit.index && h.at.slice(0, 10) === hit.at.slice(0, 10));
    return { at: (exact ?? hit).at, text: (exact ?? hit).text };
  }
  return undefined;
}

// ---------------- 课程 ----------------

const ABBR: [string, string[]][] = [
  ['数学分析', ['数分', 'Mathematical Analysis']], ['大学物理', ['大物', 'College Physics', 'University Physics']], ['线性代数', ['线代', 'Linear Algebra']],
  ['高等数学', ['高数', 'Calculus']], ['概率论与数理统计', ['概统', '概率论']], ['数据结构', ['DS', '数构', 'Data Structures', 'Data Structure']],
  ['中国近现代史纲要', ['近代史', '近现代史', '史纲']],
  ['学术英语写作', ['学术英语', '学术写作', '英语写作', '英写', 'Academic Writing']], ['马克思主义基本原理', ['马原']],
  ['毛泽东思想和中国特色社会主义理论体系概论', ['毛概']], ['思想道德与法治', ['思修']], ['大学英语', ['大英']], ['程序设计', ['程设']],
];

export function courseAliases(course: Pick<Course, 'name' | 'code'>): string[] {
  const base = course.name.replace(/\s*(?:[IVX]+|[A-E]|[（(][^）)]*[）)])$/u, '').trim();
  const out = new Set([course.name, base]);
  const code = course.code?.split('.')[0];
  if (code) out.add(code);
  for (const [name, abbr] of ABBR) if (base.includes(name)) abbr.forEach((a) => out.add(a));
  return [...out].filter((a) => a.length >= 2);
}

function aliasHit(text: string, alias: string): boolean {
  if (/^[a-z0-9 ]+$/iu.test(alias)) return new RegExp(String.raw`(?<![a-z0-9])${alias.replace(/ /gu, String.raw`\s+`)}(?![a-z0-9])`, 'iu').test(text);
  return squash(text).includes(squash(alias));
}

/** 文字里提到的课程，按最长的匹配排序 */
export function matchCourses<C extends Pick<Course, 'name' | 'code'>>(courses: C[], text: string): C[] {
  return courses
    .map((c) => ({ c, len: Math.max(0, ...courseAliases(c).filter((a) => aliasHit(text, a)).map((a) => a.length)) }))
    .filter((x) => x.len > 0).sort((a, b) => b.len - a.len).map((x) => x.c);
}

// ---------------- 任务、提交方式（规则） ----------------

const TASK_RE = /(Lab\s*\d+|HW\s*\d+|Homework\s*\d+|Project\s*\d*|Essay\s*Draft\s*\d+|Reading\s*Response\s*\d+|Problem\s*Set\s*\d+|(?:第\s*[\d一二三四五六七八九十]+\s*次\s*)?(?:作业|习题(?!课)|实验报告|实验(?![课室])|读书报告|课程论文|论文|大作业|小作业|报告(?![厅会])|报名表|申请表|PPT|预习)\s*[\d一二三四五六七八九十]*(?:\s*[-–~]\s*\d+)?|[一-龥]{0,4}(?:预约|报名|登记|选课|缴费|问卷|展示))/iu;

function ruleTask(text: string, course?: string): string | null {
  const m = TASK_RE.exec(normalize(text));
  if (!m) return null;
  const task = m[1].replace(/\s+/gu, ' ').trim();
  const short = course ? courseAliases({ name: course, code: '' }).find((a) => text.includes(a) && a !== course) : undefined;
  return `${short && !task.includes(short) && /^(?:第|作业|习题)/u.test(task) ? short : ''}${task}`;
}

const SUBMIT_RULES: [RegExp, (m: RegExpExecArray, text: string) => string][] = [
  [/e-?learning|canvas|教学平台/iu, () => 'eLearning'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/u, (m) => `发邮件到 ${m[0]}`],
  [/(?:发|交|提交|发送)(?:到|至|给)?[^。；\n]{0,10}?邮箱/u, () => '发到邮箱'],
  [/纸质|打印|手写|课上交|课前交|交到[^。；\n]{0,8}(?:办公室|讲台|信箱|收作业)|paper copy|hard copy|hand (?:it )?in (?:a )?(?:paper|hard)/iu, (m) => m[0].startsWith('交到') ? m[0] : '纸质版'],
  [/问卷星|腾讯问卷|金山表单|腾讯文档|飞书表格|在线表格|共享文档|问卷|表单/u, (m) => m[0]],
  [/接龙|群文件|发群里|群里交/u, (m) => m[0] === '接龙' ? '群接龙' : m[0]],
  [/学习通|雨课堂|PTA|OJ|GitHub|iCourse/iu, (m) => m[0]],
];

function ruleSubmit(text: string): string | null {
  const t = normalize(text);
  for (const [re, label] of SUBMIT_RULES) {
    const m = re.exec(t);
    if (m) return label(m, t);
  }
  return null;
}

// ---------------- 归一化：模型给的字段 → 可写入的任务 ----------------

export interface RawCapture { course?: string | null; task?: string | null; due_text?: string | null; due?: string | null; submit?: string | null }

/** 把「YYYY-MM-DD HH:MM」（上海时间）或带时区的 ISO 时间转成 +08:00 时间；不合法返回 undefined */
export function parseShanghai(value?: string | null): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  const local = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::\d{2})?$/u.exec(v);
  if (local) {
    const [, y, m, d, h, min] = local.map(Number);
    const ms = Date.UTC(y, m - 1, d, h, min);
    const back = new Date(ms);
    if (back.getUTCMonth() + 1 !== m || back.getUTCDate() !== d || h > 23 || min > 59) return undefined;
    return iso(y, m, d, h, min);
  }
  if (/(?:Z|[+-]\d{2}:\d{2})$/u.test(v) && Number.isFinite(Date.parse(v))) return `${shanghaiTime(v).replace(' ', 'T').slice(0, 16)}:00+08:00`;
  return undefined;
}

/** value 里有连续三个字（不足三个字时整体）出现在原文中 */
function mentioned(value: string, text: string): boolean {
  const v = squash(value), t = squash(text);
  if (v.length <= 3) return t.includes(v);
  for (let i = 0; i + 3 <= v.length; i++) if (t.includes(v.slice(i, i + 3))) return true;
  return false;
}

/** 「Lab 5：链表与栈」「数分作业 6」「线代 HW 7」：名字或编号出现在通知里就算对上 */
function matchAssignment(ctx: CaptureContext, courseId: string | undefined, text: string) {
  if (!courseId) return undefined;
  const t = squash(text).replace(/第(\d+)次作业/gu, '作业$1');
  return ctx.assignments?.filter((a) => a.courseId === courseId).find((a) => {
    const name = squash(a.title.split(/[：:]/u)[0]);
    if (t.includes(name)) return true;
    const k = /(lab|hw|作业|习题|project|实验|draft|response)(\d+)$/u.exec(name);
    return !!k && t.includes(k[1] + k[2]);
  });
}

/**
 * trusted：字段由规则从原文得出（提交方式是规则归纳的说法，如「纸质版」），或者是用户确认、补充过的，
 * 不再要求在通知原文里找到依据（课程仍要对得上课程表，时间仍要合法）。
 */
export function groundCapture(raw: RawCapture, notice: string, anchorMs: number, ctx: CaptureContext, opts: { trusted?: boolean } = {}): CaptureTask {
  const text = normalize(notice);
  const inText = text.trim() && !opts.trusted ? matchCourses(ctx.courses, text) : ctx.courses;
  // 课程：模型给的名字要对得上课程表，而且通知里确实提到了（只有截图没有文字时不查）；
  // 模型没给或给错时，看任务里写的课，再看通知里是不是只提到一门课
  let course = raw.course ? matchCourses(inText, raw.course)[0] : undefined;
  if (!course && text.trim()) {
    course = (raw.task ? matchCourses(inText, raw.task)[0] : undefined) ?? (inText.length === 1 ? inText[0] : undefined);
  }
  const task = raw.task?.trim().slice(0, 40) || null;
  // 截止时间：原话能在通知里找到、程序能换算的，以程序换算为准；模型只给了时间的，要求日期在通知里出现过
  let dueAt: string | null = null;
  let dueText: string | null = raw.due_text?.trim() || null;
  const grounded = !!dueText && (opts.trusted || squash(text).includes(squash(dueText)) || !text.trim());
  const hits = dueText && grounded ? findDates(dueText, anchorMs) : [];
  // 原话里有几个日期时取第一个；它没写钟点、紧跟着同一天的钟点说法时，用带钟点的
  const fromText = hits[0] && !hits[0].hasTime ? hits.find((h) => h.hasTime && h.at.slice(0, 10) === hits[0]!.at.slice(0, 10)) ?? hits[0] : hits[0];
  const modelDue = parseShanghai(raw.due);
  if (fromText) {
    // 原话只写了日期、钟点在原话外面时（如「周五」+「晚上 10 点前」），接受模型同一天的钟点
    dueAt = !fromText.hasTime && modelDue?.slice(0, 10) === fromText.at.slice(0, 10) ? modelDue : fromText.at;
  } else if (modelDue && (opts.trusted || !text.trim() || findDates(text, anchorMs).some((h) => h.at.slice(0, 10) === modelDue.slice(0, 10)))) {
    dueAt = modelDue;
  }
  if (!dueAt) dueText = null;
  let dueFrom: CaptureTask['dueFrom'] = dueAt ? 'notice' : undefined;
  const assignment = matchAssignment(ctx, course?.id, `${task ?? ''}\n${text}`);
  if (!dueAt && assignment?.dueAt) { dueAt = parseShanghai(assignment.dueAt) ?? null; dueFrom = dueAt ? 'eLearning' : undefined; }
  // 提交方式要在原文里有依据（至少有三个连续字相同），防止模型照抄提示词里的例子
  const submit = raw.submit?.trim().slice(0, 60);
  const submitMethod = submit && (opts.trusted || !text.trim() || mentioned(submit, text)) ? submit : null;
  const pending: CaptureField[] = [];
  if (!course) pending.push('course');
  if (!task) pending.push('task');
  if (!dueAt) pending.push('dueAt');
  if (!submitMethod) pending.push('submitMethod');
  return {
    course: course?.name ?? null, courseId: course?.id, assignmentId: assignment?.id,
    task, dueAt, dueText, dueFrom, submitMethod, pending,
  };
}

/** 没有模型时的规则抽取：编号列出的几件事分开抽，其余每条通知最多一项任务 */
export function ruleCapture(notice: string, anchorMs: number, ctx: CaptureContext): CaptureTask[] {
  const text = normalize(notice);
  const course = matchCourses(ctx.courses, text)[0];
  const { header, parts } = splitNumbered(text);
  return parts.flatMap((part) => {
    const partCourse = matchCourses(ctx.courses, part)[0] ?? course;
    const task = ruleTask(part, partCourse?.name);
    const due = resolveDue(part, anchorMs, { requireEvidence: true });
    if (!task && !due) return [];
    const context = parts.length > 1 ? `${header}\n${part}` : part;
    return [groundCapture({ course: partCourse?.name, task, due_text: due?.text, due: due?.at.slice(0, 16).replace('T', ' '), submit: ruleSubmit(part) }, context, anchorMs, ctx, { trusted: true })];
  });
}

// ---------------- 模型抽取 ----------------

export function capturePrompt(notice: string, anchorMs: number, courses: CaptureContext['courses']): string {
  const days = Array.from({ length: 14 }, (_, i) => {
    const s = shDay(anchorMs + i * DAY);
    return `${pad(s.m)}-${pad(s.d)} 周${WEEK[s.wd]}${i === 0 ? '（今天）' : ''}`;
  }).join('，');
  const now = shDay(anchorMs);
  return [
    '你是课程群通知的信息抽取助手。从通知里找出需要用户本人去完成的事（交作业、交报告、填问卷、报名、预约等），逐项抽取字段。上课、讲座、考试、答疑本身不算要完成的事。',
    `现在是上海时间 ${shanghaiTime(new Date(anchorMs).toISOString()).slice(0, 16)}（周${WEEK[now.wd]}）。日期对照：${days}。`,
    `用户的课程：${courses.map((c) => `${c.name}（${courseAliases(c).filter((a) => a !== c.name).join('、')}）`).join('；') || '（无）'}`,
    externalData('notice', notice || '（见图片）'),
    EXTERNAL_RULE,
    '字段：',
    'course：课程全名，只能从用户的课程里选；通知里写的是简称（如「数分」「大物」）也换成全名。通知没提到课程就填 null，不要猜。',
    'task：交的是什么，用作业名或编号（如「数分作业 6」「Lab 6」「习题 9」「体测预约」），不超过 20 字；怎么交写在 submit 里，不写进 task。',
    'due_text：通知里这件事截止时间的原话，逐字摘录（如「本周五晚 22:00 前」「12月15日」）。答疑、上课、考试的时间不是截止时间；通知里同时有答疑时间和作业截止时间时，只是不摘答疑时间，作业照常抽。没有截止时间就填 null。',
    'due：把 due_text 按日期对照换成 YYYY-MM-DD HH:MM。只有日期没有钟点按 23:59；「晚 12 点」「24:00」按当天 23:59。',
    'submit：提交方式，如「eLearning」「发到助教邮箱 xxx」「纸质版交到讲台」「腾讯问卷」「群接龙」。通知没写就填 null，不要按常识补。',
    '一条通知里有几件要做的事就输出几项，每项只填这件事自己的字段。拿不准的字段填 null，程序会标成「待确认」请用户补充。',
    '示例（不是要处理的通知）：「【某课】Lab 2 下周一 18:00 前在 eLearning 提交；周三晚上有答疑。」→ {"tasks":[{"course":null,"task":"Lab 2","due_text":"下周一 18:00 前","due":"（按日期对照换算）","submit":"eLearning"}]}。「某课」不在用户的课程里，所以 course 是 null；答疑不是要做的事。',
    '只输出 JSON：{"tasks":[{"course":"…","task":"…","due_text":"…","due":"…","submit":"…"}]}。通知里没有需要完成的事就输出 {"tasks":[]}。',
  ].join('\n');
}

/** 「1. … 2. …」编号列出的几件事：拆开分别抽，编号前的标题（如「【近代史】」）带给每一件 */
function splitNumbered(text: string): { header: string; parts: string[] } {
  if (!/(?:^|[\s；;。：:】])1\s*[.、)）]/u.test(text) || !/[\s；;。]2\s*[.、)）]/u.test(text)) return { header: '', parts: [text] };
  const [header, ...parts] = text.split(/(?:^|[\s；;。：:】])\d\s*[.、)）](?!\d)/u);
  const head = text.slice(0, header.length + (/^[\s；;。：:】]/u.test(text.slice(header.length)) ? 1 : 0));
  return { header: head.trim(), parts: parts.map((p) => p.trim()).filter(Boolean) };
}

const nullable = z.string().nullish().transform((v) => (v && !/^(?:null|无|未提及|未知|待确认|none|n\/a)$/iu.test(v.trim()) ? v : null));
const modelOutput = z.object({
  tasks: z.array(z.object({ course: nullable, task: nullable, due_text: nullable, due: nullable, submit: nullable })).max(8),
});

export async function extractCapture(
  input: { text: string; images?: { dataUrl: string }[]; sentAt?: string },
  opts: { llm: LlmClient | null; ctx: CaptureContext; now?: Date; signal?: AbortSignal },
): Promise<CaptureResult> {
  const sent = input.sentAt ? Date.parse(input.sentAt) : NaN;
  const anchorMs = Number.isFinite(sent) ? sent : (opts.now ?? new Date()).getTime();
  const text = normalize(input.text.trim().slice(0, 4000));
  let error: string | undefined;
  if (opts.llm) {
    const llm = opts.llm;
    const ask = async (part: string): Promise<CaptureTask[] | undefined> => {
      const messages = [{ role: 'user' as const, content: capturePrompt(part, anchorMs, opts.ctx.courses), images: input.images }];
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await llm.chat(messages, { json: true, temperature: 0, maxTokens: 1200, signal: opts.signal });
          const parsed = modelOutput.safeParse(parseJsonLoose<unknown>(r.content));
          if (!parsed.success) { error = 'invalid_response'; continue; }
          return parsed.data.tasks.filter((t) => t.task || t.due_text || t.due).map((t) => groundCapture(t, part, anchorMs, opts.ctx));
        } catch (e) {
          if (opts.signal?.aborted) throw e;
          error = 'request_failed';
        }
      }
      return undefined;
    };
    // 小模型容易把编号列出的几件事并成一件：拆开分别问
    const { header, parts } = splitNumbered(text);
    const results = await Promise.all(parts.map((p) => ask(parts.length > 1 ? `${header}\n${p}` : p)));
    if (results.every((r) => r !== undefined)) {
      let tasks = results.flat() as CaptureTask[];
      let filled = 0;
      if (text) {
        const rules = ruleCapture(text, anchorMs, opts.ctx);
        // 模型说没有要做的事，但原文写了明确的截止说法（「…前交」「截止」）：按规则补上
        if (!tasks.length && rules.some((t) => t.dueAt)) { tasks = rules; filled = rules.length; }
        // 只有一件事、模型漏了提交方式而原文写得很明确（eLearning、邮箱、纸质…）时补上
        if (tasks.length === 1 && !tasks[0]!.submitMethod && rules.length === 1 && rules[0]!.submitMethod) {
          tasks = [{ ...tasks[0]!, submitMethod: rules[0]!.submitMethod, pending: tasks[0]!.pending.filter((f) => f !== 'submitMethod') }];
          filled++;
        }
      }
      return { tasks, source: 'model', model: llm.label, ...(filled ? { filled } : {}) };
    }
  }
  return { tasks: text ? ruleCapture(text, anchorMs, opts.ctx) : [], source: 'rules', error };
}

/** 「帮我记一下：……」「收集：……」：取出通知正文；不是快速收集的说法返回 undefined */
export function captureRequest(text: string): string | undefined {
  const m = /^(?:请|麻烦)?(?:帮我)?(?:记一下|记下来|记下|记个|收集一下|快速收集|收集|加到(?:计划|待办)里?)(?:这个|这条|一下)?(?:通知|群通知)?\s*[:：，,]?\s*([\s\S]{8,})$/u.exec(text.trim());
  return m?.[1]?.trim();
}

// ---------------- 写入 ----------------

export function captureTitle(t: Pick<CaptureTask, 'task' | 'submitMethod'>): string {
  return `${t.task ?? '待确认的任务'}${t.submitMethod ? `（${t.submitMethod}）` : ''}`.slice(0, 80);
}

/** 用户确认后写进计划：有课程的放进课程目标；对上了已同步作业的，作业交了以后自动完成 */
export function saveCapture(repo: Repo, t: CaptureTask) {
  if (!t.task) throw new Error('任务内容还没确认，不能写入计划。');
  const goalId = t.courseId ? repo.courseGoal(t.courseId)?.id : undefined;
  const verify: VerifyCondition | undefined = t.assignmentId ? { type: 'assignment_submitted', itemId: t.assignmentId } : undefined;
  const task = repo.addTask({ goalId, title: captureTitle(t), dueAt: t.dueAt ? new Date(t.dueAt).toISOString() : undefined, source: 'assistant', verify });
  return { ...task, goalTitle: goalId ? repo.getGoal(goalId)?.title : undefined };
}

/** 给模型和界面看的样子：时间换成上海时间，待确认的字段写明 */
export function captureView(t: CaptureTask) {
  return {
    course: t.course ?? '待确认', task: t.task ?? '待确认',
    due: t.dueAt ? `${shanghaiTime(t.dueAt).slice(0, 16)}${t.dueFrom === 'eLearning' ? '（通知没写，按 eLearning 上的截止时间）' : ''}` : '待确认',
    submit: t.submitMethod ?? '待确认',
    pending: t.pending.map((f) => CAPTURE_FIELD_LABEL[f]),
  };
}
