import type { ReactNode } from 'react';
import { headers } from 'next/headers';

import { isLoopbackIpHost } from '../../../lib/auth-search';
import { loadDeskAuthMethods } from '../../../lib/auth-env';
import { isPublicDesk } from '../../../lib/desk-mode';
import { loadDesk } from '../../../lib/ledger';
import { readOperatorSession } from '../../../lib/operator-session';
import { SignInScreen } from '../../auth/sign-in';
import { OrreryShell } from './shell';
import './orrery.css';

export async function OrreryGate({ children }: { children: ReactNode }) {
  void children;
  if (isPublicDesk()) {
    return <OrreryShell initial={null} publicView email={null} />;
  }
  const host = (await headers()).get('host') ?? '';
  const session = await readOperatorSession();
  if (session === 'unauthenticated' || session === 'forbidden') {
    const methods = await loadDeskAuthMethods();
    return (
      <SignInScreen
        denied={session === 'forbidden'}
        methods={methods}
        loopbackHint={isLoopbackIpHost(host)}
      />
    );
  }
  const loaded = await loadDesk(session.accessToken)
    .then((desk) => ({ ok: true as const, desk }))
    .catch((error) => ({
      ok: false as const,
      message: error instanceof Error ? error.message : 'unknown error',
    }));
  if (!loaded.ok) {
    return (
      <main className="orrery skeleton">
        <div>
          <p className="pane-title">Ledger</p>
          <h1 className="letter-body">Canonical data unavailable</h1>
          <p className="meta">{session.email}</p>
          <p className="meta">{loaded.message}</p>
        </div>
      </main>
    );
  }
  return <OrreryShell initial={loaded.desk} publicView={false} email={session.email} />;
}
