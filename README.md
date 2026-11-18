# Parcel desk: AliExpress parcel tracking

Paste an AliExpress tracking number (LP…, AE…, CN…, YT…, RR123456789CN, …) and get the complete
journey: every scan from the seller's warehouse in China, export customs, the flight, import customs
and the hand-over to the local carrier (DHL, Hermes, DPD, PostNL…), on one page.

Built with Next.js 16 (App Router) and TypeScript. It has no database: the parcel list lives in the browser.

## Features

- **Live tracking from Cainiao.** It uses the same JSON endpoint that `global.cainiao.com` uses for its own tracking page. No API key is needed.
- **17TRACK fallback (optional).** Add a free API key and the app tries 17TRACK when Cainiao has no scans or doesn't respond. That covers non-Cainiao numbers and the last leg after hand-over.
- **Clear statuses.** Label created, In transit, At customs, Out for delivery, Ready for pickup, Delivered and Needs attention. A 6-stop route line shows how far the parcel has got.
- **Last-mile hand-over.** When Cainiao passes the parcel to a local carrier, the app shows that carrier's own number, with Copy and "Track with DHL/DPD/…" buttons.
- **Expected delivery date** when Cainiao provides one, plus days in transit.
- **Full scan history**, grouped by day and shown in your time zone. Hover a time to see the carrier's original local time.
- **Several numbers at once.** Separate them with commas, spaces or new lines.
- **Saved list.** Name each parcel ("Phone case") and filter by All, On the way, Needs action or Delivered. You can also check all of them again or export a CSV.
- **Auto refresh** of open parcels every 30 minutes while the tab is open. You also get an in-page alert and an optional browser notification when a status changes.
- **Share links.** `/?track=LP00123456789012` opens straight to that parcel.
- **Scannable barcode** of the tracking number (Code 128) on each label.
- **Typo checks.** The UPU S10 check digit is verified (e.g. `RR473124829GB`), and you get a warning when you paste an AliExpress *order* number instead of a tracking number.
- **Demo numbers.** Try `DEMO1` (at customs), `DEMO2` (delivered via DHL), `DEMO3` (ready at a Packstation) or `DEMO4` (no scans yet) without a real parcel.

## Run it

```bash
npm install
cp .env.example .env.local   # optional, see below
npm run dev                  # http://localhost:3000
```

Production:

```bash
npm run build && npm start
```

### Deploy to Vercel

Push the folder to GitHub, import it in Vercel, and optionally add `SEVENTEEN_TRACK_API_KEY` under
Project → Settings → Environment Variables. No other setup is needed.

### Docker

```bash
docker build -t parcel-desk .
docker run -p 3000:3000 --env-file .env.local parcel-desk
```

## Configuration (`.env.local`)

| Variable | Default | What it does |
| --- | --- | --- |
| `SEVENTEEN_TRACK_API_KEY` | empty | Turns on the 17TRACK fallback. Get a key at 17track.net → API (the free plan has 100 numbers/month). |
| `TRACK_CACHE_SECONDS` | `600` | How long a found result is cached on the server. |
| `TRACK_RATE_LIMIT_PER_MIN` | `30` | Requests per minute per IP on `/api/track`. |
| `DEMO_NUMBERS` | `on` | Set to `off` to disable DEMO1–DEMO4. |

## API

```
GET  /api/track?ids=LP00123456789012,RR473124829CN[&fresh=1]
POST /api/track        { "ids": ["LP00123456789012"], "fresh": true }
```

You can send up to 20 numbers per request. The response looks like this:

```jsonc
{
  "checkedAt": "2026-11-18T12:00:00.000Z",
  "results": [
    {
      "trackingNumber": "LP00123456789012",
      "error": null,              // set when no data could be fetched
      "warning": null,            // e.g. failed check digit
      "cached": false,
      "parcel": {
        "status": "customs",      // not_found | info_received | in_transit | customs | out_for_delivery
                                  // | pickup | delivered | problem | returning | expired | unknown
        "statusText": "In customs",
        "step": 3,                // 0 Ordered … 5 Delivered
        "source": "cainiao",      // cainiao | 17track | demo
        "originCountry": "Mainland China",
        "destinationCountry": "Germany",
        "daysInTransit": 9,
        "eta": { "from": "2026-11-21T…", "to": null },
        "lastMile": { "carrier": "DHL", "trackingNumber": "0034…", "url": "https://www.dhl.com/…" },
        "events": [ { "time": "…", "description": "…", "location": "…", "status": "customs", "code": "CC_HO_IN_SUCCESS" } ],
        "officialUrl": "https://global.cainiao.com/detail.htm?mailNoList=…",
        "universalUrl": "https://t.17track.net/en#nums=…"
      }
    }
  ]
}
```

You can call the same endpoint from a bot, a Google Sheet (Apps Script `UrlFetchApp`) or a mobile app.

## How a lookup works

1. Numbers are cleaned up (uppercase, spaces and dashes removed), validated and deduplicated.
2. Server cache: found results are kept for 10 minutes and "no scans yet" results for 3 minutes. **Check again** skips the
   cache, but the same number is never re-fetched within 60 seconds.
3. **Cainiao**: all numbers go in one batched request (10 per call). Each scan's `actionCode` is mapped to a status
   (`lib/status.ts`). An unknown code falls back to Cainiao's group code and then to keywords, so new codes don't break anything.
4. **17TRACK** (only if a key is set and Cainiao had nothing): `gettrackinfo`. If the number isn't registered yet, it runs
   `register` and then `gettrackinfo` again. Registering once and re-reading keeps you within the free quota.
5. Everything is normalised into one `Parcel` shape (`lib/types.ts`).

## Good to know

- Cainiao's endpoint is public but **unofficial**. It has no key and no published limits, and Alibaba throttles unusual traffic.
  That is why lookups are batched, cached and auto-refreshed only every 30 minutes. If you ever see "Cainiao is
  rate-limiting requests", wait a few minutes. Adding a 17TRACK key gives you a fallback.
- Brand-new numbers often show **No info yet** for 1–5 days after the seller "ships". That is normal.
- The saved list is stored in the browser (localStorage), so it is per device. Use **Export CSV** to back it up.

## Project structure

```
app/
  page.tsx               UI entry
  api/track/route.ts     GET/POST endpoint, rate limit
components/
  Tracker.tsx            input, saved list, filters, refresh, alerts
  ParcelLabel.tsx        the shipping-label view of one parcel
  RouteLine.tsx          6-stop progress line
  Timeline.tsx           scan history
  Barcode.tsx            Code 128 SVG
lib/
  providers/cainiao.ts   fetch + normalise Cainiao
  providers/seventeen.ts fetch + normalise 17TRACK v2.4
  track.ts               orchestration, cache, fallback
  status.ts              actionCode → status/step mapping
  validate.ts            parsing, S10 check digit, format hints
  links.ts               Cainiao / 17TRACK / DHL / DPD / UPS … links
  demo.ts                DEMO1–DEMO4 sample parcels
tests/                   vitest, using real-shaped Cainiao and 17TRACK payloads
```

## Tests

```bash
npm test          # 27 unit tests: status mapping, batching, fallback, errors, barcode, validation
npm run typecheck
```
