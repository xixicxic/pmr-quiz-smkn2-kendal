/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    serverComponentsExternalPackages: [
      "mammoth",
      "pdf-parse",
      "xlsx",
      "@napi-rs/canvas",
    ],
  },
};

export default nextConfig;