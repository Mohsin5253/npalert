# NPAlert

AI early warning for NBFC loans. It finds loans likely to become NPAs, says why, and tells the lender who to call first.

Team Byte Blenders, Rizvi College of Engineering, Mumbai. Webathon 3.0, problem statement 44.

**Cost to run: ₹0.** No paid API, no cloud account, no card. After the first start it works with no internet.

## Start it

You need Python 3.9 or newer. Node.js is not needed, because the web app is already built.

| Computer | What to do |
|---|---|
| Mac | Double-click `start.command`. If macOS blocks it, open Terminal in this folder and run `bash start.sh` |
| Linux | `bash start.sh` |
| Windows | Double-click `start.bat` |

The first start installs six free Python packages and needs internet. **Do this once before the event.** The browser then opens http://localhost:8000.

## Show it to the jury

1. Open http://localhost:8000/demo and press `F` for full screen.
2. Press the restart button (top right) to begin with fresh data.
3. Move with the arrow keys. Press `N` for what to say. Aim for 3:00 on the clock.

In scene 2 press **Upload and process**. In scene 6 open the case, send it for approval and approve it. In scene 7 schedule the follow-up. Everything else moves on its own.

## Online copy

https://npalert.onrender.com runs on Render's free plan. It sleeps after about 15 minutes without visitors, and the next visit then takes up to a minute to load. Each visitor gets a private copy of the demo data. **Use the laptop version for the jury**, and the link for sharing.

https://npalert.vercel.app is the same app with the screens on Vercel. It passes `/api` calls to the Render server, so it wakes just as slowly after a quiet spell. Settings are in `vercel.json`.

To update them, push to the `main` branch on GitHub. Vercel deploys by itself. For Render, open the npalert service on dashboard.render.com and choose **Manual Deploy**. Settings are in `render.yaml`.

## Sign in

The sign-in page lets you pick a role with one click. Usernames also work, with the password `npalert-demo`:
`cro`, `manager`, `analyst`, `officer`, `auditor`, `admin`.

## What is real and what is simulated

| Real | Simulated or planned |
|---|---|
| A trained LightGBM model with SHAP reasons | The loans it learned from, so its accuracy on real borrowers is unknown |
| CSV checks, scoring, ranking and audit log | Sales and call history |
| Permissions enforced on the server | Message sending. Approved messages are saved, never sent |
| Every number, worked out from one dataset | LMS, core banking, CRM and Excel links |

The four loans from the pitch deck are scored by the same model as all others. Their inputs were chosen so that the model lands on the deck's figures (71%, 58%, 82%, 44%). No score is typed in. If a judge asks, say exactly that.

## Change or rebuild it

```bash
# tests (28 backend, 7 frontend)
pip install -r backend/requirements-ml.txt      # on a Mac, first: brew install libomp
cd backend && python -m pytest
cd frontend && npm install && npm test

# web app, with live reload (keep the server running too)
cd frontend && npm run dev                      # http://localhost:5173
npm run build                                   # updates what start.sh serves

# retrain the model, then rebuild the demo data
cd backend && python -m ml.train && python -m npalert.seed && rm -f data/npalert.db
```

To train on real data, replace `make_dataset` in `backend/ml/train.py`. Settings are listed in `.env.example`. `docs/HOW_IT_WORKS.md` explains the code.

## Before any real use

This is a prototype. It has no RBI approval and no ISO or SOC 2 certification. Real borrower data would need encryption at rest, two-step login, a security test, and validation on the lender's own loans.
