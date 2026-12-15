import { GalleryView } from './gallery-view';

/**
 * Dev specimen for the shader and post workstream.
 * Production and the public desk export render an empty note instead of the WebGL gallery.
 */
export default function OrreryShaderGalleryPage() {
  if (process.env.NODE_ENV === 'production') {
    return (
      <main>
        <p>ORRERY shader gallery is dev-only.</p>
      </main>
    );
  }
  return <GalleryView />;
}
