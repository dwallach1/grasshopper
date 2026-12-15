'use client';

import { useState } from 'react';

import { formatSessionDay, formatSessionWeekday } from '../../../lib/desk-v2/clock';
import { constitutionSummary } from '../../../lib/desk-v2/constitution';
import type { HomeModel, Traced } from '../../../lib/desk-v2/types';

import { Constitution } from '../constitution/Constitution';
import { DayOne } from '../since/DayOne';
import { SinceLine } from '../since/SinceLine';
import { VoiceLines } from '../since/VoiceLines';
import { NoSignal } from './NoSignal';
import { TRUST_CSS } from './styles';
import { TruthCard } from './TruthCard';
import { TruthTarget } from './TruthTarget';

type Proof = {
  traced: Traced<number | string>;
  display: string | null;
};

/**
 * Trust column: figures, since-you-looked, Day One, constitution, voice.
 * WS1 composes this into the home. WS2 draws the waterline. WS4 types the voice.
 */
export function TrustGlance({
  model,
  now,
  layout,
  openNav,
}: {
  model: HomeModel;
  now: string;
  layout: 'phone' | 'desktop';
  openNav: boolean;
}) {
  const [proof, setProof] = useState<Proof | null>(
    openNav ? { traced: model.nav, display: model.figures.nav } : null,
  );
  const summary = constitutionSummary(model.constitution);
  const lightX = lightOf(model.waterline.length);
  const letterDay = model.letter.row_id;
  const letterWhen = letterDay
    ? `${formatSessionWeekday(letterDay) ?? ''} ${formatSessionDay(letterDay) ?? letterDay}`.trim()
    : null;

  function prove(traced: Traced<number | string>, display: string | null) {
    setProof({ traced, display });
  }

  const card = proof === null ? null : (
    <TruthCard traced={proof.traced} display={proof.display} now={now} lightX={lightX} />
  );

  const identity = (
    <p className="wl-kicker">
      <b>Quantanamo{model.last4 ? ` · ${model.last4}` : ''}</b>
      <span>{model.market.asOfLabel}</span>
    </p>
  );

  const figures = (
    <>
      <TruthTarget
        traced={model.nav}
        hot={proof?.traced.field === 'current_nav'}
        label="NAV"
        display={model.figures.nav}
        className="wl-nav-btn"
        onProve={prove}
      >
        <span className="wl-nav" data-figure="nav">
          {model.figures.nav ?? <NoSignal reason={model.nav.missing_reason} />}
        </span>
      </TruthTarget>
      <div className="wl-sub">
        <TruthTarget traced={model.dayPnl} hot={proof?.traced.field === 'day_pnl'} label="today" display={model.figures.day} className={tone(model.dayPnl.value)} onProve={prove}>
          {model.figures.day ?? <NoSignal reason={model.dayPnl.missing_reason} />} today
        </TruthTarget>
        <TruthTarget traced={model.fromPeakPct} hot={proof?.traced.field === 'drawdown_pct'} label="from peak" display={model.figures.fromPeak} className={tone(model.fromPeakPct.value)} onProve={prove}>
          {model.figures.fromPeak ?? <NoSignal reason={model.fromPeakPct.missing_reason} />} from peak
        </TruthTarget>
      </div>
    </>
  );

  const body = (
    <>
      {identity}
      {figures}
      {layout === 'phone' ? card : null}
      <SinceLine line={model.since.line} />
      <DayOne day={model.dayOne} proved={proof?.traced ?? null} onProve={prove} />
      {layout === 'phone' ? (
        <Constitution lamps={model.constitution} summary={summary} layout="phone" proved={proof?.traced ?? null} onProve={prove} />
      ) : null}
      {layout === 'phone' ? <VoiceLines rows={model.voice} proved={proof?.traced ?? null} onProve={prove} /> : null}
      <p className="wl-letter">
        <TruthTarget traced={model.letter} hot={proof?.traced.field === 'body'} label="letter" display={letterLead(model.letter.value)} onProve={prove}>
          {model.letter.value === null || letterWhen === null ? <NoSignal reason={model.letter.missing_reason} /> : `Letter · ${letterWhen}`}
        </TruthTarget>
        <span aria-hidden="true">›</span>
      </p>
      {layout === 'desktop' ? card : null}
      <p className="wl-micro wl-hold">Hold a figure</p>
    </>
  );

  if (layout === 'desktop') {
    return (
      <div className="wl wl-desktop" data-layout="desktop">
        <style>{TRUST_CSS}</style>
        {/* TODO(WS1): replace this rail with app/(v2) shell. */}
        <nav className="wl-rail" aria-label="Desk">
          <span data-active="true">Home</span>
          <span>Tide</span>
          <span>Mind</span>
          <span>Cmd</span>
        </nav>
        <main>{body}</main>
        <aside className="wl-side">
          <VoiceLines rows={model.voice} proved={proof?.traced ?? null} onProve={prove} />
          <Constitution lamps={model.constitution} summary={summary} layout="desktop" proved={proof?.traced ?? null} onProve={prove} />
        </aside>
      </div>
    );
  }

  return (
    <div className="wl wl-phone" data-layout="phone">
      <style>{TRUST_CSS}</style>
      {body}
    </div>
  );
}

function tone(value: number | null): string {
  if (value === null || value === 0) return 'wl-flat';
  return value < 0 ? 'wl-loss' : 'wl-gain';
}

function lightOf(count: number): string {
  if (count <= 0) return '50%';
  return `${((0.5 / count) * 100).toFixed(1)}%`;
}

function letterLead(body: string | null): string | null {
  if (body === null) return null;
  const sentence = body.split('. ')[0] ?? body;
  return sentence.length > 180 ? `${sentence.slice(0, 179)}…` : sentence;
}
