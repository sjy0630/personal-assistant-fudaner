import { useCallback, useEffect, useState } from 'react';
import type { CompanionPairing, CompanionStatus, PushChannelConfig } from '../../../../shared/types';
import { api, fmtTime } from '../../api';
import { Feedback, Loading, same, useTask, type PanelProps } from './support';
import styles from './Settings.module.css';

const DEFAULT_PUSH: PushChannelConfig = { enabled: false, provider: 'feishu', target: '' };

const PUSH_PROVIDERS: ReadonlyArray<{
  key: PushChannelConfig['provider'];
  label: string;
  placeholder: string;
  guide: string;
}> = [
  {
    key: 'feishu',
    label: '飞书机器人',
    placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
    guide: '在飞书群设置 → 群机器人 → 添加「自定义机器人」，复制 Webhook 地址粘贴到下方即可。',
  },
  {
    key: 'wecom',
    label: '企业微信机器人',
    placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...',
    guide: '在企业微信群添加「群机器人」，复制生成的 Webhook 地址粘贴到下方即可。',
  },
  {
    key: 'serverchan',
    label: 'Server酱（微信服务号）',
    placeholder: 'SCTxxxxxxxxxxxxxxxx',
    guide: '登录 sct.ftqq.com 绑定微信服务号，复制页面上的 SendKey（以 SCT 开头）粘贴到下方即可。',
  },
];

function annotateBaseUrl(url: string): string {
  if (/\/\/(192\.168\.|172\.20\.10\.)/.test(url)) return `${url}（推荐 · 局域网 / 手机热点）`;
  if (/\/\/198\.18\./.test(url)) return `${url}（代理虚拟网卡，手机无法直连）`;
  return url;
}

