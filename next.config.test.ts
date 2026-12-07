import { describe, expect, it } from "vitest";

import nextConfig, { SECURITY_HEADERS } from "./next.config";

describe("next.config headers", () => {
  it("applies the security headers to every path", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toEqual([{ source: "/(.*)", headers: SECURITY_HEADERS }]);
  });

  it("does not advertise the framework in an X-Powered-By header", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("denies framing, sniffing and full-URL referrers", () => {
    const byKey = Object.fromEntries(SECURITY_HEADERS.map((h) => [h.key, h.value]));
    expect(byKey["X-Frame-Options"]).toBe("DENY");
    expect(byKey["X-Content-Type-Options"]).toBe("nosniff");
    // An invite URL (/invite/<token>) must never leave as a full Referer.
    expect(byKey["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("sends a CSP that locks framing, plugins, <base> and form targets only", () => {
    const byKey = Object.fromEntries(SECURITY_HEADERS.map((h) => [h.key, h.value]));
    const directives = byKey["Content-Security-Policy"].split("; ");
    expect(directives).toEqual([
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ]);
    // No script/style/default-src: those would block Next.js's inline
    // scripts unless every page carried a nonce.
    expect(directives.some((d) => /^(default|script|style)-src\b/.test(d))).toBe(false);
  });
});
