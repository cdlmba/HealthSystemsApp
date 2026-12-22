import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  decodeEntities,
  establishmentUrl,
  isLikelyRestaurant,
  mergeInspections,
  parseAction,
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

describe('feed edge cases', () => {
  const xml = [
    '<rss><channel>',
    // CDATA fields, a name containing " - ", no pubDate (falls back to the description date)
    '<item><title><![CDATA[MOM & POP - DINER - 1 MAIN ST SPRINGFIELD]]></title>',
    '<link>https://www1.springfieldmo.gov/foodpermits/EstInsp.aspx?est=111</link>',
    '<description><![CDATA[Tue, 15 Dec 2026 11:00:00 CST - Complaint Investigation; Result: Active<br />Priority Violations Found: 0 <o></o><br>Nonpriority Violations Found: 1<o><li>Floor dirty.</li></o>]]></description></item>',
    // No establishment ID in the link
    '<item><title>NO LINK - 2 MAIN ST</title><link>https://example.com/</link><pubDate>Mon, 21 Dec 2026 08:00:00 CST</pubDate><description>Routine Inspection; Result: Active</description></item>',
    // No parseable date anywhere
    '<item><title>NO DATE - 3 MAIN ST</title><link>https://www1.springfieldmo.gov/foodpermits/EstInsp.aspx?est=222</link><pubDate>soon</pubDate><description>Routine Inspection; Result: Active</description></item>',
    // No violation summary at all
    '<item><title>PLAIN CAFE - 4 MAIN ST</title><link>https://www1.springfieldmo.gov/foodpermits/EstInsp.aspx?est=333</link><pubDate>Mon, 21 Dec 2026 08:00:00 CST</pubDate><description>Mon, 21 Dec 2026 08:00:00 CST - Routine Inspection; Result: Active</description></item>',
    '</channel></rss>',
  ].join('');
  const items = parseFeed(xml);

  it('skips items without an establishment ID or a date', () => {
    expect(items.map((i) => i.establishmentId)).toEqual(['111', '333']);
  });

  it('reads CDATA, splits on the last separator, and falls back to the description date', () => {
    const [mom] = items;
    expect(mom).toMatchObject({
      name: 'MOM & POP - DINER',
      address: '1 MAIN ST SPRINGFIELD',
      url: establishmentUrl('111'),
      inspection: {
        date: '2026-12-15T11:00:00',
        type: 'Complaint Investigation',
        result: 'Active',
        priorityViolations: 0,
        nonpriorityViolations: 1,
        violations: [{ priority: false, text: 'Floor dirty.' }],
      },
    });
    expect(mom.inspection.notes).toBeUndefined();
  });

  it('treats a report without a violation summary as clean', () => {
    expect(items[1].inspection).toEqual({
      date: '2026-12-21T08:00:00',
      type: 'Routine Inspection',
      result: 'Active',
      priorityViolations: 0,
      nonpriorityViolations: 0,
      violations: [],
    });
  });

  it('returns nothing for an empty or unrelated document', () => {
    expect(parseFeed('')).toEqual([]);
    expect(parseFeed('<html><body>Service unavailable</body></html>')).toEqual([]);
  });
});

