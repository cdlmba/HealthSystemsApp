// Google Maps helpers. Links work without a key; the embedded map uses the
// Maps Embed API and needs VITE_GOOGLE_MAPS_API_KEY (restrict it to your
// app's domains and the Maps Embed API in Google Cloud).
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || undefined;

export const hasMapsEmbed = Boolean(MAPS_API_KEY);

const HAS_STATE_RE = /\b(MO|Missouri)\b/i;

/** A search query for a place: its name plus address, defaulting to Springfield, MO. */
export function mapsQuery(name: string, address?: string): string {
  const place = name.trim();
  const street = address?.trim();
  if (!street) return `${place}, Springfield, MO`;
  return HAS_STATE_RE.test(street) ? `${place}, ${street}` : `${place}, ${street}, MO`;
}

export const mapsSearchUrl = (query: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

export const mapsDirectionsUrl = (query: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;

/** Maps Embed API URL for a place, or null when no API key is configured. */
export function mapsEmbedUrl(query: string, apiKey: string | undefined = MAPS_API_KEY): string | null {
  const key = apiKey?.trim();
  if (!key) return null;
  return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}`;
}
