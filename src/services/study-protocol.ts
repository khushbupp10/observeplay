/**
 * Controlled comparison study support (paper Section 7.7).
 *
 * Pure logic for: study configuration, eligibility screening, counterbalanced
 * condition order, an append-only event log, survey scoring, and CSV/JSON export.
 *
 * ETHICS GUARD: real participant sessions are only possible when an approved
 * ethics/IRB protocol number is configured via NEXT_PUBLIC_STUDY_IRB_PROTOCOL.
 * Without it, study mode runs as a clearly-labelled DEMO and every record is
 * tagged demo=true so it cannot be mistaken for study data.
 */

export type StudyCondition = 'A' | 'B' | 'C';

export const CONDITION_INFO: Record<StudyCondition, { name: string; description: string }> = {
  A: { name: 'Manual settings', description: 'A conventional accessibility settings menu configured by the player.' },
  B: { name: 'ObservePlay with review', description: 'Observation-based onboarding; the player reviews and can override every inferred setting.' },
  C: {
    name: 'ObservePlay with autonomy controls',
    description:
      'Observation-based onboarding; the player chooses whether to keep their challenge level and accepts or declines each suggested change.',
  },
};

export interface StudyConfig {
  /** Approved ethics/IRB protocol number. Empty = demo only. */
  irbProtocol: string;
  /** Conditions in this study. The approved protocol decides whether C is included. */
  conditions: StudyCondition[];
  minAge: number;
}

export function readStudyConfig(env: Record<string, string | undefined> = readPublicEnv()): StudyConfig {
  const raw = (env.NEXT_PUBLIC_STUDY_CONDITIONS ?? 'A,B,C')
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter((c): c is StudyCondition => c === 'A' || c === 'B' || c === 'C');
  const conditions = Array.from(new Set(raw));
  return {
    irbProtocol: (env.NEXT_PUBLIC_STUDY_IRB_PROTOCOL ?? '').trim(),
    conditions: conditions.length >= 2 ? conditions : ['A', 'B'],
    minAge: 18,
  };
}

function readPublicEnv(): Record<string, string | undefined> {
  // Next.js inlines NEXT_PUBLIC_* only when referenced literally.
  return {
    NEXT_PUBLIC_STUDY_IRB_PROTOCOL: process.env.NEXT_PUBLIC_STUDY_IRB_PROTOCOL,
    NEXT_PUBLIC_STUDY_CONDITIONS: process.env.NEXT_PUBLIC_STUDY_CONDITIONS,
  };
}

export function isDemoMode(config: StudyConfig): boolean {
  return config.irbProtocol.length === 0;
}

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------

export interface EligibilityInput {
  age: number | null;
  consentItems: Record<string, boolean>;
}

export type EligibilityResult =
  | { eligible: true }
  | { eligible: false; reason: 'age_missing' | 'under_age' | 'consent_incomplete' };

export function checkEligibility(input: EligibilityInput, config: StudyConfig, requiredItems: string[]): EligibilityResult {
  if (input.age === null || !Number.isFinite(input.age)) return { eligible: false, reason: 'age_missing' };
  if (input.age < config.minAge) return { eligible: false, reason: 'under_age' };
  if (!requiredItems.every((k) => input.consentItems[k] === true)) return { eligible: false, reason: 'consent_incomplete' };
  return { eligible: true };
}

// ---------------------------------------------------------------------------
// Counterbalancing
// ---------------------------------------------------------------------------

/** All orderings of the conditions, in a fixed lexicographic order. */
export function allOrders(conditions: StudyCondition[]): StudyCondition[][] {
  if (conditions.length <= 1) return [conditions.slice()];
  const out: StudyCondition[][] = [];
  conditions.forEach((c, i) => {
    const rest = [...conditions.slice(0, i), ...conditions.slice(i + 1)];
    for (const tail of allOrders(rest)) out.push([c, ...tail]);
  });
  return out;
}

/**
 * Fully counterbalanced order: participant n (1-based) gets ordering (n-1) mod k!.
 * Recruit in multiples of k! (2 for A/B, 6 for A/B/C) for a balanced design.
 */
export function assignConditionOrder(participantNumber: number, conditions: StudyCondition[]): StudyCondition[] {
  const orders = allOrders(conditions);
  const n = Math.max(1, Math.floor(participantNumber));
  return orders[(n - 1) % orders.length];
}

/** Extract the trailing number from an ID like "OP-CMP-007" → 7. */
export function participantNumber(participantId: string): number | null {
  const m = /(\d+)\s*$/.exec(participantId.trim());
  return m ? parseInt(m[1], 10) : null;
}

// ---------------------------------------------------------------------------
// Surveys
// ---------------------------------------------------------------------------

/** Standard SUS score (0–100) from ten 1–5 responses. Returns null if incomplete. */
export function scoreSUS(responses: (number | null)[]): number | null {
  if (responses.length !== 10 || responses.some((r) => r === null || r < 1 || r > 5)) return null;
  const sum = (responses as number[]).reduce((acc, r, i) => acc + (i % 2 === 0 ? r - 1 : 5 - r), 0);
  return sum * 2.5;
}

