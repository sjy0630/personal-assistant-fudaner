/**
 * 旦知的图形素材（决赛 UI「校园漫步」版），桌面端（theme/DawnIcons.tsx）和手机伴侣（companion/mobile-html.ts）共用。
 * 双色图形只写「哪一块用哪种油墨」，具体颜色来自配色变量 --dawn-accent / --dawn-ink / --dawn-paper，换配色时自动跟着变。
 * 要换图标：改这里的路径即可，两端一起生效。
 */

export type ArtInk = 'accent' | 'ink' | 'paper';

export interface ArtShape {
  ink: ArtInk;
  d: string;
  /** 镂空（fill-rule: evenodd） */
  evenOdd?: boolean;
  /** 描边宽度；有值时只描边不填充 */
  stroke?: number;
}

export const ART_COLOR: Record<ArtInk, string> = {
  accent: 'var(--dawn-accent)',
  ink: 'var(--dawn-ink)',
  paper: 'var(--dawn-paper)',
};

/** 标志：朝阳从翻开的书页上升起（viewBox 0 0 64 64） */
export const BRAND_MARK: ArtShape[] = [
  { ink: 'accent', d: 'M15.5 26a16.5 16.5 0 1 1 33 0c-6 .5-11.5 2.2-16.5 5.2-4.9-3-10.5-4.7-16.5-5.2Z' },
  { ink: 'ink', d: 'M4 26.5c10.5-.2 20 2.4 28 7.8 8-5.4 17.5-8 28-7.8v7.7c-10.6.4-19.9 3.4-28 9.2-8.1-5.8-17.4-8.8-28-9.2v-7.7Z' },
  { ink: 'ink', d: 'M4 38.5c10.7.4 20.1 3.6 28 9.3 7.9-5.7 17.3-8.9 28-9.3v6.1c-10.7.8-20 4.1-28 10.2-8-6.1-17.3-9.4-28-10.2v-6.1Z' },
];

export type PictogramName = 'brief' | 'capture' | 'chat' | 'goal' | 'library' | 'mail' | 'schedule';

/** 双色小插图：动态、收集、对话、目标、资源、邮件、课表（viewBox 0 0 48 48） */
export const PICTOGRAMS: Record<PictogramName, ArtShape[]> = {
  brief: [
    { ink: 'accent', d: 'M18 18a8.5 8.5 0 1 1 17 0H18Z' },
    { ink: 'ink', evenOdd: true, d: 'M10 18h5v16h-4V18Zm9 3h21v14a6 6 0 0 1-6 6H12a7 7 0 0 1-7-7V23h4v11a3 3 0 0 0 6 0V21h4Zm1 5v3h15v-3H20Zm0 6v3h11v-3H20Z' },
  ],
  // 收集：一张通知正落进收纳盒
  capture: [
    { ink: 'accent', d: 'M14 5h15l6 6v21H14V5Z' },
    { ink: 'paper', stroke: 2.4, d: 'M18.5 13.5h11M18.5 18.5h8' },
    { ink: 'ink', d: 'M5 25h10.5l3.5 6.5h10l3.5-6.5H43v14.5a2.5 2.5 0 0 1-2.5 2.5h-33A2.5 2.5 0 0 1 5 39.5V25Z' },
  ],
  chat: [
    { ink: 'accent', d: 'M35 21h7v15h-4v6l-8-6H20v-4h6.4l7.7-6.1H35V21Z' },
    { ink: 'ink', evenOdd: true, d: 'M5 9h29v16h-2l-8.7 7H20v-7H5V9Zm6 5v2.5h17V14H11Zm0 5v2.5h11V19H11Z' },
  ],
  goal: [
    { ink: 'accent', d: 'M15 7h24l-6.5 6.4 6.5 6.5H15V7Z' },
    { ink: 'ink', d: 'M10 6h4v31h4.3c4.1-6.9 10.2-9.6 20.7-9.6v4.1c-8.4 0-13.2 1.9-16.2 5.5H40v4H7v-4h3V6Z' },
  ],
  library: [
    { ink: 'ink', d: 'M6 12h7v25H6zm10-4h7v29h-7z' },
    { ink: 'accent', d: 'm24 13.5 8.4-3.3L42 34.7 33.6 38 24 13.5Z' },
    { ink: 'paper', stroke: 2, d: 'm28 17.4 4.9-2M32.7 30l4.9-2' },
    { ink: 'ink', stroke: 3.5, d: 'M5 40h38' },
  ],
  mail: [
    { ink: 'accent', d: 'M11 9.5h25v13L24 31l-13-8.6V9.5Z' },
    { ink: 'paper', stroke: 2.4, d: 'M16 15.5h14M16 20h9' },
    { ink: 'ink', d: 'm5 21.5 15.1 10.2L5 38V21.5Zm38 0V38l-15.1-6.3L43 21.5Zm-18.9 9.8L42 40H6l18.1-8.7Z' },
  ],
  schedule: [
    { ink: 'ink', evenOdd: true, d: 'M8 12h5V7h4v5h14V7h4v5h5v28H8V12Zm4 9v15h24V21H12Z' },
    { ink: 'accent', d: 'M15 24h8v9h-8z' },
    { ink: 'ink', stroke: 2.7, d: 'M26 26h7m-7 5h5' },
  ],
};

