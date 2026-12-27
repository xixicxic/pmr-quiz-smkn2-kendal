/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    // Konfigurasi untuk Next.js 14 agar pdf-parse & canvas tidak di-bundle
    serverComponentsExternalPackages: [
      "pdf-parse",
      "@napi-rs/canvas",
      "mammoth",
      "xlsx",
    ],
  },
};

export default nextConfig;