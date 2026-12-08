import { createElement, useEffect, useState } from 'react';
import type { ToolCallView } from '../../../../shared/types';

export type StepState = 'running' | 'done' | 'failed';

/** 兼容主进程当前 ToolCallView 与后续 AI 分支可能补充的结构化展示字段。 */
export type StepToolCall = ToolCallView & {
  label?: string;
  source?: string;
  resultText?: string;
  humanSummary?: string;
  raw?: string;
};

export interface StepView {
  key: string;
  state: StepState;
  label: string;
  source: string;
  result: string;
  rawDetail: string;
  callCount: number;
}

export const TOOL_LABELS: Record<string, string> = {
  // eLearning 与课程总表
  list_deadlines: '查询作业截止时间',
  list_courses: '读取本学期课程',
  get_course: '汇总课程跨平台信息',
  list_assignments: '查询课程作业',
  get_assignment: '读取作业要求',
  list_announcements: '读取课程公告',
  list_files: '查看课程课件',
  download_file: '下载课程资料',
  // 学生邮箱
  search_mail: '查找相关邮件',
  get_mail: '读取邮件正文',
  list_action_required: '查询待处理邮件',
  // 日程与课表
  get_today: '查看今日课表与空闲时段',
  get_week_schedule: '查询本周课表与空闲时段',
  list_exams: '查询考试安排',
  // 记忆与画像
  get_profile: '读取个人设置',
  update_profile: '更新个人画像',
  recall: '查找相关记忆',
  recall_conversation: '回顾早先对话',
  remember: '保存长期记忆',
  forget: '移除记忆',
  // 目标与任务拆解
  list_goals: '查看目标与进度',
  create_goal: '创建目标',
  add_task: '写入计划任务',
  batch_add_tasks: '批量写入计划任务',
  create_plan: '把计划写入目标',
  plan_assignment: '生成作业执行计划',
  save_capture: '把通知里的待办记进计划',
  update_progress: '更新任务进度',
  mark_item_done: '更新事项完成状态',
  add_activity_to_plan: '将活动加入计划',
  // 跟进、定时提醒与后台工单
  schedule_followup: '安排截止前提醒',
  create_reminder: '设置定时提醒',
  list_reminders: '查看定时提醒',
  cancel_reminder: '取消定时提醒',
  start_background_task: '启动后台工单',
  push_feed_card: '推送动态卡片',
  // 资源库与全局搜索
  save_resource: '存入本地资源库',
  search_resources: '搜索资源库',
  read_resource: '读取资源内容',
  search_all: '搜索本地相关内容',
  // 校园通知、活动与生活服务
  list_notice_sources: '查看关注的通知来源',
  follow_notice_sources: '调整关注的通知来源',
  search_notices: '检索学校与院系通知',
  get_notice: '读取通知详情',
  list_activities: '查询校园活动',
  import_article: '导入活动文章',
  get_library_status: '查询图书馆在馆人数',
  search_literature: '检索馆藏文献',
  get_literature: '读取文献详情',
  get_campus_card_balance: '查询校园卡余额',
  get_dorm_electricity: '查询宿舍剩余电量',
  search_treehole: '检索复旦树洞',
  read_treehole: '读取树洞讨论',
  latest_treehole: '查看树洞最新讨论',
  search_course_reviews: '搜索旦克课程评价',
  get_course_reviews: '读取旦克课程评价',
  get_grades: '查询课程成绩',
  get_gpa: '查询绩点与排名',
  get_program_completion: '查询培养方案进度',
  get_selected_courses: '查询选课结果',
};

