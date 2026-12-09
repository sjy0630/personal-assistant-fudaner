import { paletteArtFilter, paletteCss, resolvePalette, type PaletteSetting } from '../../shared/palette';
import {
  BRAND_MARK, CAMPUS_CLIP, FLIGHT_ARROW, FLIGHT_PATH, GROUND_CLIP, PICTOGRAMS, SWASH_PATH,
  lineIconSvg, shapesSvg, trailGeometry,
} from '../../shared/dawn-art';

/**
 * 手机伴侣轻入口页面（独立单文件 HTML/CSS/JS，由主进程局域网 HTTP 服务直接下发）。
 * 覆盖 F1（消息 / 问一句）与 F2（今日 / 快速收集）完整四栏体验：
 * - 「校园漫步」主题（决赛 UI 第二版），配色与桌面端「设置 → 外观」一致（由服务端按设置生成），深浅色自动 / 手动切换；
 * - 「消息」页：注意力预算漏斗摘要、闭环核实回执卡片、待办提醒右滑已交 / 左滑稍后（带跟手位移）及 44px 快捷按钮；
 * - 「问一句」页：快捷提问筹码、SSE 实时工具步骤进度（chat:tool）与流式增量（chat:delta）、停止生成与回车发送；
 * - 「今日」页：校园晨报（问候、插画、今日要紧、课表小路、本周进度、7 天内截止一键「已交」）；
 * - 「收集」页：群通知四要素识别（缺项标「待确认」）。
 */
