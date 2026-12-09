import { isDeepStrictEqual } from 'node:util';
import { ipcMain, type BrowserWindow } from 'electron';
import type { FudanerApi } from '../shared/ipc';
import type { ChatMessage, ExternalMcpConfig, PlatformState, ReminderRepeat } from '../shared/types';
import type { AppContext } from './app-context';
import type { AuthManager } from './auth/auth-manager';
import type { DemoElearningClient, DemoMailClient } from './demo/demo';
import { demoLateMail, seedDemoProfile, seedDemoResources } from './demo/demo';
import type { CompanionServer } from './companion/server';
import { NOTICE_SOURCES } from './notices/sources';
import { EXTERNAL_PRESETS, sanitizeExternal } from './mcp/external';
import { nextOccurrence, validateRepeat } from './engine/reminders';
import { noticeFollowState } from './notices/sync';
import { localDate } from './engine/calendar';
import { parseFile, parseImageBytes, type ParsedFile } from './library/parse';
import { buildToday } from './today';
import { isLocalUrl, OpenAiCompatClient, OpenAiEmbedder } from './ai/llm';
import { inShanghai, shanghaiTime } from './ai/query-context';
import { resolveChatReference, safeExternalUrl } from './chat/references';
import { DocumentPreview } from './library/document-preview';
import { sanitizePalette } from '../shared/palette';

/**
 * 把 FudanerApi（src/shared/ipc.ts）逐个映射到主进程实现。
 * 通道名格式：<分组>.<方法>，如 chat.send。
 */
