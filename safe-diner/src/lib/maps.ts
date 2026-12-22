// Google Maps helpers. Links work without a key; the embedded map uses the
// Maps Embed API and needs VITE_GOOGLE_MAPS_API_KEY (restrict it to your
// app's domains and the Maps Embed API in Google Cloud).
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();

export const hasMapsEmbed = Boolean(MAPS_API_KEY);

export function mapsQuery(name: string, address?: string): string {
  return address ? `${name}, ${address}, MO` : `${name}, Springfield, MO`;
}

export const mapsSearchUrl = (query: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

export const mapsDirectionsUrl = (query: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;

export function mapsEmbedUrl(query: string): string | null {
  if (!MAPS_API_KEY) return null;
  return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(MAPS_API_KEY)}&q=${encodeURIComponent(query)}`;
}
