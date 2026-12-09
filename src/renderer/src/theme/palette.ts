import { useEffect, useState } from 'react';
import { paletteArtFilter, paletteCss, resolvePalette, sanitizePalette, type PaletteSetting } from '../../../shared/palette';

/**
 * 界面配色的运行时：把 7 个基础色推算出的 --dawn-* 变量写进页面，并给校园插画套上换色滤镜。
 * 先用本机缓存立即上色（避免启动时闪一下默认色），再以设置里保存的配色为准；手机伴侣读的也是设置里的这份。
 */
const STORAGE_KEY = 'fudaner.palette';
const SAVE_DELAY = 500;

let current: PaletteSetting = readCache();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(setting: PaletteSetting) => void>();

function readCache(): PaletteSetting {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return sanitizePalette(JSON.parse(raw));
  } catch {
    // 缓存损坏时用默认配色
  }
  return sanitizePalette(undefined);
}

function writeCache(setting: PaletteSetting) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(setting));
  } catch {
    // 本地存储不可用时只影响下次启动的第一帧
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function apply(setting: PaletteSetting) {
  let style = document.getElementById('dawn-palette') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'dawn-palette';
    document.head.appendChild(style);
  }
  style.textContent = paletteCss(resolvePalette(setting));

  // 插画换色：同一个 SVG 滤镜，CSS 里用 filter: url(#dawn-art-ink) 引用
  let matrix: Element | null = document.getElementById('dawn-art-ink-matrix');
  if (!matrix) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    const filter = document.createElementNS(SVG_NS, 'filter');
    filter.id = 'dawn-art-ink';
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    matrix = document.createElementNS(SVG_NS, 'feColorMatrix');
    matrix.id = 'dawn-art-ink-matrix';
    matrix.setAttribute('type', 'matrix');
    filter.appendChild(matrix);
    svg.appendChild(filter);
    document.body.appendChild(svg);
  }
  const values = paletteArtFilter(setting);
  if (values) matrix.setAttribute('values', values);
  document.documentElement.dataset.artInk = values ? 'on' : 'off';
}

export function getPalette(): PaletteSetting {
  return current;
}

/** 立即生效；save 为 true 时稍后写入设置（拖动取色器时不会每一下都保存） */
export function setPalette(next: PaletteSetting, save = true) {
  current = sanitizePalette(next);
  writeCache(current);
  apply(current);
  for (const listener of listeners) listener(current);
  if (!save) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    void window.fudaner?.settings.set({ palette: current }).catch(() => undefined);
  }, SAVE_DELAY);
}

export function usePalette(): PaletteSetting {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => { listeners.delete(setValue); };
  }, []);
  return value;
}

/** 启动时调用：以设置里保存的配色为准（缓存可能是别的窗口或旧版本留下的） */
export async function syncPaletteFromSettings() {
  try {
    const settings = await window.fudaner.settings.get();
    const saved = sanitizePalette(settings.palette);
    if (JSON.stringify(saved) !== JSON.stringify(current)) setPalette(saved, false);
  } catch {
    // 读不到设置时保留缓存里的配色
  }
}

if (document.body) apply(current);
else document.addEventListener('DOMContentLoaded', () => apply(current), { once: true });
