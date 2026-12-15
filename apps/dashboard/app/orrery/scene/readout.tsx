'use client';

import type { OrreryPlanet, OrreryWorld, Signal } from '../../../lib/orrery';
import type { LadderLevel } from '../../../lib/orrery';

type ReadoutProps = {
  world: OrreryWorld;
  level: LadderLevel;
  selectedId: string | null;
  showGhosts: boolean;
  onClose: () => void;
};

export function SceneReadout({ world, level, selectedId, showGhosts, onClose }: ReadoutProps) {
  const planet = world.planets.find((row) => row.id === selectedId) ?? null;
  return (
    <>
      {showGhosts && world.ghosts.feed === 'missing' ? (
        <p className="orrery-banner">NO SIGNAL · passes are not in this bundle</p>
      ) : null}
      {showGhosts && world.ghosts.feed === 'stored' ? (
        <p className="orrery-banner">
          {`Passes this month: ${world.ghosts.month.saves ?? 0} saves, ${world.ghosts.month.misses ?? 0} misses`}
          {world.ghosts.month.netCounterfactual === null ? ' · net NO SIGNAL' : ''}
        </p>
      ) : null}
      {planet ? (
        <aside className="orrery-readout" aria-label={planet.name}>
          <button type="button" className="orrery-label" onClick={onClose}>Close</button>
          <h2>{planet.name}</h2>
          <dl>
            <Row label="Mark" value={planet.mark} unit={planet.unit} />
            <Row label="Line" value={planet.line} unit={planet.unit} />
            <Row label="P/L" value={planet.pnl} unit={planet.unit} />
            <SignalRow label="Day" signal={planet.pulse} />
            <SignalRow label="Rings" signal={planet.rings} text={planet.rings.value ? ringText(planet.rings.value.count, planet.rings.value.split) : null} />
            <SignalRow label="Held" signal={planet.heldDays} text={planet.heldDays.value === null ? null : `${planet.heldDays.value}d`} />
            {level === 'day' ? <DayRow planet={planet} /> : null}
            {level === 'fill' ? <FillRow planet={planet} /> : null}
            {level === 'row' ? <RowSource planet={planet} /> : null}
          </dl>
        </aside>
      ) : null}
    </>
  );
}

function ringText(count: number, split: boolean): string {
  if (split) return 'split ring';
  if (count === 0) return 'no ring';
  return count === 1 ? 'one ring' : 'two rings';
}

function Row({ label, value, unit }: { label: string; value: number | null; unit: 'USD' | 'SOL' }) {
  return (
    <>
      <dt>{label}</dt>
      <dd className={value === null ? 'orrery-missing' : undefined}>{value === null ? 'NO SIGNAL' : formatUnit(value, unit)}</dd>
    </>
  );
}

function SignalRow<T>({ label, signal, text }: { label: string; signal: Signal<T>; text?: string | null }) {
  const missing = signal.state !== 'stored' || signal.value === null;
  return (
    <>
      <dt>{label}</dt>
      <dd className={missing ? 'orrery-missing' : undefined}>{missing ? 'NO SIGNAL' : (text ?? String(signal.value))}</dd>
    </>
  );
}

function DayRow({ planet }: { planet: OrreryPlanet }) {
  const track = planet.dayTrack;
  if (track.state !== 'stored' || track.value === null || track.value.length === 0) {
    return (
      <>
        <dt>Day track</dt>
        <dd className="orrery-missing">NO SIGNAL</dd>
      </>
    );
  }
  const prices = track.value.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const d = prices.map((price, index) => {
    const x = (index / Math.max(prices.length - 1, 1)) * 120;
    const y = 28 - ((price - min) / span) * 24;
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
  return (
    <>
      <dt>Day track</dt>
      <dd>
        <svg className="orrery-day" width="120" height="32" viewBox="0 0 120 32" aria-hidden="true">
          <path d={d} fill="none" stroke="#7AA2FF" strokeWidth="1.4" />
        </svg>
      </dd>
    </>
  );
}

function FillRow({ planet }: { planet: OrreryPlanet }) {
  if (planet.fills.length === 0) {
    return (
      <>
        <dt>Fills</dt>
        <dd className="orrery-missing">NO SIGNAL</dd>
      </>
    );
  }
  return (
    <>
      <dt>Fills</dt>
      <dd>{planet.fills.map((fill) => formatUnit(fill.price, planet.unit)).join(' · ')}</dd>
    </>
  );
}

function RowSource({ planet }: { planet: OrreryPlanet }) {
  return (
    <>
      <dt>Source</dt>
      <dd>{`${planet.sourceTable} · ${planet.id}`}</dd>
    </>
  );
}

function formatUnit(value: number, unit: 'USD' | 'SOL'): string {
  if (unit === 'SOL') return `${value.toFixed(4)} SOL`;
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}
