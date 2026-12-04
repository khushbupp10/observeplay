import { describe, it, expect } from 'vitest';
import { DEFAULT_PROFILE } from './default-profile';
import { defaultAcceptedFields, diffProfiles, effectiveProfile } from './autonomy';
import type { AccessibilityProfile } from '../types/player';

const inferred: AccessibilityProfile = {
  ...DEFAULT_PROFILE,
  playerId: 'p1',
  minReadableTextSize: 24, // barrier
  hearingCapability: 'none', // barrier
  responseTimeMs: 1200, // challenge
  preferredPacing: 'slow', // challenge
};

describe('diffProfiles', () => {
  it('lists only changed fields and classifies them', () => {
    const d = diffProfiles(DEFAULT_PROFILE, inferred);
    expect(d.map((s) => s.field).sort()).toEqual(['hearingCapability', 'minReadableTextSize', 'preferredPacing', 'responseTimeMs']);
    expect(d.find((s) => s.field === 'minReadableTextSize')?.kind).toBe('barrier');
    expect(d.find((s) => s.field === 'preferredPacing')?.kind).toBe('challenge');
  });
});

describe('effectiveProfile', () => {
  it('off: ignores inference entirely', () => {
    const p = effectiveProfile(DEFAULT_PROFILE, inferred, { adaptationMode: 'off', challengeMode: 'adapt_challenge' });
    expect(p.minReadableTextSize).toBe(16);
    expect(p.preferredPacing).toBe('moderate');
    expect(p.playerId).toBe('p1');
  });

  it('automatic + keep_challenge: removes barriers but never lowers difficulty', () => {
    const p = effectiveProfile(DEFAULT_PROFILE, inferred, { adaptationMode: 'automatic', challengeMode: 'keep_challenge' });
    expect(p.minReadableTextSize).toBe(24);
    expect(p.hearingCapability).toBe('none');
    expect(p.responseTimeMs).toBe(500);
    expect(p.preferredPacing).toBe('moderate');
  });

  it('automatic + adapt_challenge: applies everything', () => {
    const p = effectiveProfile(DEFAULT_PROFILE, inferred, { adaptationMode: 'automatic', challengeMode: 'adapt_challenge' });
    expect(p.preferredPacing).toBe('slow');
    expect(p.responseTimeMs).toBe(1200);
  });

  it('suggest: applies exactly the accepted fields, even challenge ones the player chose', () => {
    const p = effectiveProfile(
      DEFAULT_PROFILE,
      inferred,
      { adaptationMode: 'suggest', challengeMode: 'keep_challenge' },
      ['minReadableTextSize', 'preferredPacing'],
    );
    expect(p.minReadableTextSize).toBe(24);
    expect(p.preferredPacing).toBe('slow');
    expect(p.hearingCapability).toBe('full');
    expect(p.responseTimeMs).toBe(500);
  });
});

describe('defaultAcceptedFields', () => {
  it('pre-selects only barrier fixes when keeping challenge', () => {
    const d = diffProfiles(DEFAULT_PROFILE, inferred);
    expect(defaultAcceptedFields(d, { adaptationMode: 'suggest', challengeMode: 'keep_challenge' }).sort()).toEqual([
      'hearingCapability',
      'minReadableTextSize',
    ]);
    expect(defaultAcceptedFields(d, { adaptationMode: 'suggest', challengeMode: 'adapt_challenge' })).toHaveLength(4);
  });
});
