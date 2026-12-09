import { useEffect, useRef, useState } from 'react';
import type { CardRef, Reminder, TodayOverview } from '../../../shared/types';
import type { Page } from '../App';
import { api } from '../api';
import campusArt from '../assets/campus.webp';
import campusDusk from '../assets/campus-dusk.webp';
import calmArt from '../assets/art/empty-deadline.webp';
import { CAMPUS_CLIP, FLIGHT_ARROW, FLIGHT_PATH, GROUND_CLIP, trailGeometry } from '../../../shared/dawn-art';
import { BrandMark, LineIcon, Pictogram, Swash } from '../theme/DawnIcons';
import { useResolvedTheme } from '../theme/useResolvedTheme';
import './today/today.css';

const PHASE: Record<string, string> = { regular: '平时', course_selection: '开学初', midterm: '期中', pre_exam: '考试周前', exam: '考试周', holiday: '假期' };
const WEEKDAY = '日一二三四五六';
const HOUR = 3_600_000;

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function greeting(hour: number): string {
  if (hour < 5) return '夜深了';
  if (hour < 11) return '早';
  if (hour < 13) return '午安';
  if (hour < 18) return '下午好';
  return '晚上好';
}

/** 「今晚截止」「明天截止」「周五截止」 */
function dueLabel(due: Date, now: Date): string {
  if (sameDay(due, now)) return due.getHours() >= 18 ? '今晚截止' : '今天截止';
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(due, tomorrow)) return '明天截止';
  return `周${WEEKDAY[due.getDay()]}截止`;
}

/** 截止前 3 小时提醒（取整到半点）；来不及时改成半小时后 */
export function remindTime(dueAt: string, now: Date): Date | null {
  const due = new Date(dueAt);
  const at = new Date(due.getTime() - 3 * HOUR);
  at.setMinutes(at.getMinutes() < 30 ? 0 : 30, 0, 0);
  if (at.getTime() - now.getTime() < 15 * 60_000) {
    at.setTime(now.getTime() + 30 * 60_000);
    at.setMinutes(at.getMinutes() <= 30 ? 30 : 60, 0, 0);
  }
  return at.getTime() < due.getTime() ? at : null;
}

function introOf(today: TodayOverview, now: Date): string {
  const pending = today.deadlines.filter((d) => !d.done);
  const dueToday = pending.filter((d) => sameDay(new Date(d.dueAt), now));
  const parts: string[] = [];
  if (dueToday.length) parts.push(`${dueToday.some((d) => new Date(d.dueAt).getHours() >= 18) ? '今晚' : '今天'}有 ${dueToday.length} 份作业要交`);
  else if (pending.length) parts.push(`这周还有 ${pending.length} 份作业没交`);
  // 只算还没下课的课；晚上课都上完了就直说
  const left = today.courses.filter((c) => (c.time?.split('–')[1] ?? '24:00') > hhmm(now)).length;
  if (left) parts.push(`${parts.length ? '还有' : '今天有'} ${left} 节课`);
  else if (today.courses.length) parts.push('今天的课都上完了');
  if (today.mailToReply) parts.push(`${today.mailToReply} 封邮件等你回复`);
  if (!parts.length) return '今天没有要赶的截止，课表也空着。想做点什么，和我说一声就好。';
  return `${parts.join('，')}。我把要紧的放在最上面了。`;
}

/** 晨报插画：17 点以后到次日 5 点、以及深色模式下换成傍晚版 */
function sceneOf(now: Date, dark: boolean) {
  const hour = now.getHours();
  if (dark || hour >= 17 || hour < 5) {
    return { dusk: true, src: campusDusk, walk: 'Evening walk', alt: '复旦校园插画：傍晚的光华楼，夕阳落在两座塔楼之间，同学骑车穿过草坪' };
  }
  return { dusk: false, src: campusArt, walk: hour >= 14 ? 'Afternoon walk' : 'Morning walk', alt: '复旦校园插画：白天的光华楼前，同学骑车穿过草坪' };
}

