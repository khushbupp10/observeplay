// @vitest-environment jsdom
/**
 * Automated WCAG 2.2 A/AA structural checks (axe-core) for every page and game.
 * Colour contrast is excluded here because jsdom does not compute layout or
 * colour; contrast is verified in a real browser (see the paper's evaluation).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactElement } from 'react';
import { DEFAULT_PROFILE } from '../services/default-profile';
import { MemoryGame } from './MemoryGame';
import { ReactionGame } from './ReactionGame';
import { SimonGame } from './SimonGame';
import { WordScramble } from './WordScramble';
import { WhackAMole } from './WhackAMole';
import { OnboardingGame } from './OnboardingGame';
import { DisplaySettings } from './DisplaySettings';
import { AutonomyControls } from './AutonomyControls';
import { StudyMode } from './StudyMode';
import { DEFAULT_AUTONOMY } from '../services/autonomy';
import { memoryStudyStore, readStudyConfig } from '../services/study-protocol';

afterEach(cleanup);

async function violations(ui: ReactElement) {
  const { container } = render(<main>{ui}</main>);
  const result = await axe.run(container, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

const hc = { ...DEFAULT_PROFILE, minContrastRatio: 7, minReadableTextSize: 24, hearingCapability: 'none' as const };

const cases: [string, () => ReactElement][] = [
  ['Memory Match', () => <MemoryGame profile={DEFAULT_PROFILE} />],
  ['Memory Match (high contrast, large, no sound)', () => <MemoryGame profile={hc} />],
  ['Reaction Speed', () => <ReactionGame profile={DEFAULT_PROFILE} />],
  ['Reaction Speed (high contrast)', () => <ReactionGame profile={hc} />],
  ['Simon Says', () => <SimonGame profile={DEFAULT_PROFILE} />],
  ['Simon Says (high contrast)', () => <SimonGame profile={hc} />],
  ['Word Scramble', () => <WordScramble profile={DEFAULT_PROFILE} />],
  ['Whack-a-Mole', () => <WhackAMole profile={DEFAULT_PROFILE} />],
  ['Whack-a-Mole (high contrast)', () => <WhackAMole profile={hc} />],
  ['Onboarding', () => <OnboardingGame onGenerateProfile={async () => DEFAULT_PROFILE} onSaveProfile={async () => {}} />],
  [
    'Display & Sound',
    () => (
      <DisplaySettings current={DEFAULT_PROFILE} overrides={{}} onChange={() => {}} reduceMotion={false} onReduceMotionChange={() => {}} />
    ),
  ],
  [
    'Adaptation & Challenge',
    () => <AutonomyControls prefs={DEFAULT_AUTONOMY} onPrefsChange={() => {}} suggestions={[]} accepted={[]} onToggleSuggestion={() => {}} />,
  ],
  ['Research Study Mode', () => <StudyMode config={readStudyConfig({})} store={memoryStudyStore()} />],
];

describe('WCAG 2.2 A/AA automated checks (axe-core)', () => {
  for (const [name, make] of cases) {
    it(`${name} has no violations`, async () => {
      expect(await violations(make())).toEqual([]);
    });
  }
});

describe('axe harness sanity check', () => {
  it('reports a known violation (unlabelled button), so passing results are meaningful', async () => {
    expect((await violations(<button type="button" />)).some((v) => v.startsWith('button-name'))).toBe(true);
  });
});