/** 细线图标（24×24，线宽 1.7，颜色跟随文字） */
export const LINE_ICONS = {
  search: 'M20 20l-5-5 M17 10.5a6.5 6.5 0 1 1-13 0a6.5 6.5 0 0 1 13 0Z',
  close: 'm6 6 12 12M18 6 6 18',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  arrowUpRight: 'M5 19 18 6M6 6h12v12',
  send: 'M12 20V4m-7 7 7-7 7 7',
  clock: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0ZM12 7v5l3 2',
  calendar: 'M4 6h16v14H4zM7 3v6M17 3v6M4 11h16',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  bell: 'M6 16l1.4-3v-2.7a4.6 4.6 0 0 1 9.2 0V13l1.4 3zM10 19a2.3 2.3 0 0 0 4 0M12 4v1',
  check: 'm4 12 5 5L20 6',
  book: 'M3 5q5-1 9 2 4-3 9-2v13q-5-1-9 2-4-3-9-2zM12 7v13',
  chevron: 'm9 5 7 7-7 7',
  refresh: 'M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5m-4 5a8 8 0 0 0 14 4l3-3m0 5v-5h-5',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M8.5 13h7m-7 4h7',
  settings: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.7a7.5 7.5 0 0 1-1.7 1l-.3 2h-3.6l-.3-2a7.5 7.5 0 0 1-1.7-1l-1.9.7-1.8-3.1 1.6-1.2a7.6 7.6 0 0 1 0-2l-1.6-1.2 1.8-3.1 1.9.7a7.5 7.5 0 0 1 1.7-1l.3-2h3.6l.3 2a7.5 7.5 0 0 1 1.7 1l1.9-.7 1.8 3.1-1.6 1.2a7.6 7.6 0 0 1 0 2Z',
  palette: 'M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-1.3-1-1.6-1-2.6 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.4 17 3 12 3ZM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01M17 11h.01',
  plus: 'M12 5v14M5 12h14',
} as const;

export type LineIconName = keyof typeof LINE_ICONS;

/** 名字下面那一笔朱色（viewBox 0 0 150 13，横向拉伸） */
export const SWASH_PATH = 'M2 9C38 4 80 3 147 6C108 4 50 10 7 11Z';

/** 插画左边那条虚线飞行轨迹（viewBox 0 0 310 75） */
export const FLIGHT_PATH = 'M4 73C33 72 91 66 119 43C159 9 136 0 128 16C113 50 173 58 205 44S257 15 294 20';
export const FLIGHT_ARROW = 'm278 17 21-5-10 15-1-9z';

/** 插画的不规则外形、晨报背景的下缘（clipPathUnits="objectBoundingBox"） */
export const CAMPUS_CLIP = 'M.018 .57 C.04 .32 .20 .35 .26 .19 C.33 .02 .46 .13 .55 .09 C.68 .016 .81 -.01 .92 .12 C1.02 .24 .965 .40 .986 .55 C1 .72 .96 .88 .84 .91 C.68 .96 .63 .90 .47 .96 C.32 1.03 .25 .91 .13 .91 C.016 .92 -.018 .76 .018 .57Z';
export const GROUND_CLIP = 'M0 0H1V.91C.83 .82 .75 1.045 .47 .944C.26 .867 .16 .96 0 .985Z';

/** 课表下面那条小路：经过每节课的位置（viewBox 0 0 500 52），终点有个箭头 */
export function trailGeometry(stops: number): { d: string; nodes: { x: number; y: number }[]; arrow: string } {
  const count = Math.max(1, Math.floor(stops));
  const nodes = Array.from({ length: count }, (_, i) => ({ x: (i / count) * 500 + 12, y: i % 2 ? 37 : 14 }));
  const end = { x: 490, y: 28 };
  const points = [{ x: 4, y: 18 }, ...nodes, end];
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const mid = (b.x - a.x) / 2;
    d += `C${+(a.x + mid).toFixed(1)} ${a.y} ${+(b.x - mid).toFixed(1)} ${b.y} ${+b.x.toFixed(1)} ${b.y}`;
  }
  return { d, nodes: nodes.map((n) => ({ x: +n.x.toFixed(1), y: n.y })), arrow: `m${end.x - 9} ${end.y - 7} 10 7-6 8` };
}

const escAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** 双色图形 → SVG 字符串（手机页面用） */
export function shapesSvg(shapes: ArtShape[], viewBox: string, className = ''): string {
  const body = shapes.map((s) => s.stroke
    ? `<path d="${escAttr(s.d)}" fill="none" stroke="${ART_COLOR[s.ink]}" stroke-width="${s.stroke}"/>`
    : `<path d="${escAttr(s.d)}" fill="${ART_COLOR[s.ink]}"${s.evenOdd ? ' fill-rule="evenodd"' : ''}/>`).join('');
  return `<svg viewBox="${viewBox}"${className ? ` class="${className}"` : ''} aria-hidden="true" focusable="false">${body}</svg>`;
}

/** 细线图标 → SVG 字符串（手机页面用） */
export function lineIconSvg(name: LineIconName, className = ''): string {
  return `<svg viewBox="0 0 24 24"${className ? ` class="${className}"` : ''} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${LINE_ICONS[name]}"/></svg>`;
}
