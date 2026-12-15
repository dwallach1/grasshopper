'use client';

import { armIosHapticSwitch } from './haptics';

export function IosHapticSwitch({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: (checked: boolean) => void;
}) {
  return (
    <label>
      <input
        ref={armIosHapticSwitch}
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onToggle(event.currentTarget.checked);
        }}
        style={{ width: 44, height: 28, accentColor: '#5CE1E6' }}
      />
      <span>{label}</span>
    </label>
  );
}
