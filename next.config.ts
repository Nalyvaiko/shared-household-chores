import type { NextConfig } from "next";

export const CONTENT_SECURITY_POLICY = [
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/**
 * Baseline security headers on every response (pages, Server Action
 * responses, static assets). Same values on Vercel and in the Docker image.
 */
export const SECURITY_HEADERS = [
  // Browsers must use the declared Content-Type, never guess one.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // No other site may frame the app (clickjacking: a hidden frame over a
  // "Remove member" or "Complete" button). The app never frames itself.
  { key: "X-Frame-Options", value: "DENY" },
  // Other sites get the origin at most, never a full URL (which can carry an
  // invite token: /invite/<token>).
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app uses none of these.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  // Only directives that don't govern scripts or styles, so Next.js's inline
  // scripts are unaffected (a script policy would need nonces): no framing
  // (the modern X-Frame-Options), no plugins, no <base> hijack of relative
  // URLs, and forms - Server Actions - only ever post to this origin.
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
  // `next dev` otherwise appends a generated block to AGENTS.md on every run;
  // we keep that file hand-curated. See _docs/testing.md / AGENTS.md for the
  // reminder that Next 16 diverges from older docs.
  agentRules: false,
  // No `X-Powered-By: Next.js` header: it only tells scanners which
  // framework (and so which known issues) to try.
  poweredByHeader: false,
  // The Docker image (see Dockerfile) sets NEXT_OUTPUT_STANDALONE=1 to build the
  // self-contained `.next/standalone` server. Every other build (`npm run
  // build`, Vercel, the Playwright web server) keeps the default output, so
  // `next start` works as before: it does not support standalone output.
  ...(process.env.NEXT_OUTPUT_STANDALONE === "1"
    ? { output: "standalone" as const }
    : {}),
};

export default nextConfig;
