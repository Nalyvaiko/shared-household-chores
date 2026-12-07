import { db } from "@/lib/db";

// Liveness *and* readiness in one: the process answers, and the database it
// needs answers too. For load balancers, container healthchecks and the
// on-call agent - unlike /signin, which renders without touching the
// database. Unauthenticated, uncached, and the body never says more than
// "ok" or "unavailable" (no error text: this endpoint is public).

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(): Promise<Response> {
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers: NO_STORE });
  }
  return Response.json({ status: "ok" }, { headers: NO_STORE });
}
