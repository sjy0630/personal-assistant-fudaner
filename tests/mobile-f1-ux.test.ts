import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppContext } from '../src/main/app-context';
import { CompanionServer, rankLanInterfaces } from '../src/main/companion/server';
import { DemoElearningClient, DemoMailClient, demoLateMail, seedDemoProfile, seedDemoResources } from '../src/main/demo/demo';
import { nullChannels } from '../src/main/engine/channels';
import { registerIpc } from '../src/main/ipc';
import type { Settings } from '../src/shared/types';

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

describe('F1 手机端交互与设置页「手机」分区增强验证', () => {
  it('多网卡排序优先选择真实 Wi-Fi / 热点网段，将 Clash 198.18.* 与 WSL 虚拟网卡排在末尾', () => {
    const ranked = rankLanInterfaces({
      'vEthernet (WSL)': [{ address: '172.24.16.1', netmask: '255.255.240.0', family: 'IPv4', mac: '00:00:00:00:00:01', internal: false, cidr: '172.24.16.1/20' }],
      Meta: [{ address: '198.18.0.1', netmask: '255.254.0.0', family: 'IPv4', mac: '00:00:00:00:00:02', internal: false, cidr: '198.18.0.1/15' }],
      WLAN: [{ address: '172.20.10.2', netmask: '255.255.255.240', family: 'IPv4', mac: '00:00:00:00:00:03', internal: false, cidr: '172.20.10.2/28' }],
    });
    expect(ranked[0]).toBe('172.20.10.2');
    expect(ranked.slice(1)).toEqual(expect.arrayContaining(['172.24.16.1', '198.18.0.1']));
  });

  it('支持指定局域网地址生成配对码、跟踪设备 SSE 在线状态、一键断开全部设备及推送密钥脱敏', async () => {
    const now = new Date();
    const elearning = new DemoElearningClient(() => now);
    const mail = new DemoMailClient(() => now);
    mail.inject(demoLateMail(now));
    const ctx = new AppContext({ dbPath: ':memory:', channels: nullChannels, elearning: () => elearning, mail: () => mail });
    cleanups.push(() => ctx.close());
    ctx.repo.setSettings({
      demoMode: true,
      push: {
        enabled: true,
        provider: 'wecom',
        target: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=secret-key-9876',
      },
    });
    seedDemoProfile(ctx.repo);
    await ctx.start();
    await ctx.syncAll(now);
    seedDemoResources(ctx.repo);

    let companionChangedCount = 0;
    const postedMessages: unknown[] = [];
    const server = new CompanionServer({
      ctx,
      host: '127.0.0.1',
      port: 0,
      onCompanionChanged: () => { companionChangedCount++; },
      onMessagePosted: (msg) => { postedMessages.push(msg); },
      onDemoSubmit: async (itemId) => {
        const target = itemId ? ctx.repo.getItem(itemId) : undefined;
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

    // 1. settings.get 自动掩码 push.target，防止录屏泄漏
    const getSettings = ipcHandlers.get('settings.get')!;
    const setSettings = ipcHandlers.get('settings.set')!;
    const maskedSettings = (await getSettings(undefined)) as Settings;
    expect(maskedSettings.push?.target).toBe('••••••9876');

    // 未切换通道保存掩码值 -> 保留真实 Webhook
    await setSettings(undefined, { push: maskedSettings.push });
    expect(ctx.repo.getSettings().push?.target).toContain('secret-key-9876');

    // 切换通道但仍传旧掩码 -> 拒绝并提示重填
    await expect(
      setSettings(undefined, { push: { enabled: true, provider: 'feishu', target: '••••••9876' } }),
    ).rejects.toThrow(/重新填写/);

    // 2. 配对后连接 SSE -> 设备状态 online=true；直接调用 /api/items/:id/submit 核实闭环；一键断开全部设备立即下发 revoked
    const base = `http://127.0.0.1:${server.port}`;
    const createPairing = ipcHandlers.get('companion.createPairing')!;
    const pairing = (await createPairing(undefined, base)) as { code: string; url: string };
    expect(pairing.url.startsWith(`${base}/?pair=`)).toBe(true);

    const pairRes = await fetch(`${base}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pairing.code, deviceName: '铭杰真机' }),
    });
    const { token } = (await pairRes.json()) as { token: string };
    expect(companionChangedCount).toBeGreaterThan(0);

    const ac = new AbortController();
    const sseRes = await fetch(`${base}/api/events?token=${encodeURIComponent(token)}`, { signal: ac.signal });
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    await reader.read(); // connected
    expect(server.status().devices[0]?.online).toBe(true);

    // 直接通过 /api/items/:id/submit 提交 Lab 5
    const lab5 = ctx.repo.listItems({ kind: 'assignment', query: 'Lab 5' })[0]!;
    const subRes = await fetch(`${base}/api/items/${encodeURIComponent(lab5.id)}/submit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(subRes.status).toBe(200);
    expect(ctx.repo.getItem(lab5.id)?.done).toBe(true);
    expect(
      ctx.repo.recentMessages(10).some((m) => m.role === 'assistant' && /Lab 5.*交了/.test(m.content)),
    ).toBe(true);

    // 断开全部设备 -> SSE 收到 event: revoked，令牌立即 401
    const revokeAll = ipcHandlers.get('companion.revokeAllDevices')!;
    const nextChunkPromise = reader.read();
    await revokeAll(undefined);
    const allChunks: string[] = [];
    const c1 = await nextChunkPromise;
    if (c1.value) allChunks.push(decoder.decode(c1.value));
    while (!allChunks.join('').includes('event: revoked')) {
      const next = await reader.read();
      if (next.done) break;
      if (next.value) allChunks.push(decoder.decode(next.value));
    }
    expect(allChunks.join('')).toContain('event: revoked');
    ac.abort();

    const checkAfter = await fetch(`${base}/api/today`, { headers: { Authorization: `Bearer ${token}` } });
    expect(checkAfter.status).toBe(401);
  });
});
