import type { ReactNode } from 'react';

import { TokenTuner } from '../design/v2/tuner';
import { v2FontVariables } from '../design/v2/fonts';
import '../../components/v2/shell/shell.css';
import '../design/v2/tokens.css';

/**
 * Shell for every route under the (v2) group.
 * `/` stays on the v1 desk. `/?ui=v2` (query only, no cookie) is rewritten to `/v2` by proxy.ts.
 * A root `app/(v2)/page.tsx` would collide with `app/(desk)/page.tsx`.
 */
export default function V2Layout({ children }: { children: ReactNode }) {
  return (
    <div className={`v2-root ${v2FontVariables}`} data-orrery="v2">
      <a className="v2-skip" href="#waterline">
        Skip to the book
      </a>
      {children}
      <TokenTuner />
    </div>
  );
}
