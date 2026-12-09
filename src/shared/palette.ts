/**
 * 旦知配色（桌面端和手机伴侣共用）。
 *
 * 整套界面只由 7 个基础色决定，其余颜色（次要文字、分隔线、浅底色、深色模式……）都按规则推算，
 * 并保证正文、按钮文字和背景的对比度不低于 4.5:1。想换色调时：
 * - 在「设置 → 配色」里选一套预设，或逐个改基础色；
 * - 或者直接改下面 PALETTE_PRESETS 里的色值。
 */

export interface PaletteSeeds {
  /** 纸色：页面底色 */
  paper: string;
  /** 墨色：正文、标题、主按钮 */
  ink: string;
  /** 朱色：朝阳、截止时间、选中标记 */
  accent: string;
  /** 草地色：输入框、对话气泡、浅色块 */
  meadow: string;
  /** 叶色：路线、进度条、完成勾选 */
  leaf: string;
  /** 顶栏底色 */
  mast: string;
  /** 晨报背景（插画后面的那片地） */
  ground: string;
}

export type PaletteKey = keyof PaletteSeeds;

/** 插画里的四种印刷油墨：藏青、橘红、灰绿、米黄。换色调时按这四种颜色给插画重新上色。 */
export type ArtInks = [string, string, string, string];

export interface PalettePreset {
  id: string;
  name: string;
  note: string;
  seeds: PaletteSeeds;
  /** 插画换色的目标油墨；null 表示保持插画原色 */
  art: ArtInks | null;
}

/** 保存在设置里的配色：预设 id，加上用户改过的基础色 */
export interface PaletteSetting {
  preset: string;
  custom?: Partial<PaletteSeeds>;
}

export const PALETTE_FIELDS: { key: PaletteKey; label: string; hint: string }[] = [
  { key: 'paper', label: '纸色', hint: '页面底色' },
  { key: 'ink', label: '墨色', hint: '文字、标题和主按钮' },
  { key: 'accent', label: '朱色', hint: '朝阳、截止时间和选中标记' },
  { key: 'meadow', label: '草地色', hint: '输入框、气泡和浅色块' },
  { key: 'leaf', label: '叶色', hint: '路线、进度条和完成勾选' },
  { key: 'mast', label: '顶栏', hint: '页面顶部导航的底色' },
  { key: 'ground', label: '晨报背景', hint: '「今日」插画后面的底色' },
];

/** 插画原图的四种油墨（从校园插画里取样） */
export const ART_SOURCE_INKS: ArtInks = ['#1f424d', '#ed602b', '#a0b89b', '#fbe3b8'];

export const PALETTE_PRESETS: PalettePreset[] = [
  {
    id: 'campus-walk',
    name: '校园漫步',
    note: '决赛主配色：浅草地、深青墨和柿子红',
    seeds: { paper: '#faf7ed', ink: '#203e42', accent: '#c95535', meadow: '#e8ecde', leaf: '#436657', mast: '#e4ecdc', ground: '#e4ecdc' },
    art: null,
  },
  {
    id: 'sunrise-book',
    name: '朝阳翻书',
    note: '第一版：纸白、墨靛和朱红',
    seeds: { paper: '#faf8f1', ink: '#21384b', accent: '#d94f2c', meadow: '#edf0e5', leaf: '#3c645c', mast: '#fbfaf4', ground: '#faf8f1' },
    art: null,
  },
  {
    id: 'fudan-blue-red',
    name: '复旦蓝红',
    note: '第三版：复旦蓝做晨报底，正红点睛',
    seeds: { paper: '#fbfaf7', ink: '#192f50', accent: '#cc1a1a', meadow: '#edf1f8', leaf: '#0e419c', mast: '#fbfaf7', ground: '#0e419c' },
    art: ['#143467', '#ce2d28', '#a0bad3', '#fcf3dc'],
  },
  {
    id: 'fudan-blue-green',
    name: '复旦蓝与校园绿',
    note: '第四版：蓝色顶栏，晨报保留校园绿',
    seeds: { paper: '#fbfaf5', ink: '#192f50', accent: '#cc1a1a', meadow: '#eaf0e5', leaf: '#52765f', mast: '#0e419c', ground: '#e4ecdc' },
    art: ['#1e395b', '#ce2d28', '#98b59d', '#faf2dc'],
  },
];

export const DEFAULT_PALETTE_ID = 'campus-walk';

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

