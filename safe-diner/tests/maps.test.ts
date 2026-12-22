import { describe, expect, it } from 'vitest';
import { mapsDirectionsUrl, mapsEmbedUrl, mapsQuery, mapsSearchUrl } from '../src/lib/maps';

describe('maps', () => {
  it('builds queries from the name and address, defaulting to Springfield', () => {
    expect(mapsQuery('Dublins Pass', '2915 E BATTLEFIELD RD SPRINGFIELD')).toBe(
      'Dublins Pass, 2915 E BATTLEFIELD RD SPRINGFIELD, MO',
    );
    expect(mapsQuery('Taco Place', '123 Main St, Republic, MO 65738')).toBe('Taco Place, 123 Main St, Republic, MO 65738');
    expect(mapsQuery(' Taco Place ', '  ')).toBe('Taco Place, Springfield, MO');
    expect(mapsQuery('Taco Place')).toBe('Taco Place, Springfield, MO');
  });

  it('encodes search and directions links', () => {
    const query = 'Mike & Joe’s, 1 Main St, MO';
    expect(mapsSearchUrl(query)).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
    );
    expect(new URL(mapsDirectionsUrl(query)).searchParams.get('destination')).toBe(query);
  });

  it('only builds an embed URL with an API key', () => {
    expect(mapsEmbedUrl('Place, MO', undefined)).toBeNull();
    expect(mapsEmbedUrl('Place, MO', '  ')).toBeNull();
    const url = new URL(mapsEmbedUrl('Place & Co, MO', 'abc123')!);
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/embed/v1/place');
    expect(url.searchParams.get('key')).toBe('abc123');
    expect(url.searchParams.get('q')).toBe('Place & Co, MO');
  });
});
