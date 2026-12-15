/**
 * Review plate. Renders the 12/14 book with the WATERLINE encoding so the
 * screenshot suite has a picture before the product routes land.
 * TODO(WS1, WS2, WS4, WS5): delete this plate's role as the live page once
 * `app/(v2)` owns the same regions. Keep it as the oracle the suite diffs.
 */

import { readFileSync } from 'node:fs';

import type { DeskFixture } from './schema';
import { layoutWaterline, type PlacedStrand, type SeaBox, type WaterlineLayout } from './layout';
import { buildHome, buildLot, buildTide, type HomeModel, type Lamp, type Strand, type TideFrame } from './model';
import { waterlineSvg } from './sea';
import { sparkline } from './spark';
import { escapeHtml } from './text';

export type PlateView = 'home' | 'lot' | 'truth' | 'tide-start' | 'tide-hwm' | 'tide-today' | 'reduced' | 'svg';
export type PlateViewport = 'phone' | 'desk';

const PHONE_SEA: SeaBox = { width: 393, height: 320, lineY: 176, labelTop: 248, inset: 14 };
const DESK_SEA: SeaBox = { width: 1040, height: 440, lineY: 268, labelTop: 372, inset: 36 };
const TIDE_SEA: SeaBox = { width: 393, height: 250, lineY: 148, labelTop: 196, inset: 14 };

function fontCss(): string {
  const face = (family: string, file: string, weight: number) => {
    const bytes = readFileSync(new URL(`./fonts/${file}`, import.meta.url));
    return `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${bytes.toString('base64')}) format("woff2");font-weight:${weight};font-style:normal;font-display:swap;}`;
  };
  const css = readFileSync(new URL('./plate.css', import.meta.url), 'utf8');
  return [
    face('Geist Sans', 'geist-sans.woff2', 400),
    face('Geist Sans', 'geist-sans-600.woff2', 600),
    face('Geist Mono', 'geist-mono.woff2', 500),
    face('Instrument Serif', 'instrument-serif.woff2', 400),
    css,
  ].join('\n');
}

function glyph(): string {
  return `<svg class="glyph" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="13" width="10" height="1.2" rx="0.6" fill="oklch(0.80 0.14 62)"/>
    <rect x="7.1" y="4" width="1.8" height="9" rx="0.9" fill="oklch(0.80 0.14 62)"/>
    <circle cx="8" cy="4.2" r="2.1" fill="oklch(0.80 0.14 62)"/>
  </svg>`;
}

function inputsOf(strands: readonly Strand[]) {
  return strands.map((strand) => ({
    symbol: strand.symbol,
    distancePct: strand.distancePct,
    prevDistancePct: strand.prevDistancePct,
    weight: strand.weight,
    stage: strand.stage,
    gateDays: strand.gateDays,
    gateSeat: strand.gateSeat,
    costDistancePct: strand.costDistancePct,
  }));
}

function slots(layout: WaterlineLayout): string {
  return layout.strands
    .map((strand) => {
      const gate =
        strand.gateDays === null
          ? ''
          : `<span class="gate-days" style="left:${strand.x.toFixed(2)}px;top:${(strand.tipY - 30).toFixed(2)}px;color:${strand.gateSeat === true ? 'var(--gold)' : 'var(--lumen)'}">${strand.gateDays}d</span>`;
      return `${gate}<div class="slot" data-symbol="${escapeHtml(strand.symbol)}" data-slot="${strand.slot}" data-temp="${strand.temp}" style="left:${strand.ticker.x.toFixed(2)}px;top:${strand.ticker.y.toFixed(2)}px;width:${strand.ticker.w.toFixed(2)}px">
        <span class="ticker">${escapeHtml(strand.ticker.text)}</span>
        <span class="pct">${escapeHtml(strand.percent.text)}</span>
      </div>`;
    })
    .join('');
}

function seaBlock(layout: WaterlineLayout, summary: string, lightSymbol: string): string {
  const nearest = layout.strands.find((strand) => strand.symbol === lightSymbol) ?? layout.strands[0];
  const light = nearest ? (nearest.x / layout.box.width) * 100 : 50;
  return `<div class="sea" data-region="waterline" data-light="${light.toFixed(1)}" style="--light-x:${light.toFixed(1)}%;width:${layout.box.width}px;height:${layout.box.height}px">
    ${waterlineSvg(layout, summary)}
    <div data-region="labels">${slots(layout)}</div>
  </div>`;
}