export function mean(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// ---------------------------------------------------------------------------
// Event log
// ---------------------------------------------------------------------------

export type StudyEventType =
  | 'session_start'
  | 'consent_given'
  | 'ineligible'
  | 'condition_start'
  | 'setup_complete'
  | 'setting_changed'
  | 'inference_overridden'
  | 'suggestion_decided'
  | 'autonomy_set'
  | 'task_complete'
  | 'survey_submitted'
  | 'final_survey_submitted'
  | 'withdrawn';

export interface StudyEvent {
  participantId: string;
  sessionId: string;
  demo: boolean;
  irbProtocol: string;
  order: string;
  condition: StudyCondition | null;
  type: StudyEventType;
  timestamp: number;
  data: Record<string, unknown>;
}

export const STUDY_STORAGE_KEY = 'observeplay-study-events';

export interface StudyStore {
  load(): StudyEvent[];
  save(events: StudyEvent[]): void;
}

export const browserStudyStore: StudyStore = {
  load() {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(STUDY_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed as StudyEvent[]) : [];
    } catch {
      return [];
    }
  },
  save(events) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(events));
    } catch {
      /* storage full or blocked: researcher should export often */
    }
  },
};

export function memoryStudyStore(initial: StudyEvent[] = []): StudyStore {
  let events = initial.slice();
  return { load: () => events.slice(), save: (e) => { events = e.slice(); } };
}

export class StudyLogger {
  constructor(
    private store: StudyStore,
    private base: Omit<StudyEvent, 'type' | 'timestamp' | 'data' | 'condition'>,
    private now: () => number = Date.now,
  ) {}

  log(type: StudyEventType, condition: StudyCondition | null, data: Record<string, unknown> = {}): StudyEvent {
    const event: StudyEvent = { ...this.base, condition, type, timestamp: this.now(), data };
    this.store.save([...this.store.load(), event]);
    return event;
  }

  /** Withdrawal: remove every record for this participant, keeping only an anonymous withdrawal marker. */
  withdraw(): void {
    const kept = this.store.load().filter((e) => e.participantId !== this.base.participantId);
    this.store.save([
      ...kept,
      { ...this.base, condition: null, type: 'withdrawn', timestamp: this.now(), data: { dataDeleted: true } },
    ]);
  }
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/** Columns match research-paper/study-materials/data-collection-log-template.csv, plus autonomy measures. */
export const SUMMARY_COLUMNS = [
  'participant_id',
  'order',
  'condition',
  'setup_time_seconds',
  'override_or_settings_changed',
  'memory_complete',
  'reaction_complete',
  'sus_score',
  'tlx_frustration',
  'trust_mean',
  'autonomy_mean',
  'challenge_mode',
  'adaptation_mode',
  'suggestions_accepted',
  'suggestions_declined',
  'notes',
  'session_date',
  'demo',
] as const;

type SummaryRow = Record<(typeof SUMMARY_COLUMNS)[number], string | number | boolean | null>;

export function summarise(events: StudyEvent[]): SummaryRow[] {
  const rows = new Map<string, SummaryRow>();
  for (const e of events) {
    if (!e.condition) continue;
    const key = `${e.participantId}|${e.sessionId}|${e.condition}`;
    let row = rows.get(key);
    if (!row) {
      row = {
        participant_id: e.participantId,
        order: e.order,
        condition: e.condition,
        setup_time_seconds: null,
        override_or_settings_changed: 0,
        memory_complete: null,
        reaction_complete: null,
        sus_score: null,
        tlx_frustration: null,
        trust_mean: null,
        autonomy_mean: null,
        challenge_mode: null,
        adaptation_mode: null,
        suggestions_accepted: null,
        suggestions_declined: null,
        notes: '',
        session_date: new Date(e.timestamp).toISOString().slice(0, 10),
        demo: e.demo,
      };
      rows.set(key, row);
    }
    const d = e.data;
    switch (e.type) {
      case 'setup_complete':
        row.setup_time_seconds = typeof d.setupMs === 'number' ? Math.round(d.setupMs / 100) / 10 : null;
        break;
      case 'setting_changed':
      case 'inference_overridden':
        row.override_or_settings_changed = (row.override_or_settings_changed as number) + 1;
        break;
      case 'suggestion_decided':
        row.suggestions_accepted = (Number(row.suggestions_accepted) || 0) + (d.accepted ? 1 : 0);
        row.suggestions_declined = (Number(row.suggestions_declined) || 0) + (d.accepted ? 0 : 1);
        break;
      case 'autonomy_set':
        row.challenge_mode = String(d.challengeMode ?? '');
        row.adaptation_mode = String(d.adaptationMode ?? '');
        break;
      case 'task_complete':
        if (d.game === 'memory') row.memory_complete = d.completed === true;
        if (d.game === 'reaction') row.reaction_complete = d.completed === true;
        break;
      case 'survey_submitted':
        row.sus_score = (d.susScore as number | null) ?? null;
        row.tlx_frustration = (d.tlxFrustration as number | null) ?? null;
        row.trust_mean = (d.trustMean as number | null) ?? null;
        row.autonomy_mean = (d.autonomyMean as number | null) ?? null;
        break;
    }
  }
  return Array.from(rows.values());
}

export function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(rows: Record<string, unknown>[], columns: readonly string[]): string {
  return [columns.join(','), ...rows.map((r) => columns.map((c) => csvEscape(r[c])).join(','))].join('\n');
}

export const EVENT_COLUMNS = ['participant_id', 'session_id', 'demo', 'irb_protocol', 'order', 'condition', 'type', 'timestamp_iso', 'data'] as const;

export function eventsToCSV(events: StudyEvent[]): string {
  return toCSV(
    events.map((e) => ({
      participant_id: e.participantId,
      session_id: e.sessionId,
      demo: e.demo,
      irb_protocol: e.irbProtocol,
      order: e.order,
      condition: e.condition,
      type: e.type,
      timestamp_iso: new Date(e.timestamp).toISOString(),
      data: e.data,
    })),
    EVENT_COLUMNS,
  );
}
