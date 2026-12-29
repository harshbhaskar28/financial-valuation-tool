# Financial Valuation Tool

- `frontend/`: React app (Create React App).
- `backend/`: Express API that also serves the built frontend.

One Render Web Service hosts both apps. The frontend uses the same origin for API calls unless `REACT_APP_API_URL` is set at build time. Each app has its own `package.json` and `package-lock.json`; run root commands from this directory with Node.js and npm.

## Local development

1. Run `npm run install:all` to install both apps from their lockfiles.
2. For split development, copy `frontend/.env.example` to `frontend/.env.local` to point the frontend dev server at the local backend.
3. Run `npm run dev:backend` and `npm run dev:frontend` in separate terminals. The frontend opens at <http://localhost:3000>; the API health check is at <http://localhost:3001/health>.

Put any local API credentials in `backend/.env`, not in the frontend. `ALPHA_VANTAGE_API_KEY` enables the Alpha Vantage provider. For AI features, configure one or more of `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, and `ANTHROPIC_API_KEY`. `AI_PROVIDER` can select which configured provider to try first. Optional backend settings include the provider model overrides (`GROQ_MODEL`, `GEMINI_MODEL`, `OPENROUTER_MODEL`, `ANTHROPIC_MODEL`), `SEC_USER_AGENT`, and `CACHE_DIR`. `PORT` defaults to `3001` locally.

## Run the combined server locally

Leave `REACT_APP_API_URL` unset, including in `frontend/.env.local` if you created it for split development. Run `npm run build:render` to install both apps and build the frontend, then `npm start`. Open <http://localhost:3001> for the React app and <http://localhost:3001/health> for the JSON health check.

## Checks

| Command | What it runs |
| --- | --- |
| `npm test` | Frontend and backend test suites |
| `npm run lint` | Frontend ESLint |
| `npm run check:backend` | Node.js syntax checks for the backend |
| `npm run build` | Frontend production bundle in `frontend/build/` |
| `npm run check` | All of the above |

The backend runs JavaScript directly with Node.js; it has no separate bundle or transpile step.

## Deployment cutover

After merging to `main`, update the **existing Render Web Service** rather than creating a new service:

1. In Render **Settings**, connect `harshbhaskar28/financial-valuation-tool` and select branch `main`. Clear **Root Directory** (leave it blank for the repository root). Set **Build Command** to `npm run build:render`, **Start Command** to `npm start`, and **Health Check Path** to `/health`.
2. Keep the existing backend environment variables (including `GROQ_API_KEY` and any other provider keys and settings) and Node.js version settings. Leave `REACT_APP_API_URL` unset on Render, or remove it if present, so the production bundle uses the same origin.
3. Deploy the merged commit. Confirm that <https://financial-valuation-backend-ebwf.onrender.com/health> returns `{"status":"Backend is running!"}`. Open <https://financial-valuation-backend-ebwf.onrender.com/> and look up a ticker such as `AAPL` to confirm the React app and API work together.
4. After verifying Render, switch any bookmarks or links to the Render URL and retire the Vercel project. No changes are needed in `harshbhaskar28/financial-valuation-backend`.
