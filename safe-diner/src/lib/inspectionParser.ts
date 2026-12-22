import type { InspectedEstablishment, InspectionRecord, InspectionViolation } from '../types';

export type ParsedEstablishment = Pick<InspectedEstablishment, 'id' | 'name' | 'address' | 'url' | 'inspections'>;

// Parses the Springfield-Greene County Health Department food inspection
// RSS feed and establishment history pages. Pure string parsing so it runs
// in Node (the scheduled import) without a DOM.

export const COUNTY_BASE_URL = 'https://www1.springfieldmo.gov/foodpermits';
export const COUNTY_FEED_URL = `${COUNTY_BASE_URL}/rss.aspx`;
export const establishmentUrl = (id: string) => `${COUNTY_BASE_URL}/EstInsp.aspx?est=${id}`;

/**
 * County establishment IDs from command-line or workflow input: bare IDs
 * ("71291") or record links ("…/EstInsp.aspx?est=71291").
 */
export function parseEstablishmentIds(inputs: string[]): string[] {
  const ids = inputs.flatMap((input) => {
    const fromLinks = [...input.matchAll(/[?&]est=(\d{1,12})\b/gi)].map((m) => m[1]);
    if (fromLinks.length > 0) return fromLinks;
    return input.match(/^\d{1,12}$/) ? [input] : [];
  });
  return [...new Set(ids)];
}