function lampRow(lamps: readonly Lamp[], held: number, missing: number): string {
  const dots = lamps
    .map(
      (item) =>
        `<i class="lamp" data-lamp="${escapeHtml(item.id)}" data-state="${item.state}" title="${escapeHtml(item.label)} ${escapeHtml(item.detail)}"></i>`,
    )
    .join('');
  const copy =
    missing > 0 ? `${held} held · ${missing} no signal` : `${held} held · ${lamps.length}/${lamps.length}`;
  return `<div class="lamp-row" data-region="constitution">${dots}<span class="lamp-copy">${escapeHtml(copy)}</span></div>`;
}

function voiceBlock(model: HomeModel, clampClass: string): string {
  return model.voice
    .map(
      (line) =>
        `<p class="${clampClass}" data-region="voice" data-row="${escapeHtml(line.rowId)}"><span aria-hidden="true">${escapeHtml(line.glyph)} </span>${escapeHtml(line.text)} <span class="when">${escapeHtml(line.time)}</span></p>`,
    )
    .join('');
}

function hiddenTable(model: HomeModel): string {
  const rows = model.strands
    .map((strand) => {
      const distance = strand.distancePct === null ? 'no signal' : strand.distancePct.toFixed(2);
      return `<tr><td>${escapeHtml(strand.symbol)}</td><td>${distance}</td><td>${strand.stage ?? 'no signal'}</td><td>${strand.distance.source}</td><td>${escapeHtml(strand.rowId ?? 'no signal')}</td></tr>`;
    })
    .join('');
  return `<table class="sr"><caption>${escapeHtml(model.summary)}</caption><thead><tr><th>Symbol</th><th>Distance</th><th>Stage</th><th>Source</th><th>Row</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function phoneHome(model: HomeModel, layout: WaterlineLayout): string {
  const nearest = layout.strands[0]?.symbol ?? '';
  return `<div class="screen">
    <header class="top">
      <div class="island" data-region="island" style="--light-x:${(layout.strands[0] ? (layout.strands[0].x / layout.box.width) * 100 : 20).toFixed(1)}%">${glyph()}<span>${escapeHtml(model.island)}</span></div>
      <div class="identity"><span>${escapeHtml(model.identity)}</span><span>${escapeHtml(model.closedLabel)}</span></div>
      <p class="nav-figure" data-region="nav" data-nav="${escapeHtml(model.navLabel)}">${escapeHtml(model.navLabel)}</p>
      <p class="figures"><span class="ember" data-region="today">${escapeHtml(model.todayLabel)}</span><a class="ember" data-region="peak" href="#tide-hwm">${escapeHtml(model.peakLabel)}</a></p>
    </header>
    ${seaBlock(layout, model.summary, nearest)}
    <div class="below">
      ${lampRow(model.lamps, model.heldCount, model.missingLamps)}
      <div data-region="since"><span class="hatch">no signal</span> <span class="dim">${escapeHtml(model.sinceLabel)}</span></div>
      ${voiceBlock(model, 'voice-row')}
      <a class="letter" data-region="letter" href="#letter">Letter · ${escapeHtml(model.letterDate)} <span>›</span></a>
    </div>
    <nav class="tabbar" data-region="tabs">
      <button class="tab on" type="button">Home</button>
      <button class="tab" type="button">Tide</button>
      <button class="tab" type="button">Mind</button>
      <button class="tab" type="button">⌘</button>
    </nav>
  </div>
  ${hiddenTable(model)}`;
}

function multiples(model: HomeModel): string {
  return `<div class="multiples" data-region="lots">${model.strands
    .map((strand) => {
      const distance = strand.distancePct === null ? 'no signal' : `${strand.distancePct.toFixed(2)}%`;
      const stage = strand.stage === 'at_cost' ? 'at cost' : strand.stage === 'half_sold' ? 'half sold' : (strand.stage ?? 'no signal');
      const held = strand.daysHeld === null ? '' : `${strand.daysHeld}d`;
      return `<div class="mini" data-symbol="${escapeHtml(strand.symbol)}">
        <div><div class="ticker">${escapeHtml(strand.symbol)}</div><div class="meta">${escapeHtml(stage)}</div></div>
        ${sparkline(strand.closes, strand.linePrice, strand.symbol)}
        <div class="meta">${escapeHtml(distance)}${held ? ` · ${escapeHtml(held)}` : ''}</div>
      </div>`;
    })
    .join('')}</div>`;
}

function deskHome(model: HomeModel, layout: WaterlineLayout): string {
  const rules = model.lamps
    .map(
      (item) =>
        `<div class="rule"><i class="lamp" data-lamp="${escapeHtml(item.id)}" data-state="${item.state}"></i><span>${escapeHtml(item.label)} ${escapeHtml(item.detail)}</span></div>`,
    )
    .join('');
  return `<div class="desk-grid">
    <nav class="rail" data-region="rail">
      <button class="on" type="button" aria-label="Home">⌂</button>
      <button type="button" aria-label="Tide">≈</button>
      <button type="button" aria-label="Mind">✦</button>
      <button type="button" aria-label="Command">⌘</button>
    </nav>
    <main class="center">
      <div class="identity"><span>${escapeHtml(model.identity)}</span><span>${escapeHtml(model.closedLabel)}</span></div>
      <div class="nav-row">
        <p class="nav-figure" data-region="nav" data-nav="${escapeHtml(model.navLabel)}">${escapeHtml(model.navLabel)}</p>
        <div class="nav-meta">
          <div class="ember" data-region="today">${escapeHtml(model.todayLabel)}</div>
          <div class="ember" data-region="peak">${escapeHtml(model.peakLabel)}</div>
          <div class="dim">${escapeHtml(model.sinceStartLabel)}</div>
          <div class="dim">${escapeHtml(model.spyNote)}</div>
        </div>
      </div>
      ${seaBlock(layout, model.summary, layout.strands[0]?.symbol ?? '')}
      <div class="since-line" data-region="since"><span class="hatch">no signal</span> ${escapeHtml(model.sinceLabel)}</div>
      ${multiples(model)}
    </main>
    <aside>
      <section>
        <p class="kicker">Voice</p>
        ${voiceBlock(model, 'voice-row')}
      </section>
      <section data-region="letter">
        <p class="kicker">Letter · ${escapeHtml(model.letterDate)}</p>
        <p class="letter-body">${escapeHtml(model.letterExcerpt)}.</p>
      </section>
      <section data-region="constitution">
        <p class="kicker">Constitution ${model.heldCount}/${model.lamps.length} held</p>
        ${rules}
      </section>
    </aside>
  </div>
  ${hiddenTable(model)}`;
}

function lotSheet(fixture: DeskFixture): string {
  const lot = buildLot(fixture, 'MCO');
  if (!lot) return '<p>no signal</p>';
  const truth = lot.truthRows.map((row) => `<p>${escapeHtml(row)}</p>`).join('');
  return `<article class="sheet" data-region="lot" data-symbol="MCO">
    <div class="spine" aria-hidden="true"></div>
    <div>
      <p class="identity"><span>QUANTANAMO · lot</span><span>Mon Dec 14</span></p>
      <h1>MCO</h1>
      <p class="mark" data-region="mark">${escapeHtml(lot.markLabel)}</p>
      <p class="figures"><span class="ember">${escapeHtml(lot.pnlLabel)}</span></p>
      <div class="facts">
        <span data-region="line">line ${escapeHtml(lot.lineLabel)}</span>
        <span>close ${escapeHtml(lot.closeLabel)}</span>
        <span data-region="stage">stage ${escapeHtml(lot.stageLabel)}</span>
      </div>
      ${sparkline(lot.spark, lot.linePrice, 'mco-sheet')}
      <p class="facts" data-region="fills"><span>${escapeHtml(lot.fillLabel)}</span></p>
      <div class="truth-card lot-truth" data-region="truth">${truth}</div>
      <p class="why clamp" data-region="thesis"><b>Why</b>${escapeHtml(lot.thesis)}</p>
      <p class="why clamp"><b>What would make this wrong</b>${escapeHtml(lot.falsifier)}</p>
    </div>
  </article>`;
}

function truthHome(model: HomeModel, layout: WaterlineLayout): string {
  const strand = model.strands.find((item) => item.symbol === 'MCO');
  const rows = strand
    ? [strand.distance.source, strand.rowId ?? 'no signal', strand.distancePct === null ? 'no signal' : String(strand.distancePct), strand.distance.observed_at ?? 'no signal', 'writer no signal']
    : ['no signal'];
  return `<div class="truth">
    ${phoneHome(model, layout)}
    <div class="truth-card" data-region="truth">
      <h2>Truth · MCO distance</h2>
      ${rows.map((row) => `<p>${escapeHtml(row ?? 'no signal')}</p>`).join('')}
    </div>
  </div>`;
}

function tideBlock(frame: TideFrame, summary: string): string {
  const layout = layoutWaterline(inputsOf(frame.strands), TIDE_SEA);
  const card = frame.card.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  const excerpt = frame.excerpt === '' ? '' : `<p class="excerpt">${escapeHtml(frame.excerpt)}.</p>`;
  return `<div class="screen" data-tide="${frame.id}" data-historical="${frame.historical ? 'yes' : 'no'}">
    <header class="top">
      <div class="identity"><span>${escapeHtml(frame.title)}</span><span>${frame.historical ? 'not live' : 'live book'}</span></div>
      <p class="nav-figure" data-region="nav" data-nav="${escapeHtml(frame.navLabel)}">${escapeHtml(frame.navLabel)}</p>
    </header>
    <p class="caption">${escapeHtml(frame.caption)}</p>
    ${seaBlock(layout, summary, layout.strands[0]?.symbol ?? '')}
    <div class="tide-card" data-region="totals">${card}${excerpt}</div>
  </div>`;
}

function documentFor(body: string, viewport: PlateViewport, view: PlateView, motion: 'live' | 'still'): string {
  const renderer = view === 'svg' || view === 'reduced' ? 'svg' : 'svg';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=${viewport === 'phone' ? 393 : 1440}"/>
  <title>WATERLINE review plate</title>
  <style>${fontCss()}</style>
</head>
<body class="${viewport} ${motion === 'still' ? 'is-still' : 'is-live'} ${view === 'truth' ? 'truth' : ''}" data-orrery="v2" data-plate="ws6" data-view="${view}" data-renderer="${renderer}" data-motion="${motion}">
  ${body}
</body>
</html>`;
}

