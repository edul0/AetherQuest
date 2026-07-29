/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // O TIRO DE MISERICÓRDIA NO ERRO DO CANVAS:
  webpack: (config) => {
    config.resolve.alias.canvas = false;
    return config;
  },
};

export default nextConfig;
