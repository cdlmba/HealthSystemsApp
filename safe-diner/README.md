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
3. Deploy the security rules (see [Firestore security rules](#firestore-security-rules)).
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

### Firestore security rules

`firestore.rules` lets each diner read and write only their own restaurants and preferences, lets signed-in diners read county inspection data and request backfills, and denies everything else.

The GitHub Actions workflow `.github/workflows/safe-diner-firestore-rules.yml` tests the rules in the Firestore emulator on pull requests that change them, and deploys them to production when they change on main. It uses the `SAFE_DINER_FIREBASE_SERVICE_ACCOUNT` secret from the inspection import, and deploys to that key's project. The service account needs the **Firebase Rules Admin** role (Google Cloud console → IAM). Run the workflow manually to publish the current rules.

To test or deploy them yourself (the emulator needs Java 21+):

```bash
npm run test:rules
npx firebase login && npm run deploy:rules -- --project <project-id>
```

### Firestore collections

| Collection | Written by | Contents |
| --- | --- | --- |
| `restaurants/{id}` | Each diner | Saved restaurant, linked county record, cuisine, price, dietary options, rating, notes |
| `ratings/{countyId}_{uid}` | Each diner | Their 1-5 rating for a county record, readable by all signed-in diners to compute averages |
| `diningPreferences/{uid}` | Each diner | Favorite cuisines, max budget, dietary needs, minimum health score, flag alert settings |
| `establishments/{countyId}` | Import job | County record with its recent inspections |
| `inspectionSync/status` | Import job | Last sync time and counts |
| `backfillRequests/{countyId}` | Diners (create or re-request) | Asks the next import to load a record's full history when a saved restaurant is linked |
| `flagAlertDeliveries/{uid}_{countyId}` | Import job | Records delivered flag alerts so diners aren't notified twice for the same report |

## Inspection import

`scripts/sync-inspections.ts` reads the county [RSS feed](https://www1.springfieldmo.gov/foodpermits/rss.aspx) (a rolling 7 days), loads each establishment's full history page, processes backfill requests, and also loads history for saved restaurants whose county records are missing from Firestore. It writes to Firestore with the Admin SDK. Linking a restaurant asks for that backfill immediately, and the next import fills in any saved restaurant that still has no history, so diners don't wait for the place to show up in the 7-day feed.

The GitHub Actions workflow `.github/workflows/safe-diner-inspections.yml` runs it daily so no report falls out of the 7-day window. If the last successful sync is older than that window (for example, after the schedule was paused), the next run re-syncs every known establishment's history page and adds a warning to the run, since establishments first inspected during the gap have to be backfilled by ID. To turn it on:

1. In Firebase, create a service account key (Project settings → Service accounts → Generate new private key).
2. Add the JSON as the repository secret `SAFE_DINER_FIREBASE_SERVICE_ACCOUNT`.
3. Set the repository variable `SAFE_DINER_SYNC_ENABLED` to `true`.
4. Run the workflow once manually to seed data. You can pass county IDs or record links to backfill specific restaurants, or check **Re-sync every establishment** to refresh everything already stored.

The job fails when the feed can't be read, has or parses no reports, or when most history pages fail to load or parse (for example after a change to the county's site). A failed run opens a GitHub issue labeled `safe-diner-import` (or comments on the open one), which notifies repository watchers, and the next successful run closes it. A failed run doesn't overwrite `inspectionSync/status`, so the app keeps showing when data was last updated.

GitHub pauses scheduled workflows after 60 days without repository activity and emails the repository owner; re-enable it from the Actions tab.

Run it locally with `FIREBASE_SERVICE_ACCOUNT='<json>' npm run inspections:sync -- [--all] [ids...]`.

## Google Maps

"Open in Maps" and "Directions" links need no setup. For embedded maps, create a key for the **Maps Embed API**, restrict it to your app's domains, and set `VITE_GOOGLE_MAPS_API_KEY`.

## Design

Safe Diner uses the TSD CRM monochrome matte design system. All colors, type, radii, and spacing come from `src/styles/tokens.css`, and light and dark follow the system setting. [`DESIGN.md`](../DESIGN.md) at the repo root covers the rules and component patterns.

## Ratings

Each diner rates their saved restaurants from 1 to 5. When a restaurant is linked to a county record, Safe Diner also saves that rating to `ratings/` so the app can show the average across all diners next to your own. Restaurants without a county link only show your rating. In demo mode you're the only diner, so the average is your own rating.

## Health scores

Each inspection starts at 100, loses 12 per priority violation and 4 per nonpriority violation, and loses 10 more when a reinspection is required; a suspended or closed result scores 0. The health score weights the last three inspections 60/25/15. Recommendations exclude restaurants with no health score, below your minimum score, with a suspended or closed permit, or missing a dietary need, and show those reasons on the list. Remaining places rank by health (45%), cuisine, budget, and dietary fit (15% each), and your rating (10%). Scores are Safe Diner's own estimate, not an official county rating.

## Weekly flags

Saved restaurants with a county report from the past 7 days are flagged as new, along with any priority violations, required reinspection, or repeat violations in that report. A suspended or closed permit stays flagged until a later report replaces it. Older violations no longer show as flags but still lower the health score. The This Week tab lists every new county report, and you can add a restaurant straight from it.

### Flag alerts

After each successful Firestore sync, `scripts/notify-flags.ts` checks saved restaurants for new concerning flags (priority violations, required reinspection, repeat violations, or suspended/closed permits). To enable server-side delivery in GitHub Actions:

- **Email (Resend):** set repository secret `SAFE_DINER_RESEND_API_KEY` and repository variable `SAFE_DINER_ALERT_FROM_EMAIL` (e.g. `Safe Diner <alerts@yourdomain.com>`).
- **Webhook:** set repository secret `SAFE_DINER_ALERT_WEBHOOK_URL` to receive a JSON payload (`event: "safe_diner.flag_alert"`) for each user with new flags.
- **App link:** optionally set repository variable `SAFE_DINER_APP_URL` so alert emails link back to Safe Diner.

Diners can toggle email alerts, set an optional override email, or enable browser/PWA notifications under **Preferences → Flag alerts**.
