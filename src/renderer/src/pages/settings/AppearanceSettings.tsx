import { useState, type CSSProperties } from 'react';
import { PALETTE_FIELDS, PALETTE_PRESETS, findPreset, isCustomized, resolvePalette, type PaletteKey, type PaletteSeeds } from '../../../../shared/palette';
import { getThemePreference, setThemePreference, type ThemePreference } from '../../theme';
import { setPalette, usePalette } from '../../theme/palette';

function miniStyle(seeds: PaletteSeeds): CSSProperties {
  return {
    '--mini-paper': seeds.paper, '--mini-ink': seeds.ink, '--mini-accent': seeds.accent, '--mini-meadow': seeds.meadow,
    '--mini-leaf': seeds.leaf, '--mini-mast': seeds.mast, '--mini-ground': seeds.ground,
  } as CSSProperties;
}

/** 外观：深浅色 + 配色（4 套预设，7 个基础色都能自己改）。改动立即生效并自动保存，手机伴侣刷新后同步。 */
export function AppearanceSettings() {
  const palette = usePalette();
  const seeds = resolvePalette(palette);
  const preset = findPreset(palette.preset);
  const customized = isCustomized(palette);
  const [theme, setTheme] = useState(getThemePreference);

  const changeColor = (key: PaletteKey, value: string) => {
    const custom = { ...palette.custom, [key]: value };
    if (value.toLowerCase() === preset.seeds[key]) delete custom[key];
    setPalette({ preset: preset.id, custom });
  };

  return (
    <div className="appearance-settings">
      <section>
        <h2>深浅色</h2>
        <div className="appearance-modes" role="radiogroup" aria-label="深浅色">
          {([['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']] as const).map(([value, label]) => (
            <label key={value} className={theme === value ? 'is-selected' : ''}>
              <input type="radio" name="theme-mode" value={value} checked={theme === value} onChange={() => { setThemePreference(value as ThemePreference); setTheme(value); }} />
              {label}
            </label>
          ))}
        </div>
      </section>

      <section>
        <h2>配色</h2>
        <p className="muted small">选一套预设，或者在下面改任意一个基础色。其他颜色会自动推算，文字会自动加深或提亮，保证看得清。手机伴侣页面刷新后用同一套配色。</p>
        <div className="palette-presets">
          {PALETTE_PRESETS.map((p) => (
            <button key={p.id} type="button" className="palette-card" aria-pressed={p.id === preset.id} onClick={() => setPalette({ preset: p.id })}>
              <span className="palette-mini" style={miniStyle(p.seeds)} aria-hidden="true">
                <i className="mini-mast" /><i className="mini-ground" /><i className="mini-sun" /><i className="mini-line" /><i className="mini-pill" />
              </span>
              <strong>{p.name}{p.id === preset.id && customized && <em>已调整</em>}</strong>
              <small>{p.note}</small>
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="palette-fields-head">
          <h2>基础色 · {preset.name}</h2>
          {customized && <button type="button" onClick={() => setPalette({ preset: preset.id })}>恢复这套预设的颜色</button>}
        </div>
        <div className="palette-fields">
          {PALETTE_FIELDS.map((field) => {
            const changed = !!palette.custom?.[field.key];
            return (
              <label key={field.key} className="palette-field">
                <input type="color" value={seeds[field.key]} onChange={(e) => changeColor(field.key, e.target.value)} aria-describedby={`palette-hint-${field.key}`} />
                <span className="palette-field-text">
                  <strong>{field.label}{changed && <em>已改</em>}</strong>
                  <small id={`palette-hint-${field.key}`}>{field.hint}</small>
                </span>
                <code>{seeds[field.key]}</code>
              </label>
            );
          })}
        </div>
        <p className="muted small">想把某套配色定为团队默认：改 <code>src/shared/palette.ts</code> 里 PALETTE_PRESETS 的色值即可，桌面端和手机端会一起变。</p>
      </section>
    </div>
  );
}
