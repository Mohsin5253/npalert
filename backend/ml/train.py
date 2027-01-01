"""Train the NPAlert risk model.  Run from backend/:  python -m ml.train

Trains on SIMULATED loans, because the Home Credit data named in the pitch is
not bundled here. Every metric it writes is therefore labelled as simulated.
To train on real data, replace `make_dataset` with a loader that returns the
same columns (see npalert/features.py) plus `label`, `borrower` and `days_to_npa`.
"""
from __future__ import annotations

import json
import warnings
from datetime import date

import lightgbm as lgb
import numpy as np
import pandas as pd
import shap
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit

from npalert.engine import ARTIFACTS, sigmoid
from npalert.features import FEATURE_NAMES, FEATURES, build_features, records_at
from npalert.simulate import simulate

warnings.filterwarnings("ignore", message="LightGBM binary classifier")

HORIZON = 9  # months ahead
AS_OF = 11  # index of the scoring month; 12 months of history are visible
PARAMS = dict(
    objective="binary", learning_rate=0.05, num_leaves=12, max_depth=5, min_data_in_leaf=120,
    feature_fraction=0.8, bagging_fraction=0.8, bagging_freq=1, lambda_l2=5.0,
    monotone_constraints=[FEATURES[f][2] for f in FEATURE_NAMES],
    seed=44, deterministic=True, force_row_wise=True, num_threads=2, verbose=-1,
)


def make_dataset(n: int, seed: int) -> pd.DataFrame:
    panel = simulate(n, AS_OF + 1 + HORIZON, seed)
    rng = np.random.default_rng(seed)
    records = records_at(panel, AS_OF, seed)
    # Real exports have gaps, so the model must see gaps while training.
    for cols in (["monthly_income", "income_change_pct"], ["txn_change_pct"], ["calls_attempted", "calls_answered"], ["other_loans", "other_emi"]):
        records.loc[rng.random(n) < 0.06, cols] = np.nan
    data = build_features(records)
    future = panel.dpd[:, AS_OF + 1:]
    bad = future > 90
    data["label"] = bad.any(axis=1).astype(int)
    data["days_to_npa"] = np.where(bad.any(axis=1), (bad.argmax(axis=1) + 1) * 30, np.nan)
    missed = future > 0
    data["days_to_miss"] = np.where(missed.any(axis=1), (missed.argmax(axis=1) + 1) * 30, np.nan)
    data["borrower"] = rng.integers(0, int(n * 0.85), n)  # some borrowers hold two loans
    return data[panel.dpd[:, AS_OF] <= 90].reset_index(drop=True)  # already-NPA loans are not predictions


def quantile_bins(values: pd.Series) -> dict:
    """Reference distribution used later to measure drift (PSI)."""
    v = values.dropna().to_numpy().round(6)  # same rounding as the stored edges
    edges = np.unique(np.quantile(v, np.linspace(0, 1, 9))[1:-1])
    share = np.bincount(np.searchsorted(edges, v, side="left"), minlength=len(edges) + 1) / len(v)
    return {"edges": edges.round(6).tolist(), "share": share.round(6).tolist()}


