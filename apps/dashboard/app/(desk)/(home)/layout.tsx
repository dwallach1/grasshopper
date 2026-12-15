import type { ReactNode } from 'react';

import { OrreryGate } from '../../orrery/ui/gate';

export default async function HomeLayout({ children }: { children: ReactNode }) {
  return <OrreryGate>{children}</OrreryGate>;
}
