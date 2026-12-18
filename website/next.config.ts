import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname),
  async redirects() {
    return [
      { source: '/properties/residential', destination: '/buy/residential', permanent: true },
      { source: '/properties/commercial', destination: '/buy/commercial-spaces', permanent: true },
      { source: '/properties/shops-showrooms', destination: '/buy/shops-showrooms', permanent: true },
      { source: '/properties/plots-land', destination: '/buy/residential-plots', permanent: true },
      { source: '/properties/industrial', destination: '/buy/industrial', permanent: true },
      { source: '/properties/agricultural-land', destination: '/buy/agricultural-land', permanent: true },
      { source: '/properties/featured', destination: '/buy?featured=1', permanent: true },
      { source: '/rent/industrial-warehouse', destination: '/rent/industrial-warehouses', permanent: true },
    ];
  },
  async rewrites() {
    const backend = (
      process.env.BACKEND_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      'http://127.0.0.1:8000'
    ).replace(/\/$/, '');
    return [
      { source: '/v1/:path*', destination: `${backend}/v1/:path*` },
      { source: '/uploads/:path*', destination: `${backend}/uploads/:path*` },
    ];
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'http',
        hostname: '127.0.0.1',
        port: '8000',
        pathname: '/uploads/**',
      },
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '8000',
        pathname: '/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'api.propira.com',
        pathname: '/uploads/**',
      },
    ],
  },
};

export default nextConfig;
