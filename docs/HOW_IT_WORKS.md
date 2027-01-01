# How NPAlert works

Read this with the code open. Each part says what the logic is, why it was done that way, and what to try yourself.

## The whole path in one line

CSV file → `imports.py` checks it → `features.py` makes 13 numbers → `engine.py` gives a risk and its reasons → `signals.py` turns them into words and an action → SQLite → `api.py` → React.

```
backend/npalert/   simulate.py  features.py  engine.py  signals.py  drafts.py
                   scoring.py   imports.py   seed.py    auth.py     db.py   api.py
backend/ml/        train.py     artifacts/ (the trained model)
frontend/src/      lib/ (logic)   ui/ (shared parts)   pages/   landing/   demo/
```

## System architecture

The same picture is animated in scene 9 of the Jury Demo.

```
Browser (React)          upload screen                         call list and approval
      |  CSV file                                                       ^ JSON
      v                                                                 |
Server (FastAPI)   role check -> row checks -> 13 inputs -> score + reasons -> action + message
      |                                                     ^
      v                                   model files (trained once on simulated loans)
Data (SQLite)      loans, scores, signals, cases, audit log
```

**Why three layers.** The browser only shows things, the server decides what is allowed and does the work, and the database remembers. You can change one without rewriting the others: to move from SQLite to Postgres you change the data layer, and the screens do not notice.

**Laptop:** one Python process serves both the screens and the API on `localhost:8000`.
**Online:** Vercel serves the screens and passes `/api` calls to the Python server on Render (`vercel.json`). The browser sees one address, so the login cookie still works.

## 1. Simulated borrowers: `simulate.py`

**Idea.** Each borrower has a cash buffer. Every month income comes in, living costs and EMIs go out. A shock (falling sales, an extra loan, a hospital bill) drains the buffer.

**Why this way.** We do not decide who defaults. Late payments, unanswered calls and missed EMIs all follow from the same buffer, so warning signs appear *before* the missed EMI, as they would in life. `hidden_cost` is never shown to the model, so it cannot be perfect.

**How.** `cover` is how comfortably this month's EMI can be paid. `1 / (1 + exp(...))` is a sigmoid: it turns that comfort into a chance of missing, between 0 and 1. NumPy works on all loans at once, so there is a loop over months but none over loans.

**Try:** raise `stress` in `simulate()` and see how many loans pass 90 days.

## 2. Features: `features.py`

**Idea.** A model reads numbers, not stories. "She stopped paying early" becomes `last_day_streak`.

```python
on_last_day = pay[:, ::-1] >= 0                       # newest month first, True if not early
f["last_day_streak"] = np.cumprod(on_last_day, axis=1).sum(axis=1)
```

`cumprod` multiplies along the row: `1 1 1 0 1` becomes `1 1 1 0 0`. Once it meets a 0 it stays 0, so the sum counts only the unbroken run from the newest EMI.

**Why one file.** Training, the demo data and CSV import all call `build_features`. If they had separate copies, the model would be trained on one thing and used on another.

Gaps stay as `NaN`. LightGBM learns where to send missing values, so we do not invent a number.

## 3. Training: `ml/train.py`

- **Split by borrower.** `GroupShuffleSplit` keeps all loans of one person on one side. Otherwise the test would contain people the model has already seen.
- **Direction limits.** `monotone_constraints` says lower income can never lower the risk. Without it a tree can learn a strange rule from noise, and the reasons would sound silly.
- **AUC** is the chance that a randomly chosen bad loan scores above a randomly chosen good one. 0.5 is guessing. We get 0.81 on simulated loans with nothing overdue.
- **Recall in the riskiest 10%** fits the real job: an officer can only call so many people.
- **Plain accuracy** is not used. If 93% of loans are fine, saying "fine" every time is 93% accurate and useless.

## 4. Risk and reasons: `engine.py`

**Score.** LightGBM adds up the answers of 160 small trees. The sum is in log-odds. `sigmoid` turns it into a probability.

**Reasons (SHAP).** For each input, ask: how much does the score change when this input becomes known, averaged over every order in which the inputs could be revealed? That average is the SHAP value. Start at the average loan (7%), add every SHAP value, and you land exactly on the score. That is why the waterfall bars always add up. A test checks it.

**Why there are two engines.** The LightGBM package needs a system library on Macs. To make sure the demo starts on any laptop, `PortableModel` reads the same trained trees with NumPy alone. Tests check that it gives the same scores as LightGBM, and the same reasons as the `shap` package.

**Whole percentages.** Scores are rounded before they are used. Officers see 71%, and ₹32,400 × 71% is exactly ₹23,004. More digits would suggest a precision the model does not have.

**Rupees at stake** is one line: `outstanding * probability`. It sets the order of calls. It is not an expected loss, because it ignores what could be recovered.

## 5. Words: `signals.py` and `drafts.py`

`RULES` is a table. Each rule has a family, a test and a sentence. To add a warning sign you add one row. `recommend()` checks the most specific case first and ends with "Call to check in".

No language model writes any text. The same loan always gets the same words, it costs nothing, and it works offline.

## 6. Import: `imports.py`

Each problem is either *fatal* (skip the row) or a *warning* (drop that one value). Good rows carry on. `validate()` works on whole columns: `flag(mask, ...)` takes True or False per row and records every True.

`transaction()` in `db.py` saves everything or nothing. If row 90 fails, rows 1 to 89 are undone too.

## 7. The server: `api.py` and `auth.py`

- `needs("approve")` runs before the function. A field officer who calls the approve address directly gets a 403, even though the button is hidden.
- `user.scope()` adds `org_id = ?` to every loan query, and `officer_id = ?` for field officers. This keeps organizations apart.
- **The human gate.** Only `decide()` can set a case to "approved". A test checks that a follow-up is refused before approval.
- Values always go in through `?`, never by joining strings, so typed text cannot become SQL.
- Passwords are stored as salted `scrypt` hashes. The login cookie cannot be read by JavaScript.

## 8. The screens: `frontend/src`

- **One source of truth.** The browser loads the loan list once. `snap(loan, month)` in `lib/risk.ts` gives one loan as it stood at any month end, and `summarize()` gives the headline numbers. Every page calls these two functions, so two pages cannot disagree.
- **After any change,** `useAction` in `lib/api.ts` refetches everything. Approve in one place, and the tracker, the bell and the case all update.
- **Cross-filtering** in `pages/Analytics.tsx`: one `filters` object, one filtered list, and every chart draws from that list.
- **PayStrip** in `ui/risk.tsx` is our signature. The line is the due date. Dots sink towards it as a loan goes quiet.

## Questions a judge may ask

**Is the 71% real?** Yes, the trained model gives it. Asha's inputs were chosen so that it lands on our deck's number.

**How accurate is it?** On real borrowers, unknown. On simulated ones, AUC 0.81. Our goal on real data is 0.75.

**Why not deep learning?** Tree models still do better on medium-sized tables, run on a laptop and are easier to explain.

**Could it be unfair?** Yes. We leave out gender, age, religion and address, but other inputs can stand in for them. So we compare flag rates across groups, and a person decides.

**What if it is wrong?** The worst result is an unnecessary phone call. It cannot reject a loan or change its terms.

**Who can see what?** Six roles, checked on the server. Auditors see masked names.