const LOCAL_SOURCES: Record<string, string> = {
  list_deadlines: 'eLearning',
  get_today: '课程与课表',
  get_week_schedule: '课程与课表',
  list_goals: '目标',
  create_goal: '目标',
  add_task: '目标',
  batch_add_tasks: '目标',
  create_plan: '目标',
  plan_assignment: '目标',
  save_capture: '目标',
  update_progress: '目标',
  add_activity_to_plan: '目标',
  start_background_task: '后台工单',
  save_resource: '资源库',
  search_resources: '资源库',
  read_resource: '资源库',
  schedule_followup: '提醒',
  create_reminder: '提醒',
  list_reminders: '提醒',
  cancel_reminder: '提醒',
  recall: '长期记忆',
  remember: '长期记忆',
  forget: '长期记忆',
  recall_conversation: '历史对话',
  get_profile: '个人设置',
  update_profile: '个人设置',
  push_feed_card: '动态',
  mark_item_done: '本地状态',
  list_notice_sources: '校园通知',
  follow_notice_sources: '校园通知',
  search_notices: '校园通知',
  get_notice: '校园通知',
  list_activities: '校园活动',
  import_article: '校园活动',
  list_exams: '教务系统',
  get_grades: '教务系统',
  get_gpa: '教务系统',
  get_program_completion: '教务系统',
  get_selected_courses: '教务系统',
  get_library_status: '图书馆',
  search_literature: '图书馆',
  get_literature: '图书馆',
  get_campus_card_balance: '校园生活',
  get_dorm_electricity: '校园生活',
  search_treehole: '树洞与旦克',
  read_treehole: '树洞与旦克',
  latest_treehole: '树洞与旦克',
  search_course_reviews: '树洞与旦克',
  get_course_reviews: '树洞与旦克',
  search_all: '本地搜索',
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function oneLine(text: string, max = 88): string {
  const cleaned = text
    .replace(/<external_data[^>]*>/gi, ' ')
    .replace(/<\/external_data>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > max ? `${cleaned.slice(0, max - 1).trimEnd()}…` : cleaned;
}

function firstClause(text: string, max = 36): string {
  const cleaned = oneLine(text, max * 2);
  if (!cleaned) return '';
  const sentence = cleaned.split(/[。！？\n]/)[0]?.trim() || cleaned;
  return oneLine(sentence, max);
}

/** 固定使用上海时区格式化时间，避免不同运行环境出现 UTC 小时偏差。 */
export function fmtStepTime(iso?: string): string {
  const text = str(iso);
  if (!text) return '';
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) return text;
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${pick('month')}月${pick('day')}日 ${pick('hour')}:${pick('minute')}`;
}

function shortSender(raw?: string): string {
  const s = str(raw);
  if (!s) return '';
  return s.replace(/\s*<[^>]*>/g, '').replace(/^"|"$/g, '').trim();
}

/** 从完整或被 120 字符截断的 JSON 片段中安全提取指定字符串字段（含末尾被截断的未闭合字符串）。 */
function partialField(raw: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const closed = raw.match(new RegExp(`"${escaped}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`));
  if (closed?.[1] !== undefined) {
    try { return JSON.parse(`"${closed[1]}"`).trim(); } catch { return closed[1].trim(); }
  }
  const truncated = raw.match(new RegExp(`"${escaped}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)$`));
  if (truncated?.[1]) {
    const tail = truncated[1].replace(/\\+$/, '').trim();
    return tail ? `${tail}…` : '';
  }
  return '';
}

function partialNumber(raw: string, key: string): number | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = raw.match(new RegExp(`"${escaped}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`));
  return m ? Number(m[1]) : undefined;
}

function parseJsonSafe(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

export function resolveToolSource(tool: StepToolCall): string {
  if (str(tool.source)) return str(tool.source);
  const server = str(tool.server);
  if (server === 'fudan-elearning') return 'eLearning';
  if (server === 'fudan-mail') return '学生邮箱';
  if (server === 'fudan-courses') return '课程总表';
  if (server === 'fudan-icourse') return 'iCourse';
  if (server.startsWith('ext-')) return `扩展服务 · ${server.slice(4)}`;
  if (LOCAL_SOURCES[tool.name]) return LOCAL_SOURCES[tool.name];
  return server && server !== 'fudaner-local' ? server : '本地工具';
}

export function resolveToolLabel(tool: StepToolCall): string {
  if (str(tool.label)) return str(tool.label);
  const args = asRecord(tool.args);
  if (tool.name === 'create_reminder') return args.kind === 'task' ? '设置定时任务' : '设置定时提醒';
  if (tool.name === 'mark_item_done') return args.done === false ? '取消完成标记' : '标记事项已完成';
  if (TOOL_LABELS[tool.name]) return TOOL_LABELS[tool.name];
  const name = str(tool.name);
  if (/^list_|^get_all/.test(name)) return `查询 ${name.replace(/^list_|^get_all_?/, '').replace(/_/g, ' ')}`;
  if (/^get_|^read_/.test(name)) return `读取 ${name.replace(/^get_|^read_/, '').replace(/_/g, ' ')}`;
  if (/^search_|^find_/.test(name)) return `检索 ${name.replace(/^search_|^find_/, '').replace(/_/g, ' ')}`;
  return name || '执行工具';
}

function formatRawDetail(tool: StepToolCall): string {
  const head = `${tool.server ? `${tool.server}/` : ''}${tool.name}`;
  const argsText = JSON.stringify(tool.args ?? {}, null, 2);
  const out = str(tool.raw) || str(tool.summary);
  return `${head}\n参数：\n${argsText}${out ? `\n结果：\n${out}` : tool.ok === undefined ? '\n结果：正在等待返回…' : ''}`;
}

function summarizeRunning(tool: StepToolCall, args: Record<string, unknown>): string {
  const query = str(args.query) || str(args.keyword);
  const course = str(args.course_code) || str(args.code);
  const title = str(args.title) || str(args.topic);
  switch (tool.name) {
    case 'list_assignments':
    case 'list_deadlines':
      return course ? `正在查询 ${course} 的作业与截止时间…` : '正在查询近期作业与截止时间…';
    case 'get_assignment':
      return '正在读取作业要求与提交说明…';
    case 'get_course':
      return course ? `正在汇总「${course}」的作业、公告与关联邮件…` : '正在汇总课程跨平台信息…';
    case 'search_mail':
      return query ? `正在搜索包含「${query}」的邮件…` : '正在检索学生邮箱…';
    case 'get_mail':
      return '正在读取邮件正文与补充说明…';
    case 'list_action_required':
      return '正在检查待回复与待处理的邮件…';
    case 'get_today':
      return '正在读取今日课程、空闲时段与近期截止事项…';
    case 'get_week_schedule':
      return '正在查询本周课表与每日空闲时段…';
    case 'create_goal':
      return title ? `正在创建目标「${title}」…` : '正在创建目标…';
    case 'add_task':
      return title ? `正在写入计划任务「${title}」…` : '正在写入计划任务…';
    case 'start_background_task':
      return title ? `正在启动后台工单「${title}」…` : '正在提交后台整理工单…';
    case 'save_resource':
      return title ? `正在将「${title}」存入资源库…` : '正在保存成果至资源库…';
    case 'schedule_followup':
    case 'create_reminder': {
      const at = fmtStepTime(str(args.at)) || str(args.time);
      return title ? `正在安排${at ? ` ${at}` : ''}提醒「${title}」…` : '正在安排截止前提醒…';
    }
    default:
      if (title) return `正在处理「${oneLine(title, 36)}」…`;
      if (query) return `正在检索「${oneLine(query, 36)}」…`;
      if (course) return `正在读取「${oneLine(course, 36)}」…`;
      return '正在执行…';
  }
}

function summarizeFailed(rawSummary: string): string {
  const trimmed = rawSummary.trim();
  if (!trimmed) return '未能完成该步操作，展开详情查看原因';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = parseJsonSafe(trimmed);
    if (parsed.ok) {
      const obj = asRecord(parsed.value);
      const err = str(obj.error) || str(obj.message) || str(obj.note);
      if (err) return oneLine(err);
    }
    const partialErr = partialField(trimmed, 'error') || partialField(trimmed, 'message');
    if (partialErr) return oneLine(partialErr);
    return '未能完成该步操作，展开详情查看原因';
  }
  return oneLine(trimmed.replace(/^Error:\s*/i, ''));
}

