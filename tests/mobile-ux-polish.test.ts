import { describe, expect, it } from 'vitest';
import { renderMobileCompanionHtml } from '../src/main/companion/mobile-html';

const html = renderMobileCompanionHtml();
const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? '';

describe('手机伴侣页面交互细节', () => {
  it('页面脚本能被浏览器解析（模板字符串里的转义没有写坏）', () => {
    expect(script.length).toBeGreaterThan(1000);
    expect(() => new Function(script)).not.toThrow();
  });

  it('中文输入法按回车上屏时不发送', () => {
    expect(script).toContain('e.isComposing || e.keyCode === 229');
  });

  it('回到前台时重连并刷新，连不上时显示提示条', () => {
    expect(script).toContain("addEventListener('visibilitychange'");
    expect(html).toContain('id="syncBar"');
    expect(script).toContain('连不上电脑端 DAWN');
  });

  it('截止时间用手机日期时间选择器，识别结果转成选择器格式', () => {
    expect(html).toContain('id="capDue" type="datetime-local"');
    const toPickerValue = new Function(`${/function toPickerValue[\s\S]*?\n {4}\}/.exec(script)?.[0]}; return toPickerValue;`)() as (s?: string) => string;
    expect(toPickerValue('2026-12-16 23:00')).toBe('2026-12-16T23:00');
    expect(toPickerValue('2026-12-16T09:05:00+08:00')).toBe('2026-12-16T09:05');
    expect(toPickerValue('下周三')).toBe('');
    expect(toPickerValue(undefined)).toBe('');
  });

  it('晨报插画：白天用白天版，17 点以后、凌晨和深色模式换成傍晚版，切换深浅色时跟着换', () => {
    const start = script.indexOf('function campusScene() {');
    const end = script.indexOf('function syncCampusArt()', start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const fn = script.slice(start, end);
    const sceneAt = (hour: number, theme: 'light' | 'dark') => {
      class FakeDate extends Date { constructor() { super(2026, 11, 9, hour, 10); } }
      return new Function('document', 'Date', `${fn}; return campusScene();`)({ documentElement: { dataset: { theme } } }, FakeDate) as { dusk: boolean; src: string };
    };
    expect(sceneAt(10, 'light')).toMatchObject({ dusk: false, src: '/assets/campus.webp' });
    expect(sceneAt(16, 'light').dusk).toBe(false);
    expect(sceneAt(17, 'light')).toMatchObject({ dusk: true, src: '/assets/campus-dusk.webp' });
    expect(sceneAt(3, 'light').dusk).toBe(true);
    expect(sceneAt(10, 'dark').dusk).toBe(true);
    // 切换深浅色时，已经画在页面上的插画也要换
    const applyStart = script.indexOf('function applyTheme() {');
    expect(script.slice(applyStart, script.indexOf('\n    }', applyStart))).toContain('syncCampusArt();');
  });

  it('底栏「收集」用专用图标，有加到主屏幕用的图标', () => {
    expect(html).toContain('<link rel="icon" type="image/png" href="/assets/icon-64.png" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="旦知" />');
    const tabStart = html.indexOf('<button type="button" data-tab="capture">');
    expect(tabStart).toBeGreaterThan(0);
    expect(html.slice(tabStart, html.indexOf('</button>', tabStart))).toContain('M5 25h10.5l3.5 6.5h10');
  });

  it('大图上传前压缩，避免超过电脑端 6 MB 上限', () => {
    expect(script).toContain('async function prepareImage');
    expect(script).toContain("canvas.toDataURL('image/jpeg', 0.85)");
  });
});
