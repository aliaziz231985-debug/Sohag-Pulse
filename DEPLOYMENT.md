# Sohag Pulse — Environment Variables & Deployment Guide

This guide covers environment configuration, local development, production builds, security rules deployment, and hosting options for **Sohag Pulse** (**نبض سوهاج**).

---

## 1. Environment Variables

Copy `.env.example` to `.env` (never commit `.env` or real secret values to source control).

### Server-side Variables (Never exposed to the browser)
| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key read exclusively by `server.ts` for the `/api/ai/*` advisory endpoints (category suggestion, bilingual issue summary, district trend notes). |
| `APP_URL` | Hosted application URL used for self-referential links and runtime configuration. |
| `PORT` | Optional HTTP port for the Express server (defaults to `3000`). |

### Client-side Variables (Public Firebase web config)
| Variable | Purpose |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Firebase Web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase web app ID |

> If `firebase-applet-config.json` is present in the environment, the client service automatically falls back to it. Do **not** place `firebase-admin` service-account JSON files or `GEMINI_API_KEY` in any `VITE_*` variable.

---

## 2. Local Development

```bash
bun install
npm run dev
```

- Runs `tsx server.ts`, starting the Express server on port `3000` with Vite middleware in development mode.
- Advisory AI endpoints are served under `/api/ai/suggest-category`, `/api/ai/summarize-issue`, and `/api/ai/district-trends`.
- Health check: `GET /api/health`.

---

## 3. Production Build

```bash
npm run build
```

This compiles the frontend bundle into `dist/`.

To run the full-stack production server (serves both `dist/` and `/api/ai/*` advisory routes):

```bash
NODE_ENV=production npx tsx server.ts
```

> **Note:** `package.json` includes `"start": "node server.ts"` for Node.js 22+ TypeScript strip-types environments or hosts configured to execute `server.ts`. If your host runs an older Node runtime or requires compiled JS, invoke `npx tsx server.ts` or bundle `server.ts` with `esbuild`.

---

## 4. Firebase Security Rules & Cloud Functions

1. **Firestore Rules (`firestore.rules`)**
   - Deployed in this workspace via the Firebase deployment workflow.
   - To deploy manually from your local machine:
     ```bash
     firebase deploy --only firestore:rules
     ```
2. **Firebase Storage Rules (`storage.rules`) — Manual Deploy Required**
   - Storage rules are written and audited in `/storage.rules` but are **not** automatically deployed by the Firestore rules RPC. Deploy them manually:
     ```bash
     firebase deploy --only storage
     ```
3. **Cloud Functions (`functions/`) — Optional / Starter Tier Note**
   - Trusted server-side Super Admin bootstrap (`alihossama2013@gmail.com`) and background routing functions live in `functions/`. Deploying Cloud Functions requires a Firebase Blaze (pay-as-you-go) billing plan; on the free Starter tier, Firestore security rules enforce admin access via `admins/{uid}` and verified email checks without requiring client-side privilege elevation.

---

## 5. Hosting Options

### Option A: Firebase Hosting (Static SPA + Separate Node Proxy or Cloud Run)
1. Install Firebase CLI: `npm install -g firebase-tools`
2. Authenticate and select your project:
   ```bash
   firebase login
   firebase use <your-firebase-project-id>
   ```
3. Run `npm run build` and deploy static assets (`dist/`), `firestore.rules`, and `storage.rules`:
   ```bash
   firebase deploy --only hosting,firestore:rules,storage
   ```
4. For the `/api/ai/*` advisory endpoints, deploy `server.ts` to Cloud Run (or rewrite `/api/**` in `firebase.json` to your Cloud Run service) and configure `GEMINI_API_KEY` as a Cloud Run secret.

### Option B: Vercel (Frontend + Serverless API)
1. Connect the repository to Vercel and set the build command to `npm run build` and output directory to `dist`.
2. Add all `VITE_FIREBASE_*` environment variables in Vercel Project Settings.
3. Add `GEMINI_API_KEY` as a server-only Environment Variable (never prefixed with `VITE_`).
4. Expose `/api/ai/*` handlers as Vercel Serverless Functions (or point frontend requests to your Cloud Run / Node Express backend).
5. Deploy `firestore.rules` and `storage.rules` via `firebase deploy --only firestore:rules,storage`.

### Option C: Full-Stack Node / Cloud Run Container
1. Build with `npm run build`.
2. Set `NODE_ENV=production`, `PORT=3000`, `GEMINI_API_KEY`, and `APP_URL`.
3. Start the server with `npx tsx server.ts` (or `node server.ts` on Node 22.18+/24+ where native TS execution is supported).

---

## 6. Post-Deployment Verification Checklist

- Confirm `GET /api/health` returns `{ status: "ok" }`.
- Confirm Google Sign-In works on the deployed domain (add the domain to **Firebase Authentication -> Settings -> Authorized domains**).
- Verify `storage.rules` is deployed and rejects unauthenticated uploads or files over 5 MB.
- Verify only `alihossama2013@gmail.com` (verified Google account) or UIDs in `admins/{uid}` can access the Super Admin Console.
- Run a smoke test across Arabic (RTL) and English (LTR) layouts in both Light and Dark modes on mobile, tablet, and desktop.
- Review and test all Firestore and Storage rules in the Firebase Emulator Suite before opening to the public.
