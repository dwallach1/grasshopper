/** Hatched missing cell. Never a zero, never a dash that could be read as zero. */
export function NoSignal({ reason }: { reason: string | null }) {
  return (
    <span className="wl-hatch" data-signal="missing">
      no signal
      {reason ? <span className="wl-dim">{reason.replaceAll('_', ' ')}</span> : null}
    </span>
  );
}
