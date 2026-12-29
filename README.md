# Financial Valuation Tool

- `frontend/`: React app (Create React App), deployed to Vercel.
- `backend/`: Express API, deployed to Render.

Each app has its own `package.json` and `package-lock.json`. Run root commands from this directory with Node.js and npm.

## Local development

1. Run `npm run install:all` to install both apps from their lockfiles.
2. To use the local API, set `REACT_APP_API_URL=http://localhost:3001` in `frontend/.env.local`. Without an override, the frontend uses the hosted Render API.
3. Run `npm run dev:backend` and `npm run dev:frontend` in separate terminals. The frontend opens at <http://localhost:3000>; the API health check is at <http://localhost:3001/>.

Put any local API credentials in `backend/.env`, not in the frontend. `ALPHA_VANTAGE_API_KEY` enables the Alpha Vantage provider. For AI features, configure one or more of `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, and `ANTHROPIC_API_KEY`. `AI_PROVIDER` can select which configured provider to try first. Optional backend settings include the provider model overrides (`GROQ_MODEL`, `GEMINI_MODEL`, `OPENROUTER_MODEL`, `ANTHROPIC_MODEL`), `SEC_USER_AGENT`, and `CACHE_DIR`. `PORT` defaults to `3001` locally.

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

After merging to `main`, update the existing projects so their URLs and environment variables stay in place:

1. **Render:** In the existing web service settings, connect `harshbhaskar28/financial-valuation-tool`, select branch `main`, set **Root Directory** to `backend`, **Build Command** to `npm ci`, and **Start Command** to `npm start`. Keep the existing environment variables and Node.js version settings. Deploy the merged commit and check that <https://financial-valuation-backend-ebwf.onrender.com/> returns `{"status":"Backend is running!"}`.
2. **Vercel:** In the existing project settings, keep `harshbhaskar28/financial-valuation-tool` and production branch `main`, set **Root Directory** to `frontend`, and use the Create React App preset (**Install Command** `npm ci`, **Build Command** `npm run build`, **Output Directory** `build`). Keep the existing Node.js version settings and set or preserve `REACT_APP_API_URL=https://financial-valuation-backend-ebwf.onrender.com` in the Production environment. Deploy the merged commit to production.
3. Open <https://financial-valuation-tool.vercel.app>, look up a ticker such as `AAPL`, and verify that company data loads from the Render service. Leave the standalone backend repository untouched until both deployments are live and verified.
