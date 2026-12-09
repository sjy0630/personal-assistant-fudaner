import { useEffect, useState } from 'react';
import type { CardRef, TodayOverview } from '../../../shared/types';
import { Deadline, OverviewCard } from './OverviewCard';

export function useCurrentMinute() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function TodayCard({ today, openDeadline }: { today: TodayOverview; openDeadline?: (ref: CardRef) => void }) {
  const now = useCurrentMinute();
  const date = new Date(now);
  const localTime = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const course = today.courses.find((item) => (item.time?.split('–')[0] ?? '') > localTime);
  const deadline = today.deadlines.filter((item) => !item.done && Date.parse(item.dueAt) > now)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))[0];

  return <OverviewCard heading="今日" meta={today.date} className="today-card">
    <dl className="today-card-grid">
      <div><dt>下一节课</dt><dd>{course ? <>{course.name}<small>{course.time}{course.location && ` · ${course.location}`}</small></> : '今天没有后续课程'}</dd></div>
      <div><dt>最近截止</dt><dd>{deadline ? <>
        {openDeadline ? <button type="button" className="ghost text-button" onClick={() => openDeadline({ type: 'item', id: deadline.itemId, title: deadline.title })}>{deadline.title}</button> : deadline.title}
        <small><Deadline dueAt={deadline.dueAt} now={now} /></small>
      </> : '近期没有待交作业'}</dd></div>
      <div><dt>待回复邮件</dt><dd>{today.mailToReply} 封</dd></div>
    </dl>
  </OverviewCard>;
}