def main() -> None:
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    data = make_dataset(60_000, seed=2026)
    x, y = data[FEATURE_NAMES], data["label"]
    train_idx, test_idx = next(GroupShuffleSplit(1, test_size=0.25, random_state=44).split(x, y, data["borrower"]))
    overlap = set(data.loc[train_idx, "borrower"]) & set(data.loc[test_idx, "borrower"])
    assert not overlap, "a borrower appears in both train and test"
    train, test = data.iloc[train_idx], data.iloc[test_idx]

    main_model = lgb.train(PARAMS, lgb.Dataset(train[FEATURE_NAMES], train["label"]), 160)
    boosters = [("main", main_model)]
    # Four more models on resampled borrowers. Their spread is the uncertainty range shown in the app.
    groups = train["borrower"].unique()
    for i in range(4):
        rng = np.random.default_rng(100 + i)
        chosen = pd.Series(rng.choice(groups, len(groups))).value_counts()
        weight = train["borrower"].map(chosen).fillna(0)
        keep = weight > 0
        ds = lgb.Dataset(train.loc[keep, FEATURE_NAMES], train.loc[keep, "label"], weight=weight[keep])
        boosters.append((f"bag{i}", lgb.train({**PARAMS, "seed": 100 + i}, ds, 160)))
    for name, booster in boosters:
        booster.save_model(str(ARTIFACTS / f"model_{name}.txt"))
        (ARTIFACTS / f"model_{name}.json").write_text(json.dumps(booster.dump_model()))

    p = main_model.predict(test[FEATURE_NAMES])
    performing = (test["dpd"] == 0).to_numpy()
    yt = test["label"].to_numpy()

    def recall_top(mask: np.ndarray, share: float = 0.10) -> float:
        order = np.argsort(-p[mask])[: int(mask.sum() * share)]
        return float(yt[mask][order].sum() / yt[mask].sum())

    top = np.zeros(len(test), bool)
    perf_idx = np.where(performing)[0]
    top[perf_idx[np.argsort(-p[perf_idx])[: int(len(perf_idx) * 0.10)]]] = True
    caught = test[top & (yt == 1)]

    explainer = shap.TreeExplainer(main_model)
    sample = test[FEATURE_NAMES].sample(4000, random_state=1)
    values = np.asarray(explainer.shap_values(sample))
    values = values[-1] if values.ndim == 3 else values
    bins = np.linspace(0, 1, 11)
    which = np.clip(np.digitize(p, bins) - 1, 0, 9)
    calibration = [
        {"predicted": round(float(p[which == b].mean()), 3), "observed": round(float(yt[which == b].mean()), 3), "loans": int((which == b).sum())}
        for b in range(10) if (which == b).sum() >= 25
    ]
    base = float(np.ravel(explainer.expected_value)[-1])
    card = {
        "version": "npalert-lgbm-1.0.0",
        "trained_on": date.today().isoformat(),
        "data": "simulated",
        "horizon_months": HORIZON,
        "rows": {"train": len(train), "test": len(test), "borrowers_in_both": 0},
        "base_probability": round(float(sigmoid(np.array(base))), 4),
        "default_rate": {"all": round(float(y.mean()), 4), "performing": round(float(yt[performing].mean()), 4)},
        "metrics": {
            "auc_all": round(float(roc_auc_score(yt, p)), 3),
            "auc_performing": round(float(roc_auc_score(yt[performing], p[performing])), 3),
            "pr_auc_performing": round(float(average_precision_score(yt[performing], p[performing])), 3),
            "recall_top10_all": round(recall_top(np.ones(len(test), bool)), 3),
            "recall_top10_performing": round(recall_top(performing), 3),
            "brier": round(float(brier_score_loss(yt, p)), 4),
            "median_days_to_npa": float(caught["days_to_npa"].median()),
            "median_days_to_first_miss": float(caught["days_to_miss"].median()),
        },
        "calibration": calibration,
        "importance": sorted(
            ({"feature": f, "label": FEATURES[f][0], "family": FEATURES[f][1], "value": round(float(v), 4)}
             for f, v in zip(FEATURE_NAMES, np.abs(values).mean(axis=0))), key=lambda r: -r["value"]),
        "reference": {f: quantile_bins(train.loc[train["dpd"] == 0, f]) for f in FEATURE_NAMES},
        "reference_scores": quantile_bins(pd.Series(np.round(p[performing], 2))),
        "params": {k: PARAMS[k] for k in ("learning_rate", "num_leaves", "max_depth", "min_data_in_leaf", "lambda_l2")} | {"trees": 160},
        "libraries": {"lightgbm": lgb.__version__, "shap": shap.__version__, "pandas": pd.__version__, "numpy": np.__version__},
    }
    (ARTIFACTS / "model_card.json").write_text(json.dumps(card, indent=2))
    print(json.dumps({k: card[k] for k in ("rows", "default_rate", "metrics", "base_probability")}, indent=2))
    print([(r["feature"], r["value"]) for r in card["importance"]])


if __name__ == "__main__":
    main()
