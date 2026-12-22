# Safe Diner

Safe Diner is a standalone app that lives alongside Dean Tracker in this repository. It has its own dependencies, branding, sign-in screen, app icon, and Firebase project, and shares no code with the Dean Tracker app at the repository root.

## Run locally

**Prerequisites:** Node.js

1. From this folder, install dependencies: `npm install`
2. Copy `.env.example` to `.env.local` and fill in the Safe Diner Firebase web app config (see below).
3. Start the app: `npm run dev` (serves on port 3001, so it can run next to Dean Tracker on 3000).

Other scripts: `npm run build`, `npm run preview`, `npm run lint` (type check), and `npm run icons` (regenerates the PNG icons from `public/icon.svg`; needs ImageMagick).

## Firebase project

Safe Diner uses its own Firebase project, separate from Dean Tracker's.

1. Create a project in the [Firebase console](https://console.firebase.google.com/) (for example `safe-diner`).
2. Add a **Web app** and copy its config values into `.env.local`.
3. Under **Authentication > Sign-in method**, enable **Google**. Add any deployed domains under **Authentication > Settings > Authorized domains**.
4. Create a Firestore database if you need one, then link this folder and deploy the rules and app:
   ```sh
   npx firebase-tools login
   npx firebase-tools use --add   # pick the Safe Diner project
   npm run build
   npx firebase-tools deploy
   ```

Until the config values are set, the sign-in screen shows a notice instead of the Google button.