function summarizeDoneJson(tool: StepToolCall, rawJson: string, args: Record<string, unknown>): string {
  const parsed = parseJsonSafe(rawJson);
  const full = parsed.ok ? parsed.value : undefined;
  const fullObj = full !== undefined ? asRecord(full) : undefined;
  const fullArr = Array.isArray(full) ? full : undefined;

  if (fullObj) {
    const explicit = str(fullObj.humanSummary) || str(fullObj.resultText) || str(fullObj.stepSummary);
    if (explicit) return oneLine(explicit);
  }

  switch (tool.name) {
    case 'list_assignments':
    case 'list_deadlines': {
      if (fullArr) {
        if (!fullArr.length) return '当前范围内没有待交作业';
        const items = fullArr.map(asRecord);
        const target = items.find((i) => i.submitted === false || i.done === false) ?? items[0];
        const title = str(target.title) || str(target.name) || '作业';
        const course = str(target.course);
        const due = fmtStepTime(str(target.dueAt));
        return oneLine(`${title}${course ? `（${course}）` : ''}${due ? ` · ${due} 截止` : ''}${items.length > 1 ? ` 等 ${items.length} 项` : ''}`);
      }
      if (rawJson.trim() === '[]') return '当前范围内没有待交作业';
      const title = partialField(rawJson, 'title') || partialField(rawJson, 'name');
      const course = partialField(rawJson, 'course') || str(args.course_code);
      const due = fmtStepTime(partialField(rawJson, 'dueAt'));
      if (title) return oneLine(`${title}${course ? `（${course}）` : ''}${due ? ` · ${due} 截止` : ''}`);
      return course ? `已读取 ${course} 的作业与截止时间` : '已读取近期作业与截止时间';
    }

    case 'get_assignment': {
      if (full === null) return '未找到对应的作业记录';
      if (fullObj) {
        const title = str(fullObj.title) || str(fullObj.name);
        const due = fmtStepTime(str(fullObj.dueAt));
        const related = Array.isArray(fullObj.related) ? fullObj.related : [];
        const body = firstClause(str(fullObj.body) || str(fullObj.description), 32);
        const parts = [
          title,
          due ? `${due} 截止` : '',
          related.length ? `已关联 ${related.length} 条补充邮件` : body,
        ].filter(Boolean);
        if (parts.length) return oneLine(parts.join(' · '));
      }
      const title = partialField(rawJson, 'title') || partialField(rawJson, 'name');
      const due = fmtStepTime(partialField(rawJson, 'dueAt'));
      const sourceId = partialField(rawJson, 'sourceId');
      if (title) return oneLine(`${title}${due ? ` · ${due} 截止` : ''}`);
      return `已读取作业要求与提交说明${sourceId ? `（#${sourceId}）` : ''}`;
    }

    case 'list_courses': {
      if (fullArr) {
        if (!fullArr.length) return '暂未读取到课程记录';
        const names = fullArr.slice(0, 3).map((c) => str(asRecord(c).name)).filter(Boolean);
        return oneLine(`共 ${fullArr.length} 门课程${names.length ? `：${names.join('、')}${fullArr.length > 3 ? '等' : ''}` : ''}`);
      }
      const first = partialField(rawJson, 'name');
      return first ? `已读取本学期课程（含 ${first} 等）` : '已读取本学期课程列表';
    }

    case 'get_course': {
      if (full === null) return '未找到匹配的课程';
      if (fullObj) {
        const course = asRecord(fullObj.course);
        const name = str(course.name) || str(args.code) || '该课程';
        const aCount = Array.isArray(fullObj.assignments) ? fullObj.assignments.length : 0;
        const mCount = Array.isArray(fullObj.mails) ? fullObj.mails.length : 0;
        const nCount = Array.isArray(fullObj.announcements) ? fullObj.announcements.length : 0;
        return oneLine(`${name}：${aCount} 项作业、${mCount} 封关联邮件、${nCount} 条公告`);
      }
      const name = partialField(rawJson, 'name') || str(args.code) || '该课程';
      return oneLine(`已汇总「${name}」的作业、公告与关联邮件`);
    }

    case 'list_announcements': {
      if (fullArr) {
        if (!fullArr.length) return '暂无课程公告';
        const first = str(asRecord(fullArr[0]).title);
        return oneLine(`${first || '课程公告'}${fullArr.length > 1 ? ` 等 ${fullArr.length} 条` : ''}`);
      }
      const title = partialField(rawJson, 'title');
      return title ? oneLine(`公告：${title}`) : '已读取课程公告';
    }

    case 'list_files': {
      if (fullArr) {
        if (!fullArr.length) return '暂无可下载的课程文件';
        const first = str(asRecord(fullArr[0]).name);
        return oneLine(`找到 ${fullArr.length} 份资料${first ? `（${first}${fullArr.length > 1 ? ' 等' : ''}）` : ''}`);
      }
      const name = partialField(rawJson, 'name');
      return name ? oneLine(`找到课件：${name}`) : '已查看课程课件列表';
    }

    case 'download_file': {
      const name = str(fullObj?.name) || partialField(rawJson, 'name') || '课程资料';
      return oneLine(`已下载「${name}」并导入资源库`);
    }

    case 'search_mail':
    case 'list_action_required': {
      if (fullArr) {
        if (!fullArr.length) return tool.name === 'list_action_required' ? '当前没有需要回复或处理的邮件' : '没有找到匹配的邮件';
        const first = asRecord(fullArr[0]);
        const sender = shortSender(str(first.from));
        const subject = str(first.subject) || str(first.title) || '相关邮件';
        return oneLine(`${sender ? `${sender}：` : ''}${subject}${fullArr.length > 1 ? ` 等 ${fullArr.length} 封` : ''}`);
      }
      if (rawJson.trim() === '[]') return tool.name === 'list_action_required' ? '当前没有需要回复或处理的邮件' : '没有找到匹配的邮件';
      const sender = shortSender(partialField(rawJson, 'from'));
      const subject = partialField(rawJson, 'subject') || partialField(rawJson, 'title');
      if (sender || subject) return oneLine(`${sender ? `${sender}：` : ''}${subject || '相关邮件'}`);
      const q = str(args.query);
      return q ? `已完成「${q}」相关邮件检索` : '已检索学生邮箱';
    }

    case 'get_mail': {
      if (full === null) return '未找到对应的邮件内容';
      if (fullObj) {
        const sender = shortSender(str(fullObj.from));
        const subject = str(fullObj.subject) || str(fullObj.title);
        const note = firstClause(str(fullObj.summary) || str(fullObj.body), 34);
        const head = [sender, subject ? `《${subject}》` : ''].filter(Boolean).join('');
        return oneLine([head, note].filter(Boolean).join('：') || '已读取邮件正文');
      }
      const sender = shortSender(partialField(rawJson, 'from'));
      const subject = partialField(rawJson, 'subject') || partialField(rawJson, 'title');
      if (sender || subject) return oneLine(`${sender ? `${sender}：` : ''}${subject || '已读取邮件正文'}`);
      return '已读取邮件正文与补充要求';
    }

    case 'get_today': {
      if (fullObj) {
        const courses = Array.isArray(fullObj.courses) ? fullObj.courses.map(asRecord) : [];
        const freeSlots = Array.isArray(fullObj.freeSlots) ? fullObj.freeSlots.map(asRecord) : [];
        const freeText = freeSlots.slice(0, 2).map((s) => `${str(s.start)}–${str(s.end)}`).filter((s) => s !== '–').join('、');
        const courseText = courses.length ? `今日 ${courses.length} 节课` : '今日无排课';
        return oneLine(`${courseText}${freeText ? ` · 空闲时段 ${freeText}` : ' · 已核对日程安排'}`);
      }
      const week = partialNumber(rawJson, 'weekNo');
      const courseName = partialField(rawJson, 'name');
      return oneLine(`已读取${week !== undefined ? `第 ${week} 周` : ''}今日课表与空闲时段${courseName ? `（含 ${courseName} 等）` : ''}`);
    }

    case 'get_week_schedule': {
      if (fullObj && Array.isArray(fullObj.days)) {
        const days = fullObj.days.map(asRecord);
        const totalCourses = days.reduce((sum, d) => sum + (Array.isArray(d.courses) ? d.courses.length : 0), 0);
        return oneLine(`已读取本周 7 天课表与空闲时段（共 ${totalCourses} 节排课）`);
      }
      return '已读取本周课表与每日空闲时段';
    }

    case 'list_goals': {
      if (fullArr) {
        if (!fullArr.length) return '当前暂无目标记录';
        const first = asRecord(fullArr[0]);
        const title = str(first.title);
        const progress = str(first.progress);
        return oneLine(`共 ${fullArr.length} 个目标${title ? `（${title}${progress ? ` ${progress}` : ''}${fullArr.length > 1 ? ' 等' : ''}）` : ''}`);
      }
      const title = partialField(rawJson, 'title');
      return title ? oneLine(`已读取目标「${title}」及任务进度`) : '已读取目标与任务进度';
    }

    case 'create_goal': {
      const title = str(fullObj?.title) || partialField(rawJson, 'title') || str(args.title) || '新目标';
      const due = fmtStepTime(str(fullObj?.dueAt) || partialField(rawJson, 'dueAt') || str(args.due_at));
      return oneLine(`已创建目标「${title}」${due ? ` · 截止 ${due}` : ''}`);
    }

    case 'add_task': {
      const title = str(fullObj?.title) || partialField(rawJson, 'title') || str(args.title) || '新任务';
      const goalTitle = str(fullObj?.goalTitle) || partialField(rawJson, 'goalTitle');
      const due = fmtStepTime(str(fullObj?.dueAt) || partialField(rawJson, 'dueAt') || str(args.due_at));
      return oneLine(`已写入计划「${title}」${goalTitle ? `（${goalTitle}）` : ''}${due ? ` · ${due}` : ''}`);
    }

    case 'create_plan':
    case 'plan_assignment':
    case 'batch_add_tasks': {
      const tasks = fullObj && Array.isArray(fullObj.tasks) ? fullObj.tasks : Array.isArray(args.tasks) ? args.tasks : undefined;
      const title = str(fullObj?.title) || str(args.title);
      if (tasks?.length) {
        const names = tasks.slice(0, 3).map((t) => typeof t === 'string' ? t : str(asRecord(t).title)).filter(Boolean);
        return oneLine(`已拆成 ${tasks.length} 步写入目标${names.length ? `：${names.join('、')}` : ''}`);
      }
      return oneLine(title ? `已将「${title}」写入目标计划` : '已将分步计划写入目标');
    }

    case 'update_progress': {
      const status = str(args.status);
      const label = status === 'done' ? '已完成' : status === 'skipped' ? '已跳过' : '待办';
      return `已将任务进度更新为「${label}」`;
    }

    case 'mark_item_done': {
      const title = str(fullObj?.title) || partialField(rawJson, 'title');
      const undone = args.done === false || fullObj?.done === false;
      return oneLine(undone ? `已恢复「${title || '该事项'}」为待处理` : `已在本地标记「${title || '该事项'}」完成`);
    }

    case 'start_background_task': {
      const title = str(args.title) || str(fullObj?.title) || partialField(rawJson, 'title') || '材料整理';
      return oneLine(`后台工单「${title}」已启动，完成后自动存入资源库`);
    }

    case 'save_resource': {
      const title = str(fullObj?.title) || partialField(rawJson, 'title') || str(args.title) || '整理成果';
      return oneLine(`已将「${title}」存入资源库`);
    }

    case 'search_resources': {
      if (fullArr) {
        if (!fullArr.length) return '资源库中暂无匹配内容';
        const first = str(asRecord(fullArr[0]).title);
        return oneLine(`找到 ${fullArr.length} 份资源${first ? `：${first}${fullArr.length > 1 ? ' 等' : ''}` : ''}`);
      }
      if (rawJson.trim() === '[]') return '资源库中暂无匹配内容';
      const title = partialField(rawJson, 'title');
      return title ? oneLine(`找到资源：${title}`) : '已检索本地资源库';
    }

    case 'read_resource': {
      if (full === null) return '未找到对应资源文件';
      const title = str(fullObj?.title) || partialField(rawJson, 'title') || '资源文件';
      return oneLine(`已读取「${title}」内容`);
    }

    case 'schedule_followup': {
      const topic = str(fullObj?.topic) || partialField(rawJson, 'topic') || str(args.topic) || '任务进展';
      const due = fmtStepTime(str(fullObj?.dueAt) || partialField(rawJson, 'dueAt') || str(args.at));
      const autoCancel = Boolean(args.assignment_item_id || fullObj?.verify);
      return oneLine(`${due ? `${due} ` : ''}提醒「${topic}」${autoCancel ? '（交作业后自动取消）' : ''}`);
    }

    case 'create_reminder': {
      const title = str(fullObj?.title) || partialField(rawJson, 'title') || str(args.title) || '定时提醒';
      const schedule = str(fullObj?.schedule) || partialField(rawJson, 'schedule') || fmtStepTime(str(args.at) || str(fullObj?.next_at)) || str(args.time);
      return oneLine(`已设好提醒「${title}」${schedule ? ` · ${schedule}` : ''}`);
    }

    case 'list_reminders': {
      if (fullArr) return fullArr.length ? `当前共有 ${fullArr.length} 条定时提醒` : '当前没有设置定时提醒';
      if (rawJson.trim() === '[]') return '当前没有设置定时提醒';
      return '已读取定时提醒列表';
    }

    case 'cancel_reminder': {
      const removed = str(fullObj?.removed) || partialField(rawJson, 'removed');
      return oneLine(`已取消提醒${removed ? `「${removed}」` : ''}`);
    }

    case 'recall': {
      if (fullArr) return fullArr.length ? oneLine(`匹配到 ${fullArr.length} 条记忆：${str(asRecord(fullArr[0]).content)}`) : '暂无相关长期记忆';
      if (rawJson.trim() === '[]') return '暂无相关长期记忆';
      const content = partialField(rawJson, 'content');
      return content ? oneLine(`匹配记忆：${content}`) : '已检索相关长期记忆';
    }

    case 'remember': {
      const content = str(fullObj?.content) || partialField(rawJson, 'content') || str(args.content);
      return oneLine(content ? `已记住：${content}` : '已保存长期记忆');
    }

    case 'forget':
      return '已移除该条记忆';

    case 'recall_conversation': {
      if (fullObj) {
        const note = str(fullObj.note);
        if (note) return oneLine(note);
        const ep = Array.isArray(fullObj.episodes) ? fullObj.episodes.length : 0;
        const msg = Array.isArray(fullObj.messages) ? fullObj.messages.length : 0;
        return `找回 ${ep + msg} 段相关历史对话`;
      }
      return '已检索早先对话记录';
    }

    case 'get_profile': {
      const nick = str(fullObj?.nickname) || partialField(rawJson, 'nickname');
      const school = str(fullObj?.school) || partialField(rawJson, 'school');
      return oneLine([nick, school].filter(Boolean).join(' · ') || '已读取个人设置');
    }

    case 'update_profile':
      return oneLine(str(fullObj?.notices) || '已更新个人画像设置');

    case 'push_feed_card': {
      const title = str(fullObj?.title) || partialField(rawJson, 'title') || str(args.title);
      return oneLine(title ? `已向动态推送「${title}」` : '已推送至动态页');
    }

    case 'search_all': {
      if (fullArr) return fullArr.length ? `找到 ${fullArr.length} 条匹配的本地记录` : '未找到匹配的本地记录';
      if (rawJson.trim() === '[]') return '未找到匹配的本地记录';
      return '已完成本地全局检索';
    }

    case 'list_exams': {
      const count = typeof fullObj?.count === 'number' ? fullObj.count : partialNumber(rawJson, 'count');
      return count !== undefined ? (count > 0 ? `近期共有 ${count} 场考试安排` : '近期暂无排考记录') : '已查询考试安排';
    }

    case 'list_activities': {
      const count = typeof fullObj?.count === 'number' ? fullObj.count : partialNumber(rawJson, 'count');
      return count !== undefined ? (count > 0 ? `找到 ${count} 场近期校园活动` : '近期暂无匹配的校园活动') : '已查询近期校园活动';
    }

    case 'import_article': {
      const article = asRecord(fullObj?.article);
      const count = Array.isArray(fullObj?.activities) ? fullObj.activities.length : undefined;
      const title = str(article.title) || partialField(rawJson, 'title');
      return oneLine(title ? `已解析《${title}》${count !== undefined ? `（提取 ${count} 场活动）` : ''}` : '已读取活动文章');
    }

    case 'add_activity_to_plan': {
      const task = asRecord(fullObj?.task);
      const title = str(task.title) || partialField(rawJson, 'title');
      return oneLine(title ? `已将「${title}」加入计划` : '已将活动加入目标计划');
    }

    case 'search_notices': {
      const count = typeof fullObj?.count === 'number' ? fullObj.count : partialNumber(rawJson, 'count');
      return count !== undefined ? (count > 0 ? `检索到 ${count} 条学校与院系通知` : '未找到匹配的官网通知') : '已检索学校与院系通知';
    }

    case 'get_notice': {
      const title = str(fullObj?.title) || partialField(rawJson, 'title');
      return oneLine(title ? `已读取通知《${title}》` : '已读取通知正文');
    }

    case 'list_notice_sources':
      return '已读取当前关注的官网通知来源';

    case 'follow_notice_sources': {
      const added = Array.isArray(fullObj?.added) ? fullObj.added.map(String).filter(Boolean) : [];
      const removed = Array.isArray(fullObj?.removed) ? fullObj.removed.map(String).filter(Boolean) : [];
      if (added.length || removed.length) {
        return oneLine([added.length ? `新增关注：${added.join('、')}` : '', removed.length ? `取消关注：${removed.join('、')}` : ''].filter(Boolean).join('；'));
      }
      return '已更新关注的官网通知来源';
    }

    case 'get_campus_card_balance': {
      const balance = typeof fullObj?.balance === 'number' ? fullObj.balance : partialNumber(rawJson, 'balance');
      return balance !== undefined ? `校园卡当前余额 ${balance.toFixed(2)} 元` : '已查询校园卡余额';
    }

    case 'get_dorm_electricity': {
      const kwh = typeof fullObj?.remainingKwh === 'number' ? fullObj.remainingKwh : partialNumber(rawJson, 'remainingKwh');
      return kwh !== undefined ? `宿舍当前剩余电量 ${kwh} 度` : '已查询宿舍剩余电量';
    }

    case 'get_library_status': {
      if (fullArr && fullArr.length) {
        const first = asRecord(fullArr[0]);
        return oneLine(`已读取 ${fullArr.length} 个馆区实时人数${str(first.name) ? `（${str(first.name)}等）` : ''}`);
      }
      return '已读取各图书馆实时在馆人数';
    }

    case 'search_literature': {
      const total = typeof fullObj?.total === 'number' ? fullObj.total : partialNumber(rawJson, 'total');
      return total !== undefined ? `馆藏系统共检索到 ${total} 篇文献` : '已完成馆藏文献检索';
    }

    case 'get_literature': {
      const title = str(fullObj?.title) || partialField(rawJson, 'title');
      return oneLine(title ? `已读取文献《${title}》摘要` : '已读取文献详情');
    }

    case 'get_grades':
    case 'get_gpa': {
      const gpa = typeof fullObj?.gpa === 'number' ? fullObj.gpa : partialNumber(rawJson, 'gpa');
      return gpa !== undefined ? `当前绩点 ${gpa}` : '已读取教务成绩与绩点信息';
    }

    case 'get_program_completion':
      return '已读取培养方案各类别学分完成进度';

    case 'get_selected_courses': {
      const sem = str(fullObj?.semester) || partialField(rawJson, 'semester');
      const count = Array.isArray(fullObj?.courses) ? fullObj.courses.length : undefined;
      return oneLine(`已读取${sem ? ` ${sem}` : ''}选课结果${count !== undefined ? `（共 ${count} 门课）` : ''}`);
    }

    case 'search_treehole':
    case 'read_treehole':
    case 'latest_treehole':
    case 'search_course_reviews':
    case 'get_course_reviews': {
      if (fullArr) return `已读取 ${fullArr.length} 条相关讨论或评价`;
      return '已读取树洞与课程评价内容';
    }

    default: {
      if (fullArr) return fullArr.length ? `已返回 ${fullArr.length} 条记录` : '查询完成，暂无匹配记录';
      if (fullObj) {
        const hint = str(fullObj.summary) || str(fullObj.note) || str(fullObj.title) || str(fullObj.name) || str(fullObj.status);
        if (hint) return oneLine(hint);
      }
      const fallback = partialField(rawJson, 'summary') || partialField(rawJson, 'title') || partialField(rawJson, 'name') || partialField(rawJson, 'note');
      return fallback ? oneLine(fallback) : '已完成该步骤';
    }
  }
}

