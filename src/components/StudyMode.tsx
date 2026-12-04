'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { AccessibilityProfile } from '../types/player';
import { OnboardingGame } from './OnboardingGame';
import { MemoryGame } from './MemoryGame';
import { ReactionGame } from './ReactionGame';
import { AutonomyControls } from './AutonomyControls';
import { buildProfileFromOnboardingObservations } from '../services/profile-learner';
import { DEFAULT_PROFILE } from '../services/default-profile';
import {
  ADAPTABLE_FIELDS,
  DEFAULT_AUTONOMY,
  defaultAcceptedFields,
  diffProfiles,
  effectiveProfile,
  type AdaptableField,
  type AutonomyPreferences,
} from '../services/autonomy';
import {
  CONDITION_INFO,
  StudyLogger,
  assignConditionOrder,
  browserStudyStore,
  checkEligibility,
  eventsToCSV,
  isDemoMode,
  mean,
  participantNumber,
  readStudyConfig,
  scoreSUS,
  summarise,
  toCSV,
  SUMMARY_COLUMNS,
  type StudyCondition,
  type StudyConfig,
  type StudyStore,
} from '../services/study-protocol';
import { applyProfileToBody } from '../utils/profile-body';

// ---------------------------------------------------------------------------
// Consent content. Replace with the exact wording your ethics board approves.
// ---------------------------------------------------------------------------

export const CONSENT_ITEMS = [
  { key: 'read_info', text: 'I have read the study information (or had it read to me) and my questions have been answered.' },
  { key: 'voluntary', text: 'I understand that taking part is voluntary and I can stop at any time without giving a reason.' },
  { key: 'data', text: 'I understand that the app records my settings, setup time, game results and survey answers under a code, not my name.' },
  { key: 'agree', text: 'I agree to take part in this study.' },
] as const;

const SUS_ITEMS = [
  'I think that I would like to use this setup method frequently.',
  'I found the setup method unnecessarily complex.',
  'I thought the setup method was easy to use.',
  'I think that I would need the support of a technical person to use this setup method.',
  'I found the various functions in this setup method were well integrated.',
  'I thought there was too much inconsistency in this setup method.',
  'I would imagine that most people would learn to use this setup method very quickly.',
  'I found the setup method very cumbersome to use.',
  'I felt very confident using the setup method.',
  'I needed to learn a lot of things before I could get going with this setup method.',
];

const TRUST_ITEMS = [
  'I trust that the system respected my accessibility needs.',
  'I knew why the system made the choices it did.',
  'I would use this setup method again for a new game.',
];

const AUTONOMY_ITEMS = [
  'I felt in control of how the game was set up for me.',
  'The game kept the level of challenge I wanted.',
  'I could change any setting I did not agree with.',
];

type Stage =
  | { kind: 'researcher' }
  | { kind: 'consent' }
  | { kind: 'ineligible'; reason: string }
  | { kind: 'intro'; index: number }
  | { kind: 'setup'; index: number }
  | { kind: 'autonomy'; index: number }
  | { kind: 'task'; index: number; game: 'memory' | 'reaction' }
  | { kind: 'survey'; index: number }
  | { kind: 'final' }
  | { kind: 'done' }
  | { kind: 'withdrawn' };

export interface StudyModeProps {
  config?: StudyConfig;
  store?: StudyStore;
  onExit?: () => void;
}

