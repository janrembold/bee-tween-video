import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Workspace packages are TypeScript sources.
  transpilePackages: ['@bee/core', '@bee/layout', '@bee/compositions', '@bee/server'],
  // Native/binary packages stay outside the server bundle.
  serverExternalPackages: ['music-metadata', '@remotion/renderer', '@remotion/bundler'],
  poweredByHeader: false,
  devIndicators: false,
};

export default nextConfig;
