import { formatSyncFreshness } from '../lib/freshness';
import type { InspectionSyncStatus } from '../types';

export default function SourceNote({ status }: { status: InspectionSyncStatus | null }) {
  const freshness = formatSyncFreshness(status?.updatedAt);
  return (
    <footer className="source-note">
      <p>
        Inspection data from the{' '}
        <a href="https://health.springfieldmo.gov/2919/Recent-Food-Inspections" target="_blank" rel="noreferrer">
          Springfield-Greene County Health Department
        </a>
        .{' '}
        {freshness ? `Last updated ${freshness.formatted} (${freshness.relative}).` : 'Not synced yet.'}
      </p>
      {freshness?.stale && (
        <p className="source-note-stale">Inspection data is more than 7 days old and may be out of date.</p>
      )}
      <p>Health scores are Safe Diner's own calculation from recent inspections, not an official county rating.</p>
    </footer>
  );
}
