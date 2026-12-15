import type { ReactNode } from 'react';

import { TerminalShell } from '../../terminal/load';

export default async function TerminalLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <TerminalShell />
      {children}
    </>
  );
}