export function describeToolStep(tool: StepToolCall, index = 0): StepView {
  const state: StepState = tool.ok === undefined ? 'running' : tool.ok ? 'done' : 'failed';
  const label = resolveToolLabel(tool);
  const source = resolveToolSource(tool);
  const args = asRecord(tool.args);
  const rawDetail = formatRawDetail(tool);
  const explicit = str(tool.resultText) || str(tool.humanSummary);
  if (explicit) {
    return { key: tool.id ?? `${tool.name}-${index}`, state, label, source, result: oneLine(explicit), rawDetail, callCount: 1 };
  }

  const rawSummary = str(tool.summary);
  if (state === 'running') {
    return { key: tool.id ?? `${tool.name}-${index}`, state, label, source, result: summarizeRunning(tool, args), rawDetail, callCount: 1 };
  }
  if (state === 'failed') {
    return { key: tool.id ?? `${tool.name}-${index}`, state, label, source, result: summarizeFailed(rawSummary), rawDetail, callCount: 1 };
  }

  const stripped = rawSummary.replace(/^复用本轮查询结果：\s*/, '').trim();
  let result = '';
  if (!stripped) {
    result = summarizeDoneJson(tool, '{}', args);
  } else if (stripped.startsWith('{') || stripped.startsWith('[')) {
    result = summarizeDoneJson(tool, stripped, args);
  } else if (/^\d+\s*项$/.test(stripped) && tool.name === 'list_deadlines') {
    result = `找到 ${stripped}近期截止作业`;
  } else {
    result = oneLine(stripped);
  }

  return {
    key: tool.id ?? `${tool.name}-${index}`,
    state,
    label,
    source,
    result: result || '已完成',
    rawDetail,
    callCount: 1,
  };
}

