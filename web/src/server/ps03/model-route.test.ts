// The unit server model's tool choice drives the composer; figures still come from the tools, refusals stay refusals.
import { beforeAll, describe, expect, it } from 'vitest';
import { seedPs03, K } from './seed';
import * as AS from '../assistant';
import type { RouteChoice } from '../unit';

beforeAll(async () => { await seedPs03(); }, 120000);
const choice = (c: string, params: Record<string, unknown> = {}, slots: Record<string, unknown> = {}): RouteChoice => ({ choice: c, params, slots, by: 'model', mode: 'model', ms: 1200 });
const via = (q: string, c: RouteChoice) => AS.run(K, q, AS.forcedFromModel(K, q, c)).answer;

describe('model tool choice', () => {
  it('a tool and its subject pass to the composer', () => {
    const a = via('S1 ne sabse zyada kisko call kiya?', choice('top_contacts', { subject: 'S1' }));
    expect(a.kind).toBe('answer');
    expect(a.call?.tool).toBe('top_contacts');
  });
  it('the model can override the parser: a question the parser would route elsewhere', () => {
    const a = via('Show me the numbers both S2 and S4 talk to', choice('common_contacts', {}, { subjects: ['S2', 'S4'] }));
    expect(a.call?.tool).toBe('common_contacts');
  });
  it('a number from the model goes to calls_with_number', () => {
    const a = via('9772650381 se sabse zyada baat kisne ki?', choice('calls_with_number', { number: '9772650381' }));
    expect(a.call?.tool).toBe('calls_with_number');
    expect(a.lead).toContain('S1 97');
  });
  it('refuse and cannot stay refusals', () => {
    expect(via('Who is behind all this?', choice('refuse')).kind).toBe('refuse');
    expect(via('Whose number is 9772650381?', choice('cannot')).kind).toBe('cannot');
  });
  it('a tool that needs a subject asks back when none is given', () => {
    expect(via('Who did he call most?', choice('top_contacts')).kind).toBe('clarify');
  });
  it('a choice the composer does not know leaves the parser in charge', () => {
    expect(AS.forcedFromModel(K, 'Did any two subjects travel together?', choice('co_travel'))).toBeUndefined();
  });
});