function rgb(hex: string): Rgb {
  let h = hex.trim().slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function hex(c: Rgb): string {
  return '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
}

/** 从 a 向 b 混合 t（0 = a，1 = b） */
function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 对比度 */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(rgb(a));
  const lb = luminance(rgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 把前景色往 toward 方向推，直到和背景的对比度够用 */
function readable(fg: Rgb, bg: Rgb, min = 4.5, toward?: Rgb): Rgb {
  const target = toward ?? (luminance(bg) > 0.4 ? BLACK : WHITE);
  let out = fg;
  for (let t = 0.04; contrast(out, bg) < min && t <= 1.0001; t += 0.04) out = mix(fg, target, t);
  return out;
}

/** 浅色背景上用墨色，深色背景上用纸色；都不够时用黑或白 */
function onColor(bg: Rgb, ink: Rgb, paper: Rgb): Rgb {
  const dark = contrast(ink, bg);
  const light = contrast(paper, bg);
  const pick = light > dark ? paper : ink;
  return contrast(pick, bg) >= 4.5 ? pick : readable(pick, bg, 4.5);
}

function darker(a: Rgb, b: Rgb): Rgb {
  return luminance(a) <= luminance(b) ? a : b;
}

function lighter(a: Rgb, b: Rgb): Rgb {
  return luminance(a) >= luminance(b) ? a : b;
}

function rgba(c: Rgb, alpha: number): string {
  return `rgba(${c.map((v) => Math.round(v)).join(', ')}, ${alpha})`;
}

export function findPreset(id: string | undefined): PalettePreset {
  return PALETTE_PRESETS.find((p) => p.id === id) ?? PALETTE_PRESETS[0];
}

/** 设置 → 实际使用的 7 个基础色（无效的自定义色值会被忽略） */
export function resolvePalette(setting?: Partial<PaletteSetting> | null): PaletteSeeds {
  const base = findPreset(setting?.preset).seeds;
  const custom = setting?.custom && typeof setting.custom === 'object' ? setting.custom : {};
  const out = { ...base };
  for (const field of PALETTE_FIELDS) {
    const value = (custom as Record<string, unknown>)[field.key];
    if (isHexColor(value)) out[field.key] = value.trim().toLowerCase();
  }
  return out;
}

/** 保存前清洗：未知预设回到默认，自定义色只保留合法的十六进制颜色 */
export function sanitizePalette(value: unknown): PaletteSetting {
  const input = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const preset = findPreset(typeof input.preset === 'string' ? input.preset : undefined).id;
  const raw = input.custom && typeof input.custom === 'object' ? (input.custom as Record<string, unknown>) : {};
  const custom: Partial<PaletteSeeds> = {};
  for (const field of PALETTE_FIELDS) {
    const color = raw[field.key];
    if (isHexColor(color)) custom[field.key] = color.trim().toLowerCase();
  }
  return Object.keys(custom).length ? { preset, custom } : { preset };
}

export function isCustomized(setting?: Partial<PaletteSetting> | null): boolean {
  const base = findPreset(setting?.preset).seeds;
  const seeds = resolvePalette(setting);
  return PALETTE_FIELDS.some((f) => seeds[f.key] !== base[f.key]);
}

/** 由基础色推算出界面用的全部颜色（CSS 变量名不带 --dawn- 前缀） */
export function paletteTokens(seeds: PaletteSeeds, mode: 'light' | 'dark'): Record<string, string> {
  const paper = rgb(seeds.paper);
  const ink = rgb(seeds.ink);
  const accent = rgb(seeds.accent);
  const meadow = rgb(seeds.meadow);
  const leaf = rgb(seeds.leaf);
  const mast = rgb(seeds.mast);
  const ground = rgb(seeds.ground);

  if (mode === 'light') {
    const surface = mix(paper, WHITE, 0.5);
    const sunken = mix(paper, ink, 0.045);
    // 次要文字会落在纸色、凹陷底色和浅草地色上，按其中最深的那层算对比度
    const deepest = darker(sunken, luminance(meadow) > 0.45 ? meadow : sunken);
    const accentSoft = mix(accent, paper, 0.86);
    const leafPale = mix(leaf, paper, 0.83);
    // 朱色字也会写在浅朱色底上（标签、提示条），叶色字写在浅叶色底上
    const accentText = readable(accent, darker(deepest, accentSoft), 4.6, mix(accent, BLACK, 0.6));
    const leafText = readable(leaf, darker(deepest, leafPale), 4.6);
    const onMast = onColor(mast, ink, paper);
    const onGround = onColor(ground, ink, paper);
    const onPrimary = onColor(ink, ink, paper);
    const t: Record<string, Rgb | string> = {
      paper, surface, sunken, raised: WHITE,
      text: ink,
      ink,
      'text-2': readable(mix(ink, paper, 0.16), deepest, 7, ink),
      muted: readable(mix(ink, paper, 0.3), deepest, 4.6, ink),
      faint: mix(ink, paper, 0.5),
      rule: mix(ink, paper, 0.8),
      'rule-soft': mix(ink, paper, 0.89),
      'rule-strong': mix(ink, paper, 0.55),
      accent,
      'accent-text': accentText,
      'accent-soft': accentSoft,
      'accent-line': mix(accent, paper, 0.55),
      'on-accent': onColor(accentText, ink, surface),
      meadow,
      'meadow-deep': mix(meadow, ink, 0.07),
      'on-meadow': onColor(meadow, ink, paper),
      leaf,
      'leaf-text': leafText,
      'leaf-mid': mix(leaf, paper, 0.3),
      'leaf-soft': mix(leaf, paper, 0.55),
      'leaf-pale': leafPale,
      primary: ink,
      'primary-hover': mix(ink, paper, 0.16),
      'on-primary': onPrimary,
      mast,
      'on-mast': onMast,
      'on-mast-muted': readable(mix(onMast, mast, 0.3), mast, 4.6, onMast),
      'mast-rule': mix(onMast, mast, 0.8),
      ground,
      'on-ground': onGround,
      'on-ground-muted': readable(mix(onGround, ground, 0.25), ground, 4.6, onGround),
      'ground-deep': mix(ground, luminance(ground) > 0.4 ? leaf : paper, 0.3),
      'ground-line': mix(onGround, ground, 0.55),
      danger: accentText,
      ok: leafText,
      shadow: rgba(ink, 0.14),
      backdrop: rgba(mix(ink, BLACK, 0.2), 0.45),
    };
    return toStrings(t);
  }

  const bg = mix(ink, BLACK, 0.52);
  const surface = mix(ink, BLACK, 0.36);
  const text = readable(paper, bg, 12, WHITE);
  const darkSurface = (seed: Rgb, fallback: Rgb) => (luminance(seed) > 0.35 ? fallback : mix(seed, bg, 0.35));
  const dMast = darkSurface(mast, mix(leaf, bg, 0.82));
  const dGround = darkSurface(ground, mix(leaf, bg, 0.8));
  const primary = mix(paper, leaf, 0.14);
  const dAccent = mix(accent, WHITE, 0.14);
  const raised = mix(ink, BLACK, 0.26);
  const dMeadow = mix(leaf, bg, 0.78);
  // 深色模式里文字落在最亮的那层底色上时对比度最低
  const brightest = lighter(raised, dMeadow);
  const dAccentSoft = mix(accent, bg, 0.76);
  const dLeafPale = mix(leaf, bg, 0.75);
  const accentText = readable(mix(accent, WHITE, 0.3), lighter(brightest, dAccentSoft), 4.6, WHITE);
  const leafText = readable(mix(leaf, WHITE, 0.35), lighter(brightest, dLeafPale), 4.6, WHITE);
  const t: Record<string, Rgb | string> = {
    paper: bg, surface, sunken: mix(ink, BLACK, 0.6), raised,
    text,
    ink: text,
    'text-2': mix(text, bg, 0.12),
    muted: readable(mix(text, bg, 0.36), brightest, 4.6, WHITE),
    faint: mix(text, bg, 0.55),
    rule: mix(text, bg, 0.8),
    'rule-soft': mix(text, bg, 0.88),
    'rule-strong': mix(text, bg, 0.55),
    accent: dAccent,
    'accent-text': accentText,
    'accent-soft': dAccentSoft,
    'accent-line': mix(accent, bg, 0.4),
    'on-accent': onColor(accentText, bg, text),
    meadow: dMeadow,
    'meadow-deep': mix(leaf, bg, 0.68),
    'on-meadow': onColor(dMeadow, bg, text),
    leaf: mix(leaf, WHITE, 0.3),
    'leaf-text': leafText,
    'leaf-mid': mix(leaf, bg, 0.3),
    'leaf-soft': mix(leaf, bg, 0.45),
    'leaf-pale': dLeafPale,
    primary,
    'primary-hover': mix(primary, WHITE, 0.25),
    'on-primary': onColor(primary, bg, text),
    mast: dMast,
    'on-mast': onColor(dMast, bg, text),
    'on-mast-muted': readable(mix(text, dMast, 0.32), dMast, 4.6, WHITE),
    'mast-rule': mix(text, dMast, 0.82),
    ground: dGround,
    'on-ground': onColor(dGround, bg, text),
    'on-ground-muted': readable(mix(text, dGround, 0.28), dGround, 4.6, WHITE),
    'ground-deep': mix(leaf, bg, 0.6),
    'ground-line': mix(text, dGround, 0.55),
    danger: accentText,
    ok: leafText,
    shadow: 'rgba(0, 0, 0, 0.35)',
    backdrop: 'rgba(0, 0, 0, 0.55)',
  };
  return toStrings(t);
}

function toStrings(t: Record<string, Rgb | string>): Record<string, string> {
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'string' ? v : hex(v)]));
}

