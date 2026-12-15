'use client';

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';

import type { LotPayload } from '../../../lib/desk-v2/live/project';
import type { LotModel } from '../../../lib/desk-v2/types';
import { signedMoney, unsignedMoney } from '../figure/format';
import { LiveStatus } from '../live/LiveStatus';
import { useLive } from '../live/use-live';
import { LotView } from '../lot/LotView';

export type LotSheetProps = {
  readonly symbol: string;
  /** The home's own row for this lot, drawn at once while the full lot reads. */
  readonly lot: LotModel | null;
  /** Viewport y of the waterline's horizon: the sheet rises from it. */
  readonly fromY: number | null;
  readonly onClose: () => void;
};

const DISMISS_PX = 120;

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/**
 * One lot, rising out of the water. A sheet over the home, never a new page:
 * the Waterline stays behind it, the URL becomes /lot/SYMBOL (a deep link that
 * renders the same lot as a page), Back or Escape or a pull down sinks it.
 */
export default function LotSheet({ symbol, lot, fromY, onClose }: LotSheetProps) {
  const live = useLive<LotPayload>('/api/desk/v2/lot?symbol=' + encodeURIComponent(symbol), null);
  const panel = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState(0);
  const [closing, setClosing] = useState(false);
  const start = useRef<number | null>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, []);

  const sink = () => {
    if (closing) return;
    if (reducedMotion()) {
      onClose();
      return;
    }
    setClosing(true);
    setTimeout(onClose, 260);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        sink();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  });

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    start.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (start.current === null) return;
    setDrag(Math.max(0, event.clientY - start.current));
  };
  const onPointerUp = () => {
    if (start.current === null) return;
    start.current = null;
    if (drag > DISMISS_PX) sink();
    else setDrag(0);
  };

  const page = live.data?.page ?? null;
  // SAFETY: CSSProperties has no index for custom properties; --sheet-from is the only extra key and its value is a CSS length.
  const style = {
    '--sheet-from': fromY === null ? '60vh' : Math.max(0, fromY) + 'px',
    transform: drag > 0 ? 'translateY(' + drag + 'px)' : undefined,
    transition: drag > 0 ? 'none' : undefined,
  } as CSSProperties;

  return (
    <div className="v2-sheet-layer" data-lot-sheet={closing ? 'closing' : 'open'} onClick={sink} role="presentation">
      <div
        ref={panel}
        className="v2-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={symbol + ' lot'}
        tabIndex={-1}
        style={style}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="v2-sheet-grip" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <span aria-hidden="true" />
        </div>
        <header className="v2-sheet-head">
          {page === null ? <a className="v2-sheet-symbol" href={'/lot/' + symbol}>{symbol}</a> : <a className="v2-sheet-page" href={'/lot/' + symbol}>open as page</a>}
          <LiveStatus state={live.state} generatedAt={live.data?.generatedAt ?? null} />
          <button type="button" className="v2-sheet-close" aria-label="Close" onClick={sink}>
            <span aria-hidden="true" />
          </button>
        </header>
        <div className="v2-sheet-body">
          {page !== null && live.data !== null ? (
            <LotView page={page} context={live.data.context} embedded />
          ) : (
            <SheetPreview lot={lot} failed={live.state === 'failed'} symbol={symbol} />
          )}
        </div>
      </div>
    </div>
  );
}

/** The home's stored row for this lot, while the full lot reads. Missing stays "no signal". */
function SheetPreview({ lot, failed, symbol }: { readonly lot: LotModel | null; readonly failed: boolean; readonly symbol: string }) {
  if (lot === null) {
    return <p className="v2-sheet-note"><span className="v2-hatch-label">no signal</span> {failed ? 'The lot did not load.' : 'Reading the lot.'}</p>;
  }
  const d = lot.distancePct.value;
  const cells: [string, string | null][] = [
    ['mark', lot.mark.value === null ? null : unsignedMoney(lot.mark.value)],
    ['line', lot.line.value === null ? null : unsignedMoney(lot.line.value)],
    ['open P/L', lot.pnl.value === null ? null : signedMoney(lot.pnl.value)],
    ['at risk to line', lot.riskToStop.value === null ? null : unsignedMoney(lot.riskToStop.value)],
  ];
  return (
    <div className="v2-sheet-preview" data-loading={failed ? undefined : 'true'}>
      <p className="v2-sheet-distance">
        {d === null ? <span className="v2-hatch-label">no signal</span> : <span data-tone={d < 1 ? 'ember' : 'primary'}>{Math.abs(d).toFixed(2)}%</span>}
        <span>{d === null ? 'distance to its line' : d < 0 ? 'under its line' : 'above its line'}</span>
      </p>
      <dl>
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value === null ? <span className="v2-hatch-label">no signal</span> : value}</dd>
          </div>
        ))}
      </dl>
      {failed ? (
        <p className="v2-sheet-note">
          The full lot did not load. <a href={'/lot/' + symbol}>Open {symbol} as a page</a>
        </p>
      ) : null}
    </div>
  );
}
