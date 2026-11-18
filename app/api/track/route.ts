import { NextResponse, type NextRequest } from "next/server";
import { RateLimiter, singleton } from "@/lib/cache";
import { trackNumbers } from "@/lib/track";
import { MAX_IDS_PER_REQUEST, parseTrackingInput } from "@/lib/validate";
import type { TrackResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const limiter = singleton(
  "rateLimiter",
  () => new RateLimiter(Number(process.env.TRACK_RATE_LIMIT_PER_MIN) || 30),
);

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
}

async function handle(req: NextRequest, raw: string, fresh: boolean) {
  const ids = parseTrackingInput(raw);
  if (ids.length === 0) {
    return json({ error: "Pass one or more tracking numbers, e.g. /api/track?ids=LP00123456789012" }, 400);
  }
  if (ids.length > MAX_IDS_PER_REQUEST) {
    return json({ error: `At most ${MAX_IDS_PER_REQUEST} tracking numbers per request.` }, 400);
  }
  const wait = limiter.check(clientIp(req));
  if (wait > 0) {
    return json({ error: `Too many requests — try again in ${wait}s.` }, 429, { "Retry-After": String(wait) });
  }
  const results = await trackNumbers(ids, { fresh });
  const body: TrackResponse = { results, checkedAt: new Date().toISOString() };
  return json(body);
}

/** GET /api/track?ids=LP001…,RR123…CN&fresh=1 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  return handle(req, p.get("ids") ?? p.get("id") ?? "", p.get("fresh") === "1");
}

/** POST /api/track  { "ids": ["LP001…", "RR123…CN"], "fresh": true } */
export async function POST(req: NextRequest) {
  let body: { ids?: unknown; fresh?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body must be JSON: { \"ids\": [\"…\"] }" }, 400);
  }
  const raw = Array.isArray(body.ids) ? body.ids.map(String).join(",") : String(body.ids ?? "");
  return handle(req, raw, body.fresh === true);
}
