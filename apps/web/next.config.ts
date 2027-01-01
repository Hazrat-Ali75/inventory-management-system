import type { NextConfig } from 'next';

function normalizeProxyTarget(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

const apiProxyTarget = normalizeProxyTarget(process.env.API_PROXY_TARGET);
const useStandaloneOutput = process.env.NEXT_OUTPUT_STANDALONE === 'true';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(useStandaloneOutput ? { output: 'standalone' } : {}),
  async rewrites() {
    if (!apiProxyTarget) {
      return [];
    }

    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiProxyTarget}/api/v1/:path*`,
      },
      {
        source: '/uploads/:path*',
        destination: `${apiProxyTarget}/uploads/:path*`,
      },
      {
        source: '/health',
        destination: `${apiProxyTarget}/health`,
      },
    ];
  },
};

export default nextConfig;
