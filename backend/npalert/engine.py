"""Scores loans with the trained LightGBM model and explains each score.

Two interchangeable engines read the same model file:

* native   - the `lightgbm` package, when it is installed
* portable - the NumPy tree reader below, when it is not

The portable engine exists because LightGBM needs a system library (libomp) on
macOS. The demo must start on any laptop, so it must not depend on that. Tests
check that both engines agree with each other and with the `shap` package.
"""
from __future__ import annotations

import json
import math
import os
from functools import lru_cache
from pathlib import Path
from typing import List, Optional, Tuple

import numpy as np

from .features import FEATURE_NAMES

ARTIFACTS = Path(__file__).resolve().parent.parent / "ml" / "artifacts"


def sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-x))


class PortableModel:
    """Evaluates a dumped LightGBM model and its exact TreeSHAP values in NumPy."""

    def __init__(self, dump: dict):
        self.n_features = len(FEATURE_NAMES)
        # Each leaf becomes (value, [splits on the path]), which is all SHAP needs.
        self.trees: List[List[Tuple[float, list]]] = []
        for info in dump["tree_info"]:
            leaves: List[Tuple[float, list]] = []
            self._walk(info["tree_structure"], [], leaves)
            self.trees.append(leaves)
        self.base = sum(
            value * math.prod(step[4] for step in path) for leaves in self.trees for value, path in leaves
        )

    def _walk(self, node: dict, path: list, leaves: list) -> None:
        if "leaf_value" in node:
            leaves.append((node["leaf_value"], path))
            return
        total = node["internal_count"]
        for side, goes_left in (("left_child", True), ("right_child", False)):
            child = node[side]
            count = child.get("internal_count", child.get("leaf_count"))
            step = (node["split_feature"], node["threshold"], goes_left,
                    (node["missing_type"] == "NaN", node["default_left"]), count / total)
            self._walk(child, path + [step], leaves)

    @staticmethod
    def _follows(x: np.ndarray, step: tuple) -> np.ndarray:
        feature, threshold, goes_left, (nan_aware, default_left), _ = step
        v = x[:, feature]
        nan = np.isnan(v)
        left = np.where(nan, default_left if nan_aware else 0.0 <= threshold, v <= threshold)
        return left if goes_left else ~left

    def explain(self, x: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
        """Return (raw score, SHAP value per feature), both in log-odds."""
        n = len(x)
        phi = np.zeros((n, self.n_features))
        for leaves in self.trees:
            for value, path in leaves:
                # Merge repeated splits on one feature: `hit` = row satisfies all of
                # them, `share` = fraction of training rows that would.
                hit: dict = {}
                share: dict = {}
                for step in path:
                    ok = self._follows(x, step).astype(float)
                    f = step[0]
                    hit[f] = hit.get(f, 1.0) * ok
                    share[f] = share.get(f, 1.0) * step[4]
                feats = list(hit)
                m = len(feats)
                for j in feats:
                    # poly[k] sums, over subsets of size k of the other features,
                    # the chance of reaching this leaf when only that subset is known.
                    poly = [np.ones(n)]
                    for i in feats:
                        if i == j:
                            continue
                        nxt = [np.zeros(n) for _ in range(len(poly) + 1)]
                        for k, c in enumerate(poly):
                            nxt[k] = nxt[k] + c * share[i]
                            nxt[k + 1] = nxt[k + 1] + c * hit[i]
                        poly = nxt
                    weight = sum(
                        c * math.factorial(k) * math.factorial(m - 1 - k) / math.factorial(m)
                        for k, c in enumerate(poly)
                    )
                    phi[:, j] += value * (hit[j] - share[j]) * weight
        return self.base + phi.sum(axis=1), phi

    def raw(self, x: np.ndarray) -> np.ndarray:
        score = np.zeros(len(x))
        for leaves in self.trees:
            for value, path in leaves:
                ok = np.ones(len(x), dtype=bool)
                for step in path:
                    ok &= self._follows(x, step)
                score += value * ok
        return score


class RiskEngine:
    def __init__(self, prefer: str = "auto"):
        self.card = json.loads((ARTIFACTS / "model_card.json").read_text(encoding="utf-8"))
        self.version: str = self.card["version"]
        self.native = None
        if prefer in ("auto", "native"):
            try:
                import lightgbm as lgb

                self.native = [lgb.Booster(model_file=str(p)) for p in self._files("txt")]
            except Exception:  # missing package or missing libomp: both mean "not available"
                if prefer == "native":
                    raise
        if self.native is None:
            self.portable = [PortableModel(json.loads(p.read_text())) for p in self._files("json")]
        self.name = "LightGBM (native)" if self.native else "LightGBM model, portable NumPy reader"

    @staticmethod
    def _files(ext: str) -> List[Path]:
        return [ARTIFACTS / f"model_main.{ext}"] + [ARTIFACTS / f"model_bag{i}.{ext}" for i in range(4)]

    def score(self, features) -> dict:
        """Score a feature frame.

        Returns whole-percent probabilities. More digits would suggest a
        precision the model does not have, and rupees at stake is calculated
        from the same published number an officer sees.
        """
        x = features[FEATURE_NAMES].to_numpy(dtype=float)
        if len(x) == 0:
            return {"p": np.zeros(0), "lo": np.zeros(0), "hi": np.zeros(0), "points": np.zeros((0, x.shape[1])), "base": self.base_rate}
        if self.native:
            contrib = self.native[0].predict(x, pred_contrib=True)
            phi, base = contrib[:, :-1], float(contrib[0, -1])
            raws = [contrib.sum(axis=1)] + [b.predict(x, raw_score=True) for b in self.native[1:]]
        else:
            raw, phi = self.portable[0].explain(x)
            base = self.portable[0].base
            raws = [raw] + [m.raw(x) for m in self.portable[1:]]
        probs = np.stack([sigmoid(r) for r in raws])
        p = np.clip(np.round(probs[0], 2), 0.01, 0.99)
        # Re-express log-odds contributions as percentage points that add up exactly
        # from the base rate to the score.
        p0 = sigmoid(np.array(base))
        total = phi.sum(axis=1)
        scale = np.where(np.abs(total) > 1e-9, (p - p0) / np.where(np.abs(total) > 1e-9, total, 1), p0 * (1 - p0))
        return {
            "p": p,
            "lo": np.clip(np.round(probs.min(axis=0), 2), 0.01, 0.99),
            "hi": np.clip(np.round(probs.max(axis=0), 2), 0.01, 0.99),
            "points": phi * scale[:, None] * 100,
            "base": float(p0),
        }

    @property
    def base_rate(self) -> float:
        return float(self.card["base_probability"])


@lru_cache(maxsize=1)
def get_engine() -> RiskEngine:
    return RiskEngine(os.getenv("NPALERT_ENGINE", "auto"))


def rupees_at_stake(outstanding: float, probability: Optional[float]) -> float:
    """Risk-weighted exposure: amount owed x chance of NPA. A ranking aid, not expected loss."""
    return 0.0 if probability is None else round(outstanding * probability, 2)
