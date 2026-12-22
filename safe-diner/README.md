# Safe Diner

Springfield, MO restaurant recommendations based on Springfield-Greene County health inspections and your own preferences (cuisine, budget, dietary needs). Saved restaurants and inspection data live in Firebase; a scheduled job imports new county reports.

Safe Diner is a standalone app in this folder. It shares nothing with Dean Tracker at the repo root.

## Run locally

```bash
cd safe-diner
npm install
npm run dev        # http://localhost:3001
npm run build && npx wrangler@4 pages dev dist   # production build as Cloudflare serves it
npm test
```

Without a Firebase config the app runs in **demo mode**: restaurants are saved in the browser and inspection data comes from `public/demo/springfield-inspections.json` (refresh it with `npm run inspections:demo`).

## Connect Firebase

1. Create a Firebase project for Safe Diner, add a web app, and enable **Google** sign-in (Authentication) and **Cloud Firestore**.
2. Copy `.env.example` to `.env.local` and fill in the web app config. Add the same `VITE_FIREBASE_*` values wherever the app is built and hosted.
3. Deploy the security rules: `npx firebase-tools deploy --only firestore:rules --project <project-id>`.
4. Add your Cloudflare Pages domains (e.g. `safe-diner.pages.dev` and any custom domain) under Authentication → Settings → **Authorized domains**.

## Install as an app (PWA)

Safe Diner is a Progressive Web App: on iPhone use Share → **Add to Home Screen**; on Android or desktop Chrome use **Install app**. The service worker caches the app shell, Firestore keeps saved restaurants and inspection data available offline, and new versions activate the next time the app opens.

Sign-in uses a Google popup and falls back to a redirect where popups are blocked. Redirect sign-in on a non-Firebase domain needs Firebase's [redirect best practices](https://firebase.google.com/docs/auth/web/redirect-best-practices) (for example, proxying `/__/auth/*` to your Firebase project).

## Host on Cloudflare Pages

Connect the repo in the Cloudflare dashboard (Workers & Pages → Create → Pages → Connect to Git) with:

| Setting | Value |
| --- | --- |
| Root directory | `safe-diner` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variables | `VITE_FIREBASE_*` values, optional `VITE_GOOGLE_MAPS_API_KEY`, and `NODE_VERSION=22` |

Every push to the main branch deploys, and pull requests get preview URLs. `public/_headers` keeps the service worker and manifest uncached so updates roll out, and caches hashed assets for a year. Unknown paths fall back to `index.html`.

To deploy by hand instead: `npx wrangler login`, then `npm run deploy` (uses `wrangler.toml`).

Inspection data doesn't require redeploys: the app reads it from Firestore, which the import job updates.

### Firestore collections

| Collection | Written by | Contents |
| --- | --- | --- |
| `restaurants/{id}` | Each diner | Saved restaurant, linked county record, cuisine, price, dietary options, rating, notes |
| `diningPreferences/{uid}` | Each diner | Favorite cuisines, max budget, dietary needs, minimum health score |
| `establishments/{countyId}` | Import job | County record with its recent inspections |
| `inspectionSync/status` | Import job | Last sync time and counts |
| `backfillRequests/{countyId}` | Diners (create only) | Asks the next import to load a record's full history |

## Inspection import

`scripts/sync-inspections.ts` reads the county [RSS feed](https://www1.springfieldmo.gov/foodpermits/rss.aspx) (a rolling 7 days), loads each establishment's full history page, processes backfill requests, and writes to Firestore with the Admin SDK.

The GitHub Actions workflow `.github/workflows/safe-diner-inspections.yml` runs it daily so no report falls out of the 7-day window. To turn it on:

1. In Firebase, create a service account key (Project settings → Service accounts → Generate new private key).
2. Add the JSON as the repository secret `SAFE_DINER_FIREBASE_SERVICE_ACCOUNT`.
3. Set the repository variable `SAFE_DINER_SYNC_ENABLED` to `true`.
4. Run the workflow once manually to seed data. You can pass county IDs or record links to backfill specific restaurants.

The job fails when the feed can't be read or parsed, or when most history pages fail, so GitHub's failed-workflow notifications act as the alert.

Run it locally with `FIREBASE_SERVICE_ACCOUNT='<json>' npm run inspections:sync -- [ids...]`.

## Google Maps

"Open in Maps" and "Directions" links need no setup. Embedded maps use the **Maps Embed API** and appear only when `VITE_GOOGLE_MAPS_API_KEY` is set at build time.

The key ships in the browser bundle, so restrict it before using it:

1. In the [Google Cloud console](https://console.cloud.google.com/), pick or create a project with billing enabled (the Maps Embed API itself is free), then enable **Maps Embed API** under APIs & Services → Library.
2. Under APIs & Services → Credentials, choose **Create credentials → API key**, and open the new key.
3. Under **Application restrictions**, choose **Websites** and add:
   - `https://safe-diner.pages.dev/*` (production)
   - `https://*.safe-diner.pages.dev/*` (Cloudflare Pages preview deployments)
   - `https://<your-custom-domain>/*`, if Safe Diner has one
   - `http://localhost:3001/*` and `http://localhost:8788/*` for `npm run dev` and `wrangler pages dev`. Leave these out of the production key if you'd rather use a separate local key.
4. Under **API restrictions**, choose **Restrict key** and select only **Maps Embed API**. Save.
5. Set `VITE_GOOGLE_MAPS_API_KEY` in Cloudflare Pages (Settings → Variables and Secrets, for both Production and Preview) and in `.env.local` for local work, then redeploy. Vite inlines the value at build time, so changing it needs a new build.

To check it, open a restaurant in the deployed app: the map should load. A grey "This page can't load Google Maps correctly" frame or a `RefererNotAllowedMapError` means the domain isn't in the key's website list.

## Design

All colors, type, radii, and spacing come from `src/styles/tokens.css`. The current values are placeholders until the TSD CRM design system is ported.

## Health scores

Each inspection starts at 100, loses 12 per priority violation and 4 per nonpriority violation, and loses 10 more when a reinspection is required; a suspended or closed result scores 0. The health score weights the last three inspections 60/25/15. Recommendations exclude restaurants below your minimum score, with a suspended or closed permit, or missing a dietary need, then rank the rest by health (45%), cuisine, budget, and dietary fit (15% each), and your rating (10%). Scores are Safe Diner's own estimate, not an official county rating.
