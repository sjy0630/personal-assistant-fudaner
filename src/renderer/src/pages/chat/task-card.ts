import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import type { CardRef, ChatMessage, DeliverableCard, Task, Ticket } from '../../../../shared/types';
import type { FudanerApi } from '../../../../shared/ipc';

export type TaskCardPage = 'chat' | 'feed' | 'goals' | 'library' | 'search' | 'settings';

export interface ParsedSourceChip {
  raw: string;
  platform: string;
  platformKind: 'elearning' | 'mail' | 'schedule' | 'other';
  title: string;
}

/** 解析「eLearning：Lab 5：链表与栈」这类依据文本，拆成平台徽标与来源名称。 */
export function parseDeliverableSource(raw: string): ParsedSourceChip {
  const text = raw.trim();
  const match = /^([^：:]{2,12})[：:]\s*(.+)$/u.exec(text);
  const platform = match?.[1]?.trim() ?? '本地依据';
  const title = match?.[2]?.trim() ?? text;
  const lower = platform.toLowerCase();
  const platformKind: ParsedSourceChip['platformKind'] = lower.includes('elearning')
    ? 'elearning'
    : platform.includes('邮箱') || lower.includes('mail')
      ? 'mail'
      : platform.includes('课表') || platform.includes('日程')
        ? 'schedule'
        : 'other';
  return { raw: text, platform, platformKind, title };
}

/** 从步骤依据里推断关联的平台徽标（如「助教邮件要求…」→「学生邮箱」）。 */
export function inferStepSourceBadge(reason?: string): { label: string; kind: ParsedSourceChip['platformKind'] } | null {
  if (!reason) return null;
  if (/邮件|助教|收件箱|发件人/u.test(reason)) return { label: '学生邮箱', kind: 'mail' };
  if (/elearning|作业要求|提交说明|源码|打包|上传/iu.test(reason)) return { label: 'eLearning', kind: 'elearning' };
  if (/课表|空闲|排课|时段/u.test(reason)) return { label: '课表', kind: 'schedule' };
  return null;
}

/** 提取消息中的全部任务卡，以及过滤掉已被任务卡完整承载的子任务、清单工单、目标与来源事项卡片。 */
export function extractMessageDeliverables(message: Pick<ChatMessage, 'toolCalls' | 'cards'>): {
  deliverables: { card: DeliverableCard; toolIndex: number; key: string }[];
  sourceRefs: CardRef[];
  extraCards: CardRef[];
} {
  const deliverables = message.toolCalls.flatMap((tool, toolIndex) =>
    tool.deliverable ? [{ card: tool.deliverable, toolIndex, key: tool.id ?? String(toolIndex) }] : [],
  );
  if (!deliverables.length) return { deliverables, sourceRefs: [], extraCards: message.cards };
  const stepTaskIds = new Set(
    deliverables.flatMap((d) => d.card.steps.map((s) => s.taskId).filter((id): id is string => Boolean(id))),
  );
  const ticketIds = new Set(
    deliverables.map((d) => d.card.checklist?.ticketId).filter((id): id is string => Boolean(id)),
  );
  const resourceIds = new Set(
    deliverables.map((d) => d.card.checklist?.resourceId).filter((id): id is string => Boolean(id)),
  );
  const goalIds = new Set(
    deliverables.map((d) => d.card.goalId).filter((id): id is string => Boolean(id)),
  );
  const itemIds = new Set(
    deliverables.map((d) => d.card.itemId).filter((id): id is string => Boolean(id)),
  );
  const sourceTitles = deliverables.flatMap((d) => (d.card.sources ?? []).map((s) => parseDeliverableSource(s).title));
  const sourceRefs = message.cards.filter((ref) => ref.type === 'item');
  const isCovered = (ref: CardRef): boolean => {
    if (ref.type === 'task' && stepTaskIds.has(ref.id)) return true;
    if (ref.type === 'ticket' && ticketIds.has(ref.id)) return true;
    if (ref.type === 'resource' && resourceIds.has(ref.id)) return true;
    if (ref.type === 'goal' && goalIds.has(ref.id)) return true;
    if (ref.type === 'item') {
      if (itemIds.has(ref.id)) return true;
      if (sourceTitles.some((title) => title === ref.title || title.includes(ref.title) || ref.title.includes(title))) return true;
      // 同门课/同主题查询带出的辅助邮件引用不重复堆在任务卡下方
      return !ref.undoToken;
    }
    return false;
  };
  return { deliverables, sourceRefs, extraCards: message.cards.filter((ref) => !isCovered(ref)) };
}

