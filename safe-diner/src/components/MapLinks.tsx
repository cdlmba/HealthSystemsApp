import { Map, Navigation } from 'lucide-react';
import { mapsDirectionsUrl, mapsSearchUrl } from '../lib/maps';

interface Props {
  query: string;
  name: string;
  /** Inline text links for list rows instead of buttons. */
  compact?: boolean;
}

export default function MapLinks({ query, name, compact }: Props) {
  const className = compact ? 'map-link' : 'btn btn-secondary btn-sm';
  const size = compact ? 13 : 15;
  return (
    <>
      <a
        className={className}
        href={mapsSearchUrl(query)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${name} in Google Maps`}
      >
        <Map size={size} /> Open in Maps
      </a>
      <a
        className={className}
        href={mapsDirectionsUrl(query)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Directions to ${name}`}
      >
        <Navigation size={size} /> Directions
      </a>
    </>
  );
}
