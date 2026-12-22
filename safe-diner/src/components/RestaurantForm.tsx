import { useEffect, useState } from 'react';
import { Link2, Search, Trash2, X } from 'lucide-react';
import {
  CUISINES,
  DIETARY_OPTIONS,
  PRICE_LEVELS,
  parseEstablishmentId,
  priceLabel,
  titleCase,
  type RatingSummary,
} from '../lib/restaurants';
import type { RestaurantDraft } from '../lib/hooks/useRestaurants';
import type { InspectedEstablishment, PriceLevel, Restaurant } from '../types';
import { toggle } from './Preferences';
import { averageText } from './Ratings';

interface Props {
  restaurant?: Restaurant;
  establishment?: InspectedEstablishment;
  establishments: Record<string, InspectedEstablishment>;
  ratings: Record<string, RatingSummary>;
  search: (text: string) => Promise<InspectedEstablishment[]>;
  onSave: (draft: RestaurantDraft) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

export default function RestaurantForm({
  restaurant,
  establishment,
  establishments,
  ratings,
  search,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const [draft, setDraft] = useState<RestaurantDraft>(() =>
    restaurant
      ? { ...restaurant }
      : {
          name: establishment ? titleCase(establishment.name) : '',
          establishmentId: establishment?.id,
          address: establishment?.address ? titleCase(establishment.address) : '',
          cuisine: 'American',
          priceLevel: 2,
          dietaryOptions: [],
        },
  );
  const [lookup, setLookup] = useState('');
  const [results, setResults] = useState<InspectedEstablishment[]>([]);
  const [saving, setSaving] = useState(false);
  const linked = draft.establishmentId ? establishments[draft.establishmentId] : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (parseEstablishmentId(lookup) || lookup.trim().length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      search(lookup)
        .then((next) => {
          if (!cancelled) setResults(next);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [lookup, search]);

  const link = (e: InspectedEstablishment) => {
    setDraft((d) => ({
      ...d,
      establishmentId: e.id,
      name: d.name || titleCase(e.name),
      address: d.address || (e.address ? titleCase(e.address) : ''),
    }));
    setLookup('');
    setResults([]);
  };
  const typedId = parseEstablishmentId(lookup);
  const valid = draft.name.trim().length > 0;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Restaurant" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <button className="link-btn" onClick={onClose}>
            Cancel
          </button>
          <h2>{restaurant ? 'Edit Restaurant' : 'New Restaurant'}</h2>
          <button
            className="link-btn link-btn-strong"
            disabled={!valid || saving}
            onClick={async () => {
              setSaving(true);
              await onSave(draft);
              setSaving(false);
            }}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>

        <div className="sheet-body">
          <section className="group">
            <h3 className="group-title">County inspection record</h3>
            {draft.establishmentId ? (
              <div className="card pad linked">
                <Link2 size={16} />
                <div className="row-main">
                  <div className="row-title">{linked ? titleCase(linked.name) : `County record #${draft.establishmentId}`}</div>
                  <div className="row-sub">
                    {linked ? titleCase(linked.address) || 'Address not listed' : 'History loads on the next sync'}
                  </div>
                </div>
                <button className="icon-btn" aria-label="Unlink" onClick={() => setDraft({ ...draft, establishmentId: undefined })}>
                  <X size={16} />
                </button>
              </div>
            ) : (
              <>
                <label className="field-search">
                  <Search size={16} />
                  <input
                    placeholder="Search by name, or paste a county record link"
                    value={lookup}
                    onChange={(e) => setLookup(e.target.value)}
                  />
                </label>
                {typedId && (
                  <button
                    className="result"
                    onClick={() => {
                      if (establishments[typedId]) {
                        link(establishments[typedId]);
                      } else {
                        setDraft((d) => ({ ...d, establishmentId: typedId }));
                        setLookup('');
                        setResults([]);
                      }
                    }}
                  >
                    Link county record #{typedId}
                  </button>
                )}
                {results.map((e) => (
                  <button key={e.id} className="result" onClick={() => link(e)}>
                    <span className="row-title">{titleCase(e.name)}</span>
                    <span className="row-sub">{titleCase(e.address) || 'Address not listed'}</span>
                  </button>
                ))}
                <p className="fine">
                  Find the place on the{' '}
                  <a href="https://www1.springfieldmo.gov/foodpermits/Default.aspx" target="_blank" rel="noreferrer">
                    county site
                  </a>{' '}
                  and paste its link if search doesn't find it.
                </p>
              </>
            )}
          </section>

          <section className="group">
            <div className="form-list">
              <label className="form-row">
                <span>Name</span>
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Required" />
              </label>
              <label className="form-row">
                <span>Address</span>
                <input
                  value={draft.address ?? ''}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                  placeholder="For maps"
                />
              </label>
              <label className="form-row">
                <span>Cuisine</span>
                <select value={draft.cuisine} onChange={(e) => setDraft({ ...draft, cuisine: e.target.value })}>
                  {CUISINES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="group">
            <h3 className="group-title">Price</h3>
            <div className="segmented" role="radiogroup" aria-label="Price">
              {PRICE_LEVELS.map((level) => (
                <button
                  key={level}
                  role="radio"
                  aria-checked={draft.priceLevel === level}
                  className={draft.priceLevel === level ? 'segment segment-active' : 'segment'}
                  onClick={() => setDraft({ ...draft, priceLevel: level as PriceLevel })}
                >
                  {priceLabel(level)}
                </button>
              ))}
            </div>
          </section>

          <section className="group">
            <h3 className="group-title">Dietary options offered</h3>
            <div className="chips">
              {DIETARY_OPTIONS.map((option) => (
                <button
                  key={option}
                  className={draft.dietaryOptions.includes(option) ? 'chip chip-on' : 'chip'}
                  aria-pressed={draft.dietaryOptions.includes(option)}
                  onClick={() => setDraft({ ...draft, dietaryOptions: toggle(draft.dietaryOptions, option) })}
                >
                  {option}
                </button>
              ))}
            </div>
          </section>

          <section className="group">
            <h3 className="group-title">Your rating</h3>
            <div className="stars" role="radiogroup" aria-label="Your rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  role="radio"
                  aria-checked={draft.personalRating === n}
                  aria-label={`${n} star${n === 1 ? '' : 's'}`}
                  className={(draft.personalRating ?? 0) >= n ? 'star star-on' : 'star'}
                  onClick={() => setDraft({ ...draft, personalRating: draft.personalRating === n ? undefined : n })}
                >
                  ★
                </button>
              ))}
            </div>
            <p className="fine">
              {averageText(Boolean(draft.establishmentId), draft.establishmentId ? ratings[draft.establishmentId] : undefined)}
            </p>
          </section>

          <section className="group">
            <h3 className="group-title">Notes</h3>
            <textarea
              className="textarea"
              rows={3}
              maxLength={2000}
              value={draft.notes ?? ''}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            />
          </section>

          {restaurant?.id && (
            <button className="btn btn-danger btn-block" onClick={() => onDelete(restaurant.id!)}>
              <Trash2 size={16} /> Remove restaurant
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