export interface FeedItem {
  establishmentId: string;
  name: string;
  address: string;
  url: string;
  inspection: InspectionRecord;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x'
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function collapse(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

function stripTags(html: string): string {
  return collapse(decodeEntities(html.replace(/<[^>]+>/g, ' ')));
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');
const localStamp = (y: number, mo: number, d: number, h: number, mi: number, s: number) =>
  `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}`;

/** "Wed, 16 Dec 2026 14:20:00 CST" → "2026-12-16T14:20:00" (county local time). */
export function parseFeedDate(value: string): string | null {
  const m = value.match(/(\d{1,2})\s+([A-Za-z]{3})\w*\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const month = MONTHS[m[2].toLowerCase()];
  if (!month) return null;
  return localStamp(+m[3], month, +m[1], +m[4], +m[5], +(m[6] ?? 0));
}

/** "12/21/2026 4:22:00 PM" → "2026-12-21T16:22:00" (county local time). */
export function parseHistoryDate(value: string): string | null {
  const m = value.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (!m) return null;
  let hour = +m[4];
  const meridiem = m[7]?.toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  return localStamp(+m[3], +m[1], +m[2], hour, +m[5], +(m[6] ?? 0));
}

/** "Routine Inspection; Result: Active" → { type, result } */
export function parseAction(value: string): { type: string; result: string } {
  const text = stripTags(value);
  const [type, result] = text.split(/;\s*Result:\s*/i);
  return { type: collapse(type ?? ''), result: collapse(result ?? '') };
}

/**
 * Parses the violation summary markup, e.g.
 * "Priority Violations Found: 2<o><li>…</li></o><br>Nonpriority Violations Found: 0<o></o>"
 */
export function parseViolations(html: string): {
  priorityViolations: number;
  nonpriorityViolations: number;
  violations: InspectionViolation[];
} {
  let priorityViolations = 0;
  let nonpriorityViolations = 0;
  const violations: InspectionViolation[] = [];
  const sections = html.matchAll(/\b(Nonpriority|Priority) Violations Found:\s*(\d+)\s*(?:<o>([\s\S]*?)<\/o>)?/gi);
  for (const [, kind, count, body] of sections) {
    const priority = kind.toLowerCase() === 'priority';
    if (priority) priorityViolations = +count;
    else nonpriorityViolations = +count;
    for (const [, item] of (body ?? '').matchAll(/<li>([\s\S]*?)<\/li>/gi)) {
      const text = stripTags(item);
      if (text) violations.push({ priority, text });
    }
  }
  return { priorityViolations, nonpriorityViolations, violations };
}

function tagContent(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1');
}

function splitTitle(rawTitle: string): { name: string; address: string } {
  const title = decodeEntities(rawTitle);
  const separator = title.lastIndexOf(' - ');
  if (separator === -1) return { name: collapse(title.replace(/-\s*$/, '')), address: '' };
  return { name: collapse(title.slice(0, separator)), address: collapse(title.slice(separator + 3)) };
}

export function parseFeed(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  for (const [, block] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const link = decodeEntities(tagContent(block, 'link'));
    const establishmentId = link.match(/est=(\d+)/i)?.[1];
    if (!establishmentId) continue;

    const { name, address } = splitTitle(tagContent(block, 'title'));
    // The description is entity-encoded HTML:
    // "<date> - <type>; Result: <result><br />…notes…<br />Priority Violations Found: …"
    const description = decodeEntities(tagContent(block, 'description'));
    const detailStart = description.search(/\bPriority Violations Found:/i);
    const head = detailStart === -1 ? description : description.slice(0, detailStart);
    const firstBreak = head.search(/<br\s*\/?>/i);
    const header = stripTags(firstBreak === -1 ? head : head.slice(0, firstBreak));
    const notes = firstBreak === -1 ? '' : stripTags(head.slice(firstBreak));
    const date = parseFeedDate(tagContent(block, 'pubDate')) ?? parseFeedDate(header);
    if (!date) continue;

    const { type, result } = parseAction(header.replace(/^.*?\d{2}:\d{2}(?::\d{2})?\s*[A-Z]{0,4}\s*-\s*/, ''));
    const inspection: InspectionRecord = {
      date,
      type,
      result,
      ...parseViolations(detailStart === -1 ? '' : description.slice(detailStart)),
      ...(notes ? { notes } : {}),
    };
    items.push({ establishmentId, name, address, url: establishmentUrl(establishmentId), inspection });
  }
  return items;
}

function spanContent(html: string, id: string): string | null {
  const m = html.match(new RegExp(`<span[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</span>`, 'i'));
  return m ? m[1] : null;
}

/** Parses an establishment's full inspection history page (EstInsp.aspx?est=…). */
export function parseHistoryPage(html: string, establishmentId: string): ParsedEstablishment | null {
  const nameHtml = spanContent(html, 'ListView1_ESTABLISHMENT_NAMELabel_0');
  if (nameHtml === null) return null;

  const addressMatch = html.match(
    /ListView1_INSPECTOR_LOCLabel_0"[^>]*>[\s\S]*?<\/span>\s*<br\s*\/?>([\s\S]*?)<a\s/i,
  );
  const inspections: InspectionRecord[] = [];
  for (let i = 0; ; i++) {
    const dateHtml = spanContent(html, `ListView1_DATE1Label_${i}`);
    if (dateHtml === null) break;
    const date = parseHistoryDate(stripTags(dateHtml));
    if (!date) continue;
    const { type, result } = parseAction(spanContent(html, `ListView1_ACTION_DESCLabel_${i}`) ?? '');
    const notes = stripTags(spanContent(html, `ListView1_NOTES_PUBLICLabel_${i}`) ?? '');
    inspections.push({
      date,
      type,
      result,
      ...parseViolations(decodeEntities(spanContent(html, `ListView1_DETAILLabel_${i}`) ?? '')),
      ...(notes ? { notes } : {}),
    });
  }

  return {
    id: establishmentId,
    name: stripTags(nameHtml),
    address: addressMatch ? stripTags(addressMatch[1]) : '',
    url: establishmentUrl(establishmentId),
    inspections: sortInspections(inspections),
  };
}

export function sortInspections(inspections: InspectionRecord[]): InspectionRecord[] {
  return [...inspections].sort((a, b) => b.date.localeCompare(a.date));
}

/** Merges inspection lists, de-duplicating by date + type. Later lists win. */
export function mergeInspections(...lists: InspectionRecord[][]): InspectionRecord[] {
  const byKey = new Map<string, InspectionRecord>();
  for (const list of lists) {
    for (const inspection of list) byKey.set(`${inspection.date}|${inspection.type}`, inspection);
  }
  return sortInspections([...byKey.values()]);
}

// County permits cover more than restaurants: schools, gas stations, grocery
// stores, hospitals, and other food permits. The county data has no
// establishment type, so this guesses from the name. Terms are regex fragments
// matched as whole words.
const NON_RESTAURANT_TERMS = [
  // Schools and child care
  'school', 'elementary', 'academy', 'university', 'college', 'daycare', 'day care', 'child care', 'childcare',
  'preschool', 'early learning',
  // Health care and institutions
  'hospital', 'medical center', 'health system', 'behavioral health', 'coxhealth', 'cox (?:north|south|medical)',
  'mercy (?:springfield|hospital|clinic)', 'nursing', 'senior living', 'assisted living', 'retirement', 'rehab',
  'jail', 'correctional', 'detention',
  // Churches, charities, and shelters
  'church', 'salvation army', 'food pantry', 'soup kitchen', 'shelter', 'ymca', 'boys (?:&|and) girls club',
  // Gas stations and convenience stores
  'gas', 'fuel', 'kwik', 'quik', "casey'?s", 'conoco', 'phillips 66', 'break time', 'eagle stop', 'maverik',
  'quiktrip', 'kum (?:&|and) go', 'murphy usa', "love'?s travel", 'pilot travel', 'flying j', 'circle k', '7-eleven',
  'travel cent(?:er|re)', 'truck stop', 'convenience', 'mart',
  // Grocery and retail
  'dollar general', 'family dollar', 'dollar tree', 'walgreens', 'cvs', 'wal-?mart', 'target', "sam'?s club",
  'costco', 'aldi', 'hy-vee', 'price cutter', 'dillons', 'kroger', 'save a lot', 'grocery', 'supermarket',
  'pharmacy',
  // Other food permits
  'vending', 'concession', 'commissary', 'wholesale', 'distribution',
];
const NON_RESTAURANT_RE = new RegExp(`\\b(?:${NON_RESTAURANT_TERMS.join('|')})\\b`, 'i');

export function isLikelyRestaurant(name: string): boolean {
  return !NON_RESTAURANT_RE.test(name);
}
