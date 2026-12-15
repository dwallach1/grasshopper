import type { RuleLamp, Traced } from '../../../lib/desk-v2/types';

import { TruthTarget } from '../truth/TruthTarget';

export function Constitution({
  lamps,
  summary,
  layout,
  onProve,
  proved,
}: {
  lamps: readonly RuleLamp[];
  summary: string;
  layout: 'phone' | 'desktop';
  proved: Traced<number | string> | null;
  onProve: (traced: Traced<number | string>, display: string | null) => void;
}) {
  if (layout === 'desktop') {
    return (
      <section aria-label="Constitution">
        <h2>
          <span>Constitution</span>
          <span>{summary}</span>
        </h2>
        <div className="wl-desk-lamps">
          {lamps.map((lamp) => (
            <TruthTarget
              key={lamp.id}
              traced={lamp.traced}
              hot={same(proved, lamp.traced)}
              label={lamp.label}
              display={lamp.detail}
              lamp={lamp.state}
              className="wl-desk-lamp"
              onProve={onProve}
            >
              <span data-lamp={lamp.id} className="wl-dot" />
              <span>{lamp.label}</span>
              <span>{lamp.detail}</span>
            </TruthTarget>
          ))}
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="wl-shore" aria-label="Constitution">
        {lamps.map((lamp) => (
          <TruthTarget
            key={lamp.id}
            traced={lamp.traced}
            hot={same(proved, lamp.traced)}
            label={lamp.label}
            display={lamp.state === 'no_signal' ? null : lamp.detail}
            lamp={lamp.state}
            className="wl-lamp"
            onProve={onProve}
          >
            <span data-lamp={lamp.id} className="wl-dot" />
          </TruthTarget>
        ))}
        <span className="wl-micro wl-summary">{summary}</span>
      </section>
      <p className="wl-micro wl-dark">{darkLamps(lamps)}</p>
    </>
  );
}

function darkLamps(lamps: readonly RuleLamp[]): string {
  const dark = lamps.filter((lamp) => lamp.state !== 'held');
  if (dark.length === 0) return '';
  const broken = dark.filter((lamp) => lamp.state === 'broken').map((lamp) => lamp.label);
  const silent = dark.filter((lamp) => lamp.state === 'no_signal').map((lamp) => lamp.label);
  const parts: string[] = [];
  if (broken.length > 0) parts.push(`${broken.join(', ')} broken`);
  if (silent.length > 0) parts.push(`${silent.join(', ')} · no signal`);
  return parts.join('   ');
}

function same(proved: Traced<number | string> | null, traced: Traced<number>): boolean {
  if (proved === null) return false;
  return proved.source === traced.source && proved.field === traced.field && proved.row_id === traced.row_id;
}
