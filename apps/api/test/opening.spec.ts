import { nextOpening, openedSince } from '../src/common/eligibility';

const p = { opens_at: '09:00', closes_at: '21:00' };
// 2026-12-14 is a Monday. 23:00 IST = 17:30 UTC.
describe('next opening of a pharmacy', () => {
  it('is null while open', () => { expect(nextOpening(p, new Date('2026-12-14T06:30:00Z'))).toBeNull(); });   // 12:00 IST
  it('is the same morning when closed before opening', () => { expect(nextOpening(p, new Date('2026-12-13T21:00:00Z'))).toBe('2026-12-14T03:30:00.000Z'); }); // 02:30 IST -> 09:00 IST
  it('is tomorrow when closed after closing time', () => { expect(nextOpening(p, new Date('2026-12-14T17:30:00Z'))).toBe('2026-12-15T03:30:00.000Z'); });   // 23:00 IST
  it('skips a day that is closed', () => {
    const q = { ...p, special_days: [{ date: '2026-12-15', closed: true }] };
    expect(nextOpening(q, new Date('2026-12-14T17:30:00Z'))).toBe('2026-12-16T03:30:00.000Z');
  });
  it('counts waiting time from the opening', () => {
    expect(openedSince(p, new Date('2026-12-14T06:30:00Z'))?.toISOString()).toBe('2026-12-14T03:30:00.000Z');
    expect(openedSince(p, new Date('2026-12-14T17:30:00Z'))).toBeNull();
  });
});
