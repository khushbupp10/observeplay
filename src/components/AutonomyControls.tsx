'use client';

import type { CSSProperties } from 'react';
import {
  formatValue,
  type AdaptableField,
  type AdaptationMode,
  type AdaptationSuggestion,
  type AutonomyPreferences,
  type ChallengeMode,
} from '../services/autonomy';

export interface AutonomyControlsProps {
  prefs: AutonomyPreferences;
  onPrefsChange: (prefs: AutonomyPreferences) => void;
  suggestions: AdaptationSuggestion[];
  accepted: AdaptableField[];
  onToggleSuggestion: (field: AdaptableField, accepted: boolean) => void;
}

const ADAPTATION_OPTIONS: { value: AdaptationMode; label: string; hint: string }[] = [
  { value: 'suggest', label: 'Ask me first', hint: 'Show each suggested change. Only the ones I accept are applied.' },
  { value: 'automatic', label: 'Apply automatically', hint: 'Apply suggested changes for me, following my challenge choice below.' },
  { value: 'off', label: 'Never adapt', hint: 'Ignore what was observed. I will use the standard settings.' },
];

const CHALLENGE_OPTIONS: { value: ChallengeMode; label: string; hint: string }[] = [
  {
    value: 'keep_challenge',
    label: 'Keep my challenge level',
    hint: 'Only remove access barriers (text, contrast, sound, target size). Do not make the game easier.',
  },
  {
    value: 'adapt_challenge',
    label: 'Also adjust difficulty',
    hint: 'Barriers are removed and timing, pacing and number of items may also be adjusted.',
  },
];

export function AutonomyControls({ prefs, onPrefsChange, suggestions, accepted, onToggleSuggestion }: AutonomyControlsProps) {
  const acceptedSet = new Set(accepted);
  return (
    <div>
      <fieldset style={fieldsetStyle}>
        <legend style={legendStyle}>How should ObservePlay use what it observed?</legend>
        {ADAPTATION_OPTIONS.map((o) => (
          <label key={o.value} style={optionStyle}>
            <input
              type="radio"
              name="adaptation-mode"
              value={o.value}
              checked={prefs.adaptationMode === o.value}
              onChange={() => onPrefsChange({ ...prefs, adaptationMode: o.value })}
              style={inputStyle}
            />
            <span>
              <strong>{o.label}</strong>
              <span style={hintStyle}>{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset style={fieldsetStyle} disabled={prefs.adaptationMode === 'off'}>
        <legend style={legendStyle}>Challenge</legend>
        {CHALLENGE_OPTIONS.map((o) => (
          <label key={o.value} style={optionStyle}>
            <input
              type="radio"
              name="challenge-mode"
              value={o.value}
              checked={prefs.challengeMode === o.value}
              onChange={() => onPrefsChange({ ...prefs, challengeMode: o.value })}
              style={inputStyle}
            />
            <span>
              <strong>{o.label}</strong>
              <span style={hintStyle}>{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {prefs.adaptationMode === 'suggest' && (
        <fieldset style={fieldsetStyle}>
          <legend style={legendStyle}>Suggested changes</legend>
          {suggestions.length === 0 ? (
            <p style={{ margin: 0 }}>No suggested changes yet. Either nothing has been observed, or the standard settings already match.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {suggestions.map((s) => (
                <li key={s.field} style={{ marginBottom: 10 }}>
                  <label style={optionStyle}>
                    <input
                      type="checkbox"
                      checked={acceptedSet.has(s.field)}
                      onChange={(e) => onToggleSuggestion(s.field, e.target.checked)}
                      style={inputStyle}
                    />
                    <span>
                      <strong>{s.label}</strong>{' '}
                      <span style={s.kind === 'barrier' ? barrierTagStyle : challengeTagStyle}>
                        {s.kind === 'barrier' ? 'Access barrier' : 'Changes difficulty'}
                      </span>
                      <span style={hintStyle}>
                        {formatValue(s.from)} → {formatValue(s.to)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
      )}
    </div>
  );
}

const fieldsetStyle: CSSProperties = { border: '1px solid var(--border)', borderRadius: 8, padding: '12px 16px', margin: '0 0 16px 0' };
const legendStyle: CSSProperties = { fontWeight: 700, padding: '0 6px' };
const optionStyle: CSSProperties = { display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0', cursor: 'pointer' };
const inputStyle: CSSProperties = { width: 24, height: 24, marginTop: 2, flexShrink: 0, minHeight: 0, minWidth: 0 };
const hintStyle: CSSProperties = { display: 'block', fontSize: 14, color: 'var(--text-muted)', marginTop: 2 };
const tagBase: CSSProperties = { fontSize: 14, fontWeight: 700, padding: '1px 8px', borderRadius: 10, marginLeft: 4 };
const barrierTagStyle: CSSProperties = { ...tagBase, background: 'var(--surface-success)', color: 'var(--text-success)' };
const challengeTagStyle: CSSProperties = { ...tagBase, background: 'var(--surface-warn)', color: 'var(--text-warn)' };
