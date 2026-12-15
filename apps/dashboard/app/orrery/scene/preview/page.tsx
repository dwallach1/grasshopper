import { notFound } from 'next/navigation';

import { PreviewClient } from './preview-client';

export const dynamic = 'force-dynamic';

/** Dev-only stage for the scene. Production requests 404. The figures are fixtures. */
export default function OrreryScenePreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <PreviewClient />;
}
