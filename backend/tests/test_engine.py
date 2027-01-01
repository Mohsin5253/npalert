import json

import numpy as np
import pytest

from ml.train import make_dataset
from npalert.engine import RiskEngine, rupees_at_stake
from npalert.features import EXCLUDED, FEATURE_NAMES, build_features


@pytest.fixture(scope="module")
def data():
    return make_dataset(800, seed=99)[FEATURE_NAMES]


def test_portable_engine_matches_lightgbm(data):
    a, b = RiskEngine("native").score(data), RiskEngine("portable").score(data)
    assert np.array_equal(a["p"], b["p"]) and np.array_equal(a["lo"], b["lo"]) and np.array_equal(a["hi"], b["hi"])
    assert np.abs(a["points"] - b["points"]).max() < 1e-6


def test_portable_reasons_match_the_shap_package(data):
    shap = pytest.importorskip("shap")
    values = np.asarray(shap.TreeExplainer(RiskEngine("native").native[0]).shap_values(data))
    values = values[-1] if values.ndim == 3 else values
    _, phi = RiskEngine("portable").portable[0].explain(data.to_numpy(float))
    assert np.abs(values - phi).max() < 1e-9


def test_reasons_add_up_to_the_score(data):
    r = RiskEngine("portable").score(data)
    assert np.allclose(r["base"] * 100 + r["points"].sum(axis=1), r["p"] * 100)


def test_worse_inputs_never_lower_the_risk(data):
    engine = RiskEngine("portable")
    base = engine.score(data)["p"]
    worse = data.copy()
    worse["income_change"] = worse["income_change"] - 20
    worse["obligation_ratio"] = worse["obligation_ratio"] + 0.15
    assert (engine.score(worse)["p"] >= base).all()


def test_protected_traits_are_not_inputs():
    joined = " ".join(FEATURE_NAMES)
    assert not any(word in joined for word in ("gender", "age_", "religion", "caste", "name", "branch", "occupation"))
    assert "Gender" in EXCLUDED


@pytest.mark.parametrize("owed,p,stake", [(32_400, .71, 23_004), (38_000, .58, 22_040), (24_500, .82, 20_090), (41_000, .44, 18_040)])
def test_rupees_at_stake_matches_the_deck(owed, p, stake):
    assert rupees_at_stake(owed, p) == stake


def test_missing_values_are_accepted(data):
    gappy = data.copy()
    gappy[["income_change", "answer_rate", "obligation_ratio"]] = np.nan
    assert np.isfinite(RiskEngine("portable").score(gappy)["p"]).all()