export function MobileSettings({ onDirty, onBusy }: PanelProps) {
  const [status, setStatus] = useState<CompanionStatus | null>(null);
  const [selectedBaseUrl, setSelectedBaseUrl] = useState('');
  const [pairing, setPairing] = useState<CompanionPairing | null>(null);
  const [push, setPush] = useState<PushChannelConfig>(DEFAULT_PUSH);
  const [savedPush, setSavedPush] = useState<PushChannelConfig>(DEFAULT_PUSH);
  const [loadError, setLoadError] = useState(false);
  const [copied, setCopied] = useState(false);
  const task = useTask(onBusy);

  const loadAll = useCallback(async () => {
    setLoadError(false);
    try {
      const [st, settings] = await Promise.all([api.companion.status(), api.settings.get()]);
      setStatus(st);
      const defaultBase = st.urls[0] ?? '';
      setSelectedBaseUrl((prev) => (prev && st.urls.includes(prev) ? prev : defaultBase));
      const p = settings.push ?? DEFAULT_PUSH;
      setPush(p);
      setSavedPush(p);
      if (st.enabled && st.running) {
        const pair = await api.companion.createPairing(defaultBase || undefined).catch(() => null);
        if (pair) setPairing(pair);
      }
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const off = api.on('companion:changed', () => {
      void api.companion.status().then((next) => {
        setStatus(next);
        setSelectedBaseUrl((prev) => (prev && next.urls.includes(prev) ? prev : (next.urls[0] ?? '')));
      }).catch(() => undefined);
    });
    return off;
  }, [loadAll]);

  useEffect(() => {
    onDirty(!same(push, savedPush));
  }, [push, savedPush, onDirty]);

  if (!status) return <Loading error={loadError} retry={() => void loadAll()} />;

  const toggle = async (enabled: boolean) => {
    await task.run(
      'toggle',
      async () => {
        const next = await api.companion.setEnabled(enabled);
        setStatus(next);
        if (enabled && next.running) {
          const base = next.urls[0] ?? '';
          setSelectedBaseUrl(base);
          const nextPair = await api.companion.createPairing(base || undefined);
          setPairing(nextPair);
        } else {
          setPairing(null);
        }
      },
      enabled ? '局域网手机伴侣已开启，直接用手机扫码即可连接。' : '局域网手机伴侣服务已关闭。',
    );
  };

  const generateQr = async (baseOverride?: string) => {
    const targetBase = baseOverride ?? selectedBaseUrl;
    await task.run(
      'pair',
      async () => {
        const nextPair = await api.companion.createPairing(targetBase || undefined);
        const nextStatus = await api.companion.status();
        setPairing(nextPair);
        setStatus(nextStatus);
      },
      '已刷新一次性配对二维码（5 分钟内有效）。',
    );
  };

  const revoke = async (id: string, name: string) => {
    await task.run(
      `revoke:${id}`,
      async () => {
        const next = await api.companion.revokeDevice(id);
        setStatus(next);
      },
      `已移除设备「${name}」，其手机端令牌已立即失效。`,
    );
  };

  const revokeAll = async () => {
    if (!window.confirm('确认断开全部已配对手机？断开后旧设备的实时连接与令牌将立即失效。')) return;
    await task.run(
      'revokeAll',
      async () => {
        const next = await api.companion.revokeAllDevices();
        setStatus(next);
        if (next.running) {
          setPairing(await api.companion.createPairing(selectedBaseUrl || undefined));
        }
      },
      '已断开全部移动设备并重置配对二维码。',
    );
  };

  const savePush = async () => {
    await task.run(
      'savePush',
      async () => {
        await api.settings.set({ push });
        const refreshed = await api.settings.get();
        const masked = refreshed.push ?? DEFAULT_PUSH;
        setPush(masked);
        setSavedPush(masked);
      },
      '手机推送设置已保存（密钥已自动脱敏回显）。',
    );
  };

  const testPush = async () => {
    await task.run(
      'testPush',
      async () => {
        await api.companion.testPush(push);
      },
      '测试通知已发出，请查看手机对应群聊或服务号消息。',
    );
  };

  const currentProvider = PUSH_PROVIDERS.find((p) => p.key === push.provider) ?? PUSH_PROVIDERS[0];
  const isMaskedTarget = push.target.startsWith('••••••');

  return (
    <>
      <fieldset className={styles.form} disabled={!!task.busy}>
        <section className={styles.section}>
          <h2>手机伴侣（局域网扫码轻入口）</h2>
          <p className={styles.hint}>
            无需安装额外 App，数据只在本地局域网流转。开启后手机扫码即可查看今日课表、对提醒一键点「已交」或右滑核实、随手问一句，或 30 秒把班级群通知收入目标。
          </p>

          <ol className={styles.mobileSteps}>
            <li>
              <strong>连接同一网络</strong>：手机与电脑连同一路由器 Wi-Fi；若复旦校园网开启了无线终端隔离，<strong>打开手机个人热点让电脑连上</strong>最稳妥。
            </li>
            <li>
              <strong>开启开关并扫码</strong>：勾选下方开关后，直接用手机系统相机或浏览器扫描二维码完成配对。
            </li>
            <li>
              <strong>双端实时闭环</strong>：手机上点「已交」，电脑端自动核实平台状态、取消提醒并更新课程目标进度。
            </li>
          </ol>

          <label className={styles.check}>
            <input
              type="checkbox"
              checked={status.enabled}
              onChange={(e) => void toggle(e.target.checked)}
            />
            <span>
              开启局域网手机伴侣服务
              {status.enabled && status.running
                ? `（运行中 · 端口 ${status.port}）`
                : '（默认关闭，仅已扫码配对的设备可访问）'}
            </span>
          </label>

          {status.running && !pairing && (
            <div className={styles.actions}>
              <button type="button" className="primary" onClick={() => void generateQr()}>
                {task.busy === 'pair' ? '生成中…' : '生成配对二维码'}
              </button>
            </div>
          )}

          {status.running && pairing && (
            <div className={styles.qrCard} data-testid="companion-qr-card">
              <div
                className={styles.qrBox}
                role="img"
                aria-label="手机伴侣扫码配对二维码"
                dangerouslySetInnerHTML={{ __html: pairing.qrSvg }}
              />
              <div className={styles.qrMeta}>
                <div className={styles.pairCodeBox}>
                  <span className={styles.pairCodeLabel}>6 位一次性配对码</span>
                  <strong className={styles.pairCodeValue}>{pairing.code}</strong>
                </div>

                {status.urls.length > 0 && (
                  <label className={styles.compactLabel}>
                    局域网配对地址（自动优先真实 Wi-Fi / 手机热点网卡）
                    <select
                      value={selectedBaseUrl || status.urls[0]}
                      onChange={(e) => {
                        const nextBase = e.target.value;
                        setSelectedBaseUrl(nextBase);
                        void generateQr(nextBase);
                      }}
                    >
                      {status.urls.map((u) => (
                        <option key={u} value={u}>
                          {annotateBaseUrl(u)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className={styles.pairUrlText}>
                  扫码链接：<code>{pairing.url}</code> · 有效期至 {fmtTime(pairing.expiresAt)}
                </div>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      void api.copyText(pairing.url).then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 2400);
                      });
                    }}
                  >
                    {copied ? '已复制配对链接' : '复制配对链接'}
                  </button>
                  <button type="button" onClick={() => void generateQr()}>
                    {task.busy === 'pair' ? '刷新中…' : '刷新配对二维码'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionTitleRow}>
            <h2>已配对设备（{status.devices.length}）</h2>
            {status.devices.length > 0 && (
              <button type="button" className="danger" onClick={() => void revokeAll()}>
                断开全部设备
              </button>
            )}
          </div>
          <p className={styles.hint}>
            手机扫码后会签发独立的设备访问令牌（本机仅存哈希值）。随时可移除设备，移除后该手机的实时连接立即失效。
          </p>
          {status.devices.length === 0 ? (
            <p className={styles.hint}>暂无已配对手机。开启上方开关并用手机扫码后，设备会实时出现在这里。</p>
          ) : (
            <div className={styles.statusRows}>
              {status.devices.map((d) => (
                <div className={styles.statusRow} key={d.id}>
                  <div>
                    <strong>{d.name}</strong>
                    <span className={d.online ? styles.onlineBadge : styles.offlineBadge}>
                      {d.online ? '在线同步中' : '离线'}
                    </span>
                    <p className={styles.hint} style={{ margin: '4px 0 0' }}>
                      配对时间：{fmtTime(d.createdAt)} · 最近活跃：{fmtTime(d.lastSeenAt)}
                    </p>
                  </div>
                  <button type="button" onClick={() => void revoke(d.id, d.name)}>
                    移除
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={styles.section}>
          <h2>手机主动通知通道（离开局域网也能收提醒）</h2>
          <p className={styles.hint}>
            只推送主动引擎判定为「必须打扰」的单行提醒摘要（如截止前 3 小时未交作业），绝不外发邮件正文或完整对话；界面默认对密钥脱敏，防止演示或录屏时泄漏。
          </p>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={push.enabled}
              onChange={(e) => { setPush({ ...push, enabled: e.target.checked }); task.clear(); }}
            />
            <span>启用手机主动通知推送（默认关闭）</span>
          </label>

          <h3>选择推送通道</h3>
          <div className={styles.options} role="radiogroup" aria-label="推送通道">
            {PUSH_PROVIDERS.map((p) => (
              <label key={p.key} className={push.provider === p.key ? styles.selected : ''}>
                <input
                  type="radio"
                  name="mobile-push-provider"
                  checked={push.provider === p.key}
                  onChange={() => {
                    const switching = push.provider !== p.key;
                    setPush({
                      ...push,
                      provider: p.key,
                      target: switching && push.target.startsWith('••••••') ? '' : push.target,
                    });
                    task.clear();
                  }}
                />
                {p.label}
              </label>
            ))}
          </div>

          <p className={styles.hint}>{currentProvider.guide}</p>

          <label>
            {push.provider === 'serverchan' ? 'Server酱 SendKey' : '机器人 Webhook 地址'}
            <div className={styles.secretRow}>
              <input
                type={isMaskedTarget ? 'text' : 'password'}
                value={push.target}
                placeholder={currentProvider.placeholder}
                onChange={(e) => { setPush({ ...push, target: e.target.value }); task.clear(); }}
              />
              {isMaskedTarget && (
                <button
                  type="button"
                  onClick={() => {
                    setPush({ ...push, target: '' });
                    task.clear();
                  }}
                >
                  重新填写
                </button>
              )}
            </div>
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
