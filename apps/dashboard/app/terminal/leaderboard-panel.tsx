'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';

import { applyStandingOrder, moveStanding, standingShiftFromDrag } from '../../lib/desk-board-order';
import { isMarkStale } from '../../lib/desk-freshness';
import {
  assembleLeaderboard,
  freshLead,
  NOT_RANKED,
  standingShowsReturn,
} from '../../lib/desk-leaderboard';
import {
  assembleLiveline,
  boardHeroIdle,
  boardHeroLiveline,
  type BoardHeroLiveline,
  type DeskLiveline,
} from '../../lib/desk-liveline';
import type { DeskPayload } from '../../lib/ledger-types';
import { BoardDayRead } from './board-day-read';
import { CrtTape } from './crt-tape';
import { SignedCurve, type SignedSeries } from './signed-curve';
import { QUIET_STEWARD_FACE, stewardDeskFaces } from '../../lib/steward-face';
import { StewardAvatar } from './steward-avatar';
import { age, nyStamp, pct, pnlClass } from './format';

export function LeaderboardPanel({
  desk,
  now,
  onOpenTeam,
}: {
  desk: DeskPayload;
  now: number | null;
  onOpenTeam?: (slug: string) => void;
}) {
  const board = useMemo(() => assembleLeaderboard(desk), [desk]);
  const activeRows = useMemo(() => board.rows.filter((row) => !row.retired), [board.rows]);
  const retiredRows = useMemo(() => board.rows.filter((row) => row.retired), [board.rows]);
  const faces = useMemo(() => stewardDeskFaces(desk, now ?? Date.now()), [desk, now]);
  const line = useMemo(() => assembleLiveline(desk), [desk]);
  const hero = useMemo(() => boardHeroLiveline(line), [line]);
  const clock = now ?? Date.now();
  const lead = freshLead(activeRows, clock);
  const stale = boardHeroIdle(line, clock, isMarkStale);
  const [order, setOrder] = useState<string[]>(() => activeRows.map((row) => row.id));
  const drag = useRef<{ id: string; pointerId: number; startY: number; origin: string[] } | null>(null);
  const orderRef = useRef(order);
  orderRef.current = order;

  useEffect(() => {
    setOrder((prev) => applyStandingOrder(activeRows, prev).map((row) => row.id));
  }, [activeRows]);

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const active = drag.current;
      if (!active || event.pointerId !== active.pointerId) return;
      event.preventDefault();
      setOrder(moveStanding(active.origin, active.id, standingShiftFromDrag(event.clientY - active.startY)));
    }
    function onUp(event: PointerEvent) {
      const active = drag.current;
      if (!active || event.pointerId !== active.pointerId) return;
      drag.current = null;
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const rows = useMemo(
    () => [...applyStandingOrder(activeRows, order), ...retiredRows],
    [activeRows, retiredRows, order],
  );

  function onPlaceDown(event: ReactPointerEvent<HTMLButtonElement>, id: string) {
    event.stopPropagation();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // capture is optional; window listeners still drive the reorder
    }
    drag.current = { id, pointerId: event.pointerId, startY: event.clientY, origin: orderRef.current };
  }

  return (
    <div className="line-stage line-board">
      <h1 className="visually-hidden">Board</h1>
      <p className="paper-title">Board</p>
      <BoardDayRead desk={desk} now={now} />

      <CrtTape desk={desk} now={now} />

      <section
        className={`line-hero line-art${stale ? ' is-idle' : ''}`}
        aria-label="Desk return lines"
      >
        <SignedCurve
          series={curveSeries(hero)}
          levels={curveLevels(line, hero)}
          emptyText={hero.emptyText}
          idle={stale}
        />
      </section>

      <p className="line-caption">
        {hero.caption}
        {stale ? ' · idle' : ''}
      </p>

      <ol className="line-standings">
        {rows.map((row) => {
          const signed = standingShowsReturn(row);
          return (
          <li
            key={row.id}
            className={`line-row${row.ranked ? '' : ' is-empty'}${row.retired ? ' is-retired' : ''}${lead && row.id === lead.id ? ' is-lead' : ''}${row.ranked && isMarkStale(row.last_marked, clock) ? ' is-stale-marks' : ''}`}
            // SAFETY: CSS custom property for the shared steward accent token.
            style={{ '--team-accent': row.accent } as CSSProperties}
          >
            <div className="line-row-hit">
              {row.retired ? (
                <span className="line-place">—</span>
              ) : (
                <button
                  type="button"
                  className="line-place"
                  data-card-dragger="1"
                  aria-label={`Reorder ${row.steward}`}
                  onPointerDown={(event) => onPlaceDown(event, row.id)}
                >
                  {row.place ?? '—'}
                </button>
              )}
              <StewardAvatar
                slug={row.slug}
                name={row.steward}
                size="board"
                accent={row.accent}
                {...(faces.get(row.slug) ?? QUIET_STEWARD_FACE)}
              />
              <span className="line-who">
                <b>{row.steward}</b>
                <i>{row.retired ? 'retired' : `${row.venue_label} · ${row.unit ?? '—'}`}</i>
              </span>
              <span className={`line-pct ${signed ? pnlClass(row.return_pct) : 'muted'}`}>
                {signed ? pct(row.return_pct, 2) : NOT_RANKED}
              </span>
            </div>
            <p className="line-meta">
              {row.risk_note}
              {onOpenTeam ? (
                <>
                  {' · '}
                  <a href="/team" onClick={(event) => onDeskClick(event, () => onOpenTeam(row.slug))}>team</a>
                </>
              ) : null}
              {row.last_marked
                ? ` · ${nyStamp(row.last_marked)} · ${age(row.last_marked, now)}`
                : ''}
            </p>
          </li>
          );
        })}
      </ol>
      <p className="line-rules">{board.rules}</p>
    </div>
  );
}

const CURVE_INK: Record<string, string> = {
  quantanamo: '#3ee08f',
  oddsborne: '#7eb6ff',
  bandit: '#f0a35e',
};

function curveSeries(hero: BoardHeroLiveline): SignedSeries[] {
  return hero.series.map((row) => ({
    id: row.id,
    label: row.label,
    color: CURVE_INK[row.id] ?? row.color,
    points: row.data,
  }));
}

function curveLevels(line: DeskLiveline, hero: BoardHeroLiveline): SignedSeries[] {
  const live = new Set(hero.series.map((row) => row.id));
  return line.books
    .filter((book) => live.has(book.id) && book.equity.length > 1)
    .map((book) => ({
      id: book.id,
      label: book.label,
      color: CURVE_INK[book.id] ?? book.color,
      points: book.equity,
    }));
}

function onDeskClick(event: MouseEvent<HTMLAnchorElement>, navigate: () => void) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  navigate();
}