function termOf(today: TodayOverview, now: Date): string {
  if (today.phase === 'holiday') return '假期';
  const month = now.getMonth() + 1;
  return month >= 8 || month <= 1 ? '秋季学期' : '春季学期';
}

/** 课表下面那条小路：经过每节课的位置，终点是下课后的空闲 */
function Trail({ stops }: { stops: number }) {
  const { d, nodes, arrow } = trailGeometry(stops);
  return (
    <svg className="trail" viewBox="0 0 500 52" aria-hidden="true">
      <path d={d} className="trail-base" />
      <path d={d} className="trail-dash" />
      {nodes.map((n, i) => <circle key={i} cx={n.x} cy={n.y} r="5.5" className={i === 0 ? 'trail-node first' : 'trail-node'} />)}
      <path d={arrow} className="trail-arrow" />
    </svg>
  );
}

interface TodayPageProps {
  assistantName: string;
  nickname?: string;
  demoMode: boolean;
  open: (ref: CardRef) => void;
  goto: (page: Page) => void;
  startChat: (text: string) => void;
}

/** 今日：校园晨报。最要紧的一件事、今天的课，以及一句话就能开始的对话。 */
export function TodayPage({ assistantName, nickname, demoMode, open, goto, startChat }: TodayPageProps) {
  const [today, setToday] = useState<TodayOverview | null>(null);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [reminding, setReminding] = useState(false);
  const [remindError, setRemindError] = useState('');
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const dark = useResolvedTheme() === 'dark';

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void api.today()
        .then((value) => { if (active) { setToday(value); setError(false); setLoadedAt(new Date()); } })
        .catch(() => { if (active) setError(true); });
      void api.reminders.list().then((list) => { if (active) setReminders(list); }).catch(() => undefined);
    };
    refresh();
    const offGoals = api.on('goals:changed', refresh);
    const offChat = api.on('chat:message', refresh);
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => { active = false; offGoals(); offChat(); clearInterval(timer); };
  }, []);

  const pending = today ? today.deadlines.filter((d) => !d.done).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt)) : [];
  const lead = pending[0];
  const leadDue = lead ? new Date(lead.dueAt) : null;
  const remindAt = lead ? remindTime(lead.dueAt, now) : null;
  const reminderTitle = lead ? `${lead.title} 截止前提醒`.slice(0, 60) : '';
  const existing = reminders.find((r) => r.enabled !== false && r.title === reminderTitle && r.nextAt);
  const courses = today?.courses ?? [];
  const shown = courses.slice(0, 3);
  const lastEnd = courses.length ? courses[courses.length - 1].time?.split('–')[1] : undefined;
  const openSlots = today?.freeSlots.filter((slot) => slot.end > hhmm(now)) ?? [];
  const free = openSlots.find((slot) => !lastEnd || slot.start >= lastEnd) ?? openSlots[0];
  const nextExam = today?.exams?.slice().sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const progress = today?.weekProgress;
  const evening = now.getHours() >= 14;
  const scene = sceneOf(now, dark);

  const remind = async () => {
    if (!lead || !remindAt || reminding) return;
    setReminding(true);
    setRemindError('');
    try {
      const created = await api.reminders.add({ title: reminderTitle, kind: 'remind', repeat: { type: 'once', at: remindAt.toISOString() } });
      setReminders((list) => [...list, created]);
    } catch (e) {
      setRemindError((e as Error).message || '提醒没有设上，请稍后再试。');
    } finally {
      setReminding(false);
    }
  };
  const submit = () => {
    const text = draft.trim();
    if (!text) { inputRef.current?.focus(); return; }
    setDraft('');
    startChat(text);
  };

  return (
    <div className="dawn-today">
      <svg className="dawn-clip-defs" width="0" height="0" aria-hidden="true">
        <defs>
          <clipPath id="dawn-campusshape" clipPathUnits="objectBoundingBox">
            <path d={CAMPUS_CLIP} />
          </clipPath>
          <clipPath id="dawn-groundshape" clipPathUnits="objectBoundingBox">
            <path d={GROUND_CLIP} />
          </clipPath>
        </defs>
      </svg>

      <section className="today-hero" aria-labelledby="today-greeting">
        <div className="hero-copy">
          <div className="edition"><i aria-hidden="true" /><span>{evening ? '校园晚报' : '校园晨报'}</span><b>{evening ? 'THE EVENING EDITION' : 'THE MORNING EDITION'}</b></div>
          <h1 id="today-greeting">{greeting(now.getHours())}，<span className="hero-name">{nickname?.trim() || '同学'}<Swash /></span>。</h1>
          <p className="hero-intro">{today ? introOf(today, now) : error ? '暂时读不到今天的安排。' : '正在翻今天的课表和截止时间…'}</p>
          <div className="edition-date">
            <span className="date-num">{pad(now.getMonth() + 1)}.{pad(now.getDate())}</span>
            <span className="date-type">
              <b>星期{WEEKDAY[now.getDay()]} {now.getFullYear()}</b>
              <small>{today ? `${termOf(today, now)}${today.weekNo ? ` · 第 ${today.weekNo} 周` : ''} · ${PHASE[today.phase] ?? ''}` : ' '}</small>
            </span>
          </div>
        </div>
        <figure className="postcard">
          <img className={scene.dusk ? 'campus-art dawn-art is-dusk' : 'campus-art dawn-art'} src={scene.src} alt={scene.alt} />
          <figcaption><span>邯郸校区 · 光华楼</span><i>{scene.walk}</i></figcaption>
        </figure>
        <svg className="flight" viewBox="0 0 310 75" aria-hidden="true">
          <path d={FLIGHT_PATH} fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3 6" />
          <path d={FLIGHT_ARROW} fill="currentColor" />
        </svg>
      </section>

      {error && !today && <div className="today-error" role="alert">今天的安排暂时没能读取。<button type="button" onClick={() => window.location.reload()}>重新加载</button></div>}

      <div className="home-grid">
        <section className="lead-section" aria-labelledby="lead-title">
          <div className="rubric"><div><i className="rubric-swatch" aria-hidden="true" /><h2 id="lead-title">今日要紧</h2></div><small>按截止时间排</small></div>
          {lead && leadDue ? (
            <article className="lead-card">
              <div className="lead-main">
                <div>
                  <div className="lead-kicker"><span className="status"><i aria-hidden="true" />待提交</span>{lead.course && <span>{lead.course}</span>}</div>
                  <h3>{lead.title}</h3>
                </div>
                <div className="deadline"><small>{dueLabel(leadDue, now)}</small><strong>{hhmm(leadDue)}</strong></div>
              </div>
              {lead.note && (
                <div className="letter-excerpt">
                  <span className="letter-art"><Pictogram name="brief" /></span>
                  <div><strong>作业说明</strong><p>{lead.note}</p></div>
                  <button type="button" className="excerpt-jump" aria-label={`查看「${lead.title}」详情`} onClick={() => open({ type: 'item', id: lead.itemId, title: lead.title })}><LineIcon name="arrowUpRight" /></button>
                </div>
              )}
              <div className="lead-actions">
                <button type="button" className="dawn-primary" onClick={() => open({ type: 'item', id: lead.itemId, title: lead.title })}>查看作业<LineIcon name="arrow" /></button>
                {existing?.nextAt
                  ? <span className="remind-done"><LineIcon name="check" />已设好 {hhmm(new Date(existing.nextAt))} 提醒</span>
                  : remindAt && <button type="button" className="remind-btn" disabled={reminding} onClick={() => void remind()}><LineIcon name="bell" />{reminding ? '正在设置…' : `${hhmm(remindAt)} 提醒我`}</button>}
                {pending.length > 1 && <button type="button" className="text-link" onClick={() => startChat('这周还有哪些作业要交？帮我排一下先后。')}>还有 {pending.length - 1} 项截止</button>}
              </div>
              {remindError && <p className="today-inline-error" role="alert">{remindError}</p>}
            </article>
          ) : (
            <article className="lead-card lead-card--calm">
              {today && <img className="calm-art dawn-art" src={calmArt} alt="" />}
              <div className="calm-copy">
                <h3>{today ? '7 天内没有要交的作业' : '正在整理…'}</h3>
                <p>{today ? '可以把时间留给长期目标，或者问问我这周还能做点什么。' : ' '}</p>
                {today && <div className="lead-actions"><button type="button" className="dawn-primary" onClick={() => goto('goals')}>看看目标<LineIcon name="arrow" /></button></div>}
              </div>
            </article>
          )}
        </section>

        <section className="schedule-section" aria-labelledby="schedule-title">
          <div className="rubric"><div><i className="rubric-swatch green" aria-hidden="true" /><h2 id="schedule-title">今日课表</h2></div><small>{courses.length ? `${courses.length} 节课` : '今天没有课'}</small></div>
          <div className="lesson-card">
            <ol className="lessons" style={{ ['--stops' as string]: Math.max(1, shown.length) }}>
              {shown.length ? shown.map((c, i) => {
                const [start, end] = (c.time ?? '').split('–');
                return <li key={`${c.name}-${i}`} className={i === 0 ? 'lesson first' : 'lesson'}><time>{start || '—'}</time><h3>{c.name}</h3><p>{[c.location, end && `${end} 下课`].filter(Boolean).join(' · ')}</p></li>;
              }) : <li className="lesson first"><time>全天</time><h3>没有课</h3><p>适合补一补作业或看看书</p></li>}
            </ol>
            <Trail stops={Math.max(1, shown.length)} />
            <p className="free-time">
              <LineIcon name="clock" />
              {free ? <span><b>{free.start}</b> {courses.length ? '下课后有空' : '起有一整段空闲'}，到 {free.end}</span> : <span>{today?.freeSlots.length ? '今天的空闲时段都过去了，早点休息' : '今天课排得很满，注意休息'}</span>}
              {courses.length > shown.length && <span className="free-more">另有 {courses.length - shown.length} 节</span>}
            </p>
          </div>
        </section>
      </div>

      {today && (
        <ul className="week-strip" aria-label="本周概况">
          <li>
            <span className="week-label">本周目标</span>
            <span className="week-value"><b>{progress?.done ?? 0}</b>/{progress?.total ?? 0}</span>
            <span className="week-bar" aria-hidden="true"><i style={{ width: `${progress?.total ? (progress.done / progress.total) * 100 : 0}%` }} /></span>
            <button type="button" className="text-link" onClick={() => goto('goals')}>查看</button>
          </li>
          {nextExam && (
            <li>
              <span className="week-label">最近考试</span>
              <button type="button" className="text-link strong" onClick={() => open({ type: 'item', id: nextExam.itemId, title: nextExam.course })}>{nextExam.course}</button>
              <span className="week-meta">{Math.max(0, Math.ceil((Date.parse(nextExam.startsAt) - now.getTime()) / 86_400_000))} 天后</span>
            </li>
          )}
          <li>
            <span className="week-label">待回邮件</span>
            <span className="week-value"><b>{today.mailToReply}</b> 封</span>
            {today.mailToReply > 0 && <button type="button" className="text-link" onClick={() => startChat('今天有哪些邮件需要回？')}>问问{assistantName}</button>}
          </li>
        </ul>
      )}

      <section className="compose-section" aria-label={`和${assistantName}聊聊`}>
        <div className="compose-text"><span className="compose-brand"><BrandMark /></span><strong>和{assistantName}聊聊</strong></div>
        <form className="home-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={lead ? `比如：${lead.title} 怎么安排？` : '比如：这周有哪些作业要交？'} aria-label={`给${assistantName}的消息`} />
          <button type="submit" aria-label="发送并打开对话"><LineIcon name="send" /></button>
        </form>
      </section>

      <footer className="home-foot">
        <span>{demoMode ? <><i aria-hidden="true" />演示模式 · 内容为虚构数据</> : <><i aria-hidden="true" />数据来自你的课程、邮件和目标</>}</span>
        <span>{loadedAt ? `更新于 ${hhmm(loadedAt)}` : ''}</span>
      </footer>
    </div>
  );
}