/**
 * 将工具调用序列转换为步骤条视图。
 * 连续多次 add_task，或 create_goal 紧跟若干 add_task（如「把计划拆成 3 步写入目标」），自动聚合为一步展示，
 * 同时在「详情」中完整保留每次原始调用。
 */
export function buildToolSteps(tools: readonly StepToolCall[]): StepView[] {
  const steps: StepView[] = [];
  for (let i = 0; i < tools.length; i++) {
    const current = tools[i];
    const isGoalWithTasks = current.name === 'create_goal' && tools[i + 1]?.name === 'add_task';
    const isMultiTasks = current.name === 'add_task' && tools[i + 1]?.name === 'add_task';
    if (isGoalWithTasks || isMultiTasks) {
      const group: StepToolCall[] = [current];
      while (tools[i + 1]?.name === 'add_task') {
        i++;
        group.push(tools[i]);
      }
      const taskCalls = group.filter((t) => t.name === 'add_task');
      const goalCall = isGoalWithTasks ? current : undefined;
      const goalRaw = goalCall ? str(goalCall.summary).replace(/^复用本轮查询结果：\s*/, '') : '';
      const goalTitle = goalCall
        ? str(asRecord(goalCall.args).title) || (goalRaw.startsWith('{') ? partialField(goalRaw, 'title') : '')
        : '';
      const state: StepState = group.some((t) => t.ok === false)
        ? 'failed'
        : group.some((t) => t.ok === undefined)
          ? 'running'
          : 'done';
      const doneTasks = taskCalls.filter((t) => t.ok === true).length;
      const titles = taskCalls
        .map((t) => {
          const raw = str(t.summary).replace(/^复用本轮查询结果：\s*/, '');
          return str(asRecord(t.args).title) || (raw.startsWith('{') ? partialField(raw, 'title') : '');
        })
        .filter(Boolean);
      const joined = titles.length ? titles.join('、') : `${taskCalls.length} 项子任务`;
      const label = state === 'running'
        ? `拆解并写入计划任务（${doneTasks}/${taskCalls.length}）`
        : taskCalls.length >= 2
          ? `把计划拆成 ${taskCalls.length} 步写入目标`
          : '创建目标并添加起步任务';
      const prefix = goalTitle ? `目标「${goalTitle}」· ` : '';
      const result = state === 'failed'
        ? summarizeFailed(str(group.find((t) => t.ok === false)?.summary))
        : state === 'running'
          ? oneLine(`${prefix}正在写入：${joined}…`)
          : oneLine(`${prefix}已写入 ${taskCalls.length} 项：${joined}`);
      const rawDetail = group.map((t, idx) => `[${idx + 1}/${group.length}] ${formatRawDetail(t)}`).join('\n\n');
      steps.push({
        key: group[0].id ?? `goal_task_group_${i}`,
        state,
        label,
        source: '目标',
        result,
        rawDetail,
        callCount: group.length,
      });
      continue;
    }
    steps.push(describeToolStep(current, i));
  }
  return steps;
}

