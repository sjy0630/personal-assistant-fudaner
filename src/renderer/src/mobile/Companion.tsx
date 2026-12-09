import { useEffect, useRef, useState } from 'react';
import type { TodayOverview } from '../../../shared/types';
import { Brand } from '../components/Brand';
import { Deadline, OverviewCard } from '../components/OverviewCard';
import { TodayCard, useCurrentMinute } from '../components/TodayCard';

export interface CollectionDraft {
  title: string;
  course: string;
  dueAt: string;
  submission: string;
}

export interface CompanionTask extends CollectionDraft { id: string }
export interface CompanionData { today: TodayOverview; tasks: CompanionTask[] }
export interface CompanionApi {
  load(): Promise<CompanionData>;
  parse(input: { text: string; image: File | null }): Promise<CollectionDraft>;
  confirm(draft: CollectionDraft): Promise<void>;
  act(id: string, action: 'later' | 'done'): Promise<void>;
}

const FIELDS = [
  { key: 'title', label: '任务', type: 'text' },
  { key: 'course', label: '课程', type: 'text' },
  { key: 'dueAt', label: '截止时间', type: 'datetime-local' },
  { key: 'submission', label: '提交方式', type: 'text' },
] as const;

export function Companion({ client, preview = false }: { client: CompanionApi; preview?: boolean }) {
  const [tab, setTab] = useState<'today' | 'collect'>('today');
  const [data, setData] = useState<CompanionData | null>(null);
  const [text, setText] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [draft, setDraft] = useState<CollectionDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const start = useRef<{ id: string; x: number; y: number } | null>(null);
  const now = useCurrentMinute();

  useEffect(() => {
    let active = true;
    void client.load().then((value) => { if (active) setData(value); }).catch(() => { if (active) setError('无法读取今日内容。'); });
    return () => { active = false; };
  }, [client]);
  useEffect(() => {
    if (!image) { setImageUrl(''); return; }
    const url = URL.createObjectURL(image);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try { await work(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '操作失败，请稍后重试。'); }
    finally { setBusy(false); }
  };
  const act = (id: string, action: 'later' | 'done') => void run(async () => {
    await client.act(id, action);
    setData(await client.load());
    setNotice(action === 'later' ? '已稍后处理' : '已完成');
  });

  return <div className="mobile-shell">
    <header className="mobile-header"><Brand />{preview && <p className="muted">演示预览 · 任务仅保存在当前页面</p>}</header>
    {error && <p className="feedback-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {tab === 'today' ? <section className="mobile-stack" aria-label="今日">
      {data ? <>
        <TodayCard today={data.today} />
        <h2>待处理任务</h2>
        {!data.tasks.length && <div className="overview-card"><p>今天没有待处理的任务。</p><button onClick={() => setTab('collect')}>收集一条通知</button></div>}
        {data.tasks.map((task) => <OverviewCard key={task.id} heading={task.title} badge={task.course || '快速收集'} className="swipe-card"
          meta={task.dueAt && <Deadline dueAt={task.dueAt} now={now} />}
          onTouchStart={(event) => { const point = event.touches[0]; start.current = point ? { id: task.id, x: point.clientX, y: point.clientY } : null; }}
          onTouchCancel={() => { start.current = null; }}
          onTouchEnd={(event) => {
            const origin = start.current;
            start.current = null;
            const point = event.changedTouches[0];
            if (!origin || origin.id !== task.id || !point) return;
            const dx = point.clientX - origin.x;
            if (Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(point.clientY - origin.y) * 1.5) act(task.id, dx < 0 ? 'later' : 'done');
          }}
          actions={<><button disabled={busy} onClick={() => act(task.id, 'later')}>稍后</button><button className="primary" disabled={busy} onClick={() => act(task.id, 'done')}>完成</button></>}
        >{task.submission && <p>{task.submission}</p>}</OverviewCard>)}
        {data.tasks.length > 0 && <p className="muted">左滑稍后，右滑完成。</p>}
      </> : !error && <p role="status">正在读取今日内容…</p>}
    </section> : <section aria-label="快速收集">
      <h1>快速收集</h1>
      <form className="overview-card mobile-form" onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          if (!draft) { setDraft(await client.parse({ text, image })); return; }
          await client.confirm({ ...draft, title: draft.title.trim() });
          setDraft(null); setText(''); setImage(null); setTab('today');
          setNotice('任务已加入今日。');
          setData(await client.load());
        });
      }}>
        {draft ? <>
          <p>核对提取的字段再保存。缺少的字段会显示为待确认。</p>
          {FIELDS.map(({ key, label, type }) => <label key={key}>{label}{!draft[key] && ' · 待确认'}
            <input required={key === 'title'} type={type} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
          </label>)}
          <div className="mobile-actions"><button type="button" disabled={busy} onClick={() => setDraft(null)}>返回修改原文</button><button className="primary" disabled={busy || !draft.title.trim()}>确认任务</button></div>
        </> : <>
          <label>群通知<textarea value={text} maxLength={6000} rows={5} placeholder="粘贴群通知原文" onChange={(event) => setText(event.target.value)} /></label>
          <label>拍照或选择截图<input type="file" accept="image/*" onChange={(event) => setImage(event.target.files?.[0] ?? null)} /></label>
          {imageUrl && <><img src={imageUrl} alt="待解析的通知截图" /><button type="button" onClick={() => setImage(null)}>移除截图</button></>}
          <button className="primary" disabled={busy || (!text.trim() && !image)}>{busy ? '处理中…' : '提取任务'}</button>
        </>}
      </form>
    </section>}
    <nav className="mobile-tabs" aria-label="手机伴侣">
      <button className={tab === 'today' ? 'primary' : 'ghost'} aria-current={tab === 'today' ? 'page' : undefined} onClick={() => setTab('today')}>今日</button>
      <button className={tab === 'collect' ? 'primary' : 'ghost'} aria-current={tab === 'collect' ? 'page' : undefined} onClick={() => setTab('collect')}>快速收集</button>
    </nav>
  </div>;
}
