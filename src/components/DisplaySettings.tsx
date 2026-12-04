'use client';

import type { CSSProperties } from 'react';
import type { AccessibilityProfile } from '../types/player';

/** Settings the player sets directly. They always win over observed values. */
export type DisplayOverrides = Partial<
  Pick<AccessibilityProfile, 'minReadableTextSize' | 'minContrastRatio' | 'hearingCapability' | 'preferredPacing'>
>;

export interface DisplaySettingsProps {
  current: AccessibilityProfile;
  overrides: DisplayOverrides;
  onChange: (next: DisplayOverrides) => void;
  reduceMotion: boolean;
  onReduceMotionChange: (on: boolean) => void;
}

const TEXT_SIZES: [number, string][] = [
  [16, 'Standard'],
  [20, 'Large (125%)'],
  [24, 'Extra large (150%)'],
];

export function DisplaySettings({ current, overrides, onChange, reduceMotion, onReduceMotionChange }: DisplaySettingsProps) {
  const set = <K extends keyof DisplayOverrides>(key: K, value: DisplayOverrides[K]) => onChange({ ...overrides, [key]: value });
  const textSize = current.minReadableTextSize >= 24 ? 24 : current.minReadableTextSize >= 20 ? 20 : 16;
  return (
    <div>
      <h2 style={{ fontSize: 26, fontWeight: 800, margin: '0 0 8px 0' }}>Display &amp; Sound</h2>
      <p style={{ margin: '0 0 16px 0' }}>
        These apply to every page and game straight away and override anything ObservePlay observed.
      </p>

      <fieldset style={fieldset}>
        <legend style={legend}>Text and game size</legend>
        {TEXT_SIZES.map(([v, label]) => (
          <label key={v} style={row}>
            <input type="radio" name="display-text" checked={textSize === v} onChange={() => set('minReadableTextSize', v)} style={box} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset style={fieldset}>
        <legend style={legend}>Contrast</legend>
        <label style={row}>
          <input type="radio" name="display-contrast" checked={current.minContrastRatio <= 4.5} onChange={() => set('minContrastRatio', 4.5)} style={box} />
          <span>Standard (follows your device’s light or dark mode)</span>
        </label>
        <label style={row}>
          <input type="radio" name="display-contrast" checked={current.minContrastRatio > 4.5} onChange={() => set('minContrastRatio', 7)} style={box} />
          <span>High contrast (black background, white text, shapes on game colours)</span>
        </label>
      </fieldset>

      <fieldset style={fieldset}>
        <legend style={legend}>Sound</legend>
        {(
          [
            ['full', 'Sound only'],
            ['partial', 'Sound with visual cues'],
            ['none', 'Visual cues and captions instead of sound'],
          ] as const
        ).map(([v, label]) => (
          <label key={v} style={row}>
            <input type="radio" name="display-sound" checked={current.hearingCapability === v} onChange={() => set('hearingCapability', v)} style={box} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset style={fieldset}>
        <legend style={legend}>Game speed</legend>
        {(
          [
            ['fast', 'Fast'],
            ['moderate', 'Standard'],
            ['slow', 'No time limit'],
          ] as const
        ).map(([v, label]) => (
          <label key={v} style={row}>
            <input type="radio" name="display-pacing" checked={current.preferredPacing === v} onChange={() => set('preferredPacing', v)} style={box} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset style={fieldset}>
        <legend style={legend}>Motion</legend>
        <label style={row}>
          <input type="checkbox" checked={reduceMotion} onChange={(e) => onReduceMotionChange(e.target.checked)} style={box} />
          <span>Reduce motion (stop background animations and moving decorations)</span>
        </label>
      </fieldset>

      {Object.keys(overrides).length > 0 && (
        <button type="button" onClick={() => onChange({})} style={resetBtn}>
          Reset to my profile
        </button>
      )}
    </div>
  );
}

const fieldset: CSSProperties = { border: '1px solid var(--border-strong)', borderRadius: 8, padding: '10px 16px', margin: '0 0 16px 0' };
const legend: CSSProperties = { fontWeight: 700, padding: '0 6px' };
const row: CSSProperties = { display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', minHeight: 44, cursor: 'pointer' };
const box: CSSProperties = { width: 24, height: 24, flexShrink: 0, minHeight: 0, minWidth: 0 };
const resetBtn: CSSProperties = {
  fontSize: 16, fontWeight: 700, padding: '12px 22px', borderRadius: 8, minHeight: 48, cursor: 'pointer',
  background: 'var(--surface)', color: 'var(--link)', border: '2px solid var(--link)',
};
