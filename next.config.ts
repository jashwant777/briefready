import type { NextConfig } from "next";

// Next.js puts small inline scripts in the page, so those are allowed. Nothing may load from, or be sent to, another site.
const dev = process.env.NODE_ENV === "development";
const policy = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  `connect-src 'self'${dev ? " ws:" : ""}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
const headers = [
  { key: "Content-Security-Policy", value: policy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];
const config: NextConfig = {
  turbopack: { root: __dirname },
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers }],
};
export default config;
