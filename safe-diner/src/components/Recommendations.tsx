import { useState } from 'react';
import { ChevronDown, Map, Navigation, Pencil, Plus, ExternalLink } from 'lucide-react';
import {
  formatInspectionDate,
  priceLabel,
  titleCase,
  type PreferencesDraft,
  type RankedRestaurant,
  type RatingSummary,
} from '../lib/restaurants';
import { mapsDirectionsUrl, mapsEmbedUrl, mapsQuery, mapsSearchUrl } from '../lib/maps';
import type { Restaurant } from '../types';
import { FlagChips, ScoreBadge } from './Flags';
import { averageText, ratingText } from './Ratings';

interface Props {
  ranked: RankedRestaurant[];
  preferences: PreferencesDraft;
  ratings: Record<string, RatingSummary>;
  onAdd: () => void;
  onEdit: (restaurant: Restaurant) => void;
  onBrowse: () => void;
}

export default function Recommendations({ ranked, preferences, ratings, onAdd, onEdit, onBrowse }: Props) {
  const recommended = ranked.filter((r) => r.recommended);
  const excluded = ranked.filter((r) => !r.recommended);
  const flagged = ranked.filter((r) => r.flags.some((f) => f.severity !== 'info'));

  if (ranked.length === 0) {
    return (
      <section className="empty">
        <h2>Add your first restaurant</h2>
        <p className="muted">
          Save places you like or want to try. Safe Diner checks them against county inspections every week.
        </p>
        <div className="empty-actions">
          <button className="btn btn-primary" onClick={onAdd}>
            <Plus size={16} /> Add restaurant
          </button>
          <button className="btn btn-secondary" onClick={onBrowse}>
            Browse this week's reports
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      <div className="page-title">
        <h1>For You</h1>
        <p className="muted">
          {recommended.length} recommended · minimum health score {preferences.minHealthScore}
        </p>
      </div>

      {flagged.length > 0 && (
        <div className="callout callout-warning">
          {flagged.length} saved {flagged.length === 1 ? 'restaurant has' : 'restaurants have'} new inspection concerns.
        </div>
      )}

      <ul className="list">
        {recommended.map((item) => (
          <RestaurantRow key={item.restaurant.id} item={item} ratings={ratings} onEdit={onEdit} />
        ))}
      </ul>

      {excluded.length > 0 && (
        <>
          <h2 className="section-title">Not recommended right now</h2>
          <ul className="list">
            {excluded.map((item) => (
              <RestaurantRow key={item.restaurant.id} item={item} ratings={ratings} onEdit={onEdit} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

interface RowProps {
  item: RankedRestaurant;
  ratings: Record<string, RatingSummary>;
  onEdit: (r: Restaurant) => void;
}

function RestaurantRow({ item, ratings, onEdit }: RowProps) {
  const [open, setOpen] = useState(false);
  const { restaurant, establishment, health, flags, reasons, blockers } = item;
  const query = mapsQuery(restaurant.name, establishment?.address || restaurant.address);
  const embed = open ? mapsEmbedUrl(query) : null;
  const latest = establishment?.inspections[0];
  const summary = restaurant.establishmentId ? ratings[restaurant.establishmentId] : undefined;
  const rating = ratingText(restaurant.personalRating, summary);

  return (
    <li className={`card${item.recommended ? '' : ' card-muted'}`}>
      <button className="row" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <ScoreBadge score={health} />
        <div className="row-main">
          <div className="row-title">{restaurant.name}</div>
          <div className="row-sub">
            {restaurant.cuisine} · {priceLabel(restaurant.priceLevel)}
            {rating ? ` · ${rating}` : ''}
          </div>
          <FlagChips flags={flags} />
        </div>
        <ChevronDown size={18} className={`chevron${open ? ' chevron-open' : ''}`} />
      </button>

      {open && (
        <div className="row-detail">
          {blockers.length > 0 && (
            <ul className="reasons reasons-blocked">
              {blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
          <ul className="reasons">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="fine">{averageText(Boolean(restaurant.establishmentId), summary)}</p>

          {latest && (
            <div className="inspection">
              <div className="inspection-head">
                <span>
                  {latest.type} · {formatInspectionDate(latest.date)}
                </span>
                <span className="muted">{latest.result}</span>
              </div>
              {latest.violations.length === 0 ? (
                <p className="muted">No violations cited.</p>
              ) : (
                <ul className="violations">
                  {latest.violations.map((v, i) => (
                    <li key={i}>
                      <span className={`dot ${v.priority ? 'dot-danger' : 'dot-muted'}`} />
                      {v.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {embed && (
            <iframe
              className="map"
              title={`Map of ${restaurant.name}`}
              src={embed}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          )}

          <div className="actions">
            <a className="btn btn-secondary btn-sm" href={mapsSearchUrl(query)} target="_blank" rel="noreferrer">
              <Map size={15} /> Open in Maps
            </a>
            <a className="btn btn-secondary btn-sm" href={mapsDirectionsUrl(query)} target="_blank" rel="noreferrer">
              <Navigation size={15} /> Directions
            </a>
            {establishment && (
              <a className="btn btn-secondary btn-sm" href={establishment.url} target="_blank" rel="noreferrer">
                <ExternalLink size={15} /> County record
              </a>
            )}
            <button className="btn btn-secondary btn-sm" onClick={() => onEdit(restaurant)}>
              <Pencil size={15} /> Edit
            </button>
          </div>
          {establishment && <p className="fine">{titleCase(establishment.address)}</p>}
        </div>
      )}
    </li>
  );
}
