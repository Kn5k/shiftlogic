/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['10.76.107.36', 'localhost'],
  async rewrites() {
    const apiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5000').replace(/\/$/, '')
    return [{ source: '/shiftlogic-api/:path*', destination: `${apiUrl}/:path*` }]
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
