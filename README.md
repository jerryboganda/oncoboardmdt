# OncoBoard MDT

- The marketing site lives in `site/` and is served at `/`.
- The clinical app is built by Vite and served at `/app/`, with the API at `/api` and the WebSocket at `/ws`.
- Production runs `npm run build` then `npm start`; esbuild bundles `server.ts` into `server.js`.

See [Project memory](PROJECT_MEMORY.md) for deployment history, verification evidence, and open checks.

View your app in AI Studio: https://ai.studio/apps/432a7a30-7451-41e9-b5b7-fc77e493d94e

## Run the clinical app locally with live Hostinger data

1. Install dependencies with `npm install`.
2. Build the local frontend with `npm run build`.
3. Start it with `npm run start:live` and open [localhost:3000/app/](http://localhost:3000/app/).
4. Sign in with your production OncoBoard clinician account.

This mode serves the clinical frontend on loopback and forwards `/api` and `/ws`
to `mdt.polytronx.com` over HTTPS and WSS. Reads, writes, and live board updates
use the production service. Changes you save affect live records according to your
account permissions. The local Express server and SQLite are unused in this mode,
and no local database or Gemini credentials are needed. Stop with Ctrl+C and
rebuild after editing the frontend to load the changes.

## Run locally with local data

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. To enable Gemini features, set `GEMINI_API_KEY` in `.env`. The development server reads `.env` through dotenv.
3. Run the app:
   `npm run dev`
