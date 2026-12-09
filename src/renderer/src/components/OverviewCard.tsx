import type { ComponentPropsWithRef, ReactNode } from 'react';

type Props = Omit<ComponentPropsWithRef<'article'>, 'title'> & {
  heading: ReactNode;
  badge?: string;
  meta?: ReactNode;
  actions?: ReactNode;
};

export function OverviewCard({ heading, badge, meta, actions, children, className = '', ...props }: Props) {
  return <article {...props} className={`overview-card ${className}`}>
    <header className="overview-card-header">
      <div>{badge && <span className="platform-badge">{badge}</span>}<h3>{heading}</h3></div>
      {meta && <div className="overview-card-meta">{meta}</div>}
    </header>
    {children}
    {actions && <div className="actions">{actions}</div>}
  </article>;
}

export function CardMore({ children }: { children: ReactNode }) {
  return <details className="card-more" onClick={(event) => {
    if (event.target instanceof Element && event.target.closest('button:not(:disabled)')) {
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }
  }}>
    <summary>更多</summary><div>{children}</div>
  </details>;
}

export function Deadline({ dueAt, now }: { dueAt: string; now: number }) {
  const minutes = Math.ceil((Date.parse(dueAt) - now) / 60_000);
  const hours = Math.ceil(minutes / 60);
  const label = minutes <= 0 ? '已截止' : minutes < 60 ? `剩 ${minutes} 分钟` :
    hours < 48 ? `剩 ${hours} 小时` : `剩 ${Math.ceil(hours / 24)} 天`;
  return <time className="deadline-label" dateTime={dueAt} title={new Date(dueAt).toLocaleString('zh-CN')}>{label}</time>;
}