export function StudyMode({ config: configProp, store = browserStudyStore, onExit }: StudyModeProps) {
  const config = useMemo(() => configProp ?? readStudyConfig(), [configProp]);
  const demo = isDemoMode(config);

  const [stage, setStage] = useState<Stage>({ kind: 'researcher' });
  const [participantId, setParticipantId] = useState('');
  const [order, setOrder] = useState<StudyCondition[]>([]);
  const [logger, setLogger] = useState<StudyLogger | null>(null);
  const [profile, setProfile] = useState<AccessibilityProfile>(DEFAULT_PROFILE);
  const [inferred, setInferred] = useState<AccessibilityProfile | null>(null);
  const setupStart = useRef(0);
  const generatedRef = useRef<AccessibilityProfile | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus to the new heading on every stage change (screen reader + keyboard users).
  useEffect(() => {
    headingRef.current?.focus();
  }, [stage]);

  const condition = 'index' in stage ? order[stage.index] : null;

  const startCondition = useCallback(
    (index: number) => {
      setProfile(DEFAULT_PROFILE);
      setInferred(null);
      generatedRef.current = null;
      applyProfileToBody(DEFAULT_PROFILE);
      setStage({ kind: 'intro', index });
    },
    [],
  );

  const beginSetup = (index: number) => {
    setupStart.current = Date.now();
    logger?.log('condition_start', order[index], { position: index + 1 });
    setStage({ kind: 'setup', index });
  };

  const finishSetup = (index: number, finalProfile: AccessibilityProfile, extra: Record<string, unknown> = {}) => {
    logger?.log('setup_complete', order[index], { setupMs: Date.now() - setupStart.current, ...extra });
    setProfile(finalProfile);
    applyProfileToBody(finalProfile);
    setStage({ kind: 'task', index, game: 'memory' });
  };

  const nextAfterSurvey = (index: number) => {
    if (index + 1 < order.length) startCondition(index + 1);
    else setStage({ kind: 'final' });
  };

  const withdraw = () => {
    logger?.withdraw();
    applyProfileToBody(DEFAULT_PROFILE);
    setStage({ kind: 'withdrawn' });
  };

  const showWithdraw = !['researcher', 'consent', 'ineligible', 'done', 'withdrawn'].includes(stage.kind);

  return (
    <div style={{ padding: 16 }}>
      {demo && (
        <div role="note" style={demoBannerStyle}>
          <strong>DEMO ONLY — not for real participants.</strong> No approved ethics protocol is configured
          (NEXT_PUBLIC_STUDY_IRB_PROTOCOL). Every record is marked demo.
        </div>
      )}
      {condition && (
        <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: '0 0 8px 0' }}>
          Part {(stage as { index: number }).index + 1} of {order.length}
        </p>
      )}

      {stage.kind === 'researcher' && (
        <ResearcherSetup
          config={config}
          headingRef={headingRef}
          participantId={participantId}
          onParticipantIdChange={setParticipantId}
          onStart={(id, ord) => {
            const sessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
            const l = new StudyLogger(store, {
              participantId: id,
              sessionId,
              demo,
              irbProtocol: config.irbProtocol,
              order: ord.join(''),
            });
            l.log('session_start', null, { conditions: ord });
            setOrder(ord);
            setLogger(l);
            setStage({ kind: 'consent' });
          }}
          onExit={onExit}
          store={store}
        />
      )}

      {stage.kind === 'consent' && (
        <ConsentStep
          headingRef={headingRef}
          config={config}
          onDecision={(age, items) => {
            const result = checkEligibility({ age, consentItems: items }, config, CONSENT_ITEMS.map((c) => c.key));
            if (!result.eligible) {
              // Only the reason is stored; age is not recorded for ineligible people.
              logger?.log('ineligible', null, { reason: result.reason });
              setStage({ kind: 'ineligible', reason: result.reason });
              return;
            }
            logger?.log('consent_given', null, { items: Object.keys(items).filter((k) => items[k]), ageConfirmed: true });
            startCondition(0);
          }}
        />
      )}

      {stage.kind === 'ineligible' && (
        <Section headingRef={headingRef} title="Thank you for your interest">
          <p>
            {stage.reason === 'under_age'
              ? `This study is only open to people aged ${config.minAge} or older, so you cannot take part. No data about you has been kept.`
              : 'Taking part needs every consent statement to be confirmed. You have not been enrolled.'}
          </p>
          <button type="button" style={primaryBtn} onClick={() => setStage({ kind: 'researcher' })}>
            Return to researcher screen
          </button>
        </Section>
      )}

      {stage.kind === 'intro' && condition && (
        <Section headingRef={headingRef} title={`Part ${stage.index + 1}: ${CONDITION_INFO[condition].name}`}>
          <p>{participantIntro(condition)}</p>
          <p>Afterwards you will play two short games and answer a few questions. You can take a break at any time.</p>
          <button type="button" style={primaryBtn} onClick={() => beginSetup(stage.index)}>
            Start setup
          </button>
        </Section>
      )}

      {stage.kind === 'setup' && condition === 'A' && (
        <ManualSettings
          headingRef={headingRef}
          onChange={(field, from, to) => logger?.log('setting_changed', 'A', { field, from, to })}
          onDone={(p) => finishSetup(stage.index, p)}
        />
      )}

      {stage.kind === 'setup' && (condition === 'B' || condition === 'C') && (
        <div>
          <h2 ref={headingRef} tabIndex={-1} style={h2Style}>
            Setup: short onboarding activity
          </h2>
          <OnboardingGame
            onGenerateProfile={async (obs) => {
              const p = buildProfileFromOnboardingObservations(obs, participantId);
              generatedRef.current = p;
              return p;
            }}
            onSaveProfile={async (saved) => {
              const generated = generatedRef.current ?? saved;
              let overrides = 0;
              for (const field of Object.keys(ADAPTABLE_FIELDS) as AdaptableField[]) {
                if (JSON.stringify(generated[field]) !== JSON.stringify(saved[field])) {
                  overrides++;
                  logger?.log('inference_overridden', condition, { field, inferred: generated[field], chosen: saved[field] });
                }
              }
              if (condition === 'B') {
                finishSetup(stage.index, saved, { overrides });
              } else {
                setInferred(saved);
                setStage({ kind: 'autonomy', index: stage.index });
              }
            }}
          />
        </div>
      )}

      {stage.kind === 'autonomy' && inferred && (
        <AutonomyStep
          headingRef={headingRef}
          inferred={inferred}
          onDone={(prefs, accepted, suggestions) => {
            logger?.log('autonomy_set', 'C', { ...prefs });
            if (prefs.adaptationMode === 'suggest') {
              for (const s of suggestions) {
                logger?.log('suggestion_decided', 'C', { field: s.field, kind: s.kind, accepted: accepted.includes(s.field) });
              }
            }
            finishSetup(stage.index, effectiveProfile(DEFAULT_PROFILE, inferred, prefs, accepted));
          }}
        />
      )}

      {stage.kind === 'task' && condition && (
        <TaskStep
          headingRef={headingRef}
          game={stage.game}
          profile={profile}
          onResult={(completed, score, timeMs) => {
            logger?.log('task_complete', condition, { game: stage.game, completed, score, timeMs });
            if (stage.game === 'memory') setStage({ kind: 'task', index: stage.index, game: 'reaction' });
            else setStage({ kind: 'survey', index: stage.index });
          }}
        />
      )}

      {stage.kind === 'survey' && condition && (
        <ConditionSurvey
          key={stage.index}
          headingRef={headingRef}
          title={CONDITION_INFO[condition].name}
          onSubmit={(answers) => {
            logger?.log('survey_submitted', condition, answers);
            nextAfterSurvey(stage.index);
          }}
        />
      )}

      {stage.kind === 'final' && (
        <FinalSurvey
          headingRef={headingRef}
          order={order}
          onSubmit={(answers) => {
            logger?.log('final_survey_submitted', null, answers);
            applyProfileToBody(DEFAULT_PROFILE);
            setStage({ kind: 'done' });
          }}
        />
      )}

      {stage.kind === 'done' && (
        <Section headingRef={headingRef} title="Thank you — the session is complete">
          <p>Please let the researcher know you have finished.</p>
          <ExportPanel store={store} />
          <button type="button" style={secondaryBtn} onClick={() => { setParticipantId(''); setStage({ kind: 'researcher' }); }}>
            Start next participant
          </button>
        </Section>
      )}

      {stage.kind === 'withdrawn' && (
        <Section headingRef={headingRef} title="You have left the study">
          <p>Your study data has been deleted from this device. Thank you for your time.</p>
          <button type="button" style={secondaryBtn} onClick={() => { setParticipantId(''); setStage({ kind: 'researcher' }); }}>
            Return to researcher screen
          </button>
        </Section>
      )}

      {showWithdraw && (
        <div style={{ marginTop: 32, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <WithdrawButton onConfirm={withdraw} />
        </div>
      )}
    </div>
  );
}

