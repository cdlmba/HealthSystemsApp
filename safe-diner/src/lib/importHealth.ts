// Decides whether a scheduled inspection import should fail, so a broken county
// feed or history page raises an alert instead of leaving flags stale.

/** Why the county RSS feed looks broken, or null when it looks fine. */
export function feedProblem(xml: string, parsedReports: number): string | null {
  if (!/<rss[\s>]/i.test(xml)) {
    return 'The county feed did not return RSS; its address or format may have changed.';
  }
  const reports = xml.match(/<item[\s>]/gi)?.length ?? 0;
  if (reports === 0) {
    return 'The county feed has no reports for the last 7 days; it may be down or its format may have changed.';
  }
  if (parsedReports === 0) {
    return `The county feed has ${reports} ${reports === 1 ? 'report' : 'reports'} but none could be parsed; its format may have changed.`;
  }
  if (parsedReports < reports / 2) {
    return `Only ${parsedReports} of ${reports} county feed reports could be parsed; its format may have changed.`;
  }
  return null;
}

/** Why the history pages look broken, or null when most loaded and parsed. */
export function historyProblem(checked: number, failed: number): string | null {
  if (checked === 0 || failed <= checked / 2) return null;
  return `Could not load or parse inspection history for ${failed} of ${checked} establishments; the county site may be down or its format may have changed.`;
}
