/** The no-signal state a live page shows before its first read lands, or after one fails. */
export function Waiting({ route, failed, what }: { readonly route: string; readonly failed: boolean; readonly what: string }) {
  return (
    <main className="v2-frame v2-empty" data-orrery-route={route} data-live-state={failed ? 'failed' : 'snapshot'}>
      <span className="v2-hatch-label">no signal</span>
      <p>{failed ? 'The ledger did not answer for ' + what + '.' : 'Reading ' + what + ' from the ledger.'}</p>
      <a className="v2-empty-back" href="/v2">‹ Book</a>
    </main>
  );
}
