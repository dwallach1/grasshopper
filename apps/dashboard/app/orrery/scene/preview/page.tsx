import { notFound } from 'next/navigation';

import { PreviewClient } from './preview-client';

// static so the public export builds; production still renders the 404 below
export const dynamic = 'force-static';

/** Dev-only stage for the scene. Production requests 404. The figures are fixtures. */
export default function OrreryScenePreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <PreviewClient />;
}
