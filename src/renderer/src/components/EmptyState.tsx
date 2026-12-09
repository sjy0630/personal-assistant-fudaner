import type { ReactNode } from 'react';
import feed from '../assets/art/empty-feed.webp';
import library from '../assets/art/empty-library.webp';
import search from '../assets/art/empty-search.webp';
import deadline from '../assets/art/empty-deadline.webp';

/** 空状态小插画（四色油墨，dawn-art 会跟着配色换色）：公告栏、空书架、草地上的放大镜、合上的笔记本和茶 */
const ART = { feed, library, search, deadline } as const;

export type EmptyArt = keyof typeof ART;

/** 列表为空时的一张小插画 + 一段话 */
export function EmptyState({ art, children, role }: { art: EmptyArt; children: ReactNode; role?: 'status' | 'alert' }) {
  return (
    <div className="empty empty-art" role={role}>
      <img className="dawn-art" src={ART[art]} alt="" />
      <p>{children}</p>
    </div>
  );
}