/** 生成 CSS：浅色写在 :root，深色写在 [data-theme="dark"] */
export function paletteCss(seeds: PaletteSeeds, selector = ':root'): string {
  const block = (mode: 'light' | 'dark') =>
    Object.entries(paletteTokens(seeds, mode)).map(([k, v]) => `--dawn-${k}:${v}`).join(';');
  return `${selector}{${block('light')};color-scheme:light}${selector}[data-theme="dark"]{${block('dark')};color-scheme:dark}`;
}

/** 插画四种油墨各自跟随的基础色：藏青跟墨色、橘红跟朱色、灰绿跟叶色、米黄跟纸色 */
function artAnchors(seeds: PaletteSeeds): Rgb[] {
  const paper = rgb(seeds.paper);
  return [rgb(seeds.ink), rgb(seeds.accent), mix(rgb(seeds.leaf), paper, 0.55), paper];
}

/**
 * 插画换色用的目标油墨。以预设自带的油墨（没有就是原图）为起点，
 * 用户改了哪个基础色，对应的油墨就跟着平移多少；几乎没改时保持预设效果。
 */
export function artInksFor(seeds: PaletteSeeds, preset: PalettePreset = PALETTE_PRESETS[0]): ArtInks | null {
  const now = artAnchors(seeds);
  const was = artAnchors(preset.seeds);
  const shift = now.map((c, i) => [c[0] - was[i][0], c[1] - was[i][1], c[2] - was[i][2]] as Rgb);
  if (shift.every((d) => Math.hypot(d[0], d[1], d[2]) < 6)) return preset.art;
  const base = (preset.art ?? ART_SOURCE_INKS).map(rgb);
  return base.map((c, i) => hex([c[0] + shift[i][0], c[1] + shift[i][1], c[2] + shift[i][2]])) as ArtInks;
}