function StepNodeIcon({ state, index }: { state: StepState; index: number }) {
  if (state === 'done') return createElement('span', { className: 'step-node step-node--done', 'aria-label': '已完成' }, '✓');
  if (state === 'failed') return createElement('span', { className: 'step-node step-node--failed', 'aria-label': '未完成' }, '!');
  return createElement('span', { className: 'step-node step-node--running', 'aria-label': '正在执行' }, index + 1);
}

export function StepRow({ step, index }: { step: StepView; index: number }) {
  return createElement(
    'li',
    { className: `step-item step-item--${step.state}` },
    createElement(StepNodeIcon, { state: step.state, index }),
    createElement(
      'div',
      { className: 'step-body' },
      createElement(
        'div',
        { className: 'step-head' },
        createElement('span', { className: 'step-label' }, step.label),
        createElement('span', { className: 'step-source' }, step.source),
      ),
      createElement(
        'div',
        { className: 'step-meta-row' },
        createElement('span', { className: 'step-result', title: step.result }, step.result),
        createElement(
          'details',
          { className: 'step-raw' },
          createElement('summary', null, step.callCount > 1 ? `详情（${step.callCount}）` : '详情'),
          createElement('pre', null, step.rawDetail),
        ),
      ),
    ),
  );
}

/** 兼容单条渲染引用入口。 */
export function ToolLine({ tool }: { tool: StepToolCall }) {
  const step = describeToolStep(tool, 0);
  return createElement(
    'ol',
    { className: 'step-rail step-rail--single', 'aria-label': '执行步骤' },
    createElement(StepRow, { step, index: 0 }),
  );
}

