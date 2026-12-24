import { describe, expect, it } from 'vitest';
import { askFor, payloadOf, times } from './asks';

// 24-dekabr 2026, 10:32 in Tashkent
const MORNING = new Date('2026-12-24T05:32:00Z');
const NIGHT = new Date('2026-12-24T15:00:00Z');

describe('questions of a stage', () => {
  it('asks in the words of the approved card', () => {
    expect(askFor('consulting', MORNING)?.answers.map((a) => a.label)).toEqual([
      'Bugun 18:00',
      'Ertaga 10:00',
      '3 kundan keyin',
      'Boshqa vaqt',
    ]);
    expect(askFor('callback', MORNING)?.answers.map((a) => a.label)).toEqual([
      '1 soatdan keyin',
      'Bugun 18:00',
      'Ertaga 10:00',
      'Boshqa vaqt',
    ]);
    expect(askFor('almost', MORNING)?.answers.map((a) => a.label)).toEqual([
      'Ertaga',
      '3 kundan keyin',
      '1 haftadan keyin',
      'Boshqa kun',
    ]);
    expect(askFor('refused')?.answers).toHaveLength(5);
    expect(askFor('invalid')?.answers.map((a) => a.reason)).toEqual(['wrong_number', 'duplicate']);
    expect(askFor('no_answer')).toBeNull();
    expect(askFor('confirmed')).toBeNull();
  });
  it('counts the times in Tashkent', () => {
    const due = Object.fromEntries(
      times(['1h', 'evening', 'tomorrow', '3days', 'week'], MORNING).map((a) => [a.key, a.due]),
    );
    expect(due).toEqual({
      '1h': '2026-12-24T06:32:00.000Z',
      evening: '2026-12-24T13:00:00.000Z',
      tomorrow: '2026-12-25T05:00:00.000Z',
      '3days': '2026-12-27T05:00:00.000Z',
      week: '2026-12-31T05:00:00.000Z',
    });
  });
  it('does not offer 18:00 in the evening', () => {
    expect(times(['1h', 'evening', 'tomorrow'], NIGHT).map((a) => a.key)).toEqual(['1h', 'tomorrow']);
  });
  it('turns an answer into what the database needs', () => {
    expect(payloadOf({ key: 'other', label: 'Boshqa', reason: 'other' }, 'Ko‘chib ketdi')).toEqual({
      reason: 'other',
      note: 'Ko‘chib ketdi',
    });
  });
});