export function registerIpc(ctx: AppContext, opts: {
  auth: AuthManager; window: () => BrowserWindow | null;
  treehole?: { login(email: string, password: string): Promise<void>; logout(): void; loggedIn(): boolean };
  downloadsDir?: () => string;
  revealFile?: (path: string) => void;
  demo: { elearning: DemoElearningClient; mail: DemoMailClient };
  companion?: CompanionServer;
  secrets: { setMailPassword(p: string): void; hasMailPassword(): boolean };
  restartScheduler(): void;
  openExternal?(url: string): Promise<unknown>;
  copyText?(text: string): void;
  onMessageUpdated?(message: ChatMessage): void;
  onChatCleared?(): void;
  onChanged?(what: 'goals' | 'library' | 'feed'): void;
}): void {
  const { repo } = ctx;
  let pendingUploads = 0;
  let clearingData = false;
  const handle = <T extends unknown[], R>(ch: string, fn: (...a: T) => R | Promise<R>) =>
    ipcMain.handle(ch, (_e, ...args) => {
      if (clearingData) throw new Error('正在清除本地内容，请稍候再试。');
      return fn(...(args as T));
    });

  type Api = FudanerApi;
  handle<Parameters<Api['chat']['page']>, ReturnType<Api['chat']['page']>>('chat.page', async (beforeId, limit) => repo.messagePage(beforeId, limit));
  handle<Parameters<Api['references']['open']>, ReturnType<Api['references']['open']>>('references.open', async (ref) => {
    const target = resolveChatReference(repo, ref);
    if (target.kind === 'external') {
      if (!opts.openExternal) throw new Error('暂时无法打开原文，请重试。');
      await opts.openExternal(target.url);
    }
    return target;
  });
  handle<Parameters<Api['chat']['undoResult']>, ReturnType<Api['chat']['undoResult']>>('chat.undoResult', async (messageId, type, id) => {
    if (ctx.agent.state()) throw new Error('请等待当前回复完成后再撤销。');
    const message = repo.undoMessageResult(messageId, type, id);
    opts.onMessageUpdated?.(message);
    opts.onChanged?.(type === 'resource' ? 'library' : 'goals');
    return message;
  });
  handle<Parameters<Api['chat']['history']>, ReturnType<Api['chat']['history']>>('chat.history', async (limit, aroundId) => aroundId ? repo.messagesAround(aroundId, limit ?? 100) : repo.recentMessages(limit ?? 100));
  handle<Parameters<Api['chat']['send']>, void>('chat.send', async (text, refs) => {
    await ctx.agent.handleUserMessage(text, refs);
    if (repo.listTickets('queued').length > 0) void ctx.executor?.runNext?.().catch(() => undefined);
  });
  handle('chat.state', async () => ctx.agent.state());
  handle<[string], void>('chat.cancel', async (id) => ctx.agent.cancel(id));
  handle<Parameters<Api['chat']['openChecklist']>, ReturnType<Api['chat']['openChecklist']>>('chat.openChecklist', async (messageId, ticketId, resourceId) => {
    const persistResourceId = (resId: string) => {
      const msg = messageId ? repo.getMessage(messageId) : undefined;
      if (!msg || msg.role !== 'assistant') return;
      let changed = false;
      const nextCalls = msg.toolCalls.map((call) => {
        if (!call.deliverable?.checklist) return call;
        const cl = call.deliverable.checklist;
        if ((ticketId && cl.ticketId === ticketId && cl.resourceId !== resId) || (!cl.resourceId && !cl.ticketId)) {
          changed = true;
          return { ...call, deliverable: { ...call.deliverable, checklist: { ...cl, resourceId: resId } } };
        }
        return call;
      });
      if (changed) {
        repo.updateMessageToolCalls(msg.id, nextCalls);
        const updated = repo.getMessage(msg.id);
        if (updated) opts.onMessageUpdated?.(updated);
      }
    };
    if (resourceId && repo.getResource(resourceId)) return resourceId;
    if (ticketId) {
      let ticket = repo.getTicket(ticketId);
      if (!ticket) throw new Error('对应的清单工单已不存在。');
      if (ticket.status === 'suggested') {
        repo.setTicketStatus(ticket.id, 'queued');
        ticket = repo.getTicket(ticketId);
      }
      if (ticket?.status === 'queued') {
        await ctx.executor?.runNext?.();
        ticket = repo.getTicket(ticketId);
      }
      for (let i = 0; i < 40 && ticket?.status === 'working'; i++) {
        await new Promise((r) => setTimeout(r, 150));
        ticket = repo.getTicket(ticketId);
      }
      if (ticket?.resultResourceId && repo.getResource(ticket.resultResourceId)) {
        persistResourceId(ticket.resultResourceId);
        return ticket.resultResourceId;
      }
      throw new Error(ticket?.status === 'failed' ? '清单整理未能完成，请检查模型设置后重试。' : '清单正在后台整理中，请稍候几秒再试。');
    }
    throw new Error('这条任务卡没有关联的清单资源。');
  });
  handle<Parameters<Api['chat']['updateDeliverableReminder']>, ReturnType<Api['chat']['updateDeliverableReminder']>>('chat.updateDeliverableReminder', async (messageId, toolIndex, atIso) => {
    if (ctx.agent.state?.()) throw new Error('请等待当前回复完成后再修改提醒。');
    const updated = repo.db.tx(() => {
      const message = repo.getMessage(messageId);
      if (!message || message.role !== 'assistant') throw new Error('未找到对应的任务卡消息。');
      const target = message.toolCalls[toolIndex];
      if (!target?.deliverable) throw new Error('这条消息没有可修改的任务卡提醒。');
      const card = structuredClone(target.deliverable);
      const prev = card.reminder;
      if (atIso === null) {
        if (prev?.id) {
          if (prev.kind === 'reminder') repo.setReminderEnabled(prev.id, false);
          else repo.setFollowupStatus(prev.id, 'cancelled');
        }
        if (card.itemId) {
          for (const f of repo.listFollowupsForItem(card.itemId)) {
            if (f.status === 'pending') repo.setFollowupStatus(f.id, 'cancelled');
          }
        }
        delete card.reminder;
      } else {
        const ms = Date.parse(atIso);
        if (!Number.isFinite(ms) || ms <= Date.now() + 30_000) throw new Error('请选择一个将来的提醒时间。');
        const item = card.itemId ? repo.getItem(card.itemId) : undefined;
        const dueMs = item?.dueAt ? Date.parse(item.dueAt) : NaN;
        if (Number.isFinite(dueMs) && ms > dueMs) throw new Error('提醒时间不能晚于作业截止时间。');
        const normalizedIso = inShanghai(new Date(ms).toISOString());
        const shClock = shanghaiTime(new Date(ms).toISOString()).slice(5, 16);
        let label = `提醒时间 ${shClock}`;
        if (Number.isFinite(dueMs)) {
          const diffMin = Math.round((dueMs - ms) / 60_000);
          label = diffMin >= 60 && diffMin % 60 === 0
            ? `截止前 ${diffMin / 60} 小时（${shClock}）`
            : diffMin >= 60
              ? `截止前 ${(diffMin / 60).toFixed(1).replace(/\.0$/, '')} 小时（${shClock}）`
              : `截止前 ${Math.max(1, diffMin)} 分钟（${shClock}）`;
        }
        const shortName = (item?.title ?? card.title).split(/[：:（(]/u)[0]!.trim() || card.title;
        if (prev?.kind === 'reminder' && prev.id && repo.getReminder(prev.id)) {
          repo.rescheduleOnceReminder(prev.id, new Date(ms).toISOString());
          card.reminder = { id: prev.id, kind: 'reminder', at: normalizedIso, label };
        } else if (prev?.id && repo.getFollowup(prev.id)) {
          repo.rescheduleFollowup(prev.id, normalizedIso);
          card.reminder = { id: prev.id, kind: 'followup', at: normalizedIso, label };
        } else {
          if (card.itemId) {
            for (const f of repo.listFollowupsForItem(card.itemId)) {
              if (f.status === 'pending') repo.setFollowupStatus(f.id, 'cancelled');
            }
          }
          const created = repo.addFollowup({
            topic: `${shortName} 交了吗`,
            dueAt: normalizedIso,
            itemId: card.itemId,
            verify: card.itemId ? { type: 'assignment_submitted', itemId: card.itemId } : undefined,
            fromMsgId: message.id,
          });
          card.reminder = { id: created.id, kind: 'followup', at: normalizedIso, label };
        }
      }
      message.toolCalls = message.toolCalls.map((call, idx) => idx === toolIndex ? { ...call, deliverable: card } : call);
      repo.updateMessageToolCalls(message.id, message.toolCalls);
      return repo.getMessage(message.id)!;
    });
    opts.onMessageUpdated?.(updated);
    return updated;
  });
  const activeActions = new Set<string>();
  const decideTicket = (ticketId: string, accept: boolean, feedId?: string) => {
    for (const message of repo.decideSuggestedTicket(ticketId, accept, feedId)) opts.onMessageUpdated?.(message);
    opts.onChanged?.('feed');
    if (accept) void ctx.executor.runNext().catch(() => undefined);
  };
  handle<Parameters<Api['chat']['quickAction']>, void>('chat.quickAction', async (messageId, action, payload) => {
    const message = repo.getMessage(messageId);
    const button = message?.actions.find((candidate) => candidate.action === action && isDeepStrictEqual(candidate.payload ?? {}, payload ?? {}));
    if (message?.role !== 'assistant' || !button) throw new Error('这条消息没有该快捷操作。');
    if (button.used || activeActions.has(messageId)) throw new Error('该操作已处理或正在执行。');
    activeActions.add(messageId);
    try {
      const data = button.payload;
      const markUsed = () => {
        message.actions = message.actions.map((entry) => entry === button ? { ...entry, used: true } : entry);
        repo.updateMessageActions(message.id, message.actions);
      };
      if ((action === 'accept_ticket' || action === 'decline_ticket') && typeof data?.ticketId === 'string') {
        decideTicket(data.ticketId, action === 'accept_ticket');
        return;
      }
      if (action === 'login') { await opts.auth.requestLogin(); await ctx.syncAll(); return; }
      // 打开下载的课件所在文件夹：只允许应用自己的下载文件夹
      if (action === 'reveal_file' && typeof data?.path === 'string') {
        if (!opts.revealFile || !opts.downloadsDir) throw new Error('当前环境不能打开文件夹。');
        const { resolve, sep } = await import('node:path');
        const root = resolve(opts.downloadsDir(), 'Fudaner') + sep;
        const target = resolve(data.path);
        if (!target.startsWith(root)) throw new Error('只能打开 Fudaner 下载的文件。');
        opts.revealFile(target);
        return;
      }
      if (action === 'say' && typeof data?.text === 'string') {
        await ctx.agent.handleUserMessage(data.text);
        markUsed();
      } else if (action === 'ack') {
        markUsed();
      } else if (action === 'snooze') {
        const itemId = typeof data?.itemId === 'string' ? data.itemId : undefined;
        const item = itemId ? repo.getItem(itemId) : undefined;
        repo.addFollowup({
          topic: item ? `${item.title} 交了吗` : '稍后提醒',
          dueAt: inShanghai(new Date(Date.now() + 30 * 60_000).toISOString()),
          itemId: item?.id,
          verify: item?.kind === 'assignment' ? { type: 'assignment_submitted', itemId: item.id } : undefined,
          fromMsgId: message.id,
        });
        markUsed();
      } else if (action === 'submitted') {
        const itemId = typeof data?.itemId === 'string' ? data.itemId : undefined;
        const item = itemId ? repo.getItem(itemId) : undefined;
        if (repo.getSettings().demoMode) {
          if (item) opts.demo.elearning.submit(item.sourceId);
          else {
            const next = repo.listItems({ kind: 'assignment', done: false, dueAfter: new Date().toISOString(), limit: 1 })[0];
            if (next) opts.demo.elearning.submit(next.sourceId);
          }
        }
        await ctx.syncAll(new Date(), { force: true });
        await ctx.engine.tick();
        message.actions = message.actions.map((entry) => ({ ...entry, used: true }));
        repo.updateMessageActions(message.id, message.actions);
        opts.onChanged?.('goals');
      } else {
        repo.db.tx(() => {
          if (action === 'forget_memory' && typeof data?.id === 'string') {
            const memory = repo.listMemories().find((entry) => entry.id === data.id);
            if (memory?.source === 'chat') repo.removeMemory(data.id);
          } else if (action === 'restore_memory' && typeof data?.id === 'string' && typeof data?.content === 'string') {
            if (repo.listMemories().some((entry) => entry.id === data.id)) repo.updateMemory(data.id, data.content.slice(0, 300));
          } else throw new Error('此快捷操作暂不可用。');
          markUsed();
        });
      }
      opts.onMessageUpdated?.(message);
    } finally { activeActions.delete(messageId); }
  });
  handle<Parameters<Api['copyText']>, void>('copyText', (text) => {
    if (typeof text !== 'string' || !opts.copyText) throw new Error('暂时无法复制回答。');
    opts.copyText(text);
  });
  handle('today', async () => buildToday(repo));

  handle<Parameters<Api['feed']['list']>, ReturnType<Api['feed']['list']>>('feed.list', async (filter) => {
    const cards = repo.listFeed(filter?.type);
    const target = filter?.includeId && !filter.type ? repo.getFeedCard(filter.includeId) : undefined;
    return target && target.status !== 'dismissed' && !cards.some((card) => card.id === target.id) ? [...cards, target] : cards;
  });
  handle<[string, string?], void>('feed.dismiss', async (id, reason) => {
    const card = repo.getFeedCard(id);
    repo.setFeedStatus(id, 'dismissed', reason);
    // 不感兴趣的活动以后不再推荐，也不再出现在活动列表里（重复导入同一篇文章也不会）
    for (const ref of card?.refs ?? []) {
      if (ref.type === 'item' && repo.getItem(ref.id)?.kind === 'activity') repo.markItemDone(ref.id, true);
    }
    if (reason) repo.addMemory({ type: 'interest', content: `不关心：${reason}`, source: 'feedback' });
  });
  // 现在整理一次动态（校园 + 联网资讯）
  handle<[], unknown>('feed.refresh', async () => {
    const r = await ctx.curator.run(new Date(), { force: true });
    opts.onChanged?.('feed');
    return r;
  });
  handle<[string, string], void>('feed.act', async (id, action) => {
    const card = repo.getFeedCard(id);
    if (!card || card.status === 'dismissed') throw new Error('这条动态已不存在或已忽略。');
    const a = card.actions.find((x) => x.action === action);
    // 资讯卡片：打开原文（只允许 http / https 链接）
    if (action === 'open_url' && typeof a?.payload?.url === 'string') {
      const url = safeExternalUrl(a.payload.url);
      if (!url || !opts.openExternal) throw new Error('这个链接打不开。');
      await opts.openExternal(url);
      return;
    }
    if (action === 'accept_ticket' && typeof a?.payload?.ticketId === 'string') {
      decideTicket(a.payload.ticketId, true, id);
    }
    // 在本地标记邮件已处理 / 作业已完成（不改邮箱和 eLearning）
    if (action === 'mark_done' && typeof a?.payload?.itemId === 'string') {
      if (!repo.markItemDone(a.payload.itemId, true)) throw new Error('对应的邮件或作业已不存在。');
      repo.setFeedStatus(id, 'accepted');
      opts.onChanged?.('feed');
      opts.onChanged?.('goals');
    }
    // 把活动加入「校园活动」目标
    if (action === 'add_to_plan' && typeof a?.payload?.itemId === 'string') {
      if (!repo.addActivityToPlan(a.payload.itemId)) throw new Error('这场活动已不存在。');
      repo.setFeedStatus(id, 'accepted');
      opts.onChanged?.('feed');
      opts.onChanged?.('goals');
    }
  });

  handle('goals.list', async () => ({ goals: repo.listGoals(), tasks: repo.listTasks() }));
  handle<[string, 'todo' | 'done' | 'skipped'], void>('goals.setTaskStatus', async (id, status) => repo.setTaskStatus(id, status));

  handle<[string?], unknown>('library.list', async (courseId) => repo.listResources(courseId));
  const documentPreview = new DocumentPreview(repo);
  handle<Parameters<Api['library']['preview']>, ReturnType<Api['library']['preview']>>('library.preview', (id) => documentPreview.read(id));
  handle<Parameters<Api['library']['spreadsheet']>, ReturnType<Api['library']['spreadsheet']>>('library.spreadsheet', (id, rowOffset, columnOffset) => documentPreview.spreadsheet(id, rowOffset, columnOffset));
  handle<[string], unknown>('library.get', async (id) => repo.getResource(id) ?? null);
  handle<Parameters<Api['library']['image']>, ReturnType<Api['library']['image']>>('library.image', (id) => ctx.images.read(id));
  handle<[string], void>('library.remove', async (id) => {
    await ctx.images?.removeFile(repo.getResourceFilePath(id));
    repo.removeResource(id);
    opts.onChanged?.('library');
  });
  const importResource = async (read: () => Promise<ParsedFile>, path?: string) => {
    pendingUploads++;
    try {
      const f = await read();
      const saved = f.image ? await ctx.images.save(f.image) : path;
      let resource;
      try { resource = repo.addResource({ title: f.title, kind: 'upload', mime: f.mime, text: f.text, path: saved }); }
      catch (error) { if (f.image) await ctx.images.removeFile(saved); throw error; }
      opts.onChanged?.('library');
      return resource;
    } finally { pendingUploads--; }
  };
  handle<[string], unknown>('library.upload', (path) => importResource(() => parseFile(path), path));
  handle<Parameters<Api['library']['uploadImage']>, ReturnType<Api['library']['uploadImage']>>('library.uploadImage', (name, bytes) => importResource(() => parseImageBytes(name, bytes)));

  handle<[string], unknown>('search', async (q) => repo.search(q));
  handle<Parameters<Api['searchDetail']>, string | null>('search.detail', (type, id) => {
    switch (type) {
      case 'message': return repo.getMessage(id)?.content ?? null;
      case 'feed': return repo.getFeedCard(id)?.body ?? null;
      case 'goal': return repo.getGoal(id)?.description ?? null;
      case 'task': return repo.getTask(id)?.title ?? null;
      case 'resource': return repo.getResource(id)?.text ?? null;
      case 'item': return repo.getItem(id)?.body ?? null;
      case 'memory': return repo.listMemories().find((memory) => memory.id === id)?.content ?? null;
      default: return null;
    }
  });

  handle('memory.list', async () => repo.listMemories());
  handle<[string, never], void>('memory.add', async (content, type) => { repo.addMemory({ content, type, source: 'manual' }); });
  handle<[string, string], void>('memory.update', async (id, content) => repo.updateMemory(id, content));
  handle<[string], void>('memory.remove', async (id) => repo.removeMemory(id));

  handle('profile.get', async () => repo.getProfile());
  handle<[object], void>('profile.set', async (p) => repo.setProfile(p));

  // 设置：返回给界面时隐藏 API Key 与推送通道密钥（防止演示录屏泄漏）
  handle('settings.get', async () => {
    const s = repo.getSettings();
    const mask = (m?: { apiKey: string }) => (m ? { ...m, apiKey: m.apiKey ? '••••••' + m.apiKey.slice(-4) : '' } : m);
    const maskPush = (p?: import('../shared/types').PushChannelConfig) =>
      p ? { ...p, target: p.target ? (p.target.length <= 4 ? '••••••' : '••••••' + p.target.slice(-4)) : '' } : p;
    return { ...s, cloud: mask(s.cloud), local: mask(s.local), embedding: mask(s.embedding), push: maskPush(s.push) };
  });
  handle<[Record<string, unknown>], void>('settings.set', async (patch) => {
    const cur = repo.getSettings();
    // 外部服务会启动本机程序，只能通过 external.save（有字段校验）修改
    delete patch.externalMcp;
    const finishingOnboarding = patch.onboardingCompleted === true && !cur.onboardingCompleted;
    for (const k of ['cloud', 'local', 'embedding'] as const) {
      const m = patch[k] as { apiKey?: string } | undefined;
      if (m?.apiKey?.startsWith('••••••')) m.apiKey = cur[k]?.apiKey;
    }
    const nextPush = patch.push as import('../shared/types').PushChannelConfig | undefined;
    if (nextPush?.target?.startsWith('••••••')) {
      if (cur.push && cur.push.provider === nextPush.provider && cur.push.target) {
        nextPush.target = cur.push.target;
      } else {
        throw new Error('切换推送通道后，请重新填写对应的 Webhook 地址或 SendKey。');
      }
    }
    if ('palette' in patch) patch.palette = sanitizePalette(patch.palette);
    repo.setSettings(patch);
    // 只改界面配色时不必重启定时任务
    if (Object.keys(patch).some((key) => key !== 'palette')) opts.restartScheduler();
    if (finishingOnboarding) setTimeout(() => ctx.introduceNoticeSources(), 1500);
  });
  handle<[string], void>('settings.setMailPassword', async (p) => { opts.secrets.setMailPassword(p); void ctx.restartWatchers().catch(() => undefined); });
  handle<['cloud' | 'local'], { ok: boolean; message: string }>('settings.testModel', async (which) => {
    const cfg = repo.getSettings()[which];
    if (!cfg) return { ok: false, message: '还没有配置' };
    try {
      const r = await new OpenAiCompatClient(cfg, which).chat([{ role: 'user', content: '只回复两个字：你好' }], { maxTokens: 10 });
      return { ok: true, message: `连通，模型回复：${r.content.trim().slice(0, 20)}` };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  });

  // 向量模型：试着算一条向量；地址不在本机且没允许隐私任务用云端时，不会被使用，这里直接说明
  handle<[], { ok: boolean; message: string }>('settings.testEmbedding', async () => {
    const s = repo.getSettings();
    const cfg = s.embedding;
    if (!cfg?.baseURL || !cfg.model) return { ok: false, message: '还没有配置' };
    if (!isLocalUrl(cfg.baseURL) && !s.allowSensitiveToCloud) return { ok: false, message: '这个地址不在本机：记忆和聊天记录属于隐私内容，需要先在下方允许隐私任务使用云端服务，才会用它。' };
    try {
      const [v] = await new OpenAiEmbedder(cfg).embed(['测试']);
      return v?.length ? { ok: true, message: `连通，向量长度 ${v.length}` } : { ok: false, message: '服务没有返回向量' };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  });

  handle('platforms.status', async (): Promise<PlatformState[]> => ctx.platformStatus(true));
  // 登录成功后马上在后台同步一次（作业、课表、考试、校园卡……），不用再手动点「立即同步」
  handle('platforms.login', async () => {
    await opts.auth.requestLogin();
    void ctx.syncAll(new Date(), { force: true })
      .then(() => ctx.engine.tick())
      .then(() => { opts.onChanged?.('feed'); opts.onChanged?.('goals'); })
      .catch((e) => console.error('[sync after login]', e));
  });
  handle('platforms.syncNow', async () => {
    const result = await ctx.syncAll(new Date(), { force: true });
    await ctx.engine.tick();
    if (result.errors.length) throw new Error(`请检查登录状态、邮箱配置和网络后重新同步。${result.errors.join('；')}`);
  });

  // 课表、考试、校园卡、图书馆：错误改写成以「请」开头的说明，渲染进程原样显示
  const campusCall = <T>(run: () => Promise<T>) => run().catch((e: Error) => {
    if (e.name === 'NeedLoginError') throw new Error('请先在上方重新登录复旦账号（登录已过期或还没登录）。');
    throw new Error(e.message.startsWith('请') ? e.message : `请稍后重试：${e.message}`);
  });
  handle<[], unknown>('campus.status', async () => ({
    timetable: repo.getKv('timetable_meta', null), exams: repo.getKv('exam_meta', null), problems: repo.getKv('campus_problems', {}),
  }));
  handle<[], unknown>('campus.importTimetable', () => campusCall(async () => { const r = await ctx.importTimetable(); opts.onChanged?.('goals'); return r; }));
  handle<[], unknown>('campus.importExams', () => campusCall(async () => { const r = await ctx.importExams(); await ctx.engine.tick(); opts.onChanged?.('feed'); return r; }));
  handle<[], unknown>('campus.library', () => campusCall(() => ctx.library()));
  handle<[], unknown>('campus.cardBalance', () => campusCall(() => ctx.cardBalance()));
  handle<[], unknown>('campus.electricity', () => campusCall(() => ctx.electricity()));
  handle<[], unknown>('campus.program', () => campusCall(() => ctx.programCompletion({ force: true })));
  handle<[string?], unknown>('campus.selected', (which) => campusCall(() => ctx.selectedCourses(which || 'current')));
  handle<[], unknown>('campus.grades', () => campusCall(async () => {
    const r = await ctx.grades({ force: true });
    let rank: unknown;
    try { rank = await ctx.gpaRank(); } catch { rank = undefined; }
    return { gpa: r.gpa, credits: r.credits, semesters: r.semesters.length, courses: r.semesters.reduce((n, s) => n + s.courses.length, 0), rank, updatedAt: r.updatedAt };
  }));
  // 树洞账号：密码只用来换令牌，不保存
  handle<[], unknown>('treehole.status', async () => ({ loggedIn: repo.getSettings().demoMode || !!opts.treehole?.loggedIn(), demo: repo.getSettings().demoMode }));
  handle<[string, string], void>('treehole.login', (email, password) => campusCall(async () => {
    if (!opts.treehole) throw new Error('请稍后重试：当前环境不能访问树洞。');
    if (!email?.trim() || !password) throw new Error('请填写树洞账号（邮箱）和密码。');
    await opts.treehole.login(email.trim(), password);
  }));
  handle<[], void>('treehole.logout', async () => opts.treehole?.logout());

  // 定时提醒 / 定时任务
  handle<[], unknown>('reminders.list', async () => repo.listReminders());
  handle<[{ title: string; kind: string; prompt?: string; repeat: ReminderRepeat }], unknown>('reminders.add', async (r) => {
    const title = typeof r?.title === 'string' ? r.title.trim().slice(0, 60) : '';
    const kind = r?.kind === 'task' ? 'task' : 'remind';
    const problem = !title ? '请填写标题。' : validateRepeat(r.repeat);
    if (problem) throw new Error(problem.startsWith('请') ? problem : `请检查时间：${problem}`);
    const next = nextOccurrence(r.repeat, new Date());
    if (!next) throw new Error('请选择一个将来的时间。');
    return repo.addReminder({ title, kind, prompt: typeof r.prompt === 'string' ? r.prompt.slice(0, 1000) : undefined, repeat: r.repeat, createdBy: 'manual', nextAt: next.toISOString() });
  });
  handle<[string, boolean], void>('reminders.setEnabled', async (id, enabled) => {
    const r = repo.getReminder(id);
    if (!r) throw new Error('这个提醒已不存在。');
    repo.setReminderEnabled(id, enabled, nextOccurrence(r.repeat, new Date())?.toISOString());
  });
  handle<[string], void>('reminders.remove', async (id) => repo.removeReminder(id));

  // 外部 MCP 服务
  handle<[], unknown>('external.presets', async () => EXTERNAL_PRESETS.map(({ preset, name, summary, repo, license, setup, needsDir, dirHint }) => ({ preset, name, summary, repo, license, setup, needsDir, dirHint })));
  handle<[], unknown>('external.status', async () => ctx.externalStatus());
  handle<[ExternalMcpConfig[]], unknown>('external.save', async (configs) => {
    const clean = sanitizeExternal(configs);
    repo.setSettings({ externalMcp: clean });
    return ctx.reloadExternal();
  });

  handle<[], unknown>('notices.sources', async () => {
    const state = noticeFollowState(repo);
    const errors = repo.getKv<string[]>('notice_errors', []);
    return NOTICE_SOURCES.map((s) => {
      const f = state.following.find((x) => x.id === s.id);
      return { ...s, enabled: !!f, why: f?.why, auto: state.mode === 'auto', error: errors.find((e) => e.startsWith(`${s.name}：`))?.slice(s.name.length + 1) };
    });
  });
  handle<[string?], unknown>('notices.list', async (query) => repo.listNotices({ query, limit: 50 }));

  handle<[number?], unknown>('activities.list', async (days) => {
    const now = Date.now();
    return repo.listActivities({ from: new Date(now - 2 * 3_600_000).toISOString(), to: new Date(now + (days ?? 14) * 86_400_000).toISOString(), limit: 100 });
  });
  handle<[string], unknown>('activities.import', async (url) => {
    try {
      const r = await ctx.importArticle(url);
      opts.onChanged?.('feed');
      return { title: r.article.title, activities: r.activities, past: r.past };
    } catch (e) {
      // 去掉技术细节，留下给用户看的原因（都以「请」开头，渲染进程会原样显示）
      throw new Error(`请检查链接：${(e as Error).message}`);
    }
  });
  handle<[], unknown>('activities.syncFeeds', async () => {
    const r = await ctx.syncAll(new Date(), { force: true });
    await ctx.engine.tick();
    opts.onChanged?.('feed');
    return r.activities ?? { entries: 0, activities: 0, errors: r.errors.filter((e) => e.startsWith('活动订阅')) };
  });

  handle<[number?], unknown>('decisions', async (limit) => {
    const date = localDate(new Date());
    const b = repo.getBudget(date, () => ({ budget: 10, phase: 'regular' }));
    return { evals: repo.listEvals(limit ?? 100), budget: { date, budget: b.budget, spent: b.spent, phase: b.phase } };
  });
  handle('tickets', async () => repo.listTickets());

  // 演示与调试（设置 → 开发者）
  handle<[string], void>('dev.setDemoPhase', async (phase) => {
    repo.setKv('phase_override', phase || null);
    repo.resetBudget(localDate(new Date()));
    await ctx.engine.tick();
  });
  handle('dev.tick', async () => {
    const result = await ctx.syncAll();
    await ctx.engine.tick();
    if (result.errors.length) throw new Error(`请检查登录状态、邮箱配置和网络后重新同步。${result.errors.join('；')}`);
    await ctx.executor.runNext();
  });
  const wipe = async () => {
    if (ctx.agent.state() || pendingUploads || activeActions.size) throw new Error('请等当前回复或文件导入结束后再清除数据。');
    clearingData = true;
    try {
      await ctx.images?.clear();
      repo.wipe();
      opts.onChatCleared?.();
    } finally { clearingData = false; }
  };
  handle('companion.status', async () => {
    if (!opts.companion) return { enabled: !!repo.getSettings().companion?.enabled, running: false, port: 0, urls: [], devices: [] };
    return opts.companion.status();
  });
  handle<[boolean], ReturnType<Api['companion']['setEnabled']>>('companion.setEnabled', async (enabled) => {
    const prev = repo.getSettings().companion ?? { enabled: false };
    repo.setSettings({ companion: { ...prev, enabled } });
    if (!opts.companion) return { enabled, running: false, port: 0, urls: [], devices: [] };
    if (enabled) await opts.companion.start();
    else await opts.companion.stop();
    return opts.companion.status();
  });
  handle<[string?], ReturnType<Api['companion']['createPairing']>>('companion.createPairing', async (baseUrl) => {
    if (!opts.companion) throw new Error('当前环境未启用局域网手机伴侣服务。');
    if (!opts.companion.running) {
      const prev = repo.getSettings().companion ?? { enabled: false };
      repo.setSettings({ companion: { ...prev, enabled: true } });
      await opts.companion.start();
    }
    return opts.companion.createPairing(baseUrl);
  });
  handle<[string], ReturnType<Api['companion']['revokeDevice']>>('companion.revokeDevice', async (id) => {
    if (!opts.companion) return { enabled: !!repo.getSettings().companion?.enabled, running: false, port: 0, urls: [], devices: [] };
    opts.companion.revokeDevice(id);
    return opts.companion.status();
  });
  handle<[], ReturnType<Api['companion']['revokeAllDevices']>>('companion.revokeAllDevices', async () => {
    if (!opts.companion) return { enabled: !!repo.getSettings().companion?.enabled, running: false, port: 0, urls: [], devices: [] };
    opts.companion.revokeAllDevices();
    return opts.companion.status();
  });
  handle<[import('../shared/types').PushChannelConfig?], void>('companion.testPush', async (config) => {
    const stored = repo.getSettings().push;
    let cfg = config ?? stored;
    if (!cfg) throw new Error('请先填写手机通知推送通道配置。');
    if (cfg.target.startsWith('••••••')) {
      if (stored && stored.provider === cfg.provider && stored.target) {
        cfg = { ...cfg, target: stored.target };
      } else {
        throw new Error('请重新填写对应的 Webhook 地址或 SendKey 后再测试。');
      }
    }
    const { sendPushNotification } = await import('./companion/push');
    await sendPushNotification(cfg, {
      title: 'DAWN（旦知）测试通知',
      body: '手机推送通道已连通：之后仅在主动引擎判定为「必须打扰」时推送摘要，不外传邮件正文。',
    });
  });

  handle('dev.wipe', wipe);
  handle('dev.demoSubmitNext', async () => {
    const next = repo.listItems({ kind: 'assignment', done: false, dueAfter: new Date().toISOString(), limit: 1, dueBefore: new Date(Date.now() + 30 * 86_400_000).toISOString() })[0];
    if (next) opts.demo.elearning.submit(next.sourceId);
    await ctx.syncAll();
    await ctx.engine.tick();
  });
  // 一键推进「到提醒时间」：若存在待办跟进则立即到期，否则为最近一份未交作业（如 Lab 5）注入 deadline_3h 触发器
  handle('dev.demoTriggerReminder', async () => {
    const now = new Date();
    const next = repo.listItems({ kind: 'assignment', done: false, dueAfter: now.toISOString(), limit: 1, dueBefore: new Date(now.getTime() + 30 * 86_400_000).toISOString() })[0];
    if (!next) throw new Error('当前没有待提交的演示作业，可先点击「重置演示数据」。');
    const pendingFollowup = repo.listFollowupsForItem(next.id).find((f) => f.status === 'pending');
    if (pendingFollowup) {
      repo.rescheduleFollowup(pendingFollowup.id, new Date(now.getTime() - 1000).toISOString());
    } else {
      const course = next.courseId ? repo.getCourse(next.courseId) : undefined;
      repo.addTrigger({
        source: 'clock',
        kind: 'deadline_3h',
        sourceRef: `${next.id}:demo:${Date.now()}`,
        threadKey: `demo:reminder:${next.id}`,
        payload: { itemId: next.id, title: next.title, course: course?.name, dueAt: next.dueAt },
      });
    }
    await ctx.engine.tick(now);
  });
  // 一键重置演示：清空数据 → 重新写入演示画像 → 首次同步 → 补齐演示资源 → 运行一次引擎 → 刷新界面（录视频前用）
  handle('dev.resetDemo', async () => {
    await wipe();
    opts.demo.elearning.reset();
    opts.demo.mail.reset();
    repo.setSettings({ demoMode: true });
    seedDemoProfile(repo);
    await ctx.syncAll();
    seedDemoResources(repo);
    await ctx.engine.tick();
    opts.window()?.webContents.reload();
  });
  handle('dev.demoNewMail', async () => {
    opts.demo.mail.inject(demoLateMail(new Date()));
    await ctx.syncAll();
    await ctx.engine.tick();
  });

}