/** 设置 → 插画滤镜矩阵；null 表示保持原图 */
export function paletteArtFilter(setting?: Partial<PaletteSetting> | null): string | null {
  return artFilterMatrix(artInksFor(resolvePalette(setting), findPreset(setting?.preset)));
}

/**
 * SVG feColorMatrix 的 values：把插画的四种原始油墨映射到目标油墨（解 4×4 线性方程组）。
 * 返回 null 时保持插画原色。
 */
export function artFilterMatrix(inks: ArtInks | null): string | null {
  if (!inks) return null;
  const src = ART_SOURCE_INKS.map(rgb);
  const dst = inks.map(rgb);
  // 增广矩阵：[r g b 1 | R G B]
  const rows = src.map((s, i) => [...s.map((v) => v / 255), 1, ...dst[i].map((v) => v / 255)]);
  for (let c = 0; c < 4; c++) {
    let pivot = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[pivot][c])) pivot = r;
    [rows[c], rows[pivot]] = [rows[pivot], rows[c]];
    const p = rows[c][c];
    if (Math.abs(p) < 1e-9) return null;
    rows[c] = rows[c].map((v) => v / p);
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = rows[r][c];
      rows[r] = rows[r].map((v, j) => v - f * rows[c][j]);
    }
  }
  const out: number[] = [];
  for (let j = 4; j < 7; j++) out.push(rows[0][j], rows[1][j], rows[2][j], 0, rows[3][j]);
  out.push(0, 0, 0, 1, 0);
  return out.map((n) => n.toFixed(5)).join(' ');
}
