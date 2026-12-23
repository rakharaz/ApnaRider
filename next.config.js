/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: { unoptimized: true },
  // ioredis must be loaded by Node.js directly, not bundled by webpack
  experimental: { serverComponentsExternalPackages: ['ioredis'] }
};
module.exports = nextConfig;
