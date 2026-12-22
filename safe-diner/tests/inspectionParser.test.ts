import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  isLikelyRestaurant,
  mergeInspections,
  parseEstablishmentIds,
  parseFeed,
  parseFeedDate,
  parseHistoryDate,
  parseHistoryPage,
  parseViolations,
} from '../src/lib/inspectionParser';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('county feed', () => {
  const items = parseFeed(fixture('feed.xml'));

  it('parses every report', () => {
    expect(items).toHaveLength(3);
  });

  it('splits name, address, type, result, and violations', () => {
    const dublins = items.find((i) => i.establishmentId === '71291')!;
    expect(dublins.name).toBe('DUBLINS PASS');
    expect(dublins.address).toBe('2915 E BATTLEFIELD RD SPRINGFIELD');
    expect(dublins.inspection).toMatchObject({
      date: '2026-12-21T16:22:00',
      type: 'Routine Inspection',
      result: 'Permitted with Reinspection',
      priorityViolations: 2,
      nonpriorityViolations: 0,
    });
    expect(dublins.inspection.violations).toHaveLength(2);
    expect(dublins.inspection.violations.every((v) => v.priority)).toBe(true);
  });

  it('keeps notes and handles a missing address', () => {
    const coffee = items.find((i) => i.establishmentId === '62233')!;
    expect(coffee.inspection.type).toBe('Re-Inspection');
    expect(coffee.inspection.notes).toBe('Priority item corrected.');
    const amp = items.find((i) => i.establishmentId === '89874')!;
    expect(amp.address).toBe('');
    expect(amp.name).toBe('AMP RECREATION LLC');
  });
});

describe('history page', () => {
  it('parses all inspections newest first', () => {
    const page = parseHistoryPage(fixture('history.html'), '71291')!;
    expect(page.name).toBe('DUBLINS PASS');
    expect(page.address).toBe('2915 E BATTLEFIELD RD SPRINGFIELD');
    expect(page.inspections.map((i) => i.date)).toEqual(['2026-12-21T16:22:00', '2026-08-27T15:05:00', '2026-03-18T15:10:00']);
    expect(page.inspections[2].notes).toBe('No Violations Cited.');
    expect(page.inspections[1]).toMatchObject({ priorityViolations: 0, nonpriorityViolations: 1 });
  });

  it('returns null for a page without records', () => {
    expect(parseHistoryPage('<html><body>Not found</body></html>', '1')).toBeNull();
  });
});

describe('helpers', () => {
  it('parses dates in county local time', () => {
    expect(parseFeedDate('Wed, 16 Dec 2026 14:20:00 CST')).toBe('2026-12-16T14:20:00');
    expect(parseHistoryDate('12/21/2026 12:05:00 AM')).toBe('2026-12-21T00:05:00');
    expect(parseHistoryDate('1/7/2026 12:30:00 PM')).toBe('2026-01-07T12:30:00');
  });

  it('counts violations without lists', () => {
    expect(parseViolations('Priority Violations Found: 0 <o></o><br>Nonpriority Violations Found: 0<o></o>')).toEqual({
      priorityViolations: 0,
      nonpriorityViolations: 0,
      violations: [],
    });
  });

  it('merges and de-duplicates inspections', () => {
    const base = { type: 'Routine Inspection', result: 'Active', priorityViolations: 0, nonpriorityViolations: 0, violations: [] };
    const merged = mergeInspections([{ ...base, date: '2026-01-01T10:00:00' }], [{ ...base, date: '2026-02-01T10:00:00' }, { ...base, date: '2026-01-01T10:00:00', result: 'Updated' }]);
    expect(merged.map((i) => i.date)).toEqual(['2026-02-01T10:00:00', '2026-01-01T10:00:00']);
    expect(merged[1].result).toBe('Updated');
  });

  it('reads backfill IDs from bare IDs and record links', () => {
    expect(
      parseEstablishmentIds([
        '71291',
        'https://www1.springfieldmo.gov/foodpermits/EstInsp.aspx?est=60000',
        'EstInsp.aspx?est=71291',
        'not-an-id',
      ]),
    ).toEqual(['71291', '60000']);
  });

  it('guesses which permits are restaurants', () => {
    expect(isLikelyRestaurant("ALLI'S FAMILY RESTAURANT")).toBe(true);
    expect(isLikelyRestaurant('KICKAPOO HIGH SCHOOL INSIDE CONCESSION')).toBe(false);
    expect(isLikelyRestaurant('EAGLE STOP BATTLEFIELD SOUTH')).toBe(false);
  });

  it('filters gas stations, hospitals, charities, and stores from county permits', () => {
    for (const name of [
      'MAVERIK 5105',
      "CASEY'S GENERAL STORE #3384",
      'KUM & GO #812',
      'QUIKTRIP #7123',
      'LAKELAND BEHAVIORAL HEALTH SYSTEM',
      'MERCY SPRINGFIELD CAFETERIA',
      'COX SOUTH HOSPITAL',
      'SALVATION ARMY KITCHEN',
      'PLEASANT VIEW ELEMENTARY',
      'WALMART SUPERCENTER #1234',
      'FOOD MART 66',
    ]) {
      expect(isLikelyRestaurant(name), name).toBe(false);
    }
  });

  it('keeps restaurants, bars, and coffee shops', () => {
    for (const name of [
      'NIJI SUSHI BAR & GRILL',
      'GOLDEN CORRAL',
      'BLACK LAB COFFEE COMPANY',
      "PAPI'S COCINA & CANTINA",
      'REWIND NIGHTCLUB GROUP LLC',
      'THE SUBMARINA',
      'GASTON\'S BISTRO',
      'MARTINI LOUNGE',
    ]) {
      expect(isLikelyRestaurant(name), name).toBe(true);
    }
  });
});
