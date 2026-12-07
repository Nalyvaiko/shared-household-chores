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
});
