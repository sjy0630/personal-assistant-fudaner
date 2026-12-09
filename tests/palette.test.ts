import { describe, expect, it } from 'vitest';
import {
  ART_SOURCE_INKS, DEFAULT_PALETTE_ID, PALETTE_FIELDS, PALETTE_PRESETS, artFilterMatrix, artInksFor, contrastRatio,
  findPreset, isCustomized, paletteArtFilter, paletteCss, paletteTokens, resolvePalette,
} from '../src/shared/palette';

const hexOf = (value: string) => /^#[0-9a-f]{6}$/.test(value);

describe('配色：7 个基础色推算整套界面颜色', () => {
  it('默认是校园漫步，预设 id 不重复', () => {
    expect(DEFAULT_PALETTE_ID).toBe('campus-walk');
    expect(findPreset(undefined).id).toBe('campus-walk');
    expect(new Set(PALETTE_PRESETS.map((p) => p.id)).size).toBe(PALETTE_PRESETS.length);
    expect(resolvePalette(null)).toEqual(findPreset('campus-walk').seeds);
  });

  it.each(PALETTE_PRESETS.flatMap((p) => (['light', 'dark'] as const).map((mode) => [p.id, mode] as const)))('%s（%s）：文字和按钮都看得清', (id, mode) => {
    const tokens = paletteTokens(findPreset(id).seeds, mode);
    for (const [key, value] of Object.entries(tokens)) {
      if (!['shadow', 'backdrop'].includes(key)) expect(hexOf(value), `${key}=${value}`).toBe(true);
    }
    const pairs: [string, string][] = [
      ['text', 'paper'], ['text', 'surface'], ['muted', 'paper'], ['muted', 'surface'], ['muted', 'sunken'], ['muted', 'raised'],
      ['accent-text', 'paper'], ['accent-text', 'surface'], ['leaf-text', 'paper'], ['leaf-text', 'surface'], ['danger', 'surface'],
      ['on-accent', 'accent-text'], ['text', 'meadow'], ['accent-text', 'accent-soft'], ['leaf-text', 'leaf-pale'], ['ok', 'leaf-pale'],
      ['on-primary', 'primary'], ['on-mast', 'mast'], ['on-mast-muted', 'mast'],
      ['on-ground', 'ground'], ['on-ground-muted', 'ground'], ['on-meadow', 'meadow'],
    ];
    for (const [fg, bg] of pairs) {
      expect(contrastRatio(tokens[fg], tokens[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('自定义色值只接受十六进制颜色，其余忽略', () => {
    const seeds = resolvePalette({ preset: 'fudan-blue-red', custom: { accent: '#AA2233', ink: 'red', leaf: 'url(x)' as string } });
    expect(seeds.accent).toBe('#aa2233');
    expect(seeds.ink).toBe(findPreset('fudan-blue-red').seeds.ink);
    expect(seeds.leaf).toBe(findPreset('fudan-blue-red').seeds.leaf);
    expect(isCustomized({ preset: 'fudan-blue-red', custom: { accent: '#aa2233' } })).toBe(true);
    expect(isCustomized({ preset: 'fudan-blue-red', custom: {} })).toBe(false);
    expect(resolvePalette({ preset: '不存在' })).toEqual(findPreset('campus-walk').seeds);
  });

  it('生成浅色和深色两套 CSS 变量', () => {
    const css = paletteCss(findPreset('campus-walk').seeds);
    expect(css).toContain(':root{--dawn-paper:#faf7ed;');
    expect(css).toContain(':root[data-theme="dark"]{--dawn-paper:');
    for (const field of PALETTE_FIELDS) expect(css).toContain(`--dawn-${field.key}:`);
  });

  it('插画换色：默认配色保持原图，其他配色把四种油墨映射过去', () => {
    expect(artInksFor(findPreset('campus-walk').seeds, findPreset('campus-walk'))).toBeNull();
    expect(artFilterMatrix(null)).toBeNull();
    const preset = findPreset('fudan-blue-red');
    const inks = artInksFor(preset.seeds, preset)!;
    const values = artFilterMatrix(inks)!.split(' ').map(Number);
    expect(values).toHaveLength(20);
    const apply = (color: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
      return [0, 1, 2].map((row) => Math.round((values[row * 5] * r + values[row * 5 + 1] * g + values[row * 5 + 2] * b + values[row * 5 + 4]) * 255));
    };
    ART_SOURCE_INKS.forEach((src, i) => {
      const target = [1, 3, 5].map((j) => parseInt(inks[i].slice(j, j + 2), 16));
      apply(src).forEach((v, k) => expect(Math.abs(v - target[k])).toBeLessThanOrEqual(1));
    });
    // 自定义成和原图很接近的颜色时不套滤镜
    const custom = resolvePalette({ preset: 'campus-walk', custom: { accent: '#c95536' } });
    expect(artInksFor(custom, findPreset('campus-walk'))).toBeNull();
    expect(paletteArtFilter({ preset: 'campus-walk', custom: { accent: '#c95536' } })).toBeNull();
    // 只改朱色时，只有插画里的橘红跟着变
    const blue = artInksFor(resolvePalette({ preset: 'campus-walk', custom: { accent: '#3355cc' } }), findPreset('campus-walk'))!;
    expect(blue[0]).toBe(ART_SOURCE_INKS[0]);
    expect(blue[2]).toBe(ART_SOURCE_INKS[2]);
    expect(blue[3]).toBe(ART_SOURCE_INKS[3]);
    expect(blue[1]).not.toBe(ART_SOURCE_INKS[1]);
    expect(paletteArtFilter({ preset: 'fudan-blue-red' })).toBe(artFilterMatrix(findPreset('fudan-blue-red').art));
  });
});