export function ToolStepList({
  tools,
  streaming = false,
  defaultCollapsed = false,
}: {
  tools: readonly StepToolCall[];
  streaming?: boolean;
  defaultCollapsed?: boolean;
}) {
  const [expanded, setExpanded] = useState(() => streaming || !defaultCollapsed);
  useEffect(() => {
    if (streaming) setExpanded(true);
    else if (defaultCollapsed) setExpanded(false);
  }, [streaming, defaultCollapsed]);

  if (!tools.length) return null;
  const steps = buildToolSteps(tools);
  const doneCount = steps.filter((s) => s.state === 'done').length;
  const failedCount = steps.filter((s) => s.state === 'failed').length;
  const runningStep = steps.find((s) => s.state === 'running');
  const sources = Array.from(new Set(steps.map((s) => s.source)));
  const collapsible = !streaming && defaultCollapsed && !runningStep;
  const isOpen = streaming || runningStep ? true : expanded;

  const statusText = runningStep
    ? `正在执行：${runningStep.label}（${doneCount + 1}/${steps.length}）`
    : failedCount > 0
      ? `已执行 ${steps.length} 个步骤（${failedCount} 项未完成）`
      : streaming
        ? `已完成 ${steps.length} 个步骤，正在整理回答…`
        : `已完成 ${steps.length} 个步骤`;

  const dotClass = runningStep ? ' is-pulsing' : failedCount ? ' is-failed' : ' is-done';
  const cardClass = [
    'step-rail-card',
    runningStep ? 'step-rail-card--active' : '',
    collapsible && !isOpen ? 'step-rail-card--collapsed' : '',
  ].filter(Boolean).join(' ');

  return createElement(
    'section',
    { className: cardClass, 'aria-label': '智能体执行过程' },
    createElement(
      'div',
      { className: 'step-rail-header' },
      createElement(
        'span',
        { className: 'step-rail-status', role: streaming ? 'status' : undefined },
        createElement('span', { className: `step-rail-dot${dotClass}`, 'aria-hidden': 'true' }),
        statusText,
      ),
      createElement(
        'span',
        { className: 'step-rail-right' },
        sources.length > 0 ? createElement('span', { className: 'step-rail-sources' }, sources.join(' · ')) : null,
        collapsible
          ? createElement(
              'button',
              {
                type: 'button',
                className: 'ghost step-rail-toggle',
                'aria-expanded': isOpen,
                onClick: () => setExpanded((prev) => !prev),
              },
              isOpen ? '收起步骤' : '展开步骤',
            )
          : null,
      ),
    ),
    isOpen
      ? createElement(
          'ol',
          { className: 'step-rail' },
          steps.map((step, index) => createElement(StepRow, { key: step.key, step, index })),
        )
      : null,
  );
}
