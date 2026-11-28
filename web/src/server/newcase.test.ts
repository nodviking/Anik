// New case from scratch: saving the first step works even when the old training case is not in the seed
// (UI review 28-11-2026, bug 1: thresholds were copied from CR-2026-0142).
import { beforeAll, describe, expect, it } from 'vitest';
import { seed } from './seed';
import { db, DEFAULT_THRESHOLDS } from './store';
import { saveStored } from './session';
import { cases } from './api';

const as = (officerId: string) => saveStored({ sid: 'test-' + officerId, officerId, mfa: true, createdAt: Date.now() + 5.5 * 3600000 });
beforeAll(async () => { await seed(); }, 60000);

describe('new case', () => {
  it('saves step 1 with the unit default thresholds and no other case to copy from', async () => {
    db.cases = db.cases.filter((k) => k.id !== 'CR-2026-0142');
    as('RJ-CYB-2231');
    const k = await cases.saveDraft({ title: 'Test case from scratch', fir: '0999/2026', crimeHead: 'Online financial fraud', step: 1 });
    expect(k.id).toMatch(/^CR-2026-\d{4}$/);
    expect(db.cases.find((x) => x.id === k.id)!.thresholds).toEqual(DEFAULT_THRESHOLDS);
  });
});
