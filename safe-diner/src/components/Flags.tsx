import type { InspectionFlag } from '../lib/restaurants';

export function FlagChips({ flags }: { flags: InspectionFlag[] }) {
  if (flags.length === 0) return null;
  return (
    <div className="chips">
      {flags.map((flag) => (
        <span key={flag.kind} className={`flag flag-${flag.severity}`}>
          {flag.label}
        </span>
      ))}
    </div>
  );
}

export function ScoreBadge({ score }: { score: number | null }) {
  const tone = score === null ? 'none' : score >= 85 ? 'good' : score >= 70 ? 'ok' : 'bad';
  return (
    <div className={`score score-${tone}`} aria-label={score === null ? 'No health score yet' : `Health score ${score}`}>
      <span className="score-value">{score ?? '—'}</span>
      <span className="score-label">Health</span>
    </div>
  );
}
