import { useEffect, useRef, useState } from 'react';
import type { CardRef, FeedCard } from '../../../shared/types';
import { api, fmtRelative } from '../api';
import { LineIcon, Pictogram, type PictogramName } from '../theme/DawnIcons';
import { EmptyState } from '../components/EmptyState';

const FILTERS = [
  { key: '', label: '全部' },
  { key: 'assignment', label: '课程' },
  { key: 'course_mail', label: '课程邮件' },
  { key: 'mail_action', label: '待处理邮件' },
  { key: 'opportunity', label: '活动与机会' },
  { key: 'campus_notice', label: '学校通知' },
  { key: 'news', label: '资讯' },
  { key: 'suggest_ticket', label: '建议' },
];
const TYPE_ICON: Record<string, PictogramName> = { assignment: 'brief', announcement: 'brief', course_mail: 'mail', mail_action: 'mail', opportunity: 'goal', campus_notice: 'schedule', news: 'library', replay: 'library', insight: 'chat', suggest_ticket: 'chat' };
const TYPE_LABEL: Record<string, string> = { assignment: '作业', announcement: '课程公告', course_mail: '课程邮件', mail_action: '待处理邮件', opportunity: '活动与机会', campus_notice: '学校通知', news: '资讯', replay: '课程回放', insight: '发现', suggest_ticket: '建议' };