export function renderMobileCompanionHtml(options: { palette?: PaletteSetting } = {}): string {
  const palette = paletteCss(resolvePalette(options.palette));
  const artFilter = paletteArtFilter(options.palette);
  const pictogram = (name: keyof typeof PICTOGRAMS) => shapesSvg(PICTOGRAMS[name], '0 0 48 48');
  const trail = (stops: number) => {
    const t = trailGeometry(stops);
    return '<svg class="trail" viewBox="0 0 500 52" aria-hidden="true">' +
      `<path class="trail-base" d="${t.d}"/><path class="trail-dash" d="${t.d}"/>` +
      t.nodes.map((n, i) => `<circle class="trail-node${i === 0 ? ' first' : ''}" cx="${n.x}" cy="${n.y}" r="5.5"/>`).join('') +
      `<path class="trail-arrow" d="${t.arrow}"/></svg>`;
  };
  // 「今日」页渲染时要用的图形，作为字符串交给页面脚本（< 转义，避免提前结束 script）
  const art = JSON.stringify({
    swash: `<svg viewBox="0 0 150 13" preserveAspectRatio="none" aria-hidden="true"><path d="${SWASH_PATH}" fill="var(--dawn-accent)"/></svg>`,
    flight: `<svg class="flight" viewBox="0 0 310 75" aria-hidden="true"><path d="${FLIGHT_PATH}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 6"/><path d="${FLIGHT_ARROW}" fill="currentColor"/></svg>`,
    brief: pictogram('brief'),
    clock: lineIconSvg('clock'),
    trail: { 1: trail(1), 2: trail(2), 3: trail(3) },
  }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="zh-CN"${artFilter ? ' data-art-ink="on"' : ''}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>DAWN 旦知 · 手机伴侣</title>
  <link rel="icon" type="image/png" href="/assets/icon-64.png" />
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />
  <meta name="apple-mobile-web-app-title" content="旦知" />
  <style>
    /* 配色：由 src/shared/palette.ts 按设置生成 --dawn-*（浅色 / 深色两套） */
    ${palette}
    :root, :root[data-theme="dark"] {
      --bg: var(--dawn-paper);
      --surface: var(--dawn-surface);
      --surface-soft: var(--dawn-sunken);
      --text: var(--dawn-text);
      --muted: var(--dawn-muted);
      --border: var(--dawn-rule);
      --accent: var(--dawn-accent-text);
      --accent-soft: var(--dawn-accent-soft);
      --accent-border: var(--dawn-accent-line);
      --on-accent: var(--dawn-on-accent);
      --ok: var(--dawn-ok);
      --ok-soft: var(--dawn-leaf-pale);
      --warn: var(--dawn-accent-text);
      --warn-soft: var(--dawn-accent-soft);
      --radius: 20px;
      --serif: "Noto Serif SC", "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", STSong, SimSun, serif;
      --sans: "Noto Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", -apple-system, sans-serif;
      --roman: Georgia, "Times New Roman", serif;
      --mono: Consolas, Menlo, "SFMono-Regular", monospace;
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      margin: 0;
      font-family: var(--sans);
      background: var(--bg);
      color: var(--text);
      font-size: 15.5px;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
      padding-bottom: calc(86px + env(safe-area-inset-bottom, 0px));
    }
    h1, h2, h3 { font-family: var(--serif); }
    .svg-defs { position: absolute; width: 0; height: 0; overflow: hidden; }
    header {
      --dawn-ink: var(--dawn-on-mast);
      position: sticky; top: 0; z-index: 20;
      background: var(--dawn-mast); color: var(--dawn-on-mast);
      padding: calc(6px + env(safe-area-inset-top, 0px)) 14px 6px;
      min-height: 55px;
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .brand-group { display: flex; align-items: center; gap: 10px; min-width: 0; }
    header .brand { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
    header .brand svg { width: 31px; height: 31px; }
    header .brand b { font: 850 23px/1 var(--serif); letter-spacing: -.09em; }
    header .brand i { font: italic bold 20px/.95 var(--roman); letter-spacing: -1.3px; margin-top: 3px; }
    header .status {
      font-size: 11.5px; color: var(--dawn-on-mast-muted); display: inline-flex; align-items: center; gap: 5px;
      padding: 2px 9px; border-radius: 999px; background: transparent; border: 1px solid var(--dawn-mast-rule); white-space: nowrap;
    }
    header .status.is-live { color: var(--dawn-on-mast); }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; opacity: .55; }
    .dot.live { background: var(--dawn-ok); opacity: 1; }
    .theme-btn {
      min-height: 44px; min-width: 44px; padding: 0 14px; font-size: 12.5px;
      border-radius: 999px; background: transparent; border: 1px solid var(--dawn-mast-rule); color: inherit;
    }
    main { padding: 14px 16px 28px; max-width: 560px; margin: 0 auto; }
    main.is-ask { padding-bottom: 160px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--dawn-rule-soft);
      border-radius: var(--radius);
      padding: 15px 16px;
      margin-bottom: 12px;
    }
    .card h3 { margin: 0 0 6px; font-size: 17px; line-height: 1.4; letter-spacing: -.02em; }
    .muted { color: var(--muted); font-size: 13.5px; line-height: 1.55; }
    .section-label {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 12.5px; font-weight: 600; color: var(--muted); margin: 14px 2px 8px; letter-spacing: .03em;
    }
    .pill {
      display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px;
      font-size: 12px; font-weight: 600; background: var(--surface-soft); color: var(--muted); white-space: nowrap;
    }
    .pill.accent { background: var(--accent-soft); color: var(--accent); }
    .pill.ok { background: var(--ok-soft); color: var(--ok); }
    .pill.warn { background: var(--warn-soft); color: var(--warn); }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
    .actions.two-col { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    button {
      min-height: 44px; padding: 0 16px; border-radius: 999px; font-family: inherit;
      border: 1px solid var(--dawn-rule-strong); background: var(--surface); color: var(--text);
      font-size: 14.5px; font-weight: 600; cursor: pointer; touch-action: manipulation;
    }
    button.primary, button.ok { background: var(--dawn-primary); border-color: var(--dawn-primary); color: var(--dawn-on-primary); }
    button:disabled { opacity: .52; cursor: not-allowed; }
    button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid var(--dawn-accent); outline-offset: 2px; }
    input, textarea {
      width: 100%; min-height: 44px; padding: 10px 14px;
      border-radius: 14px; border: 1px solid var(--dawn-rule-strong);
      background: var(--surface); color: var(--text); font-size: 15.5px; font-family: inherit;
    }
    textarea { min-height: 108px; resize: vertical; line-height: 1.55; border-radius: 18px; }
    .field { margin-bottom: 11px; }
    .field label { display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: var(--muted); margin-bottom: 5px; font-weight: 600; }
    .funnel-bar { height: 5px; border-radius: 999px; background: var(--ok-soft); overflow: hidden; margin-top: 10px; }
    .funnel-bar > span { display: block; height: 100%; background: var(--dawn-leaf); border-radius: 999px; transition: width .25s ease; }

    /* 左滑稍后 / 右滑已交容器 */
    .swipe-wrap { position: relative; overflow: hidden; border-radius: var(--radius); margin-bottom: 12px; }
    .swipe-bg {
      position: absolute; inset: 0; display: flex; align-items: center; justify-content: space-between;
      padding: 0 18px; font-size: 13px; font-weight: 600;
      background: var(--dawn-meadow); border: 1px dashed var(--dawn-leaf-soft); border-radius: var(--radius);
      pointer-events: none;
    }
    .swipe-bg .r-hint { color: var(--dawn-leaf-text); }
    .swipe-bg .l-hint { color: var(--accent); }
    .swipe-card {
      position: relative; margin-bottom: 0; touch-action: pan-y;
      transition: transform .16s ease;
    }
    .swipe-card.dragging { transition: none; }

    /* 问一句：快捷提问筹码 + 工具步骤进度 + 流式气泡 */
    .chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; margin-bottom: 12px; scrollbar-width: none; }
    .chips::-webkit-scrollbar { display: none; }
    .chip {
      min-height: 44px; padding: 0 14px; border-radius: 999px; font-size: 13.5px; font-weight: 500;
      white-space: nowrap; background: var(--surface); border: 1px solid var(--dawn-rule); flex-shrink: 0;
    }
    .chat-list { display: flex; flex-direction: column; gap: 12px; margin-bottom: 12px; }
    .chat-item { display: flex; flex-direction: column; gap: 4px; }
    .chat-item.user { align-items: flex-end; }
    .chat-meta { font-size: 11.5px; color: var(--muted); }
    .bubble { padding: 11px 15px; border-radius: 20px; max-width: 92%; white-space: pre-wrap; word-break: break-word; line-height: 1.65; }
    .chat-item.user .bubble { background: var(--dawn-meadow); color: var(--dawn-on-meadow); border-radius: 20px 20px 4px 20px; }
    .chat-item.assistant .bubble { background: var(--surface); border: 1px solid var(--dawn-rule-soft); border-radius: 4px 20px 20px 20px; }
    .tool-rail {
      font-size: 12.5px; color: var(--muted); background: var(--dawn-meadow);
      border-radius: 14px; padding: 7px 12px; max-width: 92%;
    }
    .composer {
      position: fixed; left: 0; right: 0; bottom: calc(66px + env(safe-area-inset-bottom, 0px));
      z-index: 22; background: linear-gradient(to bottom, transparent, var(--bg) 35%); padding: 14px 12px 8px;
    }
    .composer-inner {
      max-width: 536px; margin: 0 auto; display: flex; gap: 6px; align-items: center;
      background: var(--dawn-meadow); border-radius: 30px; padding: 5px 5px 5px 8px;
    }
    .composer-inner:focus-within { outline: 2px solid var(--dawn-leaf); outline-offset: 2px; }
    .composer-inner input { flex: 1; border: 0; background: transparent; color: var(--dawn-on-meadow); }
    .composer-inner input:focus-visible { outline: none; }

    /* 底部导航：悬浮的墨色胶囊 */
    nav.tabs {
      position: fixed; left: 4%; right: 4%; bottom: calc(7px + env(safe-area-inset-bottom, 0px));
      max-width: 540px; margin: 0 auto; padding: 5px 6px;
      background: var(--dawn-primary); border-radius: 32px; box-shadow: 0 6px 18px var(--dawn-shadow);
      z-index: 25;
    }
    .tabs-inner { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
    nav.tabs button {
      position: relative; min-height: 46px; border: 0; border-radius: 26px; background: transparent;
      color: var(--dawn-on-primary); font-size: 11px; font-weight: 600; padding: 3px 2px;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
    }
    nav.tabs button:not(.active) { --dawn-ink: var(--dawn-on-primary); --dawn-accent: var(--dawn-on-primary); --dawn-paper: var(--dawn-primary); opacity: .8; }
    nav.tabs button.active { font-weight: 750; }
    .navi { display: grid; place-items: center; width: 42px; height: 26px; border-radius: 14px; }
    .navi svg { width: 20px; height: 20px; }
    nav.tabs button.active .navi { background: var(--dawn-meadow); }
    .tab-badge {
      position: absolute; top: 1px; right: calc(50% - 27px); min-width: 17px; height: 17px; padding: 0 5px;
      border-radius: 999px; background: var(--dawn-accent-text); color: var(--dawn-on-accent); font-size: 11px;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .toast {
      position: fixed; left: 50%; bottom: calc(78px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%); background: var(--dawn-primary); color: var(--dawn-on-primary);
      padding: 10px 18px; border-radius: 999px; font-size: 14px; z-index: 40;
      opacity: 0; pointer-events: none; transition: opacity .2s ease; max-width: 90vw; text-align: center;
    }
    .toast.show { opacity: 1; }
    body.on-ask .toast { bottom: calc(150px + env(safe-area-inset-bottom, 0px)); }

    /* 连不上电脑端时的提示条；首次加载的占位 */
    .sync-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      background: var(--warn-soft); color: var(--text); border: 0; border-left: 3px solid var(--dawn-accent);
      border-radius: 14px; padding: 8px 8px 8px 14px; margin-bottom: 12px; font-size: 13.5px; line-height: 1.45;
    }
    .sync-bar button { min-height: 40px; padding: 0 14px; flex-shrink: 0; }
    .loading-card { color: var(--muted); font-size: 14px; }

    /* 快速收集：截图按钮替代原生文件框 */
    .field label.file-pick {
      position: relative; display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; width: 100%;
      border: 1.5px dashed var(--dawn-leaf-soft); border-radius: 18px; background: var(--dawn-meadow);
      color: var(--dawn-on-meadow); font-size: 14.5px; font-weight: 600; cursor: pointer; margin-bottom: 0;
    }
    .file-pick input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
    .file-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 6px; }
    .file-meta button { min-height: 36px; padding: 0 12px; font-size: 13px; }

    /* 今日 · 校园晨报 */
    .hero { position: relative; isolation: isolate; margin: -14px -16px 4px; padding: 14px 16px 24px; }
    .hero::before {
      content: ""; position: absolute; inset: 0 0 -4px; z-index: -2; background: var(--dawn-ground);
      -webkit-clip-path: url(#dawn-groundshape); clip-path: url(#dawn-groundshape);
    }
    .hero-copy { position: relative; color: var(--dawn-on-ground); }
    .edition { display: flex; align-items: center; gap: 7px; }
    .edition i { width: 10px; height: 10px; background: var(--dawn-accent); border-radius: 50% 50% 45% 20%; }
    .edition span { font-weight: 750; font-size: 11.5px; letter-spacing: .11em; }
    .edition-date { position: absolute; right: 0; top: 0; display: grid; justify-items: end; }
    .date-num { font: italic 26px/1 var(--roman); letter-spacing: -1.6px; }
    .edition-date b { font-size: 11px; font-weight: 600; color: var(--dawn-on-ground-muted); }
    .hero h1 { font: 800 40px/1.15 var(--serif); letter-spacing: -.09em; margin: 12px 0 8px; }
    .hero-name { position: relative; display: inline-block; z-index: 0; }
    .hero-name svg { position: absolute; left: -3%; bottom: -1px; width: 110%; height: 7px; z-index: -1; transform: rotate(-2deg); }
    .hero-intro { margin: 0; font-size: 13.5px; line-height: 1.7; color: var(--dawn-on-ground-muted); }
    .postcard { position: relative; width: 88%; margin: 14px 0 0 auto; transform: rotate(-3deg); }
    .postcard::before {
      content: ""; position: absolute; inset: -4% -1% 8% 2%; background: var(--dawn-ground-deep); transform: rotate(4deg);
      -webkit-clip-path: url(#dawn-campusshape); clip-path: url(#dawn-campusshape);
    }
    .campus-art {
      position: relative; z-index: 1; display: block; width: 100%; height: auto; aspect-ratio: 2.65; object-fit: cover; object-position: 54% 58%;
      -webkit-clip-path: url(#dawn-campusshape); clip-path: url(#dawn-campusshape);
    }
    .flight { position: absolute; left: 3%; bottom: 22px; width: 30%; height: 50px; z-index: -1; color: var(--dawn-leaf-mid); }
    [data-art-ink="on"] .campus-art { filter: url(#dawn-art-ink); }
    [data-theme="dark"] .campus-art { filter: brightness(.84) saturate(.9); }
    [data-theme="dark"][data-art-ink="on"] .campus-art { filter: url(#dawn-art-ink) brightness(.84) saturate(.9); }
    [data-theme="dark"] .campus-art.is-dusk { filter: brightness(.95); }
    [data-theme="dark"][data-art-ink="on"] .campus-art.is-dusk { filter: url(#dawn-art-ink) brightness(.95); }
    .spot-art { display: block; flex: none; width: 104px; height: auto; }
    [data-art-ink="on"] .spot-art { filter: url(#dawn-art-ink); }
    [data-theme="dark"] .spot-art { filter: brightness(.84) saturate(.9); }
    [data-theme="dark"][data-art-ink="on"] .spot-art { filter: url(#dawn-art-ink) brightness(.84) saturate(.9); }
    .lead-card.calm, .empty-card { display: flex; align-items: center; gap: 14px; }
    .rubric { display: flex; align-items: center; gap: 8px; margin: 20px 2px 8px; }
    .rubric .swatch { width: 7px; height: 7px; border-radius: 50%; background: var(--dawn-accent); flex: none; }
    .rubric .swatch.green { background: var(--dawn-leaf); }
    .rubric h2 { margin: 0; font: 750 17px/1.35 var(--serif); letter-spacing: -.04em; }
    .rubric small { margin-left: auto; color: var(--muted); font-size: 11.5px; }
    .lead-card { padding: 0 2px; }
    .lead-kicker { display: flex; align-items: center; gap: 9px; font-size: 11.5px; color: var(--muted); }
    .lead-status { display: inline-flex; align-items: center; gap: 5px; font-weight: 650; color: var(--accent); }
    .lead-status i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
    .lead-main { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-top: 4px; }
    .lead-main h3 { margin: 0; font: 750 26px/1.2 var(--serif); letter-spacing: -.05em; overflow-wrap: anywhere; }
    .deadline { display: grid; justify-items: end; flex: none; text-align: right; transform: rotate(-4deg); }
    .deadline small { font-size: 10.5px; color: var(--accent); }
    .deadline strong { font: italic 32px/1 var(--roman); letter-spacing: -1.5px; color: var(--dawn-accent); }
    .letter-excerpt { display: flex; align-items: flex-start; gap: 8px; margin: 12px 0 2px; }
    .letter-excerpt svg { width: 29px; height: 29px; flex: none; }
    .letter-excerpt p { margin: 0; font-size: 12.5px; line-height: 1.6; color: var(--muted); }
    .lead-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 14px; margin-top: 12px; }
    .text-btn { border: 0; background: transparent; padding: 0 4px; color: var(--accent); text-decoration: underline; text-underline-offset: 4px; }
    .lead-card.calm h3 { margin: 2px 0 6px; font: 750 22px/1.3 var(--serif); letter-spacing: -.04em; }
    .lessons { --stops: 1; list-style: none; margin: 0; padding: 0 2px; display: grid; grid-template-columns: repeat(var(--stops), minmax(0, 1fr)); gap: 10px; }
    .lesson { min-width: 0; }
    .lesson:not(.first) { padding-top: 16px; }
    .lesson time { display: block; font: italic 25px/1.1 var(--roman); letter-spacing: -1px; }
    .lesson h3 { margin: 2px 0 0; font: 700 14px/1.35 var(--sans); overflow-wrap: anywhere; }
    .lesson p { margin: 0; font-size: 11px; color: var(--muted); }
    .trail { display: block; width: 100%; height: auto; margin: 8px 0 6px; overflow: visible; }
    .trail-base { fill: none; stroke: var(--dawn-leaf-soft); stroke-width: 6; stroke-linecap: round; }
    .trail-dash { fill: none; stroke: var(--dawn-surface); stroke-width: 1.4; stroke-dasharray: 4 5; }
    .trail-node { fill: var(--dawn-paper); stroke: var(--dawn-leaf); stroke-width: 2; }
    .trail-node.first { fill: var(--dawn-leaf); }
    .trail-arrow { fill: none; stroke: var(--dawn-leaf-mid); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .free-time { display: flex; align-items: center; gap: 8px; margin: 0; padding-left: 2px; font-size: 12.5px; color: var(--ok); }
    .free-time svg { width: 16px; height: 16px; flex: none; }
    .free-time b { font: 600 13px var(--mono); }
    .slot-list { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 2px 0; }
    .week { display: grid; gap: 8px; margin-top: 18px; padding: 12px 2px 0; border-top: 1px dashed var(--dawn-rule-strong); }
    .week-row { display: flex; align-items: center; gap: 10px; font-size: 13px; }
    .week-label { min-width: 4.5em; color: var(--muted); font-size: 12px; }
    .week-value b { font: italic 20px/1 var(--roman); margin-right: 2px; }
    .week-bar { flex: 1; max-width: 160px; height: 4px; border-radius: 2px; background: var(--ok-soft); overflow: hidden; }
    .week-bar i { display: block; height: 100%; background: var(--dawn-leaf); }
    .ddl-list { list-style: none; margin: 0; padding: 0; }
    .ddl-list li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 2px; border-top: 1px solid var(--dawn-rule-soft); }
    .ddl-list li:first-child { border-top: 0; }
    .ddl-list li > div { min-width: 0; }
    .ddl-list strong { display: block; font-size: 14.5px; overflow-wrap: anywhere; }
    .ddl-list .muted { font-size: 12px; }
    .ddl-list li.is-done strong { text-decoration: line-through; opacity: .7; }
    .ddl-list button { min-height: 40px; padding: 0 16px; flex: none; }
    .hidden { display: none !important; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
  </style>
</head>
<body>
  <svg class="svg-defs" width="0" height="0" aria-hidden="true">
    <defs>
      <clipPath id="dawn-campusshape" clipPathUnits="objectBoundingBox"><path d="${CAMPUS_CLIP}" /></clipPath>
      <clipPath id="dawn-groundshape" clipPathUnits="objectBoundingBox"><path d="${GROUND_CLIP}" /></clipPath>
      ${artFilter ? `<filter id="dawn-art-ink" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${artFilter}" /></filter>` : ''}
    </defs>
  </svg>
  <header>
    <div class="brand-group">
      <div class="brand" id="brandTitle">${shapesSvg(BRAND_MARK, '0 0 64 64')}<b>旦知</b><i>Dawn</i></div>
      <div class="status" id="liveBadge"><span id="liveDot" class="dot"></span><span id="liveText">连接中</span></div>
    </div>
    <button id="themeBtn" type="button" class="theme-btn">自动</button>
  </header>

  <main id="mainWrap">
    <div id="syncBar" class="sync-bar hidden" role="alert">
      <span id="syncText">连不上电脑端 DAWN</span>
      <button type="button" id="syncRetry">重试</button>
    </div>
    <section id="pairView" class="card hidden">
      <h3>扫码配对桌面端 DAWN</h3>
      <p class="muted">请打开电脑端 DAWN「设置 → 手机」扫描二维码，或直接输入屏幕上的 6 位配对码。</p>
      <div class="field" style="margin-top:12px">
        <label for="pairCodeInput">6 位一次性配对码</label>
        <input id="pairCodeInput" placeholder="例如：A1B2C3" maxlength="8" autocomplete="one-time-code" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" style="text-align:center;font-size:22px;letter-spacing:.2em;font-weight:700" />
      </div>
      <div class="field">
        <label for="pairNameInput">设备备注名称（选填）</label>
        <input id="pairNameInput" placeholder="例如：我的手机" maxlength="30" />
      </div>
      <button id="pairBtn" class="primary" style="width:100%">确认配对连接</button>
      <p id="pairErr" class="muted" style="color:var(--accent);margin-top:8px"></p>
    </section>

    <section id="tab-messages" class="tab-view hidden"></section>
    <section id="tab-ask" class="tab-view hidden">
      <div class="chips" id="askChips">
        <button type="button" class="chip" data-q="这周有哪些作业要交？">这周有哪些作业要交？</button>
        <button type="button" class="chip" data-q="这周 Lab 5 要交，帮我安排一下。">帮我安排 Lab 5</button>
        <button type="button" class="chip" data-q="今天下午哪段有空可以自习？">今天下午哪段有空？</button>
        <button type="button" class="chip" data-q="帮我看看本周目标的进度。">查看本周目标进度</button>
      </div>
      <div id="chatList" class="chat-list"></div>
      <div class="composer">
        <div class="composer-inner">
          <input id="askInput" placeholder="问一句，如：明天第一节课在哪？" enterkeyhint="send" autocomplete="off" />
          <button id="askBtn" type="button" class="primary">发送</button>
          <button id="stopBtn" type="button" class="hidden">停止</button>
        </div>
      </div>
    </section>
    <section id="tab-today" class="tab-view hidden"></section>
    <section id="tab-capture" class="tab-view hidden">
      <div class="card">
        <h3>30 秒快速收集群通知</h3>
        <p class="muted">粘贴班级群文字或上传通知截图，自动提取课程、任务、截止时间和提交方式，缺失字段自动标为「待确认」。</p>
        <div class="chips" style="margin-top:10px">
          <button type="button" class="chip" data-sample="各位同学，数据结构下周三晚上 11 点前交 Lab 6 实验报告，打包 zip 上传 eLearning。">示例 1：完整通知</button>
          <button type="button" class="chip" data-sample="班级群通知：请大家下周三下午 5 点前提交小组读书报告（提交方式稍后发）。">示例 2：缺项待确认</button>
        </div>
        <div class="field">
          <textarea id="captureText" placeholder="粘贴微信 / QQ 班级群作业或活动通知…"></textarea>
        </div>
        <div class="field">
          <label class="file-pick" for="captureImage">选一张群通知截图（可选）<input id="captureImage" type="file" accept="image/*" /></label>
          <div id="captureFileMeta" class="file-meta hidden"><span id="captureFileName" class="muted"></span><button type="button" id="captureFileClear">移除</button></div>
          <img id="capturePreview" class="hidden" alt="截图预览" style="margin-top:8px;max-width:100%;max-height:180px;border-radius:10px;border:1px solid var(--border)" />
        </div>
        <button id="parseBtn" type="button" class="primary" style="width:100%">识别任务字段</button>
      </div>
      <div id="captureResult" class="card hidden">
        <div class="row"><h3>识别结果</h3><span id="captureMissing" class="pill warn hidden"></span></div>
        <div class="field"><label>所属课程<span id="flagCourse" class="pill warn hidden">待确认</span></label><input id="capCourse" placeholder="未指明课程（可补填）" /></div>
        <div class="field"><label>任务标题<span id="flagTitle" class="pill warn hidden">待确认</span></label><input id="capTitle" /></div>
        <div class="field"><label>截止时间<span id="flagDue" class="pill warn hidden">待确认</span></label><input id="capDue" type="datetime-local" /></div>
        <div class="field"><label>提交方式<span id="flagMethod" class="pill warn hidden">待确认</span></label><input id="capMethod" placeholder="如：上传 eLearning / 发助教邮箱" /></div>
        <div class="actions two-col">
          <button id="confirmCapBtn" type="button" class="ok">确认写入目标</button>
          <button id="resetCapBtn" type="button">重填</button>
        </div>
      </div>
    </section>
  </main>

  <nav id="tabBar" class="tabs hidden" aria-label="手机伴侣导航">
    <div class="tabs-inner">
      <button type="button" data-tab="messages" class="active"><span class="navi">${pictogram('mail')}</span><span>消息</span><span id="msgBadge" class="tab-badge hidden">0</span></button>
      <button type="button" data-tab="ask"><span class="navi">${pictogram('chat')}</span><span>问一句</span></button>
      <button type="button" data-tab="today"><span class="navi">${pictogram('schedule')}</span><span>今日</span></button>
      <button type="button" data-tab="capture"><span class="navi">${pictogram('capture')}</span><span>收集</span></button>
    </div>
  </nav>
  <div id="toast" class="toast" role="status"></div>

  <script>
    const TOKEN_KEY = 'dawn_companion_token';
    const THEME_KEY = 'fudaner.theme';
    const TOOL_NAMES = {
      list_deadlines: '查询作业截止时间', list_courses: '读取本学期课程', get_course: '汇总课程信息',
      list_assignments: '查询课程作业', get_assignment: '读取作业要求', list_announcements: '读取课程公告',
      search_mail: '查找相关邮件', get_mail: '读取邮件正文', list_action_required: '查询待处理邮件',
      get_today: '查看今日课表与空闲时段', get_week_schedule: '查询本周课表', list_exams: '查询考试安排',
      list_goals: '查看目标与进度', plan_assignment: '生成作业执行计划', create_plan: '写入目标计划',
      start_background_task: '启动后台整理工单', schedule_followup: '安排截止前提醒'
    };

    let token = localStorage.getItem(TOKEN_KEY) || '';
    let activeTab = 'messages';
    let sse = null;
    let streamText = '';
    let streamSteps = [];
    let assistantName = '旦旦';
    let cachedToday = null;
    let cachedMessages = [];
    let loadedOnce = false;

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

    // 晨报插画：17 点以后到次日 5 点、以及深色模式下换成傍晚版（和桌面端一致）
    function campusScene() {
      const hour = new Date().getHours();
      return document.documentElement.dataset.theme === 'dark' || hour >= 17 || hour < 5
        ? { dusk: true, src: '/assets/campus-dusk.webp', alt: '复旦校园插画：傍晚的光华楼，夕阳落在两座塔楼之间，同学骑车穿过草坪' }
        : { dusk: false, src: '/assets/campus.webp', alt: '复旦校园插画：白天的光华楼前，同学骑车穿过草坪' };
    }
    function syncCampusArt() {
      const scene = campusScene();
      document.querySelectorAll('img.campus-art').forEach((img) => {
        if (img.getAttribute('src') !== scene.src) { img.setAttribute('src', scene.src); img.alt = scene.alt; }
        img.classList.toggle('is-dusk', scene.dusk);
      });
    }

    const mediaDark = window.matchMedia('(prefers-color-scheme: dark)');
    let themePref = localStorage.getItem(THEME_KEY) || 'system';
    function applyTheme() {
      const resolved = themePref === 'system' ? (mediaDark.matches ? 'dark' : 'light') : themePref;
      document.documentElement.dataset.theme = resolved;
      syncCampusArt();
      $('themeBtn').textContent = themePref === 'system' ? '自动' : themePref === 'light' ? '浅色' : '深色';
    }
    applyTheme();
    mediaDark.addEventListener('change', applyTheme);
    $('themeBtn').addEventListener('click', () => {
      const order = ['system', 'light', 'dark'];
      themePref = order[(order.indexOf(themePref) + 1) % order.length];
      localStorage.setItem(THEME_KEY, themePref);
      applyTheme();
    });

    function toast(msg) {
      const el = $('toast'); el.textContent = msg; el.classList.add('show');
      clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2800);
    }

    async function api(path, opts = {}) {
      const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      if (token) headers['Authorization'] = 'Bearer ' + token;
      // 读数据的请求 12 秒没回就算连不上；发问题、识别截图要等模型回复，不设时限
      const ctrl = opts.method ? null : new AbortController();
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : 0;
      let res;
      try {
        res = await fetch(path, Object.assign({}, opts, { headers }, ctrl ? { signal: ctrl.signal } : {}));
      } catch {
        throw new Error('连不上电脑端 DAWN');
      } finally {
        clearTimeout(timer);
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        token = ''; localStorage.removeItem(TOKEN_KEY);
        if (sse) { sse.close(); sse = null; }
        showPair('此设备授权已失效或已在电脑端移除，请重新扫码配对。');
        throw new Error('未配对');
      }
      if (!res.ok) throw new Error(data.error || ('请求失败 ' + res.status));
      return data;
    }

    function showPair(err = '') {
      $('pairView').classList.remove('hidden');
      $('tabBar').classList.add('hidden');
      $('mainWrap').classList.remove('is-ask');
      document.querySelectorAll('.tab-view').forEach((el) => el.classList.add('hidden'));
      $('pairErr').textContent = err;
      $('syncBar').classList.add('hidden');
      document.body.classList.remove('on-ask');
      $('liveDot').classList.remove('live');
      $('liveBadge').classList.remove('is-live');
      $('liveText').textContent = '未配对';
    }

    function showApp() {
      $('pairView').classList.add('hidden');
      $('tabBar').classList.remove('hidden');
      if (!loadedOnce) {
        const loading = '<div class="card loading-card">正在从电脑端同步…</div>';
        $('tab-messages').innerHTML = loading;
        $('tab-today').innerHTML = loading;
      }
      switchTab(activeTab);
      connectSse();
      refreshAll();
    }

    // 每个页签各自记住滚动位置；再点一次当前页签回到顶部（问一句回到最新消息）
    const scrollPos = {};
    function switchTab(tab) {
      if (tab === activeTab && !$('tab-' + tab).classList.contains('hidden')) {
        window.scrollTo({ top: tab === 'ask' ? document.body.scrollHeight : 0, behavior: 'smooth' });
        return;
      }
      scrollPos[activeTab] = window.scrollY;
      activeTab = tab;
      $('mainWrap').classList.toggle('is-ask', tab === 'ask');
      document.body.classList.toggle('on-ask', tab === 'ask');
      document.querySelectorAll('.tab-view').forEach((el) => el.classList.add('hidden'));
      $('tab-' + tab).classList.remove('hidden');
      document.querySelectorAll('#tabBar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
      window.scrollTo(0, tab === 'ask' ? document.body.scrollHeight : (scrollPos[tab] || 0));
    }

    document.querySelectorAll('#tabBar button').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    function inferDevice() {
      const custom = $('pairNameInput').value.trim();
      if (custom) return custom;
      const ua = navigator.userAgent || '';
      if (/iPhone/i.test(ua)) return 'iPhone 手机浏览器';
      if (/HarmonyOS|Huawei/i.test(ua)) return '华为手机浏览器';
      if (/Android/i.test(ua)) return 'Android 手机浏览器';
      return '手机浏览器';
    }

    async function pairWithCode(code) {
      const clean = code.trim();
      if (!clean) return;
      $('pairBtn').disabled = true; $('pairErr').textContent = '';
      try {
        const res = await fetch('/api/pair', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: clean, deviceName: inferDevice() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '配对码无效或已过期');
        token = data.token;
        localStorage.setItem(TOKEN_KEY, token);
        history.replaceState({}, '', location.pathname);
        toast('已配对连接电脑端 DAWN');
        showApp();
      } catch (e) {
        showPair(e.message || '配对失败');
      } finally {
        $('pairBtn').disabled = false;
      }
    }

    $('pairBtn').addEventListener('click', () => pairWithCode($('pairCodeInput').value));
    $('pairCodeInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !(e.isComposing || e.keyCode === 229)) { e.preventDefault(); pairWithCode($('pairCodeInput').value); }
    });

    function connectSse() {
      if (sse) sse.close();
      $('liveDot').classList.remove('live');
      $('liveBadge').classList.remove('is-live');
      $('liveText').textContent = '连接中…';
      sse = new EventSource('/api/events?token=' + encodeURIComponent(token));
      sse.onopen = () => {
        $('liveDot').classList.add('live');
        $('liveBadge').classList.add('is-live');
        $('liveText').textContent = '桌面实时同步';
      };
      sse.onerror = () => {
        $('liveDot').classList.remove('live');
        $('liveBadge').classList.remove('is-live');
        $('liveText').textContent = '重连中…';
      };
      sse.addEventListener('revoked', () => {
        token = ''; localStorage.removeItem(TOKEN_KEY);
        sse.close(); sse = null;
        showPair('此设备已在电脑端断开连接，如需继续使用请重新扫码。');
      });
      sse.addEventListener('chat:tool', (e) => {
        try {
          const p = JSON.parse(e.data);
          const name = p && p.call && p.call.name;
          const label = TOOL_NAMES[name] || name || '处理中';
          if (!streamSteps.includes(label)) streamSteps.push(label);
          renderStreamBubble();
        } catch {}
      });
      sse.addEventListener('chat:delta', (e) => {
        try {
          const run = JSON.parse(e.data);
          if (!run) { streamText = ''; streamSteps = []; renderChat(); return; }
          streamText = run.content || '';
          if (Array.isArray(run.toolCalls)) {
            streamSteps = run.toolCalls.map((t) => TOOL_NAMES[t.name] || t.name);
          }
          renderStreamBubble();
        } catch {}
      });
      sse.addEventListener('chat:message', () => { streamText = ''; streamSteps = []; refreshAll(); });
      sse.addEventListener('chat:updated', () => { refreshAll(); });
      sse.addEventListener('changed', () => { refreshAll(); });
    }

    async function refreshAll() {
      try {
        const [todayData, msgRes, decRes] = await Promise.all([
          api('/api/today'),
          api('/api/messages?limit=35'),
          api('/api/decisions'),
        ]);
        cachedToday = todayData;
        cachedMessages = msgRes.messages || [];
        if (todayData.assistantName) assistantName = todayData.assistantName;
        renderToday(todayData);
        renderMessages(todayData, cachedMessages, decRes);
        renderChat();
        loadedOnce = true;
        $('syncBar').classList.add('hidden');
      } catch {
        if (!token) return; // 授权失效，已切到配对页
        $('syncText').textContent = loadedOnce
          ? '连不上电脑端 DAWN，下面是上次同步的内容'
          : '连不上电脑端 DAWN：确认电脑上的 DAWN 开着，手机和电脑连的是同一个网络';
        $('syncBar').classList.remove('hidden');
        if (!loadedOnce) {
          const empty = '<div class="card loading-card">还没拿到数据，连上后会自动刷新。</div>';
          $('tab-messages').innerHTML = empty;
          $('tab-today').innerHTML = empty;
        }
      }
    }

    $('syncRetry').addEventListener('click', () => {
      $('syncText').textContent = '正在重新连接…';
      connectSse();
      refreshAll();
    });

    // 手机锁屏或切到别的应用后，浏览器常会断开实时连接；回到页面时重连并刷新
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (!token) return;
      if (!sse || sse.readyState === 2 || Date.now() - hiddenAt > 20000) connectSse();
      refreshAll();
    });
    window.addEventListener('online', () => {
      if (!token) return;
      connectSse();
      refreshAll();
    });

    function fmtDue(iso) {
      if (!iso) return '';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso).slice(5, 16).replace('T', ' ');
      const hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
      return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
    }

    // 「今日」页：校园晨报（和桌面端「今日」同一套版式）
    const ART = ${art};
    const WEEKDAY = '日一二三四五六';
    const pad2 = (n) => (n < 10 ? '0' : '') + n;
    const hhmm = (d) => pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    function greetingOf(hour) {
      return hour < 5 ? '夜深了' : hour < 11 ? '早' : hour < 13 ? '午安' : hour < 18 ? '下午好' : '晚上好';
    }
    function dueLabelOf(due, now) {
      if (sameDay(due, now)) return due.getHours() >= 18 ? '今晚截止' : '今天截止';
      const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
      if (sameDay(due, tomorrow)) return '明天截止';
      return '周' + WEEKDAY[due.getDay()] + '截止';
    }
    function introOf(data, pending, now) {
      const dueToday = pending.filter((d) => sameDay(new Date(d.dueAt), now));
      const courses = data.courses || [];
      const parts = [];
      if (dueToday.length) parts.push((dueToday.some((d) => new Date(d.dueAt).getHours() >= 18) ? '今晚' : '今天') + '有 ' + dueToday.length + ' 份作业要交');
      else if (pending.length) parts.push('这周还有 ' + pending.length + ' 份作业没交');
      const left = courses.filter((c) => (String(c.time || '').split('–')[1] || '24:00') > hhmm(now)).length;
      if (left) parts.push((parts.length ? '还有 ' : '今天有 ') + left + ' 节课');
      else if (courses.length) parts.push('今天的课都上完了');
      if (data.mailToReply) parts.push(data.mailToReply + ' 封邮件等你回复');
      if (!parts.length) return '今天没有要赶的截止，课表也空着。想做点什么，去「问一句」说一声。';
      return parts.join('，') + '。要紧的放在最上面了。';
    }

    function renderToday(data) {
      const now = new Date();
      const done = (data.weekProgress && data.weekProgress.done) || 0;
      const total = (data.weekProgress && data.weekProgress.total) || 0;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      const mails = typeof data.mailToReply === 'number' ? data.mailToReply : 0;
      const pendingDdls = (data.deadlines || []).filter((d) => !d.done).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
      const badge = $('msgBadge');
      if (pendingDdls.length > 0) { badge.textContent = String(pendingDdls.length); badge.classList.remove('hidden'); }
      else { badge.classList.add('hidden'); }

      const evening = now.getHours() >= 14;
      const scene = campusScene();
      const name = String(data.nickname || '').trim() || '同学';
      const hero =
        '<section class="hero">' +
          '<div class="hero-copy">' +
            '<div class="edition"><i></i><span>' + (evening ? '校园晚报' : '校园晨报') + '</span></div>' +
            '<div class="edition-date"><span class="date-num">' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate()) + '</span><b>星期' + WEEKDAY[now.getDay()] + (data.weekNo ? ' · 第 ' + data.weekNo + ' 周' : '') + '</b></div>' +
            '<h1>' + greetingOf(now.getHours()) + '，<span class="hero-name">' + esc(name) + ART.swash + '</span>。</h1>' +
            '<p class="hero-intro">' + esc(introOf(data, pendingDdls, now)) + '</p>' +
          '</div>' +
          '<figure class="postcard"><img class="campus-art' + (scene.dusk ? ' is-dusk' : '') + '" src="' + scene.src + '" alt="' + scene.alt + '" /></figure>' +
          ART.flight +
        '</section>';

      const lead = pendingDdls[0];
      let leadHtml = '<div class="rubric"><i class="swatch"></i><h2>今日要紧</h2><small>按截止时间排</small></div>';
      if (lead) {
        const due = new Date(lead.dueAt);
        leadHtml +=
          '<article class="lead-card">' +
            '<div class="lead-kicker"><span class="lead-status"><i></i>待提交</span>' + (lead.course ? '<span>' + esc(lead.course) + '</span>' : '') + '</div>' +
            '<div class="lead-main"><h3>' + esc(lead.title) + '</h3><div class="deadline"><small>' + dueLabelOf(due, now) + '</small><strong>' + hhmm(due) + '</strong></div></div>' +
            (lead.note ? '<div class="letter-excerpt">' + ART.brief + '<p>' + esc(lead.note) + '</p></div>' : '') +
            '<div class="lead-actions"><button type="button" class="ok btn-ddl-submit" data-iid="' + esc(lead.itemId) + '">已交</button>' +
            '<button type="button" class="text-btn" data-ask="' + esc(lead.title + ' 怎么安排比较好？') + '">问问' + esc(assistantName) + '</button></div>' +
          '</article>';
      } else {
        leadHtml += '<article class="lead-card calm"><img class="spot-art" src="/assets/empty-deadline.webp" alt="" /><div><h3>7 天内没有要交的作业</h3><p class="muted" style="margin:0">可以推进长期目标，或者去「问一句」聊聊这周的安排。</p></div></article>';
      }

      const courses = data.courses || [];
      const shown = courses.slice(0, 3);
      const lastEnd = courses.length ? String(courses[courses.length - 1].time || '').split('–')[1] : '';
      const slots = (data.freeSlots || []).filter((s) => s.end > hhmm(now));
      const free = slots.find((s) => !lastEnd || s.start >= lastEnd) || slots[0];
      const lessons = shown.length
        ? shown.map((c, i) => {
            const parts = String(c.time || '').split('–');
            const meta = [c.location || '', parts[1] ? parts[1] + ' 下课' : ''].filter(Boolean).join(' · ');
            return '<li class="lesson' + (i === 0 ? ' first' : '') + '"><time>' + esc(parts[0] || '—') + '</time><h3>' + esc(c.name) + '</h3><p>' + esc(meta) + '</p></li>';
          }).join('')
        : '<li class="lesson first"><time>全天</time><h3>没有课</h3><p>适合推进实验或自习</p></li>';
      const otherSlots = slots.filter((s) => s !== free);
      const scheduleHtml =
        '<div class="rubric"><i class="swatch green"></i><h2>今日课表</h2><small>' + (courses.length ? courses.length + ' 节课' : '今天没有课') + '</small></div>' +
        '<ol class="lessons" style="--stops:' + Math.max(1, shown.length) + '">' + lessons + '</ol>' +
        ART.trail[Math.max(1, shown.length)] +
        '<p class="free-time">' + ART.clock + (free
          ? '<span><b>' + esc(free.start) + '</b> ' + (courses.length ? '下课后有空' : '起有一整段空闲') + '，到 ' + esc(free.end) + '</span>'
          : '<span>' + ((data.freeSlots || []).length ? '今天的空闲时段都过去了，早点休息' : '今天排得很满，注意休息') + '</span>') + '</p>' +
        (courses.length > shown.length ? '<p class="muted" style="margin:4px 2px 0">另有 ' + (courses.length - shown.length) + ' 节课</p>' : '') +
        (otherSlots.length ? '<div class="slot-list">' + otherSlots.map((s) => '<span class="pill">' + esc(s.start + '–' + s.end) + '</span>').join('') + '</div>' : '');

      const weekHtml =
        '<section class="week">' +
          '<div class="week-row"><span class="week-label">本周目标</span><span class="week-value"><b>' + done + '</b>/' + total + '</span><span class="week-bar"><i style="width:' + pct + '%"></i></span></div>' +
          '<div class="week-row"><span class="week-label">待回邮件</span><span class="week-value"><b>' + mails + '</b> 封</span></div>' +
        '</section>';

      const others = (data.deadlines || []).filter((d) => !lead || d.itemId !== lead.itemId).slice(0, 8);
      const ddlHtml =
        '<div class="rubric"><i class="swatch"></i><h2>7 天内截止</h2><small>' + pendingDdls.length + ' 项待交</small></div>' +
        (others.length
          ? '<ul class="ddl-list">' + others.map((d) =>
              '<li class="' + (d.done ? 'is-done' : '') + '"><div><strong>' + esc(d.title) + '</strong><span class="muted">' + esc((d.course ? d.course + ' · ' : '') + '截止 ' + fmtDue(d.dueAt)) + '</span></div>' +
              (d.done ? '<span class="pill ok">已交</span>' : '<button type="button" class="ok btn-ddl-submit" data-iid="' + esc(d.itemId) + '">已交</button>') +
              '</li>').join('') + '</ul>'
          : '<p class="muted" style="margin:0 2px">' + (lead ? '除了上面这件，近期没有别的作业。' : '近期没有待交作业。') + '</p>');

      $('tab-today').innerHTML = hero + leadHtml + scheduleHtml + weekHtml + ddlHtml;

      $('tab-today').querySelectorAll('.btn-ddl-submit').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true; btn.textContent = '核实中…';
          try {
            const res = await api('/api/items/' + encodeURIComponent(btn.dataset.iid) + '/submit', { method: 'POST', body: '{}' });
            toast(res.note || '已核实提交');
            await refreshAll();
          } catch (e) { toast(e.message || '操作失败'); btn.disabled = false; btn.textContent = '已交'; }
        });
      });
      $('tab-today').querySelectorAll('[data-ask]').forEach((btn) => {
        btn.addEventListener('click', () => {
          switchTab('ask');
          $('askInput').value = btn.dataset.ask;
          $('askInput').focus();
        });
      });
    }

    function renderMessages(todayData, msgs, d) {
      const spent = Number((d.spent || 0).toFixed(1));
      const budget = Number((d.budget || 10).toFixed(1));
      const pct = budget ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
      const pendingDeadlines = (todayData.deadlines || []).filter((x) => !x.done);
      const displayedEvents = Math.max(d.totalEvents || 0, (d.interrupted || 0) + pendingDeadlines.length);

      const summaryHtml = '<div class="card">' +
        '<div class="row"><h3>今天 ' + displayedEvents + ' 个事件，只打扰了你 ' + (d.interrupted || 0) + ' 次</h3><span class="pill accent">预算 ' + spent + '/' + budget + '</span></div>' +
        '<p class="muted" style="margin:4px 0 0">门控自动静默低优通知，仅保留紧急 DDL 与待办变更</p>' +
        '<div class="funnel-bar"><span style="width:' + pct + '%"></span></div>' +
        '</div>';

      const proactive = msgs.filter((m) => m.role === 'assistant' && (m.proactive || (m.actions && m.actions.length > 0))).slice(-12).reverse();
      const confirmations = [];
      const reminderCards = [];
      const coveredItems = new Set();

      proactive.forEach((m) => {
        if ((m.trigger && (m.trigger.indexOf('mobile_submit') === 0 || m.trigger.indexOf('assignment_submitted') >= 0)) || /已经交了|提交完成|提醒已.*取消/.test(m.content || '')) {
          confirmations.push(m);
          return;
        }
        const matchedDdl = pendingDeadlines.find((ddl) => {
          const short = (ddl.title || '').split(/[：:（(]/)[0].trim();
          return (m.cards || []).some((c) => c.type === 'item' && c.id === ddl.itemId) || (m.content || '').includes(ddl.title) || (short.length >= 3 && (m.content || '').includes(short));
        });
        if (matchedDdl) coveredItems.add(matchedDdl.itemId);
        const hasSubmitAction = Boolean(matchedDdl) || (m.actions || []).some((a) => a.action === 'submitted');
        const allUsed = (m.actions || []).length > 0 && m.actions.every((a) => a.used);
        const usedLabel = allUsed ? ((m.actions.find((a) => a.used) || {}).label || '已处理') : '';

        const btnsHtml = usedLabel
          ? '<div style="margin-top:10px"><span class="pill ok">' + esc(usedLabel) + ' · 已同步桌面</span></div>'
          : hasSubmitAction
            ? '<div class="actions"><button type="button" data-mid="' + esc(m.id) + '" data-act="ack">好</button><button type="button" data-mid="' + esc(m.id) + '" data-act="snooze">稍后</button><button type="button" class="ok" data-mid="' + esc(m.id) + '" data-act="submitted" data-iid="' + esc(matchedDdl ? matchedDdl.itemId : '') + '">已交</button></div>'
            : '<div class="actions two-col"><button type="button" data-mid="' + esc(m.id) + '" data-act="ack">好</button><button type="button" data-mid="' + esc(m.id) + '" data-act="snooze">稍后</button></div>';

        reminderCards.push(
          '<div class="swipe-wrap">' +
          '<div class="swipe-bg"><span class="r-hint">' + (hasSubmitAction ? '右滑 → 已交核实' : '右滑 → 知道了') + '</span><span class="l-hint">← 左滑稍后提醒</span></div>' +
          '<div class="card swipe-card" data-mid="' + esc(m.id) + '" data-can-submit="' + (hasSubmitAction ? '1' : '0') + '" data-iid="' + esc(matchedDdl ? matchedDdl.itemId : '') + '">' +
          '<div class="row"><span class="pill accent">' + esc(matchedDdl ? ((matchedDdl.course ? matchedDdl.course + ' · ' : '') + matchedDdl.title) : (assistantName + ' 主动提醒')) + '</span><span class="muted">' + esc(fmtDue(m.createdAt)) + '</span></div>' +
          '<p style="margin:8px 0 0;white-space:pre-wrap">' + esc(m.content) + '</p>' +
          btnsHtml +
          '</div></div>'
        );
      });

      pendingDeadlines.forEach((ddl) => {
        if (coveredItems.has(ddl.itemId)) return;
        reminderCards.push(
          '<div class="swipe-wrap">' +
          '<div class="swipe-bg"><span class="r-hint">右滑 → 已交核实</span><span class="l-hint">← 左滑稍后提醒</span></div>' +
          '<div class="card swipe-card" data-mid="" data-can-submit="1" data-iid="' + esc(ddl.itemId) + '">' +
          '<div class="row"><span class="pill accent">' + esc((ddl.course ? ddl.course + ' · ' : '') + ddl.title) + '</span><span class="muted">截止 ' + esc(fmtDue(ddl.dueAt)) + '</span></div>' +
          '<p style="margin:8px 0 0">交完作业后点下方「已交」（或向右滑动卡片），' + esc(assistantName) + ' 会核实平台状态、自动取消后续提醒并把目标进度 +1。</p>' +
          '<div class="actions"><button type="button" class="ddl-only-ack">好</button><button type="button" data-mid="ddl" data-act="snooze" data-iid="' + esc(ddl.itemId) + '">稍后</button><button type="button" class="ok" data-mid="" data-act="submitted" data-iid="' + esc(ddl.itemId) + '">已交</button></div>' +
          '</div></div>'
        );
      });

      const confirmHtml = confirmations.length
        ? '<div class="section-label"><span>最新闭环回执</span><span>桌面与手机实时同步</span></div>' +
          confirmations.slice(0, 3).map((m) =>
            '<div class="card"><div class="row"><span class="muted">' + esc(assistantName) + ' · ' + esc(fmtDue(m.createdAt)) + '</span><span class="pill ok">已核实闭环</span></div><p style="margin:8px 0 0;white-space:pre-wrap">' + esc(m.content) + '</p></div>'
          ).join('')
        : '';

      const listHeader = '<div class="section-label"><span>待响应提醒</span><span>右滑已交 · 左滑稍后</span></div>';
      const emptyHtml = '<div class="card empty-card"><img class="spot-art" src="/assets/empty-deadline.webp" alt="" /><p class="muted" style="margin:0">暂时没有待处理提醒，所有近期作业均已安排妥当。</p></div>';

      $('tab-messages').innerHTML = summaryHtml + confirmHtml + listHeader + (reminderCards.join('') || emptyHtml);
      bindMessageInteractions();
    }

    async function triggerCardAction(mid, act, iid) {
      if (act === 'submitted' && !mid && iid) {
        return api('/api/items/' + encodeURIComponent(iid) + '/submit', { method: 'POST', body: '{}' });
      }
      return api('/api/messages/' + encodeURIComponent(mid || 'none') + '/action', {
        method: 'POST',
        body: JSON.stringify({ action: act, payload: iid ? { itemId: iid } : {} }),
      });
    }

    function bindMessageInteractions() {
      $('tab-messages').querySelectorAll('.ddl-only-ack').forEach((b) => {
        b.addEventListener('click', () => { b.disabled = true; b.textContent = '已知悉'; toast('已确认'); });
      });
      $('tab-messages').querySelectorAll('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const res = await triggerCardAction(btn.dataset.mid, btn.dataset.act, btn.dataset.iid);
            toast(res.note || '已同步到桌面端');
            await refreshAll();
          } catch (e) {
            toast(e.message || '操作失败');
            btn.disabled = false;
          }
        });
      });

      $('tab-messages').querySelectorAll('.swipe-card').forEach((card) => {
        let startX = 0, startY = 0, dx = 0, active = false, armed = false;
        card.addEventListener('pointerdown', (e) => {
          if (e.target.closest('button')) return;
          startX = e.clientX; startY = e.clientY; dx = 0; active = true; armed = false;
          card.classList.add('dragging');
        });
        card.addEventListener('pointermove', (e) => {
          if (!active) return;
          const curX = e.clientX - startX, curY = e.clientY - startY;
          if (Math.abs(curY) > Math.abs(curX) && Math.abs(curX) < 16) return;
          dx = Math.max(-104, Math.min(104, curX));
          card.style.transform = 'translateX(' + dx + 'px)';
          // 滑过触发距离时轻震一下（安卓），松手就会执行
          const over = Math.abs(dx) >= 72;
          if (over !== armed) { armed = over; if (over && navigator.vibrate) navigator.vibrate(10); }
        });
        const finish = async () => {
          if (!active) return;
          active = false;
          card.classList.remove('dragging');
          card.style.transform = '';
          if (Math.abs(dx) < 72) return;
          const canSub = card.dataset.canSubmit === '1';
          const act = dx > 0 ? (canSub ? 'submitted' : 'ack') : 'snooze';
          try {
            const res = await triggerCardAction(card.dataset.mid, act, card.dataset.iid);
            toast(res.note || '已同步到桌面端');
            await refreshAll();
          } catch (err) { toast(err.message || '操作失败'); }
        };
        card.addEventListener('pointerup', finish);
        card.addEventListener('pointercancel', finish);
      });
    }

    function renderChat() {
      const list = cachedMessages.slice(-24);
      $('chatList').innerHTML = list.map((m) => {
        const steps = Array.isArray(m.toolCalls) && m.toolCalls.length
          ? '<div class="tool-rail">已完成 ' + m.toolCalls.length + ' 步：' + esc(m.toolCalls.map((t) => TOOL_NAMES[t.name] || t.name).join(' → ')) + '</div>'
          : '';
        return '<div class="chat-item ' + (m.role === 'user' ? 'user' : 'assistant') + '">' +
          '<div class="chat-meta">' + esc(m.role === 'user' ? '你' : assistantName) + ' · ' + esc(fmtDue(m.createdAt)) + '</div>' +
          steps +
          (m.content ? '<div class="bubble">' + esc(m.content) + '</div>' : '') +
          '</div>';
      }).join('');
      if (streamText || streamSteps.length) renderStreamBubble();
    }

    function renderStreamBubble() {
      let wrap = $('streamWrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'streamWrap';
        wrap.className = 'chat-item assistant';
        $('chatList').appendChild(wrap);
      }
      const stepHtml = streamSteps.length
        ? '<div class="tool-rail">正在执行：' + esc(streamSteps.join(' → ')) + '</div>'
        : '';
      wrap.innerHTML = '<div class="chat-meta">' + esc(assistantName) + ' · 正在回复…</div>' +
        stepHtml +
        '<div class="bubble">' + esc(streamText || '正在调取校园数据并思考…') + '</div>';
      if (activeTab === 'ask') window.scrollTo(0, document.body.scrollHeight);
    }

    async function sendAsk(textOverride) {
      const text = (textOverride ?? $('askInput').value).trim();
      if (!text || $('askBtn').disabled) return;
      if (!textOverride) $('askInput').value = '';
      $('askBtn').disabled = true;
      $('askBtn').classList.add('hidden');
      $('stopBtn').classList.remove('hidden');
      streamSteps = [];
      streamText = '';
      renderStreamBubble();
      try {
        await api('/api/chat/send', { method: 'POST', body: JSON.stringify({ text }) });
        streamText = ''; streamSteps = [];
        await refreshAll();
      } catch (e) {
        streamText = ''; streamSteps = [];
        toast(e.message || '发送失败');
      } finally {
        $('askBtn').disabled = false;
        $('askBtn').classList.remove('hidden');
        $('stopBtn').classList.add('hidden');
      }
    }

    $('askBtn').addEventListener('click', () => sendAsk());
    // 中文输入法用回车上屏时（iOS Safari 报 keyCode 229）不能当成发送
    const isImeEnter = (e) => e.isComposing || e.keyCode === 229;
    $('askInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !isImeEnter(e)) { e.preventDefault(); sendAsk(); }
    });
    $('stopBtn').addEventListener('click', async () => {
      try { await api('/api/chat/cancel', { method: 'POST', body: '{}' }); toast('已停止生成'); } catch {}
    });
    document.querySelectorAll('#askChips button[data-q]').forEach((b) => {
      b.addEventListener('click', () => sendAsk(b.dataset.q));
    });
    document.querySelectorAll('button[data-sample]').forEach((b) => {
      b.addEventListener('click', () => {
        $('captureText').value = b.dataset.sample;
        $('parseBtn').click();
      });
    });

    let captureImageDataUrl = '';
    const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
    // 手机拍的照片常有几 MB，超过电脑端 6 MB 的上限；大图先缩到长边 2000 像素再传。
    // 普通截图（1.5 MB 以内）原样上传，不影响识字。
    async function prepareImage(file) {
      if (file.size <= 1.5 * 1024 * 1024) return readAsDataUrl(file);
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = url;
        });
        const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', 0.85);
      } catch {
        return readAsDataUrl(file); // 浏览器解不开的格式，交给电脑端处理
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    function clearCaptureImage() {
      captureImageDataUrl = '';
      $('captureImage').value = '';
      $('capturePreview').classList.add('hidden');
      $('captureFileMeta').classList.add('hidden');
    }
    $('captureImage').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) { clearCaptureImage(); return; }
      $('captureFileName').textContent = '正在读取图片…';
      $('captureFileMeta').classList.remove('hidden');
      try {
        const dataUrl = await prepareImage(file);
        if (dataUrl.length > 5.5 * 1024 * 1024) { clearCaptureImage(); toast('图片太大，请截取通知部分再试'); return; }
        captureImageDataUrl = dataUrl;
        $('captureFileName').textContent = file.name || '已选择截图';
        $('capturePreview').src = dataUrl;
        $('capturePreview').classList.remove('hidden');
      } catch {
        clearCaptureImage();
        toast('读取图片失败，请换一张');
      }
    });
    $('captureFileClear').addEventListener('click', clearCaptureImage);

    // 截止时间用手机自带的日期时间选择器（值的格式 YYYY-MM-DDTHH:MM，电脑端按上海时间解析）
    function toPickerValue(due) {
      const m = /^(\\d{4}-\\d{2}-\\d{2})[ T](\\d{2}:\\d{2})/.exec(String(due || '').trim());
      return m ? m[1] + 'T' + m[2] : '';
    }

    $('parseBtn').addEventListener('click', async () => {
      const text = $('captureText').value.trim();
      if (!text && !captureImageDataUrl) { toast('请粘贴通知文字或选择截图'); return; }
      $('parseBtn').disabled = true; $('parseBtn').textContent = '识别中…';
      try {
        const res = await api('/api/capture/parse', {
          method: 'POST',
          body: JSON.stringify({ text, imageDataUrl: captureImageDataUrl || undefined }),
        });
        $('capCourse').value = res.course || '';
        $('capTitle').value = res.title || '';
        $('capDue').value = toPickerValue(res.dueAt);
        $('capMethod').value = res.method || '';
        $('flagCourse').classList.toggle('hidden', Boolean(res.course));
        $('flagTitle').classList.toggle('hidden', Boolean(res.title));
        $('flagDue').classList.toggle('hidden', Boolean($('capDue').value));
        $('flagMethod').classList.toggle('hidden', Boolean(res.method));
        if (res.missing && res.missing.length) {
          $('captureMissing').textContent = res.missing.length + ' 项待确认';
          $('captureMissing').classList.remove('hidden');
        } else {
          $('captureMissing').classList.add('hidden');
        }
        $('captureResult').classList.remove('hidden');
        $('captureResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) { toast(e.message || '识别失败'); }
      finally { $('parseBtn').disabled = false; $('parseBtn').textContent = '识别任务字段'; }
    });

    $('confirmCapBtn').addEventListener('click', async () => {
      const title = $('capTitle').value.trim();
      if (!title) { toast('请填写任务标题'); return; }
      $('confirmCapBtn').disabled = true;
      try {
        await api('/api/capture/confirm', {
          method: 'POST',
          body: JSON.stringify({
            course: $('capCourse').value.trim() || undefined,
            title,
            dueAt: $('capDue').value.trim() || undefined,
            method: $('capMethod').value.trim() || undefined,
          }),
        });
        toast('已写入今日与目标');
        $('captureText').value = '';
        clearCaptureImage();
        $('captureResult').classList.add('hidden');
        await refreshAll();
        switchTab('today');
      } catch (e) { toast(e.message || '保存失败'); }
      finally { $('confirmCapBtn').disabled = false; }
    });

    $('resetCapBtn').addEventListener('click', () => { $('captureResult').classList.add('hidden'); });

    const params = new URLSearchParams(location.search);
    const pairParam = params.get('pair');
    if (pairParam) {
      $('pairCodeInput').value = pairParam;
      pairWithCode(pairParam);
    } else if (token) {
      showApp();
    } else {
      showPair();
    }
  </script>
</body>
</html>`;
}
