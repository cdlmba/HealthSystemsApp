# Safe Diner

Springfield, MO restaurant recommendations based on Springfield-Greene County health inspections and your own preferences (cuisine, budget, dietary needs). Saved restaurants and inspection data live in Firebase; a scheduled job imports new county reports.

Safe Diner is a standalone app in this folder. It shares nothing with Dean Tracker at the repo root.

## Run locally

```bash
cd safe-diner
npm install
npm run dev        # http://localhost:3001
npm test
```

Without a Firebase config the app runs in **demo mode**: restaurants are saved in the browser and inspection data comes from `public/demo/springfield-inspections.json` (refresh it with `npm run inspections:demo`).

## Connect Firebase

1. Create a Firebase project for Safe Diner, add a web app, and enable **Google** sign-in (Authentication) and **Cloud Firestore**.
2. Copy `.env.example` to `.env.local` and fill in the web app config. Add the same `VITE_FIREBASE_*` values wherever the app is built and hosted.
3. Deploy the security rules: `npx firebase-tools deploy --only firestore:rules --project <project-id>`.
4. Optional hosting: `npm run build && npx firebase-tools deploy --only hosting --project <project-id>`.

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

"Open in Maps" and "Directions" links need no setup. For embedded maps, create a key for the **Maps Embed API**, restrict it to your app's domains, and set `VITE_GOOGLE_MAPS_API_KEY`.

## Design

All colors, type, radii, and spacing come from `src/styles/tokens.css`. The current values are placeholders until the TSD CRM design system is ported.

## Health scores

Each inspection starts at 100, loses 12 per priority violation and 4 per nonpriority violation, and loses 10 more when a reinspection is required; a suspended or closed result scores 0. The health score weights the last three inspections 60/25/15. Recommendations exclude restaurants below your minimum score, with a suspended or closed permit, or missing a dietary need, then rank the rest by health (45%), cuisine, budget, and dietary fit (15% each), and your rating (10%). Scores are Safe Diner's own estimate, not an official county rating.
