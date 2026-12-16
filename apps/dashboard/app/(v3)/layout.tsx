import type { ReactNode } from 'react';

import { v2FontVariables } from '../design/v2/fonts';
import '../design/v2/tokens.css';
import '../../components/v3/v3.css';

export const metadata = {
  title: 'Orrery',
  description: 'The live book, derived in your browser from the raw ledger. Read-only.',
};

/**
 * One client app for /, /tide, /mind, /lot/*, /letter/*. Every route renders
 * the same shell; the raw rows load once and each view is derived in memory.
 * The WATERLINE tokens (app/design/v2) are the visual base.
 */
export default function V3Layout({ children }: { children: ReactNode }) {
  return <div className={'v2-root v3-root ' + v2FontVariables}>{children}</div>;
}
