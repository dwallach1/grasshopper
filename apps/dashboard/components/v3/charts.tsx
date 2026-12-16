'use client';

import { useMemo, useState, type PointerEvent } from 'react';

import type { CurvePoint, Lot } from '../../lib/desk-v3/derive';
import { RULES } from '../../lib/desk-v3/derive';
import { dateShort, money, pct, price, signedMoney } from '../../lib/desk-v3/format';
import { useWidth } from './ui';

// ---------- risk horizon (the WATERLINE) ----------

export type Domain = { lo: number; hi: number };

/** One shared % domain (vs cost) so every lane's tiers line up. */
export function horizonDomain(lots: readonly Lot[]): Domain {
  let lo = -0.1;
  let hi = 0.24;
  for (const l of lots) {
    if (l.cost && l.line !== null) lo = Math.min(lo, l.line / l.cost - 1 - 0.02);
    if (l.pnlPct !== null) {
      lo = Math.min(lo, l.pnlPct - 0.03);
      hi = Math.max(hi, l.pnlPct + 0.04);
    }
    if (l.seatTaken && l.impliedMovePct !== null && l.pnlPct !== null) {
      lo = Math.min(lo, l.pnlPct - l.impliedMovePct - 0.01);
      hi = Math.max(hi, l.pnlPct + l.impliedMovePct + 0.01);
    }
  }
  return { lo: Math.max(lo, -0.5), hi: Math.min(hi, 1.5) };
}

const TIERS: Array<{ p: number; label: string; short: string; word: string; cls: string }> = [
  { p: 0, label: 'cost', short: 'cost', word: '', cls: 'tk-cost' },
  { p: RULES.ratchetCostPct, label: '+8 lock', short: '+8', word: ' lock', cls: 'tk-lock' },
  { p: RULES.ratchetTrailPct, label: '+12 trail', short: '+12', word: ' trail', cls: 'tk-trail' },
  { p: RULES.trimPct, label: '+20 trim', short: '+20', word: ' trim', cls: 'tk-trim' },
];

export function HorizonAxis({ domain }: { domain: Domain }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const x = (p: number) => ((p - domain.lo) / (domain.hi - domain.lo)) * w;
  return (
    <div className="hz-axis" ref={ref} aria-hidden="true">
      {w > 0 && TIERS.map((t) => (
        <span key={t.label} className={'hz-axis-t ' + t.cls} style={{ transform: 'translateX(' + x(t.p).toFixed(1) + 'px)' }}>{t.short}{t.word ? <span className="hz-axis-w">{t.word}</span> : null}</span>
      ))}
    </div>
  );
}

export function HorizonTrack({ lot, domain, height = 40, detailed = false }: { lot: Lot; domain: Domain; height?: number; detailed?: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const cost = lot.cost;
  const rel = (v: number | null) => (v === null || !cost ? null : v / cost - 1);
  const x = (p: number) => Math.max(0, Math.min(w, ((p - domain.lo) / (domain.hi - domain.lo)) * w));
  const mid = height / 2;
  const lineP = rel(lot.line);
  const nowP = lot.pnlPct;
  const trailP = rel(lot.trailLine);
  const hwP = rel(lot.highWater);
  const up = nowP !== null && nowP >= 0;
  const trailSame = trailP !== null && lineP !== null && Math.abs(trailP - lineP) < 0.0005;
  const lx = (v: number) => Math.max(48, Math.min(w - 48, v));
  const gid = 'hzg-' + lot.symbol.replace(/[^A-Za-z]/g, '');
  return (
    <div className="hz-track" ref={ref} style={{ height }}>
      {w > 0 ? (
        <svg width={w} height={height} role="img" aria-label={lot.symbol + ' price ' + pct(nowP, 1, true) + ' vs cost, line ' + pct(lineP, 1, true)}>
          <defs>
            <linearGradient id={gid} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={up ? 'var(--lumen-glow)' : 'var(--ember-hot)'} stopOpacity="0.05" />
              <stop offset="1" stopColor={up ? 'var(--lumen)' : 'var(--ember)'} stopOpacity="0.9" />
            </linearGradient>
            <pattern id={gid + 'h'} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--signal)" strokeOpacity="0.35" strokeWidth="1" />
            </pattern>
          </defs>
          {lineP !== null ? <rect x={0} y={mid - 9} width={x(lineP)} height={18} fill={'url(#' + gid + 'h)'} rx={3} /> : null}
          <line x1={0} x2={w} y1={mid} y2={mid} className="hz-base" />
          {TIERS.map((t) => (
            <line key={t.label} x1={x(t.p)} x2={x(t.p)} y1={mid - (t.p === 0 ? 10 : 7)} y2={mid + (t.p === 0 ? 10 : 7)} className={'hz-tick ' + t.cls} />
          ))}
          {lot.seatTaken && lot.impliedMovePct !== null && nowP !== null ? (
            <rect x={x(nowP - lot.impliedMovePct)} y={mid - 12} width={Math.max(0, x(nowP + lot.impliedMovePct) - x(nowP - lot.impliedMovePct))} height={24} rx={6} className="hz-implied" />
          ) : null}
          {lineP !== null && nowP !== null ? (
            <rect x={Math.min(x(lineP), x(nowP))} y={mid - 3} width={Math.abs(x(nowP) - x(lineP))} height={6} rx={3} fill={'url(#' + gid + ')'} />
          ) : null}
          {hwP !== null && detailed ? <line x1={x(hwP)} x2={x(hwP)} y1={mid - 12} y2={mid + 12} className="hz-hw" /> : null}
          {trailP !== null ? <line x1={x(trailP)} x2={x(trailP)} y1={mid - 11} y2={mid + 11} className="hz-trail" /> : null}
          {lineP !== null ? <rect x={x(lineP) - 1.5} y={mid - 13} width={3} height={26} rx={1.5} className="hz-line" /> : null}
          {nowP !== null ? (
            <g className={'hz-now ' + (up ? 'up' : 'down')}>
              <circle cx={x(nowP)} cy={mid} r={9} className="hz-now-halo" />
              <circle cx={x(nowP)} cy={mid} r={4.5} className="hz-now-dot" />
            </g>
          ) : null}
          {detailed ? (
            <g className="hz-labels">
              {lineP !== null ? <text x={lx(x(lineP))} y={mid + 28} textAnchor="middle" className="hz-lab hz-lab-line">{trailSame ? 'line = trail ' : 'line '}{price(lot.line)}</text> : null}
              {nowP !== null ? <text x={lx(x(nowP))} y={mid - 20} textAnchor="middle" className="hz-lab hz-lab-now">{price(lot.last)}</text> : null}
              {trailP !== null && !trailSame && (lineP === null || Math.abs(x(trailP) - x(lineP)) > 96) ? <text x={lx(x(trailP))} y={mid + 28} textAnchor="middle" className="hz-lab">trail {price(lot.trailLine)}</text> : null}
            </g>
          ) : null}
        </svg>
      ) : null}
    </div>
  );
}

