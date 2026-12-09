import { useEffect, useRef, useState } from 'react';
import type { CardRef, FeedCard } from '../../../shared/types';
import { api, fmtRelative } from '../api';
import { CardMore, Deadline, OverviewCard } from '../components/OverviewCard';
import { useCurrentMinute } from '../components/TodayCard';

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
const PLATFORMS: Record<string, string> = {
  elearning: 'eLearning', mail: '学生邮箱', icourse: 'iCourse', web: '网页',
  notice: '学校通知', jwfw: '教务服务', demo: '演示数据', activity: '校园活动', manual: '手动记录', other: 'DAWN',
};
const TYPE_PLATFORM: Record<string, string> = {
  assignment: 'eLearning', announcement: 'eLearning', course_mail: '学生邮箱',
  mail_action: '学生邮箱', opportunity: '校园活动', campus_notice: '学校通知', news: '网页', replay: 'iCourse',
};

/** 动态（PRD §5.2）：助理推给你的卡片，每张都说明理由，可以引用到对话 */
export function FeedPage({ quote, focus }: { quote: (r: CardRef) => void; focus?: { id: string } | null }) {
  const now = useCurrentMinute();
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
  const load = () => void api.feed.list({ type: filter || undefined, includeId: focus?.id }).then(setCards).catch(() => setActionError('无法读取动态，请稍后重试。'));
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
    <div className="page">
      <header className="page-header">
        <h1>动态</h1>
        <div className="filters">{FILTERS.map((f) => <button key={f.key} className={filter === f.key ? 'chip active' : 'chip'} onClick={() => setFilter(f.key)}>{f.label}</button>)}</div>
      </header>
      <div className="feed-tools">
        <button type="button" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? '正在整理…' : '整理一下动态'}</button>
        <label className="muted" title="开启后，旦旦每隔几小时按你的兴趣联网搜索资讯，只把检索词发给必应搜索">
          <input type="checkbox" checked={webOn} onChange={(e) => { const on = e.target.checked; setWebOn(on); void api.settings.set({ webCuration: on }); }} /> 联网找资讯
        </label>
        {refreshNote && <span className="muted" role="status">{refreshNote}</span>}
      </div>
      {actionError && <p role="alert" className="chat-error">{actionError}</p>}
      {cards.length === 0 && <div className="empty"><p>{filter ? '这个分类暂时没有动态。' : '暂时没有新动态。'}</p><button disabled={refreshing} onClick={() => filter ? setFilter('') : void refresh()}>{filter ? '查看全部动态' : '整理一下动态'}</button></div>}
      <div className="feed">
        {cards.map((c) => {
          const actions = c.actions.filter((a) => a.action !== 'quote' && a.action !== 'dismiss' && (!['accept_ticket', 'mark_done', 'add_to_plan'].includes(a.action) || c.status !== 'accepted'));
          const [primary, ...more] = actions;
          const quoteCard = () => quote({ type: 'feed', id: c.id, title: c.title });
          const act = (action: string) => {
            setActionError('');
            void api.feed.act(c.id, action).then(load).catch(() => {
              setActionError('暂时无法执行该操作。该建议可能已处理。');
              load();
            });
          };
          const platform = c.platform ? PLATFORMS[c.platform] ?? c.platform : TYPE_PLATFORM[c.type] ?? 'DAWN';
          return (
          <OverviewCard key={c.id} heading={c.title} badge={platform} className={focus?.id === c.id ? 'feed-card reference-highlight' : 'feed-card'}
            ref={focus?.id === c.id ? target : undefined} tabIndex={focus?.id === c.id ? -1 : undefined}
            meta={<>{c.dueAt && c.status !== 'accepted' && <Deadline dueAt={c.dueAt} now={now} />}<time dateTime={c.createdAt}>{fmtRelative(c.createdAt)}</time></>}
            actions={<>
              <button type="button" className="primary" onClick={primary ? () => act(primary.action) : quoteCard}>{primary?.label ?? '引用到对话'}</button>
              <CardMore>
                  {primary && <button type="button" onClick={quoteCard}>引用到对话</button>}
                  {more.map((action) => <button type="button" key={action.action} onClick={() => act(action.action)}>{action.label}</button>)}
                  <button type="button" onClick={() => { setReason('这门课不关心'); setOtherReason(''); setError(''); setDismissCard(c); }}>不感兴趣</button>
              </CardMore>
            </>}
          >
            {c.body && <p>{c.body}</p>}
            <div className="reason">💡 {c.reason}</div>
            {c.done && <div className="done">✓ {c.done}</div>}
          </OverviewCard>
          );
        })}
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
