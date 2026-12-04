// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { StudyMode, CONSENT_ITEMS } from './StudyMode';
import { memoryStudyStore, readStudyConfig } from '../services/study-protocol';

afterEach(cleanup);

function startSession(irb = 'IRB-2027-001') {
  const store = memoryStudyStore();
  render(<StudyMode config={readStudyConfig({ NEXT_PUBLIC_STUDY_IRB_PROTOCOL: irb })} store={store} />);
  fireEvent.change(screen.getByLabelText(/participant code/i), { target: { value: 'OP-CMP-002' } });
  return store;
}

function confirmAll() {
  for (const item of CONSENT_ITEMS) fireEvent.click(screen.getByLabelText(item.text));
}

describe('StudyMode', () => {
  it('shows a demo warning when no ethics protocol is configured', () => {
    startSession('');
    expect(screen.getByText(/DEMO ONLY/)).toBeTruthy();
  });

  it('shows the counterbalanced order for the participant', () => {
    startSession();
    expect(screen.getByRole('status').textContent).toContain('A → C → B');
  });

  it('keeps the agree button disabled until age and every statement are given', () => {
    startSession();
    fireEvent.click(screen.getByRole('button', { name: /hand over/i }));
    const agree = screen.getByRole('button', { name: /i agree/i }) as HTMLButtonElement;
    expect(agree.disabled).toBe(true);
    confirmAll();
    expect(agree.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/your age/i), { target: { value: '30' } });
    expect(agree.disabled).toBe(false);
  });

  it('blocks under-18s and does not record their age', () => {
    const store = startSession();
    fireEvent.click(screen.getByRole('button', { name: /hand over/i }));
    confirmAll();
    fireEvent.change(screen.getByLabelText(/your age/i), { target: { value: '16' } });
    fireEvent.click(screen.getByRole('button', { name: /i agree/i }));
    expect(screen.getByText(/only open to people aged 18 or older/i)).toBeTruthy();
    const events = store.load();
    expect(events.map((e) => e.type)).toEqual(['session_start', 'ineligible']);
    for (const e of events) {
      expect(e.data).not.toHaveProperty('age');
      expect(Object.values(e.data)).not.toContain(16);
    }
  });

  it('starts the first condition after valid consent', () => {
    const store = startSession();
    fireEvent.click(screen.getByRole('button', { name: /hand over/i }));
    confirmAll();
    fireEvent.change(screen.getByLabelText(/your age/i), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: /i agree/i }));
    expect(screen.getByRole('heading', { name: /Part 1: Manual settings/ })).toBeTruthy();
    expect(store.load().map((e) => e.type)).toContain('consent_given');
  });
});