// ---------- equity curve ----------

function path(points: Array<[number, number]>): string {
  return points.map(([px, py], i) => (i ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1)).join('');
}

export function EquityChart({ points, height = 300, startNav }: { points: readonly CurvePoint[]; height?: number; startNav: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 8;
  const padR = 56;
  const padT = 16;
  const padB = 26;
  const geo = useMemo(() => {
    if (!points.length || w <= 0) return null;
    const vals = points.flatMap((p) => (p.bench === null ? [p.nav] : [p.nav, p.bench]));
    vals.push(startNav);
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    const pad = (max - min) * 0.08 || 50;
    min -= pad;
    max += pad;
    const iw = w - padL - padR;
    const ih = height - padT - padB;
    const x = (i: number) => padL + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
    const y = (v: number) => padT + (1 - (v - min) / (max - min)) * ih;
    const nav = points.map((p, i) => [x(i), y(p.nav)] as [number, number]);
    const bench = points.flatMap((p, i) => (p.bench === null ? [] : [[x(i), y(p.bench)] as [number, number]]));
    const area = path(nav) + 'L' + x(points.length - 1).toFixed(1) + ' ' + (padT + ih) + 'L' + x(0).toFixed(1) + ' ' + (padT + ih) + 'Z';
    const ticks: number[] = [];
    const step = niceStep((max - min) / 4);
    for (let v = Math.ceil(min / step) * step; v <= max; v += step) ticks.push(v);
    const months: Array<{ i: number; label: string }> = [];
    let last = '';
    points.forEach((p, i) => {
      const m = p.date.slice(0, 7);
      if (m !== last) { const prev = months[months.length - 1]; if (prev && i - prev.i < Math.max(4, points.length * 0.06)) months.pop(); months.push({ i, label: new Date(p.date + 'T12:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) }); last = m; }
    });
    return { x, y, nav: path(nav), bench: path(bench), area, ticks, months, ih, iw };
  }, [points, w, height, startNav]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!geo || !points.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left - padL;
    const i = Math.round((px / geo.iw) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };
  const hp = hover !== null ? points[hover] : null;
  const end = points.at(-1);
  return (
    <div className="eq" ref={ref} style={{ height }}>
      {geo ? (
        <svg width={w} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Equity curve versus SPY">
          <defs>
            <linearGradient id="eq-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--lumen-glow)" stopOpacity="0.28" />
              <stop offset="1" stopColor="var(--lumen-glow)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {geo.ticks.map((v) => (
            <g key={v}>
              <line x1={padL} x2={w - padR} y1={geo.y(v)} y2={geo.y(v)} className="eq-grid" />
              <text x={w - padR + 8} y={geo.y(v) + 4} className="eq-ylab">{money(v, 0)}</text>
            </g>
          ))}
          <line x1={padL} x2={w - padR} y1={geo.y(startNav)} y2={geo.y(startNav)} className="eq-start" />
          {geo.months.map((m) => (
            <text key={m.i} x={geo.x(m.i)} y={height - 6} className="eq-xlab">{m.label}</text>
          ))}
          <path d={geo.area} fill="url(#eq-fill)" />
          {geo.bench ? <path d={geo.bench} className="eq-bench" /> : null}
          <path d={geo.nav} className="eq-nav" />
          {end ? <circle cx={geo.x(points.length - 1)} cy={geo.y(end.nav)} r={4} className="eq-end" /> : null}
          {hp && hover !== null ? (
            <g>
              <line x1={geo.x(hover)} x2={geo.x(hover)} y1={padT} y2={padT + geo.ih} className="eq-cross" />
              <circle cx={geo.x(hover)} cy={geo.y(hp.nav)} r={4.5} className="eq-dot" />
              {hp.bench !== null ? <circle cx={geo.x(hover)} cy={geo.y(hp.bench)} r={3.5} className="eq-dot-b" /> : null}
            </g>
          ) : null}
        </svg>
      ) : null}
      {hp && geo && hover !== null ? (
        <div className="eq-tip" style={{ transform: 'translate(' + Math.min(Math.max(geo.x(hover) - 90, 0), w - 196).toFixed(0) + 'px, 0)' }}>
          <div className="eq-tip-d">{dateShort(hp.date)}</div>
          <div className="eq-tip-r"><span className="sw sw-nav" />Book <b>{money(hp.nav)}</b></div>
          <div className="eq-tip-r"><span className="sw sw-bench" />SPY <b>{hp.bench === null ? 'no signal' : money(hp.bench)}</b></div>
          <div className="eq-tip-r">vs SPY <b>{hp.bench === null ? 'no signal' : signedMoney(hp.nav - hp.bench)}</b></div>
        </div>
      ) : null}
    </div>
  );
}

export function Underwater({ points, height = 96 }: { points: readonly CurvePoint[]; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const d = useMemo(() => {
    if (!points.length || w <= 0) return null;
    const padL = 8;
    const padR = 56;
    const iw = w - padL - padR;
    const min = Math.min(-0.02, ...points.map((p) => p.underwater));
    const x = (i: number) => padL + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
    const y = (v: number) => 2 + (v / min) * (height - 8);
    const line = path(points.map((p, i) => [x(i), y(p.underwater)]));
    const area = line + 'L' + x(points.length - 1).toFixed(1) + ' 2L' + x(0).toFixed(1) + ' 2Z';
    const worst = points.reduce((a, p) => (p.underwater < a.underwater ? p : a), points[0]!);
    return { line, area, min, y, padR, worst };
  }, [points, w, height]);
  return (
    <div className="uw" ref={ref} style={{ height }}>
      {d ? (
        <svg width={w} height={height} role="img" aria-label={'Drawdown from high-water mark, worst ' + pct(d.min)}>
          <path d={d.area} className="uw-area" />
          <path d={d.line} className="uw-line" />
          <text x={w - d.padR + 8} y={14} className="eq-ylab">0%</text>
          <text x={w - d.padR + 8} y={height - 4} className="eq-ylab">{pct(d.min, 0)}</text>
        </svg>
      ) : null}
    </div>
  );
}

export function Spark({ values, height = 44, up }: { values: readonly number[]; height?: number; up: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const d = useMemo(() => {
    if (values.length < 2 || w <= 0) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const x = (i: number) => (i / (values.length - 1)) * (w - 6) + 3;
    const y = (v: number) => 4 + (1 - (v - min) / (max - min || 1)) * (height - 8);
    const pts = values.map((v, i) => [x(i), y(v)] as [number, number]);
    return { line: path(pts), area: path(pts) + 'L' + x(values.length - 1) + ' ' + height + 'L3 ' + height + 'Z', end: pts.at(-1)! };
  }, [values, w, height]);
  return (
    <div className="spark" ref={ref} style={{ height }}>
      {d ? (
        <svg width={w} height={height} aria-hidden="true">
          <defs>
            <linearGradient id={'sp-' + (up ? 'u' : 'd')} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={up ? 'var(--lumen-glow)' : 'var(--ember)'} stopOpacity="0.3" />
              <stop offset="1" stopColor={up ? 'var(--lumen-glow)' : 'var(--ember)'} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={d.area} fill={'url(#sp-' + (up ? 'u' : 'd') + ')'} />
          <path d={d.line} className={'spark-l ' + (up ? 'up' : 'down')} />
          <circle cx={d.end[0]} cy={d.end[1]} r={3} className={'spark-e ' + (up ? 'up' : 'down')} />
        </svg>
      ) : null}
    </div>
  );
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}

/** Deployment bar: target band 60–80, ceiling 90. */
export function DeployBar({ value }: { value: number | null }) {
  const v = value === null ? null : Math.max(0, Math.min(1, value));
  return (
    <div className="dbar" role="img" aria-label={'Deployed ' + pct(value) + ', target 60 to 80 percent, ceiling 90'}>
      <span className="dbar-band" style={{ left: '60%', width: '20%' }} />
      <span className="dbar-ceil" style={{ left: '90%' }} />
      {v !== null ? <span className="dbar-fill" style={{ width: (v * 100).toFixed(1) + '%' }} /> : null}
    </div>
  );
}
