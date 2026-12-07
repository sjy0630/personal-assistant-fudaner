import { useEffect, useState } from 'react';
import type { CompanionPairing, CompanionStatus, PushChannelConfig } from '../../../../shared/types';
import { api, fmtTime } from '../../api';
import { Feedback, Loading, useLoad, useTask, type PanelProps } from './support';
import styles from './Settings.module.css';

const DEFAULT_PUSH: PushChannelConfig = { enabled: false, provider: 'feishu', target: '' };

export function MobileSettings({ onDirty, onBusy }: PanelProps) {
  const loaded = useLoad(async () => ({
    companion: await api.companion.status(),
    settings: await api.settings.get(),
  }));
  const [status, setStatus] = useState<CompanionStatus | null>(null);
  const [pairing, setPairing] = useState<CompanionPairing | null>(null);
  const [push, setPush] = useState<PushChannelConfig>(DEFAULT_PUSH);
  const [savedPush, setSavedPush] = useState<PushChannelConfig>(DEFAULT_PUSH);
  const task = useTask(onBusy);

  useEffect(() => {
    if (loaded.value) {
      setStatus(loaded.value.companion);
      const p = loaded.value.settings.push ?? DEFAULT_PUSH;
      setPush(p);
      setSavedPush(p);
    }
  }, [loaded.value]);
  useEffect(
    () => onDirty(push.enabled !== savedPush.enabled || push.provider !== savedPush.provider || push.target !== savedPush.target),
    [push, savedPush, onDirty],
  );

  if (!status) return <Loading error={loaded.error} retry={loaded.retry} />;

  const toggle = async (enabled: boolean) => {
    await task.run(
      'toggle',
      async () => {
        const next = await api.companion.setEnabled(enabled);
        setStatus(next);
        if (!enabled) setPairing(null);
      },
      enabled ? '局域网手机伴侣服务已开启。' : '局域网手机伴侣服务已关闭。',
    );
  };

  const generateQr = async () => {
    await task.run(
      'pair',
      async () => {
        const nextPair = await api.companion.createPairing();
        const nextStatus = await api.companion.status();
        setPairing(nextPair);
        setStatus(nextStatus);
      },
      '配对二维码已生成，5 分钟内有效。',
    );
  };

  const revoke = async (id: string) => {
    await task.run(
      `revoke:${id}`,
      async () => {
        const next = await api.companion.revokeDevice(id);
        setStatus(next);
      },
      '已移除该配对设备。',
    );
  };

  const savePush = async () => {
    await task.run(
      'savePush',
      async () => {
        const next: PushChannelConfig = { ...push, target: push.target.trim() };
        await api.settings.set({ push: next });
        setPush(next);
        setSavedPush(next);
      },
      '手机推送通道配置已保存。',
    );
  };

  const testPush = async () => {
    await task.run(
      'testPush',
      async () => {
        await api.companion.testPush({ ...push, target: push.target.trim() });
      },
      '测试通知已发送，请在手机端查收。',
    );
  };

  const placeholder = push.provider === 'feishu'
    ? 'https://open.feishu.cn/open-apis/bot/v2/hook/...'
    : push.provider === 'wecom'
      ? 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...'
      : '填写 Server酱 SendKey（如 SCT123456...）';

  return (
    <>
      <fieldset className={styles.form} disabled={!!task.busy}>
        <section className={styles.section}>
          <h2>局域网手机伴侣</h2>
          <p className={styles.hint}>
            所有数据和智能体仍留在当前电脑；手机在同一局域网（校园网如禁用设备互访，建议改用手机热点）下扫码即可查看今日、接收实时提醒、快速收集通知并点击「已交」触发桌面闭环。
          </p>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={status.enabled}
              onChange={(e) => void toggle(e.target.checked)}
            />
            开启局域网手机伴侣服务（默认关闭）
          </label>
          {status.running && status.urls.length > 0 && (
            <p className={styles.hint}>
              局域网地址：<code>{status.urls.join('  /  ')}</code>
            </p>
          )}
          <div className={styles.actions}>
            <button type="button" onClick={() => void generateQr()}>
              {task.busy === 'pair' ? '生成中…' : pairing ? '刷新配对二维码' : '生成配对二维码'}
            </button>
            <button
              type="button"
              onClick={() => void task.run('refresh', async () => setStatus(await api.companion.status()), '状态已刷新。')}
            >
              刷新设备列表
            </button>
          </div>
          {pairing && (
            <div style={{ marginTop: 16, display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
              <div
                style={{ width: 176, height: 176, padding: 8, background: '#fff', borderRadius: 12, border: '1px solid var(--border, #e4dacb)' }}
                dangerouslySetInnerHTML={{ __html: pairing.qrSvg }}
              />
              <div>
                <div><strong>手机扫码自动配对</strong></div>
                <p className={styles.hint} style={{ margin: '6px 0' }}>
                  手动配对码：<code style={{ fontSize: 16, fontWeight: 700, letterSpacing: '0.12em' }}>{pairing.code}</code>
                </p>
                <p className={styles.hint} style={{ margin: '6px 0', wordBreak: 'break-all' }}>
                  链接：<code>{pairing.url}</code>
                </p>
                <p className={styles.hint} style={{ margin: '6px 0' }}>
                  一次性有效，过期时间：{fmtTime(pairing.expiresAt)}
                </p>
              </div>
            </div>
          )}
        </section>

        <section className={styles.section}>
          <h2>已配对设备（{status.devices.length}）</h2>
          {status.devices.length === 0 ? (
            <p className={styles.hint}>暂无已配对手机。点击上方「生成配对二维码」后用手机扫码即可。</p>
          ) : (
            status.devices.map((d) => (
              <div className={styles.tool} key={d.id}>
                <div>
                  <strong>{d.name}</strong>
                  <p className={styles.hint}>
                    配对时间 {fmtTime(d.createdAt)} · 最近活跃 {fmtTime(d.lastSeenAt)}
                  </p>
                </div>
                <button type="button" onClick={() => void revoke(d.id)}>
                  移除设备
                </button>
              </div>
            ))
          )}
        </section>

        <section className={styles.section}>
          <h2>手机通知推送通道（离开局域网也能收提醒）</h2>
          <p className={styles.hint}>
            仅推送主动引擎判定为「必须打扰」的精简摘要，绝不外传邮件正文；默认关闭，由你手动开启。
          </p>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={push.enabled}
              onChange={(e) => { setPush({ ...push, enabled: e.target.checked }); task.clear(); }}
            />
            启用手机通知推送
          </label>
          <label className={styles.field}>
            <span>推送通道</span>
            <select
              value={push.provider}
              onChange={(e) => { setPush({ ...push, provider: e.target.value as PushChannelConfig['provider'] }); task.clear(); }}
            >
              <option value="feishu">飞书机器人 Webhook</option>
              <option value="wecom">企业微信机器人 Webhook</option>
              <option value="serverchan">Server酱（SendKey）</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>{push.provider === 'serverchan' ? 'SendKey' : 'Webhook 地址'}</span>
            <input
              type="password"
              value={push.target}
              placeholder={placeholder}
              onChange={(e) => { setPush({ ...push, target: e.target.value }); task.clear(); }}
            />
          </label>
          <div className={styles.actions}>
            <button type="button" className="primary" onClick={() => void savePush()}>
              {task.busy === 'savePush' ? '保存中…' : '保存推送配置'}
            </button>
            <button type="button" disabled={!push.target.trim()} onClick={() => void testPush()}>
              {task.busy === 'testPush' ? '发送中…' : '发送测试通知'}
            </button>
          </div>
        </section>
      </fieldset>
      <Feedback {...task} />
    </>
  );
}
