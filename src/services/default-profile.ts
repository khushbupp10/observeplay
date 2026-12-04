import type { AccessibilityProfile } from '../types/player';

/** Standard settings a player gets before any observation or manual change. */
export const DEFAULT_PROFILE: AccessibilityProfile = {
  playerId: 'demo-player',
  version: 1,
  lastUpdated: 0,
  inputMethods: ['keyboard', 'mouse'],
  responseTimeMs: 500,
  inputAccuracy: 0.85,
  minReadableTextSize: 16,
  minContrastRatio: 4.5,
  colorBlindnessType: null,
  visualFieldRestriction: null,
  hearingCapability: 'full',
  preferredAudioChannel: 'stereo',
  reachableScreenZone: { topLeft: { x: 0, y: 0 }, bottomRight: { x: 1920, y: 1080 } },
  clickPrecision: 10,
  holdDuration: 1000,
  preferredPacing: 'moderate',
  maxSimultaneousElements: 5,
  preferredInstructionFormat: 'multimodal',
  learnedPreferences: {},
  manualOverrides: {},
};