function participantIntro(c: StudyCondition): string {
  switch (c) {
    case 'A':
      return 'You will set up the game yourself using a settings menu. Change anything you like, then continue.';
    case 'B':
      return 'You will do a short activity. ObservePlay will suggest settings from how you play, and you can review and change every one of them.';
    case 'C':
      return 'You will do a short activity. ObservePlay will suggest settings, and you decide how they are used — including whether the game is allowed to change its difficulty.';
  }
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

type HeadingRef = React.RefObject<HTMLHeadingElement | null>;

function Section({ headingRef, title, children }: { headingRef: HeadingRef; title: string; children: ReactNode }) {
  return (
    <section>
      <h2 ref={headingRef} tabIndex={-1} style={h2Style}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function ResearcherSetup({
  config,
  headingRef,
  participantId,
  onParticipantIdChange,
  onStart,
  onExit,
  store,
}: {
  config: StudyConfig;
  headingRef: HeadingRef;
  participantId: string;
  onParticipantIdChange: (v: string) => void;
  onStart: (id: string, order: StudyCondition[]) => void;
  onExit?: () => void;
  store: StudyStore;
}) {
  const num = participantNumber(participantId);
  const order = num ? assignConditionOrder(num, config.conditions) : null;
  return (
    <Section headingRef={headingRef} title="Researcher setup">
      <p>
        Ethics protocol: <strong>{config.irbProtocol || 'not configured (demo)'}</strong>
        <br />
        Conditions: {config.conditions.map((c) => `${c} – ${CONDITION_INFO[c].name}`).join('; ')}
      </p>
      <label htmlFor="study-pid" style={labelStyle}>
        Participant code (no names)
      </label>
      <input
        id="study-pid"
        value={participantId}
        onChange={(e) => onParticipantIdChange(e.target.value)}
        placeholder="OP-CMP-001"
        style={textInputStyle}
        aria-describedby="study-pid-hint"
      />
      <p id="study-pid-hint" style={hintStyle}>
        The number at the end sets the condition order, so orders stay balanced across participants.
      </p>
      {order && (
        <p role="status">
          Condition order for this participant: <strong>{order.join(' → ')}</strong>
        </p>
      )}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
        <button
          type="button"
          style={primaryBtn}
          disabled={!order}
          onClick={() => order && onStart(participantId.trim(), order)}
        >
          Hand over to participant
        </button>
        {onExit && (
          <button type="button" style={secondaryBtn} onClick={onExit}>
            Leave study mode
          </button>
        )}
      </div>
      <details style={{ marginTop: 24 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Export or clear collected data</summary>
        <ExportPanel store={store} allowClear />
      </details>
    </Section>
  );
}

function ConsentStep({
  headingRef,
  config,
  onDecision,
}: {
  headingRef: HeadingRef;
  config: StudyConfig;
  onDecision: (age: number | null, items: Record<string, boolean>) => void;
}) {
  const [items, setItems] = useState<Record<string, boolean>>({});
  const [age, setAge] = useState('');
  const allChecked = CONSENT_ITEMS.every((c) => items[c.key]);
  return (
    <Section headingRef={headingRef} title="Consent to take part">
      <p>
        This study compares ways of setting up accessibility in games. It takes about 60–90 minutes. You can pause or stop at any time.
        The researcher will give you the full information sheet{config.irbProtocol ? ` (protocol ${config.irbProtocol})` : ''}.
      </p>
      <label htmlFor="study-age" style={labelStyle}>
        Your age in years
      </label>
      <input
        id="study-age"
        type="number"
        inputMode="numeric"
        min={0}
        max={120}
        value={age}
        onChange={(e) => setAge(e.target.value)}
        style={{ ...textInputStyle, maxWidth: 120 }}
        aria-describedby="study-age-hint"
      />
      <p id="study-age-hint" style={hintStyle}>
        You must be {config.minAge} or older to take part. Your age is used only to check this.
      </p>
      <fieldset style={fieldsetStyle}>
        <legend style={{ fontWeight: 700 }}>Please confirm each statement</legend>
        {CONSENT_ITEMS.map((c) => (
          <label key={c.key} style={checkRowStyle}>
            <input
              type="checkbox"
              checked={!!items[c.key]}
              onChange={(e) => setItems({ ...items, [c.key]: e.target.checked })}
              style={checkStyle}
            />
            <span>{c.text}</span>
          </label>
        ))}
      </fieldset>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          style={primaryBtn}
          disabled={!allChecked || age.trim() === ''}
          onClick={() => onDecision(age.trim() === '' ? null : Number(age), items)}
        >
          I agree — continue
        </button>
        <button type="button" style={secondaryBtn} onClick={() => onDecision(age.trim() === '' ? null : Number(age), {})}>
          I do not want to take part
        </button>
      </div>
    </Section>
  );
}

function ManualSettings({
  headingRef,
  onChange,
  onDone,
}: {
  headingRef: HeadingRef;
  onChange: (field: string, from: unknown, to: unknown) => void;
  onDone: (p: AccessibilityProfile) => void;
}) {
  const [p, setP] = useState<AccessibilityProfile>(DEFAULT_PROFILE);
  const update = <K extends keyof AccessibilityProfile>(field: K, value: AccessibilityProfile[K]) => {
    if (JSON.stringify(p[field]) === JSON.stringify(value)) return;
    onChange(field, p[field], value);
    setP({ ...p, [field]: value });
  };
  return (
    <Section headingRef={headingRef} title="Accessibility settings">
      <p>Set up the game the way you want it, then press Start game.</p>
      <SelectRow
        id="m-text"
        label="Text size"
        value={String(p.minReadableTextSize)}
        options={[['16', 'Standard'], ['20', 'Large'], ['24', 'Extra large']]}
        onChange={(v) => update('minReadableTextSize', Number(v))}
      />
      <SelectRow
        id="m-contrast"
        label="Contrast"
        value={p.minContrastRatio > 4.5 ? 'high' : 'standard'}
        options={[['standard', 'Standard'], ['high', 'High contrast']]}
        onChange={(v) => update('minContrastRatio', v === 'high' ? 7 : 4.5)}
      />
      <SelectRow
        id="m-sound"
        label="Sound"
        value={p.hearingCapability}
        options={[['full', 'Sound only'], ['partial', 'Sound with visual cues'], ['none', 'Visual cues instead of sound']]}
        onChange={(v) => update('hearingCapability', v as AccessibilityProfile['hearingCapability'])}
      />
      <SelectRow
        id="m-target"
        label="Target size"
        value={String(p.clickPrecision)}
        options={[['10', 'Standard'], ['20', 'Large'], ['30', 'Extra large']]}
        onChange={(v) => update('clickPrecision', Number(v))}
      />
      <SelectRow
        id="m-timing"
        label="Time to respond"
        value={String(p.responseTimeMs)}
        options={[['500', 'Standard'], ['1000', 'Extended']]}
        onChange={(v) => update('responseTimeMs', Number(v))}
      />
      <SelectRow
        id="m-pacing"
        label="Game speed"
        value={p.preferredPacing}
        options={[['fast', 'Fast'], ['moderate', 'Standard'], ['slow', 'No time limit']]}
        onChange={(v) => update('preferredPacing', v as AccessibilityProfile['preferredPacing'])}
      />
      <button type="button" style={primaryBtn} onClick={() => onDone(p)}>
        Start game
      </button>
    </Section>
  );
}

function SelectRow({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label htmlFor={id} style={labelStyle}>
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} style={textInputStyle}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

function AutonomyStep({
  headingRef,
  inferred,
  onDone,
}: {
  headingRef: HeadingRef;
  inferred: AccessibilityProfile;
  onDone: (prefs: AutonomyPreferences, accepted: AdaptableField[], suggestions: ReturnType<typeof diffProfiles>) => void;
}) {
  const suggestions = useMemo(() => diffProfiles(DEFAULT_PROFILE, inferred), [inferred]);
  const [prefs, setPrefs] = useState<AutonomyPreferences>(DEFAULT_AUTONOMY);
  const [accepted, setAccepted] = useState<AdaptableField[]>(() => defaultAcceptedFields(suggestions, DEFAULT_AUTONOMY));
  return (
    <Section headingRef={headingRef} title="Decide how the game adapts to you">
      <p>
        ObservePlay suggests the changes below. Changes marked “Access barrier” help you perceive or operate the game. Changes marked
        “Changes difficulty” would make the game easier. You decide.
      </p>
      <AutonomyControls
        prefs={prefs}
        onPrefsChange={(next) => {
          if (next.challengeMode !== prefs.challengeMode) setAccepted(defaultAcceptedFields(suggestions, next));
          setPrefs(next);
        }}
        suggestions={suggestions}
        accepted={accepted}
        onToggleSuggestion={(field, on) => setAccepted(on ? [...accepted, field] : accepted.filter((f) => f !== field))}
      />
      <button type="button" style={primaryBtn} onClick={() => onDone(prefs, accepted, suggestions)}>
        Start game
      </button>
    </Section>
  );
}

function TaskStep({
  headingRef,
  game,
  profile,
  onResult,
}: {
  headingRef: HeadingRef;
  game: 'memory' | 'reaction';
  profile: AccessibilityProfile;
  onResult: (completed: boolean, score: number | null, timeMs: number | null) => void;
}) {
  const [finished, setFinished] = useState<{ score: number; timeMs: number } | null>(null);
  const title = game === 'memory' ? 'Game 1 of 2: Memory Match' : 'Game 2 of 2: Reaction Speed';
  return (
    <Section headingRef={headingRef} title={title}>
      {game === 'memory' ? (
        <MemoryGame key="memory" profile={profile} onGameComplete={(score, timeMs) => setFinished({ score, timeMs })} />
      ) : (
        <ReactionGame key="reaction" profile={profile} onGameComplete={(score, timeMs) => setFinished({ score, timeMs })} />
      )}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 16 }}>
        {finished && (
          <button type="button" style={primaryBtn} onClick={() => onResult(true, finished.score, finished.timeMs)}>
            Continue
          </button>
        )}
        {!finished && (
          <button type="button" style={secondaryBtn} onClick={() => onResult(false, null, null)}>
            I can’t finish this game — move on
          </button>
        )}
      </div>
    </Section>
  );
}

function Likert({
  name,
  question,
  value,
  onChange,
}: {
  name: string;
  question: string;
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <fieldset style={fieldsetStyle}>
      <legend style={{ fontWeight: 600 }}>{question}</legend>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} style={likertOptStyle}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} style={checkStyle} />
            <span>
              {n}
              {n === 1 ? ' Strongly disagree' : n === 5 ? ' Strongly agree' : ''}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ConditionSurvey({
  headingRef,
  title,
  onSubmit,
}: {
  headingRef: HeadingRef;
  title: string;
  onSubmit: (answers: Record<string, unknown>) => void;
}) {
  const [sus, setSus] = useState<(number | null)[]>(Array(10).fill(null));
  const [trust, setTrust] = useState<(number | null)[]>(Array(3).fill(null));
  const [autonomy, setAutonomy] = useState<(number | null)[]>(Array(3).fill(null));
  const [tlx, setTlx] = useState(50);
  const [tlxTouched, setTlxTouched] = useState(false);
  const [comment, setComment] = useState('');
  const set = (arr: (number | null)[], setter: (a: (number | null)[]) => void, i: number, v: number) => {
    const next = arr.slice();
    next[i] = v;
    setter(next);
  };
  return (
    <Section headingRef={headingRef} title={`Questions about: ${title}`}>
      <p>You can skip any question you prefer not to answer.</p>
      <h3>Using the setup method</h3>
      {SUS_ITEMS.map((q, i) => (
        <Likert key={q} name={`sus-${i}`} question={q} value={sus[i]} onChange={(v) => set(sus, setSus, i, v)} />
      ))}
      <h3>Frustration</h3>
      <label htmlFor="tlx" style={labelStyle}>
        How frustrated were you during setup and the two games? (0 = not at all, 100 = extremely)
      </label>
      <input
        id="tlx"
        type="range"
        min={0}
        max={100}
        step={5}
        value={tlx}
        onChange={(e) => { setTlx(Number(e.target.value)); setTlxTouched(true); }}
        aria-valuetext={`${tlx} out of 100`}
        style={{ width: '100%', maxWidth: 400 }}
      />
      <span style={{ marginLeft: 8 }}>{tlxTouched ? tlx : 'not answered'}</span>
      <h3>Trust</h3>
      {TRUST_ITEMS.map((q, i) => (
        <Likert key={q} name={`trust-${i}`} question={q} value={trust[i]} onChange={(v) => set(trust, setTrust, i, v)} />
      ))}
      <h3>Control and challenge</h3>
      {AUTONOMY_ITEMS.map((q, i) => (
        <Likert key={q} name={`auto-${i}`} question={q} value={autonomy[i]} onChange={(v) => set(autonomy, setAutonomy, i, v)} />
      ))}
      <label htmlFor="o1" style={labelStyle}>
        What was the most difficult part? What should we improve? (optional)
      </label>
      <textarea id="o1" value={comment} onChange={(e) => setComment(e.target.value)} rows={4} style={{ ...textInputStyle, width: '100%' }} />
      <button
        type="button"
        style={{ ...primaryBtn, marginTop: 12 }}
        onClick={() =>
          onSubmit({
            sus,
            susScore: scoreSUS(sus),
            tlxFrustration: tlxTouched ? tlx : null,
            trust,
            trustMean: mean(trust),
            autonomy,
            autonomyMean: mean(autonomy),
            comment,
          })
        }
      >
        Submit answers
      </button>
    </Section>
  );
}

function FinalSurvey({
  headingRef,
  order,
  onSubmit,
}: {
  headingRef: HeadingRef;
  order: StudyCondition[];
  onSubmit: (answers: Record<string, unknown>) => void;
}) {
  const [pref, setPref] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const options = [...order.map((c) => [c, CONDITION_INFO[c].name] as const), ['none', 'No preference'] as const, ['depends', 'Depends on the game'] as const];
  return (
    <Section headingRef={headingRef} title="Last questions">
      <fieldset style={fieldsetStyle}>
        <legend style={{ fontWeight: 600 }}>Which setup approach would you prefer for a new game you have never played?</legend>
        {options.map(([v, l]) => (
          <label key={v} style={checkRowStyle}>
            <input type="radio" name="final-pref" checked={pref === v} onChange={() => setPref(v)} style={checkStyle} />
            <span>{l}</span>
          </label>
        ))}
      </fieldset>
      <label htmlFor="p2" style={labelStyle}>
        Briefly explain your choice (optional)
      </label>
      <textarea id="p2" value={why} onChange={(e) => setWhy(e.target.value)} rows={4} style={{ ...textInputStyle, width: '100%' }} />
      <button type="button" style={{ ...primaryBtn, marginTop: 12 }} onClick={() => onSubmit({ preference: pref, explanation: why })}>
        Finish
      </button>
    </Section>
  );
}

function WithdrawButton({ onConfirm }: { onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" style={secondaryBtn} onClick={() => setConfirming(true)}>
        Stop and leave the study
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-labelledby="withdraw-q">
      <p id="withdraw-q">Leave the study? Everything recorded about you in this session will be deleted.</p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" style={dangerBtn} onClick={onConfirm}>
          Yes, leave and delete my data
        </button>
        <button type="button" style={secondaryBtn} onClick={() => setConfirming(false)}>
          No, keep going
        </button>
      </div>
    </div>
  );
}

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ExportPanel({ store, allowClear = false }: { store: StudyStore; allowClear?: boolean }) {
  const [count, setCount] = useState(() => store.load().length);
  const stamp = new Date().toISOString().slice(0, 10);
  return (
    <div style={{ marginTop: 12 }}>
      <p>{count} events stored on this device.</p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" style={secondaryBtn} onClick={() => download(`observeplay-summary-${stamp}.csv`, toCSV(summarise(store.load()), SUMMARY_COLUMNS), 'text/csv')}>
          Download summary CSV
        </button>
        <button type="button" style={secondaryBtn} onClick={() => download(`observeplay-events-${stamp}.csv`, eventsToCSV(store.load()), 'text/csv')}>
          Download event log CSV
        </button>
        <button type="button" style={secondaryBtn} onClick={() => download(`observeplay-events-${stamp}.json`, JSON.stringify(store.load(), null, 2), 'application/json')}>
          Download JSON
        </button>
        {allowClear && (
          <button
            type="button"
            style={dangerBtn}
            onClick={() => {
              if (window.confirm('Delete all study data on this device? Export it first. This cannot be undone.')) {
                store.save([]);
                setCount(0);
              }
            }}
          >
            Delete all study data on this device
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const h2Style: CSSProperties = { fontSize: 26, fontWeight: 800, margin: '8px 0 12px 0', outline: 'none' };
const labelStyle: CSSProperties = { display: 'block', fontWeight: 600, marginBottom: 4 };
const hintStyle: CSSProperties = { fontSize: 14, color: 'var(--text-muted)', marginTop: 4 };
const textInputStyle: CSSProperties = { fontSize: 16, padding: '10px 12px', border: '2px solid var(--border-strong)', borderRadius: 6, minHeight: 44, maxWidth: 360, width: '100%', boxSizing: 'border-box' };
const fieldsetStyle: CSSProperties = { border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px', margin: '0 0 14px 0' };
const checkRowStyle: CSSProperties = { display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0', cursor: 'pointer' };
const likertOptStyle: CSSProperties = { display: 'flex', gap: 6, alignItems: 'center', padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 6, minHeight: 44, cursor: 'pointer' };
const checkStyle: CSSProperties = { width: 24, height: 24, flexShrink: 0, minHeight: 0, minWidth: 0 };
const btnBase: CSSProperties = { fontSize: 16, fontWeight: 700, padding: '12px 22px', borderRadius: 8, minHeight: 48, cursor: 'pointer' };
const primaryBtn: CSSProperties = { ...btnBase, background: 'var(--accent)', color: '#fff', border: '2px solid var(--accent)' };
const secondaryBtn: CSSProperties = { ...btnBase, background: 'var(--surface)', color: 'var(--link)', border: '2px solid var(--link)' };
const dangerBtn: CSSProperties = { ...btnBase, background: '#b71c1c', color: '#fff', border: '2px solid var(--border-strong)' };
const demoBannerStyle: CSSProperties = { background: 'var(--surface-warn)', border: '2px solid #e65100', color: 'var(--text-warn)', padding: '10px 14px', borderRadius: 8, marginBottom: 16 };
