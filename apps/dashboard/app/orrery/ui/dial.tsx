'use client';

import { DEPLOYMENT_RULE, DEPLOYMENT_RULE_LABEL } from '../../design/tokens';
import { gaugeArc, gaugeTick, pctPoints, usd } from './format';
import type { DialModel, Proof } from './model';
import { Num } from './num';

export function DeploymentDial({ dial }: { dial: DialModel }) {
  const deployedProof: Proof = {
    label: 'Deployed',
    valueText: dial.deployed === null ? 'NO SIGNAL' : pctPoints(dial.deployed, 1),
    table: 'book_daily_state',
    row: dial.deployedRow,
    asOf: dial.deployedAsOf,
    missing: dial.deployed === null ? (dial.missingBook ?? 'not_stored') : null,
  };
  const riskProof: Proof = {
    label: 'Open risk',
    valueText: dial.riskRatioPct === null ? 'NO SIGNAL' : pctPoints(dial.riskRatioPct, 1),
    table: 'book_daily_state',
    row: dial.deployedRow,
    asOf: dial.deployedAsOf,
    missing: dial.riskRatioPct === null ? 'not_stored' : null,
  };
  const valueArc = dial.deployed === null ? '' : gaugeArc(0, dial.deployed);
  return (
    <section className="glass dial" aria-label="Deployment">
      <div className="dial-head">
        <div className="dial-figure">
          <p className="pane-title">Reactor</p>
          <p><Num proof={deployedProof} /></p>
          <p className="meta">{DEPLOYMENT_RULE_LABEL}</p>
          <p className="meta">Open risk <Num proof={riskProof} /></p>
          {dial.openRisk !== null ? <p className="meta">{usd(dial.openRisk)} to the lines</p> : null}
        </div>
        <svg viewBox="0 0 160 128" role="img" aria-label="Deployment dial">
          <path className="arc arc-track" d={gaugeArc(0, 100)} />
          <path className="arc arc-band" d={gaugeArc(DEPLOYMENT_RULE.targetLow, DEPLOYMENT_RULE.targetHigh)} />
          <path className="tick" d={gaugeTick(DEPLOYMENT_RULE.cap)} />
          {valueArc ? <path className="arc arc-value" d={valueArc} /> : null}
        </svg>
      </div>
      <SocketRow dial={dial} />
    </section>
  );
}

function SocketRow({ dial }: { dial: DialModel }) {
  if (dial.missingRisk) {
    return (
      <div className="sockets" aria-label="Lot sockets">
        {dial.sockets.map((socket, index) => (
          <span key={`hatch-${String(index)}`} className="socket is-hatch" title="risk not stored" />
        ))}
      </div>
    );
  }
  return (
    <>
      <div className="sockets" aria-label="Lot sockets">
        {dial.sockets.map((socket, index) => socket ? (
          <a key={socket.lotId} className="socket is-filled" href={`/lot/${socket.lotId}`}>{socket.symbol}</a>
        ) : (
          <span key={`empty-${String(index)}`} className="socket" aria-label="Empty socket" />
        ))}
      </div>
      <div className="seats" aria-label="Earnings seats">
        {dial.seats.map((seat, index) => seat ? (
          <a key={seat.lotId} className="seat is-filled" href={`/lot/${seat.lotId}`}>{seat.symbol}</a>
        ) : (
          <span key={`seat-${String(index)}`} className="seat" aria-label="Empty earnings seat" />
        ))}
      </div>
      {dial.overflow.length ? (
        <p className="meta">{String(dial.overflow.length)} stored beyond the sockets</p>
      ) : null}
    </>
  );
}
