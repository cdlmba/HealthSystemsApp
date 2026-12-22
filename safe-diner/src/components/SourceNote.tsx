import type { InspectionSyncStatus } from '../types';

export default function SourceNote({ status }: { status: InspectionSyncStatus | null }) {
  const updated = status
    ? new Date(status.updatedAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;
  return (
    <footer className="source-note">
      <p>
        Inspection data from the{' '}
        <a href="https://health.springfieldmo.gov/2919/Recent-Food-Inspections" target="_blank" rel="noreferrer">
          Springfield-Greene County Health Department
        </a>
        . {updated ? `Last updated ${updated}.` : 'Not synced yet.'}
      </p>
      <p>Health scores are Safe Diner's own estimate from recent inspections, not an official county rating.</p>
    </footer>
  );
}
