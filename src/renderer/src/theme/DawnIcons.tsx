/**
 * 旦知的图形元素（决赛 UI「校园漫步」版）。路径数据在 src/shared/dawn-art.ts，手机伴侣页面也用同一份。
 * 双色图形用 --dawn-accent / --dawn-ink / --dawn-paper 上色，换配色时自动跟着变。
 */
import type { ReactNode, SVGProps } from 'react';
import {
  ART_COLOR, BRAND_MARK, LINE_ICONS, PICTOGRAMS, SWASH_PATH,
  type ArtShape, type LineIconName, type PictogramName,
} from '../../../shared/dawn-art';

export type { LineIconName, PictogramName };

type IconProps = SVGProps<SVGSVGElement> & { title?: string };

function Svg({ title, children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} focusable="false" {...props}>
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

function Shapes({ shapes }: { shapes: ArtShape[] }) {
  return <>{shapes.map((s, i) => s.stroke
    ? <path key={i} d={s.d} fill="none" stroke={ART_COLOR[s.ink]} strokeWidth={s.stroke} />
    : <path key={i} d={s.d} fill={ART_COLOR[s.ink]} fillRule={s.evenOdd ? 'evenodd' : undefined} />)}</>;
}

/** 标志：朝阳从翻开的书页上升起 */
export function BrandMark(props: IconProps) {
  return <Svg viewBox="0 0 64 64" {...props}><Shapes shapes={BRAND_MARK} /></Svg>;
}

/** 双色小插图：动态、对话、目标、资源、邮件、课表 */
export function Pictogram({ name, ...props }: IconProps & { name: PictogramName }) {
  return <Svg viewBox="0 0 48 48" {...props}><Shapes shapes={PICTOGRAMS[name]} /></Svg>;
}

/** 细线图标（24×24，线宽 1.7，颜色跟随文字） */
export function LineIcon({ name, ...props }: IconProps & { name: LineIconName }) {
  return (
    <Svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d={LINE_ICONS[name]} />
    </Svg>
  );
}

/** 名字下面那一笔朱色 */
export function Swash(props: IconProps) {
  return <Svg viewBox="0 0 150 13" preserveAspectRatio="none" {...props}><path d={SWASH_PATH} fill={ART_COLOR.accent} /></Svg>;
}

/** 默认头像「小旦」 */
export function Avatar(props: IconProps) {
  return (
    <Svg viewBox="0 0 32 32" {...props}>
      <rect width="32" height="32" rx="16" fill="var(--dawn-leaf-pale)" />
      <circle cx="17.7" cy="13.6" r="7.9" fill="#e8b388" />
      <path d="M8.1 14.3C5.4 5.5 15.3 1.7 20.7 5.6c3.3.2 5.5 3.8 4.1 7.9-1-.2-2-1.5-2.7-3.2-3.5 2.5-8 2.6-10 1.5l.2 3.9z" fill="#21384b" />
      <path d="M5 32c.2-6.5 4.2-10.8 10.9-10.8S27.8 25.5 28 32" fill={ART_COLOR.accent} />
      <path d="m12.1 21.8 4 4 3.2-4.5" fill="#f8eacb" />
      <path d="M18.8 16.9c1 .3 1.7.2 2.3-.4" stroke="#81563d" strokeWidth=".9" fill="none" />
      <circle cx="20.7" cy="13.8" r=".7" fill="#21384b" />
    </Svg>
  );
}
