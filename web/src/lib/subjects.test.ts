import { describe, expect, it } from 'vitest';
import { groupPhoneDigits, normalizePhone, resolveSubject, subjectChipText, subjectOptionText, type SubjectLike } from './subjects';

const DEMO_SUBJECTS: SubjectLike[] = [
  { value: '7001100001', kind: 'number', label: 'Suspect 1, sends the threats' },
  { value: '7001200002', kind: 'number', label: 'Suspect 2, receives the money' },
  { value: '7001900009', kind: 'number', label: 'Complainant' },
];

describe('subjects helpers and SubjectLabel formatting', () => {
  it('groups 10-digit Indian phone numbers in 5+5 chunks', () => {
    expect(groupPhoneDigits('7001100001')).toBe('70011 00001');
    expect(groupPhoneDigits('+919772650381')).toBe('97726 50381');
    expect(groupPhoneDigits('07001800008')).toBe('70018 00008');
    expect(groupPhoneDigits('106.0.5.20')).toBe('106.0.5.20');
    expect(groupPhoneDigits('VK-AIRTEL')).toBe('VK-AIRTEL');
  });

  it('normalizes phone variants', () => {
    expect(normalizePhone('+91 70011-00001')).toBe('7001100001');
    expect(normalizePhone('07001100001')).toBe('7001100001');
    expect(normalizePhone('7001800008')).toBe('7001800008');
  });

  it('resolves subjects into exact full, chip and complainant forms', () => {
    const s1 = resolveSubject('7001100001', DEMO_SUBJECTS);
    expect(s1.isSubject).toBe(true);
    expect(s1.shortText).toBe('S1 · 70011 00001');
    expect(s1.fullText).toBe('S1 · 70011 00001 · Suspect 1, sends the threats');

    const v = resolveSubject('+917001900009', DEMO_SUBJECTS);
    expect(v.isSubject).toBe(true);
    expect(v.code).toBe('V');
    expect(v.shortText).toBe('V · 70019 00009');
    expect(v.fullText).toBe('V · 70019 00009 · Complainant');

    expect(subjectChipText(DEMO_SUBJECTS[0], DEMO_SUBJECTS)).toBe('S1 · 70011 00001');
    expect(subjectOptionText(DEMO_SUBJECTS[0], DEMO_SUBJECTS)).toBe('S1 · 70011 00001 · Suspect 1, sends the threats');
  });

  it('renders unknown numbers without role text', () => {
    const unk = resolveSubject('7001800008', DEMO_SUBJECTS);
    expect(unk.isSubject).toBe(false);
    expect(unk.shortText).toBe('70018 00008');
    expect(unk.fullText).toBe('70018 00008');
  });
});
