'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

import { gateReportParts } from '../../lib/gate-report';
import { NOT_IN_LEDGER } from '../../lib/book-performance';
import { lessonDisposition, lessonDispositionLabel } from '../../lib/desk-curve';
import type { DeskPayload, LessonRow } from '../../lib/ledger-types';
import { signedAmount } from '../../lib/money-units';
import { plainThesisName, plainWords } from '../../lib/steward-books';
import { strategyTestCounts, testStatusText } from '../../lib/strategy-tests-public';
import { passedBetCopy } from '../../lib/steward-scorecard';
import { pnlClass } from './format';
import { isWebGL2Available } from '../../lib/steward-foil';

const MindCanvas = dynamic(
  () => import('./mind-canvas').then((mod) => mod.MindCanvas),
  { ssr: false },
);

const DISPOSITION_ORDER = ['open', 'kept', 'playbook', 'retired'] as const;

export function ResearchPanel({ desk }: { desk: DeskPayload }) {
  const lessons = [...(desk.lessons ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
  const tests = desk.tests ?? [];
  const tally = tests.length ? strategyTestCounts(tests) : null;
  const gates = desk.scorecard?.gates ?? [];
  const stewards = desk.scorecard?.stewards ?? [];
  return (
    <div className="research-stage">
      <h1 className="visually-hidden">Research</h1>
      <p className="paper-title">Mind</p>
      <MindSky desk={desk} />
      <p className="team-lede">Queue, lessons, tests, and passes. Only rows the ledger already loaded.</p>

      <section className="research-card" aria-label="Research queue">
        <header><b>Queue</b><span>{desk.queue?.length ? `${desk.queue.length} open` : NOT_IN_LEDGER}</span></header>
        {desk.queue?.length ? (
          <ul className="research-list">
            {desk.queue.map((row) => (
              <li key={row.id}>
                <b>{row.priority}</b>
                <span>{row.topic}</span>
                <i>{row.status}</i>
                <p>{row.reason}</p>
              </li>
            ))}
          </ul>
        ) : <p className="curve-empty">{NOT_IN_LEDGER}</p>}
      </section>

      <section className="research-card" aria-label="Lessons">
        <header><b>Lessons</b><span>{lessons.length ? `${lessons.length}` : NOT_IN_LEDGER}</span></header>
        {DISPOSITION_ORDER.map((state) => {
          const rows = lessons.filter((row) => lessonDisposition(row) === state);
          if (!rows.length) return null;
          return (
            <div key={state}>
              <p className="books-section-label">{lessonDispositionLabel(state)}</p>
              <ul className="research-list">
                {rows.slice(0, 12).map((row) => (
                  <LessonItem key={row.id} row={row} name={thesisName(desk, row.thesis_id)} />
                ))}
              </ul>
            </div>
          );
        })}
        {!lessons.length ? <p className="curve-empty">{NOT_IN_LEDGER}</p> : null}
      </section>

      <section className="research-card" aria-label="Tests">
        <header>
          <b>Tests</b>
          <span>
            {tally
              ? `${tally.tests_survived} survived / ${tally.tests_killed} killed / ${tally.tests_retired} retired / ${tally.tests_queued} queued`
              : NOT_IN_LEDGER}
          </span>
        </header>
        {tests.length ? (
          <ul className="research-list">
            {tests.slice(0, 24).map((row) => (
              <li key={row.id}>
                <b>{plainWords(row.variant_label)}</b>
                <i className={row.status === 'survived' ? 'up' : row.status === 'killed' || row.status === 'failed' ? 'down' : ''}>
                  {testStatusText(row.status)}
                </i>
                <p>{testThesis(desk, row.cycle_id)}</p>
              </li>
            ))}
          </ul>
        ) : <p className="curve-empty">{NOT_IN_LEDGER}</p>}
      </section>

      <section className="research-card" aria-label="Pass scorecard">
        <header><b>Passes</b><span>up or down versus the pass price</span></header>
        {stewards.map((row) => {
          const copy = passedBetCopy(
            row.skips_logged > 0 || row.decisions_unscoreable > 0
              ? {
                logged: row.skips_logged,
                resolved: row.skips_resolved,
                scored: row.skips_scored,
                would_have_won: row.skips_would_have_won,
                pnl: row.skip_counterfactual_pnl,
                unscoreable: row.decisions_unscoreable,
              }
              : null,
            row.steward,
          );
          if (!copy?.lead) return null;
          return (
            <p key={row.steward} className="research-pass">
              <b>{row.steward}</b> {copy.lead}
              {copy.won ? ` · ${copy.won}` : ''}
              {copy.pnl !== null ? <span className={pnlClass(copy.pnl)}> {signedAmount(copy.pnl, row.unit)}</span> : null}
              {copy.unitNote ? ` ${copy.unitNote}` : ''}
            </p>
          );
        })}
        {gates.length ? (
          <ul className="research-list">
            {gates.slice(0, 16).map((row) => {
              const parts = gateReportParts(row);
              return (
                <li key={`${row.steward}-${row.gate}`}>
                  <p>
                    {parts.before}
                    {parts.pctText ? <span className={pnlClass(parts.pct)}>{parts.pctText}</span> : null}
                    {parts.after}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : <p className="curve-empty">{NOT_IN_LEDGER}</p>}
      </section>
    </div>
  );
}

function testThesis(desk: DeskPayload, cycleId: number): string {
  const cycle = (desk.cycles ?? []).find((row) => row.id === cycleId);
  const thesisId = cycle?.thesis_id;
  if (!thesisId) return NOT_IN_LEDGER;
  return thesisName(desk, thesisId);
}

function MindSky({ desk }: { desk: DeskPayload }) {
  const [webgl, setWebgl] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    setWebgl(isWebGL2Available());
    return () => media.removeEventListener('change', sync);
  }, []);
  if (!webgl || reduceMotion) return <MindFlat desk={desk} />;
  return <MindCanvas desk={desk} />;
}

function MindFlat({ desk }: { desk: DeskPayload }) {
  const signals = desk.paper_signals ?? [];
  const tests = (desk.tests ?? []).slice(0, 48);
  return (
    <div className="mind-sky" aria-label="What is being watched">
      {signals.length ? signals.slice(0, 40).map((row, index) => (
        <i
          key={`${row.session_date}-${row.rule_id}-${row.symbol}-${row.action}`}
          className={row.action === 'buy' ? 'is-up' : row.action === 'sell' ? 'is-down' : ''}
          style={{ left: `${8 + (index % 10) * 9}%`, top: `${12 + Math.floor(index / 10) * 22}%` }}
          title={`${row.rule_id} ${row.action} ${row.symbol} ${row.paper_price ?? 'no price'}`}
        />
      )) : <p>Paper signals not in ledger.</p>}
      <span>{tests.length ? `${tests.filter((row) => row.status === 'survived').length} survived` : 'Tests not in ledger'}</span>
    </div>
  );
}

function thesisName(desk: DeskPayload, thesisId: string): string {
  const row = (desk.theses ?? []).find((thesis) => thesis.id === thesisId);
  return plainThesisName(row?.name ?? '', thesisId);
}

function LessonItem({ row, name }: { row: LessonRow; name: string }) {
  return (
    <li>
      <b>{name}</b>
      <i>{plainWords(row.lesson_type)}</i>
      <p>{row.summary}</p>
    </li>
  );
}
