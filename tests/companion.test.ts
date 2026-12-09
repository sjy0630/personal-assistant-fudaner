import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppContext } from '../src/main/app-context';
import { CompanionServer, parseCaptureTextFallback } from '../src/main/companion/server';
import { encodeQrMatrix, renderQrSvg } from '../src/main/companion/qr';
import { DemoElearningClient, DemoMailClient, demoLateMail, seedDemoProfile, seedDemoResources } from '../src/main/demo/demo';
import { nullChannels } from '../src/main/engine/channels';
import { registerIpc } from '../src/main/ipc';

const ipcHandlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => Promise<unknown>>());
vi.mock('electron', () => ({
  ipcMain: {
    handle: (name: string, fn: (...args: unknown[]) => Promise<unknown>) => ipcHandlers.set(name, fn),
  },
}));

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  ipcHandlers.clear();
  for (const fn of cleanups.splice(0)) await fn();
});

async function setupCompanion() {
  const now = new Date();
  const elearning = new DemoElearningClient(() => now);
  const mail = new DemoMailClient(() => now);
  mail.inject(demoLateMail(now));
  const ctx = new AppContext({ dbPath: ':memory:', channels: nullChannels, elearning: () => elearning, mail: () => mail });
  cleanups.push(() => ctx.close());
  ctx.repo.setSettings({ demoMode: true });
  seedDemoProfile(ctx.repo);
  await ctx.start();
  await ctx.syncAll(now);
  seedDemoResources(ctx.repo);

  const server = new CompanionServer({
    ctx,
    host: '127.0.0.1',
    port: 0,
    onDemoSubmit: async (itemId) => {
      const target = itemId
        ? ctx.repo.getItem(itemId)
        : ctx.repo.listItems({ kind: 'assignment', done: false, dueAfter: now.toISOString(), limit: 1 })[0];
      if (target) elearning.submit(target.sourceId);
      await ctx.syncAll(now, { force: true });
      await ctx.engine.tick(now);
    },
  });
  await server.start();
  cleanups.push(() => server.stop());

  registerIpc(ctx, {
    auth: { requestLogin: async () => undefined } as never,
    window: () => null,
    demo: { elearning, mail },
    companion: server,
    secrets: { setMailPassword: () => undefined, hasMailPassword: () => false },
    restartScheduler: () => undefined,
  });

  const base = `http://127.0.0.1:${server.port}`;
  return { ctx, elearning, mail, server, base };
}

