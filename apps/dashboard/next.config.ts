import type { NextConfig } from 'next';

import { isPublicDesk } from './lib/desk-mode';
import { DESK_PATH_REDIRECTS } from './lib/desk-nav';
import { loadRootEnvLocal } from './load-root-env';

loadRootEnvLocal();

const publicExport = isPublicDesk() && process.env.DESK_PUBLIC_EXPORT === '1';

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  transpilePackages: [
    'three',
    '@react-three/fiber',
    '@react-three/drei',
    '@react-three/postprocessing',
    'liveline',
    '@quantanamo/contracts',
  ],
};

if (publicExport) {
  nextConfig.output = 'export';
  nextConfig.images = { unoptimized: true };
  nextConfig.trailingSlash = false;
} else {
  nextConfig.redirects = async () =>
    DESK_PATH_REDIRECTS.map((row) => ({
      source: row.source,
      destination: row.destination,
      permanent: false,
    }));
  nextConfig.headers = async () => [
    {
      source: '/sw.js',
      headers: [
        { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        { key: 'Cache-Control', value: 'no-cache' },
        { key: 'Service-Worker-Allowed', value: '/' },
      ],
    },
    {
      source: '/manifest.webmanifest',
      headers: [{ key: 'Content-Type', value: 'application/manifest+json' }],
    },
  ];
}

export default nextConfig;
