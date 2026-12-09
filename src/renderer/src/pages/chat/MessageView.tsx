import { useRef, useState } from 'react';
import { BrandMark } from '../../theme/DawnIcons';
import type { CardRef, ChatMessage } from '../../../../shared/types';
import type { Page } from '../../App';
import { api, fmtTime } from '../../api';
import { ChatMarkdown } from './ChatMarkdown';
import { ChatReference } from './ChatReference';
import { TaskCard, extractMessageDeliverables } from './task-card';
import { TOOL_LABELS, ToolLine, ToolStepList } from './tool-steps';

export { TOOL_LABELS, ToolLine, ToolStepList, TaskCard };

export function MessageView({ message, assistantName, highlighted, open, goto, busy }: {
  message: ChatMessage; assistantName: string; highlighted?: boolean; open: (ref: CardRef) => void; goto?: (page: Page) => void; busy: boolean;
}) {
  const [pending, setPending] = useState('');
  const actionLock = useRef(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const { deliverables, sourceRefs, extraCards } = extractMessageDeliverables(message);
  const action = async (key: string, run: () => Promise<unknown>) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setPending(key); setError('');
    try { await run(); }
    catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      setError(key.startsWith('undo:') && /已.*修改|无法撤销|不能撤销|不存在|更新|工单|本轮|权限/.test(message) ? message.replace(/^Error invoking remote method '[^']+': Error: /, '') : '暂时无法完成，请稍后重试。');
    } finally { actionLock.current = false; setPending(''); }
  };
  const undo = (ref: CardRef) => {
    if (busy || pending) return;
    if (!window.confirm(`撤销「${ref.title}」？这会移除助理创建的这项本地结果；已经修改过的内容会保留。`)) return;
    void action(`undo:${ref.type}:${ref.id}`, () => api.chat.undoResult(message.id, ref.type, ref.id));
  };
  return <article className={`msg ${message.role}${highlighted ? ' msg--target' : ''}`} data-message-id={message.id} tabIndex={highlighted ? -1 : undefined} aria-label={highlighted ? '通知定位的消息' : undefined}>
    <div className="meta">{message.role === 'assistant' && <BrandMark className="speaker-mark" />}{message.role === 'user' ? '你' : assistantName} · {fmtTime(message.createdAt)}{message.proactive && <span className="tag">主动</span>}</div>
    {message.toolCalls.length > 0 && <ToolStepList tools={message.toolCalls} defaultCollapsed={deliverables.length > 0} />}
    {deliverables.map(({ card, toolIndex, key }) => (
      <TaskCard key={key} messageId={message.id} toolIndex={toolIndex} card={card} sourceRefs={sourceRefs} open={open} goto={goto} busy={busy} />
    ))}
    {!!message.refs.length && <div className="refs">{message.refs.map((ref) => <ChatReference key={`${ref.type}-${ref.id}`} reference={ref} open={open} />)}</div>}
    {message.content && <div className="bubble">{message.role === 'assistant' ? <ChatMarkdown text={message.content} /> : message.content}</div>}
    {!!extraCards.length && <div className="cards">{extraCards.map((ref) => <ChatReference key={`${ref.type}-${ref.id}`} reference={ref} card open={open} undo={ref.undoToken ? () => undo(ref) : undefined} undoDisabled={busy || !!pending} undoPending={pending === `undo:${ref.type}:${ref.id}`} />)}</div>}
    {!!message.actions.length && <div className="actions">{message.actions.map((item, index) => <button type="button" key={`${item.action}-${index}`} disabled={busy || !!pending || item.used} onClick={() => void action(`quick:${index}`, () => api.chat.quickAction(message.id, item.action, item.payload))}>{pending === `quick:${index}` ? '处理中…' : item.used ? `${item.label} · 已处理` : item.label}</button>)}</div>}
    {message.role === 'assistant' && <div className="message-tools"><button type="button" className="ghost" disabled={!!pending} onClick={() => void action('copy', async () => { await api.copyText(message.content); setCopied(true); })}>{copied ? '已复制' : '复制回答'}</button></div>}
    {error && <div className="chat-error" role="alert">{error}</div>}
  </article>;
}
