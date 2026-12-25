import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Workspace packages are TypeScript sources.
  transpilePackages: ['@bee/core', '@bee/compositions', '@bee/server'],
  // Native/binary packages stay outside the server bundle.
  serverExternalPackages: ['music-metadata'],
  poweredByHeader: false,
  devIndicators: false,
};

export default nextConfig;
