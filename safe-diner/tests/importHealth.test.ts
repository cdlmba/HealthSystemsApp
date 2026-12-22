import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { feedProblem, historyProblem } from '../src/lib/importHealth';
import { parseFeed } from '../src/lib/inspectionParser';

const feed = readFileSync(new URL('./fixtures/feed.xml', import.meta.url), 'utf8');
const emptyFeed = '<?xml version="1.0"?><rss version="2.0"><channel><title>Inspections</title></channel></rss>';

describe('feed health', () => {
  it('accepts a feed whose reports parse', () => {
    expect(feedProblem(feed, parseFeed(feed).length)).toBeNull();
  });

  it('flags a response that is not RSS', () => {
    expect(feedProblem('<html><body>Service unavailable</body></html>', 0)).toMatch(/did not return RSS/);
  });

  it('flags a feed with no reports', () => {
    expect(parseFeed(emptyFeed)).toHaveLength(0);
    expect(feedProblem(emptyFeed, 0)).toMatch(/no reports/);
  });

  it('flags a feed whose reports no longer parse', () => {
    const changed = feed.replaceAll('EstInsp.aspx?est=', 'Establishment/');
    expect(parseFeed(changed)).toHaveLength(0);
    expect(feedProblem(changed, 0)).toBe('The county feed has 3 reports but none could be parsed; its format may have changed.');
  });

  it('flags a feed where most reports are dropped', () => {
    expect(feedProblem(feed, 1)).toMatch(/Only 1 of 3/);
    expect(feedProblem(feed, 2)).toBeNull();
  });
});

describe('history health', () => {
  it('allows a minority of failed pages', () => {
    expect(historyProblem(0, 0)).toBeNull();
    expect(historyProblem(10, 5)).toBeNull();
  });

  it('flags when most pages fail', () => {
    expect(historyProblem(10, 6)).toMatch(/6 of 10/);
  });
});