/** ISO 时间转为本地 datetime-local 输入框所需的 YYYY-MM-DDTHH:mm 格式。 */
export function toDatetimeLocalValue(iso?: string, fallbackNow = Date.now()): string {
  const ms = iso ? Date.parse(iso) : NaN;
  const date = new Date(Number.isFinite(ms) ? ms : fallbackNow + 3_600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatReminderFallback(iso?: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface ReminderPreset {
  label: string;
  atIso: string;
}

/** 根据作业截止时间与当前时间生成可用的快捷提醒预设。 */
export function buildReminderPresets(dueIso?: string, nowMs = Date.now()): ReminderPreset[] {
  const dueMs = dueIso ? Date.parse(dueIso) : NaN;
  const presets: ReminderPreset[] = [];
  if (Number.isFinite(dueMs)) {
    const candidates: [string, number][] = [
      ['截止前 6 小时', dueMs - 6 * 3_600_000],
      ['截止前 3 小时', dueMs - 3 * 3_600_000],
      ['截止前 2 小时', dueMs - 2 * 3_600_000],
      ['截止前 1 小时', dueMs - 3_600_000],
      ['截止前 30 分钟', dueMs - 30 * 60_000],
    ];
    for (const [label, ms] of candidates) {
      if (ms > nowMs + 2 * 60_000) {
        presets.push({ label, atIso: new Date(ms).toISOString() });
      }
    }
  }
  if (!presets.length) {
    for (const [label, offsetMin] of [['30 分钟后', 30], ['1 小时后', 60], ['2 小时后', 120]] as const) {
      const ms = Math.ceil((nowMs + offsetMin * 60_000) / 60_000) * 60_000;
      if (!Number.isFinite(dueMs) || ms <= dueMs) {
        presets.push({ label, atIso: new Date(ms).toISOString() });
      }
    }
  }
  return presets.slice(0, 4);
}

function getClientApi(): FudanerApi | undefined {
  const g = globalThis as { window?: { fudaner?: FudanerApi } };
  return g.window?.fudaner;
}

export interface TaskCardProps {
  messageId: string;
  toolIndex: number;
  card: DeliverableCard;
  sourceRefs?: CardRef[];
  open: (ref: CardRef) => void;
  goto?: (page: TaskCardPage) => void;
  busy?: boolean;
}

export function TaskCard({ messageId, toolIndex, card, sourceRefs = [], open, goto, busy = false }: TaskCardProps) {
  const [taskStatuses, setTaskStatuses] = useState<Record<string, Task['status']>>({});
  const [itemDueAt, setItemDueAt] = useState<string | undefined>(undefined);
  const [ticketState, setTicketState] = useState<Pick<Ticket, 'status' | 'resultResourceId'> | null>(null);
  const [cachedResourceId, setCachedResourceId] = useState<string | undefined>(card.checklist?.resourceId);
  const [reminderOverride, setReminderOverride] = useState<DeliverableCard['reminder'] | null | undefined>(undefined);
  const [editingReminder, setEditingReminder] = useState(false);
  const [draftTime, setDraftTime] = useState(() => toDatetimeLocalValue(card.reminder?.at));
  const [pendingAction, setPendingAction] = useState<'' | 'checklist' | 'goal' | 'reminder' | `step:${string}`>('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const actionLock = useRef(false);

  const effectiveReminder = reminderOverride === undefined ? card.reminder : (reminderOverride ?? undefined);
  const resolvedResourceId = cachedResourceId ?? card.checklist?.resourceId ?? ticketState?.resultResourceId;

  useEffect(() => {
    setReminderOverride(undefined);
  }, [card.reminder?.at, card.reminder?.id, card.reminder?.label]);

  useEffect(() => {
    if (card.checklist?.resourceId) setCachedResourceId(card.checklist.resourceId);
  }, [card.checklist?.resourceId]);

  const syncGoalsAndTickets = useCallback(async () => {
    const client = getClientApi();
    if (!client) return;
    try {
      const [{ tasks }, tickets] = await Promise.all([
        client.goals.list(),
        card.checklist?.ticketId ? client.tickets() : Promise.resolve([] as Ticket[]),
      ]);
      const nextStatuses: Record<string, Task['status']> = {};
      for (const step of card.steps) {
        if (!step.taskId) continue;
        const found = tasks.find((t) => t.id === step.taskId);
        if (found) nextStatuses[step.taskId] = found.status;
      }
      setTaskStatuses(nextStatuses);
      if (card.itemId) {
        const itemTask = tasks.find((t) => t.itemId === card.itemId && t.dueAt);
        if (itemTask?.dueAt) setItemDueAt(itemTask.dueAt);
      }
      if (card.checklist?.ticketId) {
        const tk = tickets.find((t) => t.id === card.checklist?.ticketId);
        if (tk) {
          setTicketState({ status: tk.status, resultResourceId: tk.resultResourceId });
          if (tk.resultResourceId) setCachedResourceId(tk.resultResourceId);
        }
      }
    } catch {
      // 辅助状态查询失败不影响卡片主展示与按钮点击
    }
  }, [card.checklist?.ticketId, card.itemId, card.steps]);

  useEffect(() => {
    const client = getClientApi();
    if (!client) return;
    void syncGoalsAndTickets();
    const offGoals = client.on('goals:changed', () => { void syncGoalsAndTickets(); });
    const offLib = client.on('library:changed', () => { void syncGoalsAndTickets(); });
    const offMsg = client.on('chat:message', () => { void syncGoalsAndTickets(); });
    return () => { offGoals(); offLib(); offMsg(); };
  }, [syncGoalsAndTickets]);

  useEffect(() => {
    if (!card.checklist?.ticketId || resolvedResourceId || ticketState?.status === 'failed' || ticketState?.status === 'dropped') return;
    const client = getClientApi();
    if (!client) return;
    const timer = setInterval(() => { void syncGoalsAndTickets(); }, 2500);
    return () => clearInterval(timer);
  }, [card.checklist?.ticketId, resolvedResourceId, syncGoalsAndTickets, ticketState?.status]);

  const runAction = async (kind: typeof pendingAction, fn: () => Promise<void>) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setPendingAction(kind);
    setFeedback(null);
    try {
      await fn();
    } catch (err) {
      const raw = err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': Error:\s*/, '') : '';
      setFeedback({ kind: 'error', text: raw || '操作暂时未能完成，请稍后重试。' });
    } finally {
      actionLock.current = false;
      setPendingAction('');
    }
  };

  const handleOpenChecklist = () => {
    if (busy || pendingAction) return;
    if (!card.checklist) {
      goto?.('library');
      return;
    }
    if (resolvedResourceId) {
      open({ type: 'resource', id: resolvedResourceId, title: card.checklist.title });
      return;
    }
    const client = getClientApi();
    if (!client) return;
    void runAction('checklist', async () => {
      const resId = await client.chat.openChecklist(messageId, card.checklist?.ticketId, resolvedResourceId);
      setCachedResourceId(resId);
      setTicketState({ status: 'done', resultResourceId: resId });
      open({ type: 'resource', id: resId, title: card.checklist!.title });
    });
  };

  const handleViewGoal = () => {
    if (pendingAction) return;
    if (card.goalId) {
      open({ type: 'goal', id: card.goalId, title: card.title });
      return;
    }
    const firstTask = card.steps.find((s) => s.taskId);
    if (firstTask?.taskId) {
      open({ type: 'task', id: firstTask.taskId, title: firstTask.title });
      return;
    }
    goto?.('goals');
  };

  const handleToggleEditor = () => {
    if (busy || pendingAction) return;
    setFeedback(null);
    if (!editingReminder) {
      const fallbackBase = itemDueAt ? Date.parse(itemDueAt) - 2 * 3_600_000 : Date.now() + 3_600_000;
      setDraftTime(toDatetimeLocalValue(effectiveReminder?.at, Math.max(Date.now() + 15 * 60_000, fallbackBase)));
    }
    setEditingReminder((prev) => !prev);
  };

  const handleSaveReminder = (nextIso: string | null) => {
    const client = getClientApi();
    if (!client || busy || pendingAction) return;
    void runAction('reminder', async () => {
      if (nextIso !== null) {
        const ms = Date.parse(nextIso);
        if (!Number.isFinite(ms)) throw new Error('请填写有效的提醒日期与时间。');
      }
      const updated = await client.chat.updateDeliverableReminder(messageId, toolIndex, nextIso);
      const nextRem = updated.toolCalls[toolIndex]?.deliverable?.reminder;
      setReminderOverride(nextRem ?? null);
      setEditingReminder(false);
      setFeedback({ kind: 'ok', text: nextIso === null ? '已关闭这条截止前提醒。' : `提醒已更新：${nextRem?.label ?? formatReminderFallback(nextIso)}` });
    });
  };

  const handleToggleStep = (taskId: string) => {
    const client = getClientApi();
    if (!client || busy || pendingAction) return;
    const cur = taskStatuses[taskId] ?? 'todo';
    if (cur === 'skipped') return;
    const next: Task['status'] = cur === 'done' ? 'todo' : 'done';
    void runAction(`step:${taskId}`, async () => {
      await client.goals.setTaskStatus(taskId, next);
      setTaskStatuses((prev) => ({ ...prev, [taskId]: next }));
    });
  };

  const knownTaskIds = card.steps.map((s) => s.taskId).filter((id): id is string => Boolean(id));
  const doneSteps = knownTaskIds.filter((id) => taskStatuses[id] === 'done').length;
  const allStepsDone = knownTaskIds.length > 0 && doneSteps === knownTaskIds.length;
  const parsedSources = (card.sources ?? []).map(parseDeliverableSource);

  let inferredDueIso = itemDueAt;
  if (!inferredDueIso && effectiveReminder?.at && effectiveReminder.label) {
    const m = /截止前\s*(\d+(?:\.\d+)?)\s*(小时|分钟)/u.exec(effectiveReminder.label);
    const remMs = Date.parse(effectiveReminder.at);
    if (m && Number.isFinite(remMs)) {
      const deltaMs = Number(m[1]) * (m[2] === '小时' ? 3_600_000 : 60_000);
      inferredDueIso = new Date(remMs + deltaMs).toISOString();
    }
  }
  const presets = editingReminder ? buildReminderPresets(inferredDueIso) : [];

  const checklistStatus = !card.checklist
    ? { text: '未启用', cls: 'is-muted' }
    : resolvedResourceId || ticketState?.status === 'done'
      ? { text: '已存入资源库', cls: 'is-ready' }
      : ticketState?.status === 'failed'
        ? { text: '生成未完成', cls: 'is-error' }
        : { text: '后台整理中', cls: 'is-working' };

  const progressText = allStepsDone
    ? '✓ 计划已完成'
    : Object.keys(taskStatuses).length > 0
      ? `进度 ${doneSteps}/${card.steps.length}`
      : `共 ${card.steps.length} 步计划`;

  return createElement(
    'section',
    { className: `task-card${allStepsDone ? ' task-card--completed' : ''}`, 'aria-label': `任务卡：${card.title}` },
    createElement(
      'header',
      { className: 'task-card-header' },
      createElement(
        'div',
        { className: 'task-card-heading' },
        createElement('span', { className: 'task-card-badge' }, '任务卡'),
        createElement('h3', { className: 'task-card-title' }, card.title),
      ),
      createElement('span', { className: `task-card-progress${allStepsDone ? ' is-done' : ''}` }, progressText),
    ),
    card.steps.length > 0
      ? createElement(
          'div',
          { className: 'task-card-section' },
          createElement('div', { className: 'task-card-section-label' }, '执行计划'),
          createElement(
            'ol',
            { className: 'task-card-steps' },
            card.steps.map((step, idx) => {
              const st = step.taskId ? taskStatuses[step.taskId] : undefined;
              const isDone = st === 'done';
              const stepBadge = inferStepSourceBadge(step.source);
              return createElement(
                'li',
                { key: step.taskId ?? `${step.title}-${idx}`, className: `task-step${isDone ? ' is-done' : ''}` },
                step.taskId
                  ? createElement('input', {
                      type: 'checkbox',
                      className: 'task-step-check',
                      checked: isDone,
                      disabled: busy || !!pendingAction || st === 'skipped',
                      'aria-label': `${isDone ? '标记未完成' : '标记完成'}：${step.title}`,
                      onChange: () => handleToggleStep(step.taskId!),
                    })
                  : createElement('span', { className: 'task-step-index', 'aria-hidden': 'true' }, idx + 1),
                createElement(
                  'div',
                  { className: 'task-step-main' },
                  createElement(
                    'div',
                    { className: 'task-step-row' },
                    step.time ? createElement('span', { className: 'task-step-time' }, step.time) : null,
                    createElement('span', { className: 'task-step-title' }, step.title),
                  ),
                  step.source
                    ? createElement(
                        'div',
                        { className: 'task-step-source' },
                        stepBadge
                          ? createElement('span', { className: 'task-platform-pill', 'data-platform': stepBadge.kind }, stepBadge.label)
                          : null,
                        createElement('span', null, step.source),
                      )
                    : null,
                ),
              );
            }),
          ),
        )
      : null,
    createElement(
      'div',
      { className: 'task-card-meta-grid' },
      createElement(
        'div',
        { className: 'task-meta-box' },
        createElement(
          'div',
          { className: 'task-meta-head' },
          createElement('span', { className: 'task-meta-label' }, '提交清单'),
          createElement('span', { className: `task-meta-pill ${checklistStatus.cls}` }, checklistStatus.text),
        ),
        createElement('div', { className: 'task-meta-value' }, card.checklist ? card.checklist.title : '本轮未生成提交清单'),
        createElement(
          'div',
          { className: 'task-meta-sub' },
          card.checklist?.source ? `综合依据：${card.checklist.source}` : '可在对话中随时补充整理',
        ),
      ),
      createElement(
        'div',
        { className: 'task-meta-box' },
        createElement(
          'div',
          { className: 'task-meta-head' },
          createElement('span', { className: 'task-meta-label' }, '提醒时间'),
          createElement(
            'span',
            { className: `task-meta-pill ${effectiveReminder ? 'is-ready' : 'is-muted'}` },
            effectiveReminder ? '自动核验' : '未开启',
          ),
        ),
        createElement(
          'div',
          { className: 'task-meta-value' },
          effectiveReminder ? (effectiveReminder.label || formatReminderFallback(effectiveReminder.at)) : '当前未设置截止前提醒',
        ),
        createElement(
          'div',
          { className: 'task-meta-sub' },
          effectiveReminder ? '交作业后自动取消，不重复打扰' : '点下方「改提醒」可随时添加提醒',
        ),
      ),
    ),
    parsedSources.length > 0
      ? createElement(
          'div',
          { className: 'task-card-section task-card-sources-wrap' },
          createElement('div', { className: 'task-card-section-label' }, '依据来源'),
          createElement(
            'ul',
            { className: 'task-card-sources', 'aria-label': '计划依据来源' },
            parsedSources.map((src) => {
              const matchedRef =
                (src.platformKind === 'elearning' && card.itemId
                  ? { type: 'item' as const, id: card.itemId, title: src.title }
                  : undefined) ??
                sourceRefs.find((r) => r.title === src.title || src.title.includes(r.title) || r.title.includes(src.title));
              return createElement(
                'li',
                { key: src.raw, className: 'task-source-item' },
                matchedRef
                  ? createElement(
                      'button',
                      {
                        type: 'button',
                        className: 'task-source-chip task-source-chip--button',
                        onClick: () => open(matchedRef),
                        title: `查看来源：${src.title}`,
                      },
                      createElement('span', { className: 'task-platform-pill', 'data-platform': src.platformKind }, src.platform),
                      createElement('span', { className: 'task-source-title' }, src.title),
                    )
                  : createElement(
                      'span',
                      { className: 'task-source-chip' },
                      createElement('span', { className: 'task-platform-pill', 'data-platform': src.platformKind }, src.platform),
                      createElement('span', { className: 'task-source-title' }, src.title),
                    ),
              );
            }),
          ),
        )
      : null,
    editingReminder
      ? createElement(
          'div',
          { className: 'task-reminder-editor', role: 'region', 'aria-label': '修改提醒时间' },
          createElement(
            'div',
            { className: 'task-reminder-presets' },
            createElement('span', { className: 'task-reminder-editor-label' }, '快捷调整：'),
            presets.map((preset) =>
              createElement(
                'button',
                {
                  key: preset.label,
                  type: 'button',
                  className: 'ghost task-preset-chip',
                  disabled: busy || !!pendingAction,
                  onClick: () => setDraftTime(toDatetimeLocalValue(preset.atIso)),
                },
                preset.label,
              ),
            ),
          ),
          createElement(
            'div',
            { className: 'task-reminder-controls' },
            createElement(
              'label',
              { className: 'task-reminder-input-label' },
              createElement('span', null, '指定时间'),
              createElement('input', {
                type: 'datetime-local',
                'aria-label': '提醒时间',
                value: draftTime,
                disabled: busy || !!pendingAction,
                onChange: (e: { target: { value: string } }) => setDraftTime(e.target.value),
              }),
            ),
            createElement(
              'div',
              { className: 'task-reminder-buttons' },
              createElement(
                'button',
                {
                  type: 'button',
                  className: 'primary',
                  disabled: busy || !!pendingAction || !draftTime,
                  onClick: () => handleSaveReminder(new Date(draftTime).toISOString()),
                },
                pendingAction === 'reminder' ? '保存中…' : '保存提醒',
              ),
              effectiveReminder
                ? createElement(
                    'button',
                    {
                      type: 'button',
                      disabled: busy || !!pendingAction,
                      onClick: () => handleSaveReminder(null),
                    },
                    '关闭提醒',
                  )
                : null,
              createElement(
                'button',
                {
                  type: 'button',
                  className: 'ghost',
                  disabled: !!pendingAction,
                  onClick: () => {
                    setEditingReminder(false);
                    setFeedback(null);
                  },
                },
                '取消',
              ),
            ),
          ),
        )
      : null,
    feedback
      ? createElement(
          'div',
          {
            className: feedback.kind === 'error' ? 'task-card-feedback is-error' : 'task-card-feedback is-ok',
            role: feedback.kind === 'error' ? 'alert' : 'status',
          },
          feedback.text,
        )
      : null,
    createElement(
      'footer',
      { className: 'task-card-actions' },
      createElement(
        'button',
        {
          type: 'button',
          className: 'primary',
          disabled: busy || !!pendingAction,
          onClick: handleOpenChecklist,
        },
        pendingAction === 'checklist' ? '正在打开清单…' : '打开清单',
      ),
      createElement(
        'button',
        {
          type: 'button',
          disabled: !!pendingAction,
          onClick: handleViewGoal,
        },
        '查看目标',
      ),
      createElement(
        'button',
        {
          type: 'button',
          'aria-expanded': editingReminder,
          disabled: busy || !!pendingAction,
          onClick: handleToggleEditor,
        },
        '改提醒',
      ),
    ),
  );
}
