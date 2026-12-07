import type { PushChannelConfig } from '../../shared/types';

export interface PushPayload {
  title: string;
  body: string;
}

/** 推送正文脱敏与截断：只发精简摘要，不发长段邮件正文（符合本地优先隐私边界） */
export function sanitizePushSummary(body: string, maxLen = 140): string {
  const firstLine = body.replace(/\r/g, '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 2).join(' · ');
  return firstLine.length > maxLen ? `${firstLine.slice(0, maxLen - 1)}…` : firstLine;
}

function buildRequest(config: PushChannelConfig, payload: PushPayload): { url: string; init: RequestInit } {
  const title = payload.title.trim() || 'DAWN（旦知）提醒';
  const summary = sanitizePushSummary(payload.body);
  const target = config.target.trim();
  if (!target) throw new Error('请先填写推送通道地址或 SendKey。');

  if (config.provider === 'feishu') {
    if (!/^https:\/\/open\.(?:feishu\.cn|larksuite\.com)\/open-apis\/bot\/v2\/hook\/[\w-]+/u.test(target)) {
      throw new Error('请填写合法的飞书机器人 Webhook 地址（https://open.feishu.cn/open-apis/bot/v2/hook/…）。');
    }
    return {
      url: target,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          msg_type: 'text',
          content: { text: `【${title}】\n${summary}` },
        }),
      },
    };
  }

  if (config.provider === 'wecom') {
    if (!/^https:\/\/qyapi\.weixin\.qq\.com\/cgi-bin\/webhook\/send\?key=[\w-]+/u.test(target)) {
      throw new Error('请填写合法的企业微信机器人 Webhook 地址（https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=…）。');
    }
    return {
      url: target,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          msgtype: 'text',
          text: { content: `【${title}】\n${summary}` },
        }),
      },
    };
  }

  // Server酱（支持直接填 SendKey 或完整 https://sctapi.ftqq.com/<key>.send）
  const keyMatch = /^(?:https:\/\/sctapi\.ftqq\.com\/)?([A-Za-z0-9_-]{8,128})(?:\.send)?$/u.exec(target);
  if (!keyMatch) throw new Error('请填写合法的 Server酱 SendKey 或推送地址。');
  const url = `https://sctapi.ftqq.com/${keyMatch[1]!}.send`;
  const form = new URLSearchParams({ title, desp: summary });
  return {
    url,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
      body: form.toString(),
    },
  };
}

/** 发送手机通知推送（仅用于主动引擎判定为「必须打扰」的摘要或用户手动测试）。 */
export async function sendPushNotification(
  config: PushChannelConfig,
  payload: PushPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const { url, init } = buildRequest(config, payload);
  const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    throw new Error(`推送通道返回 HTTP ${res.status}，请检查 Webhook / SendKey 是否有效。`);
  }
}
