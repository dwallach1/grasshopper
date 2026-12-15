import type { WaterlineLayout } from '../../../lib/waterline/layout';

import styles from './waterline.module.css';

export type LabelsProps = {
  readonly model: WaterlineLayout;
  readonly focus: number | null;
  readonly onSelect?: (symbol: string) => void;
};

/** Symbol + % to line on the fixed grid under the water. Rects come from layout(), so they cannot overlap. */
export function Labels({ model, focus, onSelect }: LabelsProps) {
  return (
    <ol className={styles.labels} aria-hidden="true" style={{ top: model.labelTop }}>
      {model.slots.map((slot) => (
        <li
          key={slot.symbol}
          className={styles.label}
          data-symbol={slot.symbol}
          data-slot={slot.index}
          data-temp={slot.temperature}
          data-focus={focus === slot.index ? 'true' : undefined}
          style={{
            left: slot.label.x,
            top: slot.label.y - model.labelTop,
            width: slot.label.width,
            height: slot.label.height,
          }}
          onClick={onSelect === undefined ? undefined : () => onSelect(slot.symbol)}
        >
          <span className={styles.symbol}>{slot.symbol}</span>
          <span className={slot.temperature === 'none' ? styles.nosignal : styles.distance}>{slot.distanceText}</span>
          {slot.gateDays === null ? null : (
            <span className={styles.gate} data-seat={slot.earningsSeat ? 'true' : undefined}>
              {'\u25C6' + slot.gateDays + 'd'}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
