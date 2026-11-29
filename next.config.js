/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { allowedOrigins: ["localhost:3000"] },
    serverComponentsExternalPackages: ["pdfmake", "twilio", "pg", "bcryptjs", "jsonwebtoken"],
  },
};
module.exports = nextConfig;