describe('history page edge cases', () => {
  const row = (i: number, date: string, action?: string, detail?: string) =>
    [
      `<span id="ListView1_ESTABLISHMENT_NAMELabel_${i}">TACO &amp; CO</span>`,
      `<span id="ListView1_DATE1Label_${i}">${date}</span>`,
      action === undefined ? '' : `<span id="ListView1_ACTION_DESCLabel_${i}">${action}</span>`,
      detail === undefined ? '' : `<span id="ListView1_DETAILLabel_${i}">${detail}</span>`,
    ].join('');
  const html = `<html><body>${[
    row(0, '1/5/2026 10:00:00 AM', 'Routine Inspection; Result: Active', 'Priority Violations Found: 1<o><li>Hot &amp;amp; cold</li></o><br>Nonpriority Violations Found: 0<o></o>'),
    row(1, 'Pending'),
    row(2, '6/1/2026 2:00:00 PM'),
  ].join('')}</body></html>`;
  const page = parseHistoryPage(html, '444')!;

  it('skips rows with unreadable dates and sorts the rest newest first', () => {
    expect(page.inspections.map((i) => i.date)).toEqual(['2026-06-01T14:00:00', '2026-01-05T10:00:00']);
  });

  it('decodes names and tolerates missing address, action, and detail', () => {
    expect(page).toMatchObject({ id: '444', name: 'TACO & CO', address: '', url: establishmentUrl('444') });
    expect(page.inspections[0]).toEqual({
      date: '2026-06-01T14:00:00',
      type: '',
      result: '',
      priorityViolations: 0,
      nonpriorityViolations: 0,
      violations: [],
    });
    expect(page.inspections[1].violations).toEqual([{ priority: true, text: 'Hot & cold' }]);
  });
});

describe('parsing helpers', () => {
  it('decodes named, decimal, and hex entities and leaves unknown ones', () => {
    expect(decodeEntities('A &amp; B &#39;x&#39; &#x26; &LT;b&gt; &bogus;')).toBe("A & B 'x' & <b> &bogus;");
  });

  it('reads feed dates without seconds or with full month names, and rejects others', () => {
    expect(parseFeedDate('16 December 2026 9:05 CST')).toBe('2026-12-16T09:05:00');
    expect(parseFeedDate('Wed, 16 Foo 2026 14:20:00 CST')).toBeNull();
    expect(parseFeedDate('')).toBeNull();
  });

  it('handles noon, 24-hour times, and unreadable history dates', () => {
    expect(parseHistoryDate('12/21/2026 12:15:00 PM')).toBe('2026-12-21T12:15:00');
    expect(parseHistoryDate('3/4/2026 14:05')).toBe('2026-03-04T14:05:00');
    expect(parseHistoryDate('n/a')).toBeNull();
  });

  it('splits action text into type and result', () => {
    expect(parseAction('<b>Routine Inspection</b>;  Result:   Permitted with Reinspection ')).toEqual({
      type: 'Routine Inspection',
      result: 'Permitted with Reinspection',
    });
    expect(parseAction('Complaint Investigation')).toEqual({ type: 'Complaint Investigation', result: '' });
  });

  it('lists priority and nonpriority violations and drops empty items', () => {
    expect(
      parseViolations(
        'Priority Violations Found: 1<o><li>Hot &amp; cold</li><li> </li></o><br>Nonpriority Violations Found: 2<o><li>Floor</li><li><b>Wall</b></li></o>',
      ),
    ).toEqual({
      priorityViolations: 1,
      nonpriorityViolations: 2,
      violations: [
        { priority: true, text: 'Hot & cold' },
        { priority: false, text: 'Floor' },
        { priority: false, text: 'Wall' },
      ],
    });
  });

  it('keeps inspections on the same date with different types', () => {
    const base = { result: 'Active', priorityViolations: 0, nonpriorityViolations: 0, violations: [] };
    const merged = mergeInspections(
      [{ ...base, date: '2026-01-01T10:00:00', type: 'Routine Inspection' }],
      [{ ...base, date: '2026-01-01T10:00:00', type: 'Re-Inspection' }],
    );
    expect(merged.map((i) => i.type).sort()).toEqual(['Re-Inspection', 'Routine Inspection']);
  });

  it('matches non-restaurant keywords as whole words only', () => {
    expect(isLikelyRestaurant('GASLIGHT GRILL')).toBe(true);
    expect(isLikelyRestaurant('THE SCHOOLHOUSE CAFE')).toBe(true);
    expect(isLikelyRestaurant("CASEY'S GENERAL STORE #123")).toBe(false);
    expect(isLikelyRestaurant('Walmart Supercenter Deli')).toBe(false);
  });
});
