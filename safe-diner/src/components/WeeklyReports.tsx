import { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { formatInspectionDate, healthScore, inspectionFlags, reportsThisWeek, titleCase } from '../lib/restaurants';
import type { InspectedEstablishment } from '../types';
import { mapsQuery } from '../lib/maps';
import { FlagChips, ScoreBadge } from './Flags';
import MapLinks from './MapLinks';

interface Props {
  establishments: InspectedEstablishment[];
  asOf: Date;
  loading: boolean;
  error: string | null;
  savedIds: Set<string>;
  onAdd: (establishment: InspectedEstablishment) => void;
}

export default function WeeklyReports({ establishments, asOf, loading, error, savedIds, onAdd }: Props) {
  const [showAll, setShowAll] = useState(false);
  const reports = useMemo(() => reportsThisWeek(establishments, asOf), [establishments, asOf]);
  const visible = showAll ? reports : reports.filter((e) => e.likelyRestaurant);
  const hidden = reports.length - reports.filter((e) => e.likelyRestaurant).length;

  return (
    <>
      <div className="page-title">
        <h1>This Week</h1>
        <p className="muted">New Springfield-Greene County inspection reports from the past 7 days.</p>
      </div>

      {error && <div className="callout callout-danger">{error}</div>}
      {loading && !error && <p className="muted">Loading reports…</p>}
      {!loading && !error && visible.length === 0 && <p className="muted">No new reports this week.</p>}

      <ul className="list">
        {visible.map((e) => {
          const latest = e.inspections[0];
          const saved = savedIds.has(e.id);
          return (
            <li key={e.id} className="card">
              <div className="row">
                <ScoreBadge score={healthScore(e)} />
                <div className="row-main">
                  <a className="row-title link" href={e.url} target="_blank" rel="noreferrer">
                    {titleCase(e.name)}
                  </a>
                  <div className="row-sub">
                    {e.address ? titleCase(e.address) : 'Address not listed'} · {formatInspectionDate(latest.date)}
                  </div>
                  <FlagChips flags={inspectionFlags(e, asOf).filter((f) => f.kind !== 'new-report')} />
                  <div className="map-links">
                    <MapLinks query={mapsQuery(titleCase(e.name), e.address)} name={titleCase(e.name)} compact />
                  </div>
                </div>
                <button
                  className={`btn btn-sm ${saved ? 'btn-ghost' : 'btn-secondary'}`}
                  onClick={() => onAdd(e)}
                  disabled={saved}
                  aria-label={saved ? 'Saved' : `Add ${e.name}`}
                >
                  {saved ? <Check size={15} /> : <Plus size={15} />}
                  {saved ? 'Saved' : 'Add'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {hidden > 0 && (
        <button className="btn btn-ghost btn-block" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Hide' : 'Show'} {hidden} non-restaurant {hidden === 1 ? 'permit' : 'permits'}
        </button>
      )}
    </>
  );
}