/** 动态（PRD §5.2）：助理推给你的卡片，每张都说明理由，可以引用到对话 */
export function FeedPage({ quote, focus }: { quote: (r: CardRef) => void; focus?: { id: string } | null }) {
  const [cards, setCards] = useState<FeedCard[]>([]);
  const [filter, setFilter] = useState('');
  const [actionError, setActionError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState('');
  const [webOn, setWebOn] = useState(true);
  useEffect(() => { void api.settings.get().then((s) => setWebOn(s.webCuration !== false)).catch(() => undefined); }, []);
  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshNote('');
    try {
      const r = await api.feed.refresh();
      setRefreshNote(r.skipped === '没有配置模型' ? '整理动态需要先在「设置 → 模型」配置模型。' : r.campus + r.news ? `新整理了 ${r.campus + r.news} 条。` : '暂时没有新的值得推荐的内容。');
      load();
    } catch {
      setRefreshNote('这次没有整理成功，稍后再试。');
    } finally {
      setRefreshing(false);
    }
  };
  const load = () => void api.feed.list({ type: filter || undefined, includeId: focus?.id }).then(setCards);
  useEffect(() => { load(); return api.on('feed:changed', load); }, [filter, focus]);
  const target = useRef<HTMLElement>(null);
  const appliedFocus = useRef<typeof focus>(null);
  useEffect(() => { if (focus) setFilter(''); }, [focus]);
  useEffect(() => {
    if (!focus || focus === appliedFocus.current || !target.current) return;
    appliedFocus.current = focus;
    target.current.focus({ preventScroll: true });
    target.current.scrollIntoView({ block: 'center' });
  }, [focus, cards]);
  const [dismissCard, setDismissCard] = useState<FeedCard | null>(null);
  const [reason, setReason] = useState('这门课不关心');
  const [otherReason, setOtherReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dismissCard) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [dismissCard]);

  const dismiss = async () => {
    if (!dismissCard || saving) return;
    setSaving(true);
    setError('');
    try {
      const feedback = reason === '其他' ? otherReason.trim() || '其他' : reason;
      await api.feed.dismiss(dismissCard.id, `${feedback}（对应动态：${dismissCard.title}）`);
      setDismissCard(null);
      load();
    } catch {
      setError('未能保存反馈，请稍后重试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page feed-page">
      <header className="page-header">
        <div><h1>动态</h1><p className="page-lede">课程、邮箱、学校通知和讲座里值得你看一眼的事。</p></div>
        <div className="page-dateline"><b>{cards.length}</b><span>条</span></div>
      </header>
      <div className="filters page-tabs" aria-label="按类型筛选">{FILTERS.map((f) => <button key={f.key} type="button" className={filter === f.key ? 'chip active' : 'chip'} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>)}</div>
      <div className="feed-tools">
        <button type="button" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? '正在整理…' : '整理一下动态'}</button>
        <label className="muted" title="开启后，旦旦每隔几小时按你的兴趣联网搜索资讯，只把检索词发给必应搜索">
          <input type="checkbox" checked={webOn} onChange={(e) => { const on = e.target.checked; setWebOn(on); void api.settings.set({ webCuration: on }); }} /> 联网找资讯
        </label>
        {refreshNote && <span className="muted" role="status">{refreshNote}</span>}
      </div>
      {actionError && <p role="alert" className="chat-error">{actionError}</p>}
      {cards.length === 0 && <EmptyState art="feed">暂时没有新动态。旦旦会替你盯着 eLearning、邮箱、学校通知和讲座，白天每隔几小时还会按你的兴趣整理一批资讯；也可以点「整理一下动态」。</EmptyState>}
      <div className="feed">
        {cards.map((c) => (
          <article key={c.id} className={focus?.id === c.id ? 'feed-card reference-highlight' : 'feed-card'} ref={focus?.id === c.id ? target : undefined} tabIndex={focus?.id === c.id ? -1 : undefined}>
            <span className="feed-pic" aria-hidden="true"><Pictogram name={TYPE_ICON[c.type] ?? 'brief'} /></span>
            <div className="feed-head"><span className="feed-kicker">{TYPE_LABEL[c.type] ?? '动态'}</span><span className="muted">{fmtRelative(c.createdAt)}</span></div>
            <h2 className="feed-title">{c.title}</h2>
            {c.body && <p>{c.body}</p>}
            <div className="reason">{c.reason}</div>
            {c.done && <div className="done"><LineIcon name="check" />{c.done}</div>}
            <div className="actions">
              <button onClick={() => quote({ type: 'feed', id: c.id, title: c.title })}>引用到对话</button>
              {c.actions.filter((a) => a.action !== 'quote' && a.action !== 'dismiss' && (!['accept_ticket', 'mark_done', 'add_to_plan'].includes(a.action) || c.status !== 'accepted')).map((a) => (
                <button key={a.label} className="primary" onClick={() => { setActionError(''); void api.feed.act(c.id, a.action).then(load).catch(() => { setActionError('暂时无法执行该操作。该建议可能已处理。'); load(); }); }}>{a.label}</button>
              ))}
              <button className="ghost" onClick={() => { setReason('这门课不关心'); setOtherReason(''); setError(''); setDismissCard(c); }}>不感兴趣</button>
            </div>
          </article>
        ))}
      </div>
      <dialog ref={dialogRef} className="feedback-dialog" aria-labelledby="feedback-title" onCancel={(e) => { if (saving) e.preventDefault(); }} onClose={() => setDismissCard(null)}>
        <form onSubmit={(e) => { e.preventDefault(); void dismiss(); }}>
          <h2 id="feedback-title">为什么不感兴趣？</h2>
          <p className="muted">选择原因，帮助旦旦了解你的偏好。</p>
          <p className="feedback-title">{dismissCard?.title}</p>
          <fieldset disabled={saving}>
            <legend>反馈原因</legend>
            {['这门课不关心', '这类通知不想看', '其他'].map((option) => (
              <label className="feedback-option" key={option}>
                <input type="radio" name="dismiss-reason" value={option} checked={reason === option} onChange={() => setReason(option)} />
                {option}
              </label>
            ))}
            {reason === '其他' && <textarea aria-label="补充原因（可选）" placeholder="补充原因（可选）" maxLength={300} rows={3} value={otherReason} onChange={(e) => setOtherReason(e.target.value)} />}
          </fieldset>
          {error && <p className="feedback-error" role="alert">{error}</p>}
          <div className="actions feedback-actions">
            <button type="button" disabled={saving} onClick={() => setDismissCard(null)}>取消</button>
            <button type="submit" className="primary" disabled={saving}>{saving ? '保存中…' : '确认反馈'}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
