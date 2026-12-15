import type { RatchetStage } from '../../../lib/desk-v2/types';
import type { WaterlineLayout } from '../../../lib/waterline/layout';

import styles from './waterline.module.css';

const STAGE = { none: 'none', cost: 'line at cost', trail: 'trailing', half_sold: 'half sold' } satisfies Record<RatchetStage, string>;

/** Every encoded value as a visually hidden table. Missing values say "no signal". */
export function A11yTable({ model }: { readonly model: WaterlineLayout }) {
  return (
    <table className={styles.hidden}>
      <caption>{model.summary}</caption>
      <thead>
        <tr>
          <th scope="col">Lot</th>
          <th scope="col">% above line</th>
          <th scope="col">Yesterday</th>
          <th scope="col">Weight</th>
          <th scope="col">Stage</th>
          <th scope="col">Earnings</th>
          <th scope="col">Locked profit</th>
        </tr>
      </thead>
      <tbody>
        {model.slots.map((slot) => (
          <tr key={slot.symbol}>
            <th scope="row">{slot.symbol}</th>
            <td>{slot.distanceText}</td>
            <td>{slot.strand.prevDistancePct === null ? 'no signal' : slot.strand.prevDistancePct.toFixed(2)}</td>
            <td>{slot.strand.weight === null ? 'no signal' : (slot.strand.weight * 100).toFixed(2) + '%'}</td>
            <td>{slot.stage === null ? 'no signal' : STAGE[slot.stage]}</td>
            <td>{slot.gateDays === null ? 'none ahead' : slot.gateDays + ' days' + (slot.earningsSeat ? ', holds a seat' : '')}</td>
            <td>{slot.lockedProfit ? 'yes' : 'no'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