describe('局域网手机伴侣与演示推进', () => {
  it('二维码编码器输出合法矩阵与 SVG', () => {
    const url = 'http://192.168.1.23:38421/?pair=AB12CD';
    const matrix = encodeQrMatrix(url);
    expect(matrix.length).toBeGreaterThanOrEqual(25);
    expect(matrix.length).toBe(matrix[0]!.length);
    // 左上角定位图形 7x7 外框检查
    expect(matrix[0]![0]).toBe(true);
    expect(matrix[0]![6]).toBe(true);
    expect(matrix[6]![0]).toBe(true);
    expect(matrix[3]![3]).toBe(true);
    const svg = renderQrSvg(url);
    expect(svg).toContain('<svg ');
    expect(svg).toContain('</svg>');
  });

  it('未配对访问被拦截；扫码一次性配对后可读今日、决策与 SSE，移除设备立即失效', async () => {
    const { server, base, ctx } = await setupCompanion();

    // 1. 手机网页与健康检查可访问，受保护 API 返回 401
    const htmlRes = await fetch(`${base}/`);
    expect(htmlRes.status).toBe(200);
    expect(await htmlRes.text()).toContain('DAWN 旦知');

    const unauth = await fetch(`${base}/api/today`);
    expect(unauth.status).toBe(401);

    // 2. 生成一次性配对码并完成配对
    const pairing = server.createPairing();
    expect(pairing.code).toHaveLength(6);
    expect(pairing.qrSvg).toContain('<svg');

    const pairRes = await fetch(`${base}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pairing.code, deviceName: '测试 iPhone' }),
    });
    expect(pairRes.status).toBe(200);
    const { token, deviceId } = await pairRes.json() as { token: string; deviceId: string };
    expect(token).toBeTruthy();

    // 同一配对码不可复用
    const replay = await fetch(`${base}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pairing.code }),
    });
    expect(replay.status).toBe(401);

    // 数据库里不存明文令牌
    const storedRaw = JSON.stringify(ctx.repo.getKv('companion_devices', []));
    expect(storedRaw).not.toContain(token);

    // 3. 携带 Bearer token 读取今日与决策摘要
    const authHeaders = { Authorization: `Bearer ${token}` };
    const todayRes = await fetch(`${base}/api/today`, { headers: authHeaders });
    expect(todayRes.status).toBe(200);
    const today = await todayRes.json() as { deadlines: { title: string }[] };
    expect(today.deadlines.some((d) => d.title.includes('Lab 5'))).toBe(true);

    const decRes = await fetch(`${base}/api/decisions`, { headers: authHeaders });
    expect(decRes.status).toBe(200);
    const dec = await decRes.json() as { budget: number; interrupted: number };
    expect(dec.budget).toBeGreaterThan(0);

    // 4. SSE 实时推送在 1 秒内送达手机
    const ac = new AbortController();
    const sseRes = await fetch(`${base}/api/events?token=${encodeURIComponent(token)}`, { signal: ac.signal });
    expect(sseRes.status).toBe(200);
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await reader.read();
    expect(decoder.decode(firstChunk.value)).toContain('event: connected');

    const nextRead = reader.read();
    server.broadcast('chat:message', { id: 'msg-live', content: 'Lab 5 提醒到达' });
    const pushed = await nextRead;
    expect(decoder.decode(pushed.value)).toContain('Lab 5 提醒到达');
    ac.abort();

    // 5. 移除设备后令牌立即失效
    server.revokeDevice(deviceId);
    const revoked = await fetch(`${base}/api/today`, { headers: authHeaders });
    expect(revoked.status).toBe(401);
  });

  it('手机页面的插画和图标不用配对也能取到，内容是真的图片', async () => {
    const { base } = await setupCompanion();
    const html = await (await fetch(`${base}/`)).text();
    expect(html).toContain('<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />');
    const isImage = (type: string, b: Buffer) => type === 'image/webp'
      ? b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP'
      : b.subarray(1, 4).toString() === 'PNG';
    const assets = [
      ['/assets/campus.webp', 'image/webp'], ['/assets/campus-dusk.webp', 'image/webp'], ['/assets/empty-deadline.webp', 'image/webp'],
      ['/assets/apple-touch-icon.png', 'image/png'], ['/assets/icon-64.png', 'image/png'],
    ] as const;
    for (const [path, type] of assets) {
      const res = await fetch(base + path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get('content-type'), path).toBe(type);
      expect(isImage(type, Buffer.from(await res.arrayBuffer())), path).toBe(true);
    }
    // 资源表用 Map 查，原型上的名字不会被当成图片
    const odd = await fetch(`${base}/assets/constructor`);
    expect(odd.headers.get('content-type') ?? '').not.toMatch(/^image\//);
  });

  it('演示「到提醒时间」触发带快捷按钮的主动提醒，手机点「已交」完成闭环；演示资源库非空', async () => {
    const { ctx, server, base } = await setupCompanion();
    expect(ctx.repo.listResources().length).toBeGreaterThanOrEqual(3);

    // 触发「到提醒时间」一键推进
    const triggerReminder = ipcHandlers.get('dev.demoTriggerReminder')!;
    await triggerReminder(undefined);

    const messages = ctx.repo.recentMessages(20);
    const reminderMsg = messages.find((m) => m.role === 'assistant' && m.actions.some((a) => a.action === 'submitted'));
    expect(reminderMsg).toBeDefined();
    expect(reminderMsg!.actions.map((a) => a.label)).toEqual(['好', '稍后', '已交']);

    // 配对手机并点击「已交」
    const pairing = server.createPairing();
    const { token } = await (await fetch(`${base}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pairing.code }),
    })).json() as { token: string };

    const actRes = await fetch(`${base}/api/messages/${encodeURIComponent(reminderMsg!.id)}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'submitted' }),
    });
    expect(actRes.status).toBe(200);

    // Lab 5 已核实提交
    const lab5 = ctx.repo.listItems({ kind: 'assignment', query: 'Lab 5' })[0]!;
    expect(lab5.done).toBe(true);
  });

  it('快速收集接口可解析群通知（缺项标待确认）并确认写入课程目标', async () => {
    const { ctx, server, base } = await setupCompanion();
    const fallback = parseCaptureTextFallback('各位同学，下周三前交实验报告', ['数据结构', '线性代数']);
    expect(fallback.missing).toContain('课程');
    expect(fallback.missing).toContain('提交方式');
    expect(fallback.dueAt).toBeTruthy();

    const pairing = server.createPairing();
    const { token } = await (await fetch(`${base}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pairing.code }),
    })).json() as { token: string };
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const parseRes = await fetch(`${base}/api/capture/parse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: '各位同学，数据结构下周三晚上 11 点前交 Lab 6 实验报告，打包 zip 上传 eLearning。' }),
    });
    expect(parseRes.status).toBe(200);
    const draft = await parseRes.json() as { course?: string; title: string; dueAt?: string; method?: string; missing: string[] };
    expect(draft.course).toBe('数据结构');
    expect(draft.method).toContain('eLearning');
    expect(draft.dueAt).toBeTruthy();

    const confirmRes = await fetch(`${base}/api/capture/confirm`, {
      method: 'POST',
      headers,
      body: JSON.stringify(draft),
    });
    expect(confirmRes.status).toBe(200);
    const saved = await confirmRes.json() as { ok: boolean; task: { id: string; title: string } };
    expect(saved.ok).toBe(true);
    expect(ctx.repo.listTasks().some((t) => t.id === saved.task.id)).toBe(true);
  });

  it('手机推送通道（飞书/企微/Server酱）仅发送精简摘要并校验地址合法性', async () => {
    const { sendPushNotification, sanitizePushSummary } = await import('../src/main/companion/push');
    const summary = sanitizePushSummary('第一行提醒\n第二行补充\n第三行邮件长正文不应外传'.repeat(10), 40);
    expect(summary.length).toBeLessThanOrEqual(40);

    const calls: { url: string; body: string }[] = [];
    const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    await sendPushNotification(
      { enabled: true, provider: 'feishu', target: 'https://open.feishu.cn/open-apis/bot/v2/hook/abc-123' },
      { title: 'DAWN 提醒', body: 'Lab 5 还有 3 小时截止' },
      mockFetch,
    );
    expect(calls[0]!.url).toContain('open.feishu.cn');
    expect(calls[0]!.body).toContain('Lab 5 还有 3 小时截止');

    await sendPushNotification(
      { enabled: true, provider: 'wecom', target: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xyz-789' },
      { title: 'DAWN 提醒', body: 'Lab 5 还有 3 小时截止' },
      mockFetch,
    );
    expect(calls[1]!.url).toContain('qyapi.weixin.qq.com');

    await sendPushNotification(
      { enabled: true, provider: 'serverchan', target: 'SCT1234567890abcdef' },
      { title: 'DAWN 提醒', body: 'Lab 5 还有 3 小时截止' },
      mockFetch,
    );
    expect(calls[2]!.url).toBe('https://sctapi.ftqq.com/SCT1234567890abcdef.send');

    await expect(sendPushNotification(
      { enabled: true, provider: 'feishu', target: 'https://evil.example.com/hook' },
      { title: 'x', body: 'y' },
      mockFetch,
    )).rejects.toThrow('飞书');
  });
});
