import type { AccessibilityProfile } from '../types/player';

/** Apply accessibility profile settings to the document body as CSS classes. */
export function applyProfileToBody(profile: AccessibilityProfile) {
  if (typeof document === 'undefined') return;
  const body = document.body;

  body.classList.remove('profile-large-text', 'profile-xlarge-text', 'profile-high-contrast', 'profile-slow-pacing');

  if (profile.minReadableTextSize >= 24) {
    body.classList.add('profile-xlarge-text');
  } else if (profile.minReadableTextSize >= 20) {
    body.classList.add('profile-large-text');
  }

  if (profile.minContrastRatio > 4.5) {
    body.classList.add('profile-high-contrast');
  }

  if (profile.preferredPacing === 'slow') {
    body.classList.add('profile-slow-pacing');
  }
}