export function renderPlate(
  fixture: DeskFixture,
  view: PlateView,
  viewport: PlateViewport,
  motion: 'live' | 'still' = 'still',
): string {
  const home = buildHome(fixture);
  const reduced = view === 'reduced' || view === 'svg' || motion === 'still';
  const motionClass = reduced && view !== 'home' ? 'still' : motion;
  if (view === 'lot') return documentFor(lotSheet(fixture), 'phone', view, 'still');
  if (view === 'tide-start' || view === 'tide-hwm' || view === 'tide-today') {
    const id = view === 'tide-start' ? 'start' : view === 'tide-hwm' ? 'hwm' : 'today';
    const frame = buildTide(fixture, id);
    if (!frame) return documentFor('<p>no signal</p>', 'phone', view, 'still');
    return documentFor(tideBlock(frame, home.summary), 'phone', view, motionClass);
  }
  const box = viewport === 'desk' && view === 'home' ? DESK_SEA : PHONE_SEA;
  const layout = layoutWaterline(inputsOf(home.strands), box);
  if (view === 'truth') return documentFor(truthHome(home, layout), 'phone', view, 'still');
  if (viewport === 'desk' && view === 'home') return documentFor(deskHome(home, layout), 'desk', view, motion);
  return documentFor(phoneHome(home, layout), 'phone', view, view === 'reduced' || view === 'svg' ? 'still' : motion);
}

export function placedSymbols(layout: WaterlineLayout): string[] {
  return layout.strands.map((strand: PlacedStrand) => strand.symbol);
}
