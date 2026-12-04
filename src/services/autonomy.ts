/**
 * Player autonomy over observation-based adaptation.
 *
 * Responds to TACCESS reviewer feedback: inference must never silently lower
 * the challenge a player wants. Adaptations are split into two kinds:
 *
 *  - "barrier": removes an access barrier (text size, contrast, hearing,
 *    input method, target precision). These change *whether* a player can
 *    perceive or operate the game.
 *  - "challenge": changes *how hard* the game is (response window, pacing,
 *    number of simultaneous elements, assumed accuracy).
 *
 * Players choose how inference is applied:
 *  - adaptationMode "automatic": apply inferred values, filtered by challengeMode
 *  - adaptationMode "suggest":   apply only the inferred values the player accepted
 *  - adaptationMode "off":       ignore inference entirely; use the baseline
 *
 * challengeMode "keep_challenge" means challenge-type inferences are never
 * applied automatically (the player can still accept them one by one).
 */

import type { AccessibilityProfile } from '../types/player';

export type AdaptationMode = 'automatic' | 'suggest' | 'off';
export type ChallengeMode = 'keep_challenge' | 'adapt_challenge';
export type AdaptationKind = 'barrier' | 'challenge';

export interface AutonomyPreferences {
  adaptationMode: AdaptationMode;
  challengeMode: ChallengeMode;
}

export const DEFAULT_AUTONOMY: AutonomyPreferences = {
  adaptationMode: 'suggest',
  challengeMode: 'keep_challenge',
};

/** Profile fields that inference can change, with their kind and a plain-language label. */
export const ADAPTABLE_FIELDS = {
  inputMethods: { kind: 'barrier', label: 'Input methods' },
  minReadableTextSize: { kind: 'barrier', label: 'Text size' },
  minContrastRatio: { kind: 'barrier', label: 'Contrast' },
  colorBlindnessType: { kind: 'barrier', label: 'Colour vision support' },
  visualFieldRestriction: { kind: 'barrier', label: 'Visual field support' },
  hearingCapability: { kind: 'barrier', label: 'Visual alternatives to sound' },
  preferredAudioChannel: { kind: 'barrier', label: 'Mono / stereo audio' },
  reachableScreenZone: { kind: 'barrier', label: 'Reachable screen area' },
  clickPrecision: { kind: 'barrier', label: 'Target size' },
  holdDuration: { kind: 'barrier', label: 'Hold duration' },
  preferredInstructionFormat: { kind: 'barrier', label: 'Instruction format' },
  responseTimeMs: { kind: 'challenge', label: 'Time allowed to respond' },
  inputAccuracy: { kind: 'challenge', label: 'Accuracy tolerance' },
  preferredPacing: { kind: 'challenge', label: 'Game pacing (incl. no time limit)' },
  maxSimultaneousElements: { kind: 'challenge', label: 'Items on screen at once' },
} as const satisfies Record<string, { kind: AdaptationKind; label: string }>;

export type AdaptableField = keyof typeof ADAPTABLE_FIELDS;

export interface AdaptationSuggestion {
  field: AdaptableField;
  kind: AdaptationKind;
  label: string;
  from: unknown;
  to: unknown;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** List the fields where the inferred profile differs from the baseline. */
export function diffProfiles(
  baseline: AccessibilityProfile,
  inferred: AccessibilityProfile,
): AdaptationSuggestion[] {
  const out: AdaptationSuggestion[] = [];
  for (const field of Object.keys(ADAPTABLE_FIELDS) as AdaptableField[]) {
    if (!sameValue(baseline[field], inferred[field])) {
      const meta = ADAPTABLE_FIELDS[field];
      out.push({ field, kind: meta.kind, label: meta.label, from: baseline[field], to: inferred[field] });
    }
  }
  return out;
}

/** Fields that would be pre-selected for the player in suggest mode. */
export function defaultAcceptedFields(
  suggestions: AdaptationSuggestion[],
  prefs: AutonomyPreferences,
): AdaptableField[] {
  return suggestions
    .filter((s) => prefs.challengeMode === 'adapt_challenge' || s.kind === 'barrier')
    .map((s) => s.field);
}

/**
 * Compute the profile games actually use.
 * Manual overrides on the inferred profile always win when the field is applied.
 */
export function effectiveProfile(
  baseline: AccessibilityProfile,
  inferred: AccessibilityProfile,
  prefs: AutonomyPreferences,
  acceptedFields: readonly AdaptableField[] = [],
): AccessibilityProfile {
  if (prefs.adaptationMode === 'off') {
    return { ...baseline, playerId: inferred.playerId };
  }
  const suggestions = diffProfiles(baseline, inferred);
  const apply =
    prefs.adaptationMode === 'suggest'
      ? new Set<AdaptableField>(acceptedFields)
      : new Set<AdaptableField>(defaultAcceptedFields(suggestions, prefs));

  const result: AccessibilityProfile = { ...baseline, playerId: inferred.playerId };
  const target = result as unknown as Record<string, unknown>;
  for (const s of suggestions) {
    if (apply.has(s.field)) target[s.field] = inferred[s.field];
  }
  result.learnedPreferences = { ...baseline.learnedPreferences, ...inferred.learnedPreferences };
  result.manualOverrides = { ...inferred.manualOverrides };
  return result;
}

export function formatValue(v: unknown): string {
  if (v === null || v === undefined) return 'none';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
