import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import type { CompanionDevice, CompanionPairing, CompanionStatus, QuickAction } from '../../shared/types';
import type { AppContext } from '../app-context';
import { inShanghai, shanghaiTime } from '../ai/query-context';
import { parseJsonLoose } from '../ai/llm';
import { localDate } from '../engine/calendar';
import { buildToday } from '../today';
import { renderMobileCompanionHtml } from './mobile-html';
import { CAMPUS_ART_WEBP_BASE64, CAMPUS_DUSK_WEBP_BASE64, EMPTY_DEADLINE_WEBP_BASE64 } from './campus-art';
import { APPLE_TOUCH_ICON_PNG_BASE64, FAVICON_PNG_BASE64 } from './app-icons';
import { renderQrSvg } from './qr';

/** 手机页面用到的图片：内嵌在代码里（见 campus-art.ts、app-icons.ts），第一次请求时解码。不需要登录。 */
const STATIC_ASSETS = new Map<string, { type: string; base64: string; body?: Buffer }>([
  ['/assets/campus.webp', { type: 'image/webp', base64: CAMPUS_ART_WEBP_BASE64 }],
  ['/assets/campus-dusk.webp', { type: 'image/webp', base64: CAMPUS_DUSK_WEBP_BASE64 }],
  ['/assets/empty-deadline.webp', { type: 'image/webp', base64: EMPTY_DEADLINE_WEBP_BASE64 }],
  ['/assets/apple-touch-icon.png', { type: 'image/png', base64: APPLE_TOUCH_ICON_PNG_BASE64 }],
  ['/assets/icon-64.png', { type: 'image/png', base64: FAVICON_PNG_BASE64 }],
]);

const DEVICES_KV = 'companion_devices';
const PAIR_TTL_MS = 5 * 60_000;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_CAPTURE_BYTES = 6 * 1024 * 1024;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface StoredDevice extends CompanionDevice {
  tokenHash: string;
}

interface PendingPairing {
  code: string;
  expiresAt: number;
}

export interface CaptureDraft {
  course?: string;
  title: string;
  dueAt?: string;
  method?: string;
  missing: string[];
}

export interface CompanionServerDeps {
  ctx: AppContext;
  /** 演示模式下手机点「已交」时触发模拟提交闭环 */
  onDemoSubmit?: (itemId?: string) => Promise<void>;
  onMessagePosted?: (msg: unknown) => void;
  onMessageUpdated?: (msg: unknown) => void;
  onChanged?: (what: 'feed' | 'goals' | 'library' | 'platforms') => void;
  onCompanionChanged?: () => void;
  /** 默认监听 0.0.0.0；测试中可指定 127.0.0.1 */
  host?: string;
  /** 默认端口 38421；测试中可指定 0（随机端口） */
  port?: number;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function randomCode(len = 6): string {
  const bytes = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length]!;
  return out;
}

/**
 * 列出本机可用的局域网 IPv4 地址（排除 loopback 和 link-local），
 * 并优先把真实 Wi-Fi / 手机热点（192.168.*、172.20.10.*、WLAN）排在前面，
 * 将 Clash TUN（198.18.*）与 WSL / Docker / vEthernet 虚拟网卡排在末尾，防止扫码连入虚拟网段。
 */
