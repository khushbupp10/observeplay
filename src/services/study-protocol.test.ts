import { describe, it, expect } from 'vitest';
import {
  StudyLogger,
  allOrders,
  assignConditionOrder,
  checkEligibility,
  csvEscape,
  isDemoMode,
  memoryStudyStore,
  participantNumber,
  readStudyConfig,
  scoreSUS,
  summarise,
} from './study-protocol';

const config = readStudyConfig({ NEXT_PUBLIC_STUDY_IRB_PROTOCOL: 'IRB-2027-001', NEXT_PUBLIC_STUDY_CONDITIONS: 'A,B,C' });
const items = ['read_info', 'voluntary', 'data', 'agree'];
const allYes = Object.fromEntries(items.map((k) => [k, true]));

describe('config', () => {
  it('is demo mode when no ethics protocol is configured', () => {
    expect(isDemoMode(readStudyConfig({}))).toBe(true);
    expect(isDemoMode(config)).toBe(false);
  });
  it('falls back to A,B when conditions are invalid', () => {
    expect(readStudyConfig({ NEXT_PUBLIC_STUDY_CONDITIONS: 'X' }).conditions).toEqual(['A', 'B']);
  });
});

describe('checkEligibility', () => {
  it('rejects under-18s even with full consent', () => {
    expect(checkEligibility({ age: 17, consentItems: allYes }, config, items)).toEqual({ eligible: false, reason: 'under_age' });
  });
  it('rejects missing age', () => {
    expect(checkEligibility({ age: null, consentItems: allYes }, config, items)).toEqual({ eligible: false, reason: 'age_missing' });
  });
  it('rejects incomplete consent', () => {
    expect(checkEligibility({ age: 30, consentItems: { ...allYes, agree: false } }, config, items)).toEqual({
      eligible: false,
      reason: 'consent_incomplete',
    });
  });
  it('accepts adults with full consent', () => {
    expect(checkEligibility({ age: 18, consentItems: allYes }, config, items)).toEqual({ eligible: true });
  });
});

describe('counterbalancing', () => {
  it('produces all 6 orders for 3 conditions', () => {
    expect(allOrders(['A', 'B', 'C'])).toHaveLength(6);
  });
  it('balances positions across each block of k! participants', () => {
    const orders = [1, 2, 3, 4, 5, 6].map((n) => assignConditionOrder(n, ['A', 'B', 'C']));
    expect(new Set(orders.map((o) => o.join(''))).size).toBe(6);
    for (const pos of [0, 1, 2]) {
      const counts = { A: 0, B: 0, C: 0 };
      orders.forEach((o) => counts[o[pos]]++);
      expect(counts).toEqual({ A: 2, B: 2, C: 2 });
    }
  });
  it('alternates AB/BA for two conditions', () => {
    expect(assignConditionOrder(1, ['A', 'B'])).toEqual(['A', 'B']);
    expect(assignConditionOrder(2, ['A', 'B'])).toEqual(['B', 'A']);
    expect(assignConditionOrder(3, ['A', 'B'])).toEqual(['A', 'B']);
  });
  it('parses participant numbers', () => {
    expect(participantNumber('OP-CMP-007')).toBe(7);
    expect(participantNumber('abc')).toBeNull();
  });
});

describe('scoreSUS', () => {
  it('scores best possible answers as 100', () => {
    expect(scoreSUS([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
  });
  it('scores neutral answers as 50', () => {
    expect(scoreSUS(Array(10).fill(3))).toBe(50);
  });
  it('returns null when an item is skipped', () => {
    expect(scoreSUS([5, 1, 5, 1, 5, 1, 5, 1, 5, null])).toBeNull();
  });
});

describe('StudyLogger', () => {
  const base = { sessionId: 's1', demo: false, irbProtocol: 'IRB-2027-001', order: 'AB' };

  it('summarises setup time, overrides and survey scores per condition', () => {
    const store = memoryStudyStore();
    let t = 1_000;
    const log = new StudyLogger(store, { ...base, participantId: 'P1' }, () => t);
    log.log('condition_start', 'B');
    log.log('inference_overridden', 'B', { field: 'minReadableTextSize' });
    log.log('inference_overridden', 'B', { field: 'preferredPacing' });
    t += 42_000;
    log.log('setup_complete', 'B', { setupMs: 42_000 });
    log.log('task_complete', 'B', { game: 'memory', completed: true });
    log.log('task_complete', 'B', { game: 'reaction', completed: false });
    log.log('survey_submitted', 'B', { susScore: 72.5, tlxFrustration: 30, trustMean: 4, autonomyMean: 4.5 });
    const [row] = summarise(store.load());
    expect(row).toMatchObject({
      participant_id: 'P1',
      condition: 'B',
      setup_time_seconds: 42,
      override_or_settings_changed: 2,
      memory_complete: true,
      reaction_complete: false,
      sus_score: 72.5,
      autonomy_mean: 4.5,
    });
  });

  it('withdraw deletes only that participant and leaves an anonymous marker', () => {
    const store = memoryStudyStore();
    new StudyLogger(store, { ...base, participantId: 'P1' }).log('consent_given', null);
    const p2 = new StudyLogger(store, { ...base, participantId: 'P2' });
    p2.log('consent_given', null);
    p2.log('condition_start', 'A');
    p2.withdraw();
    const events = store.load();
    expect(events.filter((e) => e.participantId === 'P2').map((e) => e.type)).toEqual(['withdrawn']);
    expect(events.filter((e) => e.participantId === 'P1')).toHaveLength(1);
  });
});

describe('csvEscape', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape(null)).toBe('');
  });
});
