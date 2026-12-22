import { useMemo, useState } from 'react';
import { Check, ChevronDown, ExternalLink, Plus } from 'lucide-react';
import { formatInspectionDate, healthScore, inspectionFlags, reportsThisWeek, titleCase } from '../lib/restaurants';
import type { InspectedEstablishment } from '../types';
import { mapsQuery } from '../lib/maps';
import { FlagChips, ScoreBadge } from './Flags';
import MapLinks from './MapLinks';

type ReportFilter = 'all' | 'flagged';

interface Props {
  establishments: InspectedEstablishment[];
  asOf: Date;
  loading: boolean;
  error: string | null;
  savedIds: Set<string>;
  onAdd: (establishment: InspectedEstablishment) => void;
}

export default function WeeklyReports({ establishments, asOf, loading, error, savedIds, onAdd }: Props) {
  const [filter, setFilter] = useState<ReportFilter>('all');
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const reports = useMemo(() => reportsThisWeek(establishments, asOf), [establishments, asOf]);
  const restaurantReports = useMemo(() => reports.filter((e) => e.likelyRestaurant), [reports]);
  const base = showAll ? reports : restaurantReports;
  const hidden = reports.length - restaurantReports.length;

  const flagged = useMemo(
    () => base.filter((e) => inspectionFlags(e, asOf).some((f) => f.severity !== 'info')),
    [base, asOf],
  );
  const visible = filter === 'flagged' ? flagged : base;

  return (
    <>
      <div className="page-title">
        <h1>This Week</h1>
        <p className="muted">New Springfield-Greene County inspection reports from the past 7 days.</p>
      </div>

      {!loading && !error && base.length > 0 && (
        <div className="segmented segmented-spaced" role="tablist" aria-label="Filter weekly reports">
          <button
            role="tab"
            aria-selected={filter === 'all'}
            className={filter === 'all' ? 'segment segment-active' : 'segment'}
            onClick={() => setFilter('all')}
          >
            All ({base.length})
          </button>
          <button
            role="tab"
            aria-selected={filter === 'flagged'}
            className={filter === 'flagged' ? 'segment segment-active' : 'segment'}
            onClick={() => setFilter('flagged')}
          >
            Flagged ({flagged.length})
          </button>
        </div>
      )}

      {error && <div className="callout callout-danger">{error}</div>}
      {loading && !error && <p className="muted">Loading reports…</p>}
      {!loading && !error && visible.length === 0 && (
        <p className="muted">{filter === 'flagged' ? 'No flagged reports this week.' : 'No new reports this week.'}</p>
      )}

      <ul className="list">
        {visible.map((e) => {
          const latest = e.inspections[0];
          const saved = savedIds.has(e.id);
          const isOpen = Boolean(expanded[e.id]);
          const name = titleCase(e.name);
          const flags = inspectionFlags(e, asOf).filter((f) => f.kind !== 'new-report');
          return (
            <li key={e.id} className="card">
              <div className="row">
                <ScoreBadge score={healthScore(e)} />
                <div className="row-main">
                  <a className="row-title link" href={e.url} target="_blank" rel="noreferrer">
                    {name}
                  </a>
                  <div className="row-sub">
                    {e.address ? titleCase(e.address) : 'Address not listed'} · {formatInspectionDate(latest.date)}
                  </div>
                  <FlagChips flags={flags} />
                  <div className="map-links">
                    <MapLinks query={mapsQuery(name, e.address)} name={name} compact />
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    className={`btn btn-sm ${saved ? 'btn-ghost' : 'btn-secondary'}`}
                    onClick={() => onAdd(e)}
                    disabled={saved}
                    aria-label={saved ? 'Saved' : `Add ${e.name}`}
                  >
                    {saved ? <Check size={15} /> : <Plus size={15} />}
                    {saved ? 'Saved' : 'Add'}
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => setExpanded((prev) => ({ ...prev, [e.id]: !isOpen }))}
                    aria-expanded={isOpen}
                    aria-label={isOpen ? `Hide details for ${name}` : `Show details for ${name}`}
                  >
                    <ChevronDown size={18} className={`chevron${isOpen ? ' chevron-open' : ''}`} />
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="row-detail">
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
                  <div className="actions">
                    <a className="btn btn-secondary btn-sm" href={e.url} target="_blank" rel="noreferrer">
                      <ExternalLink size={15} /> County record
                    </a>
                  </div>
                </div>
              )}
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