export function rankLanInterfaces(ifaces: ReturnType<typeof networkInterfaces>): string[] {
  const candidates: { ip: string; score: number }[] = [];
  for (const [name, entries] of Object.entries(ifaces)) {
    for (const info of entries ?? []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      const ip = info.address;
      if (ip.startsWith('169.254.')) continue;
      let score = 50;
      const lower = name.toLowerCase();
      if (/wi-?fi|wlan|无线|热点|local area connection\*/i.test(lower)) score += 40;
      if (ip.startsWith('192.168.') || ip.startsWith('172.20.10.')) score += 30;
      else if (ip.startsWith('10.')) score += 20;
      if (ip.startsWith('198.18.') || /clash|meta|tun|tap|vpn|tailscale|zerotier|vethernet|wsl|docker|vmware|vbox/i.test(lower)) {
        score -= 65;
      }
      candidates.push({ ip, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.ip.localeCompare(b.ip));
  const unique = [...new Set(candidates.map((c) => c.ip))];
  return unique.length ? unique : ['127.0.0.1'];
}

export function listLanAddresses(): string[] {
  return rankLanInterfaces(networkInterfaces());
}

/** 从群通知文本中确定性提取课程、任务、截止时间与提交方式（无模型时也可使用）。 */
export function parseCaptureTextFallback(text: string, courses: string[], now = new Date()): CaptureDraft {
  const clean = text.replace(/\s+/gu, ' ').trim();
  const course = courses.find((name) => name.length >= 2 && clean.includes(name))
    ?? /(?:《([^》]{2,20})》|([\u4e00-\u9fa5A-Za-z0-9]{2,14})(?:课|课程))/u.exec(clean)?.slice(1).find(Boolean);

  const method = /elearning/iu.test(clean)
    ? (/zip|打包/iu.test(clean) ? '打包 zip 上传 eLearning' : '上传 eLearning')
    : /邮箱|发给助教|邮件/u.test(clean) ? '发送邮件提交'
      : /纸质|课堂交|课上交/u.test(clean) ? '课堂纸质提交'
        : /问卷|表单|链接/u.test(clean) ? '在线表单提交'
          : undefined;

  let dueAt: string | undefined;
  const isoMatch = /(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})(?:\s*(\d{1,2}:\d{2}))?/u.exec(clean);
  const mdMatch = /(\d{1,2})月(\d{1,2})[日号](?:\s*(?:晚上?|下午|上午)?\s*(\d{1,2})(?:[:：点时](\d{1,2})?)?)?/u.exec(clean);
  const weekMatch = /(本周|这周|下周)([一二三四五六日天])(?:\s*(?:晚上?|下午|上午)?\s*(\d{1,2})(?:[:：点时](\d{1,2})?)?)?/u.exec(clean);

  const normalizeHour = (rawHour: string | undefined, rawMin: string | undefined, ctxText: string): string => {
    if (!rawHour) return '23:59';
    let h = Number(rawHour);
    const m = rawMin ? Number(rawMin) : 0;
    if (/晚上?|下午/u.test(ctxText) && h >= 1 && h <= 11) h += 12;
    return `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:${String(Math.min(59, Math.max(0, m))).padStart(2, '0')}`;
  };

  if (isoMatch) {
    const [y, mo, d] = isoMatch[1]!.split(/[-/.]/u).map((n) => n.padStart(2, '0'));
    dueAt = `${y}-${mo}-${d} ${isoMatch[2] ?? '23:59'}`;
  } else if (mdMatch) {
    const year = shanghaiTime(now.toISOString()).slice(0, 4);
    const mo = mdMatch[1]!.padStart(2, '0');
    const d = mdMatch[2]!.padStart(2, '0');
    const hm = normalizeHour(mdMatch[3], mdMatch[4], mdMatch[0]!);
    dueAt = `${year}-${mo}-${d} ${hm}`;
  } else if (weekMatch) {
    const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
    const shNow = shanghaiTime(now.toISOString()).slice(0, 10);
    const base = new Date(`${shNow}T12:00:00+08:00`);
    const curWd = ((base.getDay() + 6) % 7) + 1;
    const targetWd = map[weekMatch[2]!] ?? 3;
    const offsetDays = (weekMatch[1] === '下周' ? 7 : 0) + (targetWd - curWd);
    const target = new Date(base.getTime() + offsetDays * 86_400_000);
    const dateStr = shanghaiTime(target.toISOString()).slice(0, 10);
    const hm = normalizeHour(weekMatch[3], weekMatch[4], weekMatch[0]!);
    dueAt = `${dateStr} ${hm}`;
  }

  const taskMatch = /(?:提交|交|完成|上交)([^，。；！？\n]{2,28})/u.exec(clean);
  const title = (taskMatch?.[1] ?? clean.slice(0, 28))
    .replace(/^(?:一份|一下|一次)/u, '')
    .replace(/(?:到|至)?\s*elearning.*$/iu, '')
    .trim() || '未命名任务';

  const missing: string[] = [];
  if (!course) missing.push('课程');
  if (!dueAt) missing.push('截止时间');
  if (!method) missing.push('提交方式');
  return { course, title, dueAt, method, missing };
}

/**
 * 局域网手机伴侣服务：
 * - 默认关闭，开启后只开放白名单只读与快捷操作接口；
 * - 扫码配对（一次性配对码 → 持久化设备令牌哈希）；
 * - SSE 实时推送桌面新消息与状态变更（< 1 秒到达手机）。
 */
export class CompanionServer {
  private server: Server | null = null;
  private boundPort = 0;
  private pending: PendingPairing | null = null;
  private sseClients = new Map<ServerResponse, string>();
  private heartbeat: NodeJS.Timeout | null = null;

  constructor(private readonly deps: CompanionServerDeps) {}

  get running(): boolean { return this.server !== null; }
  get port(): number { return this.boundPort; }

  private storedDevices(): StoredDevice[] {
    return this.deps.ctx.repo.getKv<StoredDevice[]>(DEVICES_KV, []);
  }

  private saveDevices(devices: StoredDevice[]): void {
    this.deps.ctx.repo.setKv(DEVICES_KV, devices);
    this.deps.onCompanionChanged?.();
  }

  listDevices(): CompanionDevice[] {
    const onlineIds = new Set(this.sseClients.values());
    return this.storedDevices().map(({ id, name, createdAt, lastSeenAt }) => ({
      id,
      name,
      createdAt,
      lastSeenAt,
      online: onlineIds.has(id),
    }));
  }

  revokeDevice(id: string): void {
    this.saveDevices(this.storedDevices().filter((d) => d.id !== id));
    for (const [res, devId] of this.sseClients.entries()) {
      if (devId === id) {
        try {
          res.write(`event: revoked\ndata: ${JSON.stringify({ id })}\n\n`);
          res.end();
        } catch { /* ignore */ }
        this.sseClients.delete(res);
      }
    }
    this.deps.onCompanionChanged?.();
  }

  revokeAllDevices(): void {
    this.saveDevices([]);
    for (const [res, devId] of this.sseClients.entries()) {
      try {
        res.write(`event: revoked\ndata: ${JSON.stringify({ id: devId })}\n\n`);
        res.end();
      } catch { /* ignore */ }
    }
    this.sseClients.clear();
    this.pending = null;
    this.deps.onCompanionChanged?.();
  }

  urls(): string[] {
    if (!this.running) return [];
    const host = this.deps.host;
    if (host && host !== '0.0.0.0') return [`http://${host}:${this.boundPort}`];
    return listLanAddresses().map((ip) => `http://${ip}:${this.boundPort}`);
  }

  status(): CompanionStatus {
    const enabled = !!this.deps.ctx.repo.getSettings().companion?.enabled;
    return {
      enabled,
      running: this.running,
      port: this.boundPort,
      urls: this.urls(),
      devices: this.listDevices(),
    };
  }

  async start(): Promise<CompanionStatus> {
    if (this.server) return this.status();
    const host = this.deps.host ?? '0.0.0.0';
    const preferredPort = this.deps.port ?? 38421;
    const srv = createServer((req, res) => { void this.handleRequest(req, res); });

    const listen = (port: number) => new Promise<number>((resolve, reject) => {
      const onErr = (err: NodeJS.ErrnoException) => { srv.off('listening', onOk); reject(err); };
      const onOk = () => {
        srv.off('error', onErr);
        const addr = srv.address();
        resolve(typeof addr === 'object' && addr ? addr.port : port);
      };
      srv.once('error', onErr);
      srv.once('listening', onOk);
      srv.listen(port, host);
    });

    try {
      this.boundPort = await listen(preferredPort);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE' && preferredPort !== 0) {
        this.boundPort = await listen(0);
      } else {
        throw err;
      }
    }
    this.server = srv;
    this.heartbeat = setInterval(() => {
      for (const client of this.sseClients.keys()) {
        try { client.write(': ping\n\n'); } catch { this.sseClients.delete(client); }
      }
    }, 15_000);
    this.heartbeat.unref?.();
    return this.status();
  }

  async stop(): Promise<void> {
    if (this.heartbeat) { clearInterval(this.heartbeat); this.heartbeat = null; }
    for (const client of this.sseClients.keys()) {
      try { client.end(); } catch { /* ignore */ }
    }
    this.sseClients.clear();
    this.pending = null;
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    this.boundPort = 0;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  /** 生成 5 分钟有效的一次性配对码与二维码 SVG（可选指定本机某块网卡的局域网地址） */
  createPairing(preferredBaseUrl?: string): CompanionPairing {
    if (!this.running) throw new Error('请先开启局域网手机伴侣服务。');
    const code = randomCode(6);
    const expiresAt = Date.now() + PAIR_TTL_MS;
    this.pending = { code, expiresAt };
    const allowed = new Set([...this.urls(), `http://127.0.0.1:${this.boundPort}`]);
    const cleanPreferred = preferredBaseUrl?.trim().replace(/\/+$/, '');
    const baseUrl = (cleanPreferred && allowed.has(cleanPreferred) ? cleanPreferred : this.urls()[0])
      ?? `http://127.0.0.1:${this.boundPort}`;
    const url = `${baseUrl}/?pair=${encodeURIComponent(code)}`;
    return {
      code,
      url,
      qrSvg: renderQrSvg(url),
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  /** 向所有已连接的手机 SSE 客户端广播实时事件 */
  broadcast(event: string, data: unknown): void {
    if (!this.sseClients.size) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.sseClients.keys()) {
      try { client.write(payload); } catch { this.sseClients.delete(client); }
    }
  }

  private authenticate(req: IncomingMessage, url: URL): StoredDevice | null {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : (url.searchParams.get('token') ?? '').trim();
    if (!token) return null;
    const hash = sha256(token);
    const devices = this.storedDevices();
    const matched = devices.find((d) => safeEqual(d.tokenHash, hash));
    if (!matched) return null;
    matched.lastSeenAt = new Date().toISOString();
    this.saveDevices(devices);
    return matched;
  }

  private async readJson(req: IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) throw new Error('请求内容过大');
      chunks.push(buf);
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {};
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;
      const method = (req.method ?? 'GET').toUpperCase();

      if (method === 'GET' && (path === '/' || path === '/m' || path === '/mobile.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        // 配色和桌面端「设置 → 外观」保持一致
        res.end(renderMobileCompanionHtml({ palette: this.deps.ctx.repo.getSettings().palette }));
        return;
      }
      const asset = method === 'GET' ? STATIC_ASSETS.get(path) : undefined;
      if (asset) {
        asset.body ??= Buffer.from(asset.base64, 'base64');
        res.writeHead(200, { 'Content-Type': asset.type, 'Content-Length': asset.body.length, 'Cache-Control': 'public, max-age=86400' });
        res.end(asset.body);
        return;
      }
      if (method === 'GET' && path === '/api/health') {
        this.json(res, 200, { ok: true, name: 'DAWN', demoMode: this.deps.ctx.repo.getSettings().demoMode });
        return;
      }
      if (method === 'POST' && path === '/api/pair') {
        const body = await this.readJson(req);
        const code = String(body.code ?? '').trim().toUpperCase();
        if (!this.pending || Date.now() > this.pending.expiresAt || !safeEqual(this.pending.code, code)) {
          this.json(res, 401, { error: '配对码无效或已过期，请在电脑端重新生成二维码。' });
          return;
        }
        this.pending = null;
        const token = randomBytes(24).toString('hex');
        const now = new Date().toISOString();
        const device: StoredDevice = {
          id: randomBytes(8).toString('hex'),
          name: String(body.deviceName ?? '手机浏览器').slice(0, 40),
          tokenHash: sha256(token),
          createdAt: now,
          lastSeenAt: now,
        };
        this.saveDevices([...this.storedDevices(), device]);
        this.json(res, 200, { token, deviceId: device.id, deviceName: device.name });
        return;
      }

      // 以下接口均需已配对设备令牌
      const device = this.authenticate(req, url);
      if (!device) {
        this.json(res, 401, { error: '未配对或令牌已失效' });
        return;
      }

      const repo = this.deps.ctx.repo;

      if (method === 'GET' && path === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ deviceId: device.id })}\n\n`);
        this.sseClients.set(res, device.id);
        this.deps.onCompanionChanged?.();
        req.on('close', () => {
          this.sseClients.delete(res);
          this.deps.onCompanionChanged?.();
        });
        return;
      }

      if (method === 'GET' && path === '/api/today') {
        const today = buildToday(repo, new Date());
        const profile = repo.getProfile();
        this.json(res, 200, { ...today, assistantName: profile.assistantName, nickname: profile.nickname });
        return;
      }

      if (method === 'GET' && path === '/api/messages') {
        const limit = Math.min(60, Math.max(1, Number(url.searchParams.get('limit') ?? 30) || 30));
        this.json(res, 200, { messages: repo.recentMessages(limit) });
        return;
      }

      if (method === 'GET' && path === '/api/decisions') {
        const date = localDate(new Date());
        const b = repo.getBudget(date, () => ({ budget: 10, phase: 'regular' }));
        const evals = repo.listEvals(100);
        const todayEvals = evals.filter((e) => e.createdAt.startsWith(date));
        const scope = todayEvals.length ? todayEvals : evals;
        const totalEvents = scope.reduce((sum, e) => sum + Math.max(1, e.triggerIds.length), 0);
        const passedGate = scope.filter((e) => e.gate.some((g) => g.pass)).length;
        const interrupted = scope.filter((e) => e.decision === 'chat_notify' || e.decision === 'chat').length;
        this.json(res, 200, {
          date,
          budget: Math.round(b.budget * 10) / 10,
          spent: Math.round(b.spent * 10) / 10,
          phase: b.phase,
          totalEvents,
          passedGate,
          interrupted,
          evals: scope.slice(0, 20),
        });
        return;
      }

      const actionMatch = /^\/api\/messages\/([^/]+)\/action$/u.exec(path);
      if (method === 'POST' && actionMatch) {
        const messageId = decodeURIComponent(actionMatch[1]!);
        const body = await this.readJson(req);
        const action = String(body.action ?? '').trim();
        const payload = (typeof body.payload === 'object' && body.payload !== null ? body.payload : {}) as Record<string, unknown>;
        const result = await this.handleMobileAction(messageId, action, payload);
        this.json(res, 200, result);
        return;
      }

      const itemSubmitMatch = /^\/api\/items\/([^/]+)\/submit$/u.exec(path);
      if (method === 'POST' && itemSubmitMatch) {
        const itemId = decodeURIComponent(itemSubmitMatch[1]!);
        const result = await this.handleMobileAction('', 'submitted', { itemId });
        this.json(res, 200, result);
        return;
      }

      if (method === 'POST' && path === '/api/chat/send') {
        const body = await this.readJson(req);
        const text = String(body.text ?? '').trim();
        if (!text) { this.json(res, 400, { error: '请输入要问的问题' }); return; }
        const reply = await this.deps.ctx.agent.handleUserMessage(text);
        if (repo.listTickets('queued').length > 0) {
          void this.deps.ctx.executor?.runNext?.().catch(() => undefined);
        }
        this.json(res, 200, { message: reply });
        return;
      }

      if (method === 'POST' && path === '/api/chat/cancel') {
        const activeId = this.deps.ctx.agent.state()?.id;
        if (activeId) this.deps.ctx.agent.cancel(activeId);
        this.json(res, 200, { ok: true });
        return;
      }

      if (method === 'POST' && path === '/api/capture/parse') {
        const body = await this.readJson(req, MAX_CAPTURE_BYTES);
        const text = String(body.text ?? '').trim();
        const imageDataUrl = typeof body.imageDataUrl === 'string' && /^data:image\/[a-z0-9.+-]+;base64,/iu.test(body.imageDataUrl)
          ? body.imageDataUrl
          : undefined;
        if (!text && !imageDataUrl) { this.json(res, 400, { error: '请输入群通知内容或上传截图' }); return; }
        const draft = await this.parseCapture(text, imageDataUrl);
        this.json(res, 200, draft);
        return;
      }

      if (method === 'POST' && path === '/api/capture/confirm') {
        const body = await this.readJson(req);
        const title = String(body.title ?? '').trim();
        if (!title) { this.json(res, 400, { error: '任务标题不能为空' }); return; }
        const courseName = typeof body.course === 'string' && body.course.trim() ? body.course.trim() : undefined;
        const methodText = typeof body.method === 'string' && body.method.trim() ? body.method.trim() : undefined;
        const dueRaw = typeof body.dueAt === 'string' && body.dueAt.trim() ? body.dueAt.trim() : undefined;
        let dueAt: string | undefined;
        if (dueRaw) {
          const normalized = dueRaw.replace(' ', 'T');
          const parsed = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/u.test(normalized) ? normalized : `${normalized}+08:00`);
          if (Number.isFinite(parsed)) dueAt = inShanghai(new Date(parsed).toISOString());
        }
        const course = courseName ? repo.findCourse(courseName) : undefined;
        const goal = course ? repo.courseGoal(course.id) : undefined;
        const fullTitle = methodText ? `${title}（${methodText}）` : title;
        const task = repo.addTask({ goalId: goal?.id, title: fullTitle, dueAt, source: 'user' });
        this.deps.onChanged?.('goals');
        this.broadcast('changed', { what: 'goals' });
        this.json(res, 200, { ok: true, task, goalId: goal?.id });
        return;
      }

      this.json(res, 404, { error: '接口不在白名单内' });
    } catch (err) {
      this.json(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  }

  private async handleMobileAction(
    messageId: string,
    action: string,
    payload: Record<string, unknown>,
  ): Promise<{ ok: true; note: string }> {
    const repo = this.deps.ctx.repo;
    const message = repo.getMessage(messageId);
    const markActionsUsed = (targetAction?: string) => {
      if (!message) return;
      const next: QuickAction[] = message.actions.map((a) =>
        !targetAction || a.action === targetAction ? { ...a, used: true } : a,
      );
      repo.updateMessageActions(message.id, next);
      const updated = repo.getMessage(message.id);
      if (updated) {
        this.deps.onMessageUpdated?.(updated);
        this.broadcast('chat:updated', updated);
      }
    };

    const itemId = typeof payload.itemId === 'string'
      ? payload.itemId
      : message?.cards.find((c) => c.type === 'item')?.id;

    if (action === 'ack') {
      markActionsUsed('ack');
      return { ok: true, note: '已确认，桌面端已同步' };
    }

    if (action === 'snooze') {
      const snoozeMs = Date.now() + 30 * 60_000;
      const dueAt = inShanghai(new Date(snoozeMs).toISOString());
      const item = itemId ? repo.getItem(itemId) : undefined;
      repo.addFollowup({
        topic: item ? `${item.title} 交了吗` : '稍后提醒',
        dueAt,
        itemId: item?.id,
        verify: item?.kind === 'assignment' ? { type: 'assignment_submitted', itemId: item.id } : undefined,
        fromMsgId: message?.id,
      });
      markActionsUsed('snooze');
      return { ok: true, note: '已延后 30 分钟再提醒' };
    }

    if (action === 'submitted') {
      const beforeIds = new Set(repo.recentMessages(10).map((m) => m.id));
      const targetItem = itemId
        ? repo.getItem(itemId)
        : repo.listItems({ kind: 'assignment', done: false, limit: 1 })[0];
      if (targetItem) {
        const existingTask = repo.taskForItem(targetItem.id);
        if (existingTask && repo.remindersSent(existingTask.id).length === 0) {
          repo.markReminderSent(existingTask.id, 'deadline_3h');
        }
      }
      markActionsUsed();
      if (repo.getSettings().demoMode && this.deps.onDemoSubmit) {
        await this.deps.onDemoSubmit(targetItem?.id ?? itemId);
      } else {
        await this.deps.ctx.syncAll(new Date(), { force: true }).catch(() => undefined);
        await this.deps.ctx.engine.tick().catch(() => undefined);
      }
      if (targetItem) {
        repo.markItemDone(targetItem.id, true);
        const itemTask = repo.taskForItem(targetItem.id);
        if (itemTask && itemTask.status === 'todo') repo.setTaskStatus(itemTask.id, 'done');
        for (const t of repo.listTasks({})) {
          if (t.status === 'todo' && t.verify?.type === 'assignment_submitted' && t.verify.itemId === targetItem.id) {
            repo.setTaskStatus(t.id, 'done', 'platform');
          }
        }
        repo.cancelFollowupsForItem(targetItem.id);
        const shortName = targetItem.title.split(/[：:（(]/)[0]?.trim() || targetItem.title;
        for (const rem of repo.listReminders()) {
          if (rem.enabled && rem.repeat.type === 'once' && (rem.title.includes(shortName) || rem.prompt?.includes(shortName))) {
            repo.setReminderEnabled(rem.id, false);
          }
        }
        const newMsgs = repo.recentMessages(10).filter((m) => !beforeIds.has(m.id) && m.role === 'assistant');
        const hasConfirm = newMsgs.some(
          (m) => m.trigger?.includes('assignment_submitted') || (/交了|已提交|提交完成/.test(m.content) && m.content.includes(shortName)),
        );
        if (!hasConfirm) {
          const confirmMsg = repo.addMessage({
            role: 'assistant',
            content: `看到「${targetItem.title}」在平台上已经交了 👍 相关提醒已自动取消，课程目标进度 +1。`,
            proactive: true,
            trigger: `mobile_submit:${targetItem.id}`,
          });
          this.deps.onMessagePosted?.(confirmMsg);
          this.broadcast('chat:message', confirmMsg);
        }
      }
      this.deps.onChanged?.('goals');
      this.broadcast('changed', { what: 'goals' });
      return { ok: true, note: '已到平台核实提交状态，提醒已取消' };
    }

    throw new Error(`不支持的快捷操作：${action}`);
  }

  private async parseCapture(text: string, imageDataUrl?: string): Promise<CaptureDraft> {
    const courses = this.deps.ctx.repo.listCourses().map((c) => c.name);
    const llm = this.deps.ctx.router.for('chat') ?? this.deps.ctx.router.for('assess');
    if (llm) {
      try {
        const nowSh = shanghaiTime(new Date().toISOString()).slice(0, 16);
        const r = await llm.chat([{
          role: 'user',
          content: [
            `现在是上海时间 ${nowSh}。从下面这条群通知（文字和/或截图）中提取任务信息，只输出 JSON：`,
            '{"course":"课程名或空字符串","title":"任务标题","dueAt":"YYYY-MM-DD HH:MM 或空字符串","method":"提交方式或空字符串"}',
            '信息里没写明的字段请留空字符串，不要编造。',
            courses.length ? `已知本学期课程：${courses.join('、')}` : '',
            text ? `通知文字：${text}` : '请直接阅读附带的群通知截图。',
          ].filter(Boolean).join('\n'),
          ...(imageDataUrl ? { images: [{ dataUrl: imageDataUrl }] } : {}),
        }], { json: true, temperature: 0.1, maxTokens: 300 });
        const parsed = parseJsonLoose<Partial<CaptureDraft>>(r.content);
        if (parsed?.title) {
          const course = parsed.course?.trim() || undefined;
          const dueAt = parsed.dueAt?.trim() || undefined;
          const method = parsed.method?.trim() || undefined;
          const missing: string[] = [];
          if (!course) missing.push('课程');
          if (!dueAt) missing.push('截止时间');
          if (!method) missing.push('提交方式');
          return { course, title: parsed.title.trim(), dueAt, method, missing };
        }
      } catch { /* fallback below */ }
    }
    if (!text && imageDataUrl) {
      throw new Error('当前未配置支持读图的模型，请先在桌面端「设置 → 模型」配置视觉模型，或改贴通知文字。');
    }
    return parseCaptureTextFallback(text, courses);
  }
}
