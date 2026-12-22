<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This repository holds two separate apps: Dean Tracker at the repository root, and [Safe Diner](safe-diner/README.md) in the `safe-diner/` folder, which has its own dependencies, sign-in, app icon, and Firebase project. Both apps use the TSD CRM monochrome matte design system documented in [`DESIGN.md`](DESIGN.md).

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/65d8c93c-851d-4c55-9faf-e06b7bc8ff97

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`
