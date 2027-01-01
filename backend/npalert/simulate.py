"""Simulated borrowers.

There is no public Indian microloan data with daily sales and call history, so
NPAlert simulates it and says so everywhere. Each borrower has a cash buffer.
Income shocks and extra loans drain it. Payment timing, call response and
missed EMIs all follow from that buffer, which is why warning signs show up
before the first missed payment.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

UNPAID = 30  # payment timing value meaning "not paid within the month"


@dataclass
class Panel:
    """Monthly history for many loans. Arrays are (loans, months)."""

    offset: np.ndarray  # days from due date: -5 early, 0 on the day, 30 unpaid
    dpd: np.ndarray  # days past due at month end
    income: np.ndarray  # monthly income in rupees
    txn: np.ndarray  # business credits count
    answer: np.ndarray  # share of calls answered, 0..1
    others: np.ndarray  # other active loans
    new_loan: np.ndarray  # 1 when an extra loan was taken that month
    emi: np.ndarray  # (loans,)
    other_emi: np.ndarray  # monthly EMI owed to other lenders
    prior_loans: np.ndarray  # (loans,) loans repaid before this one


def simulate(n: int, months: int, seed: int, stress: float = 1.0) -> Panel:
    """Simulate `n` loans for `months` months. `stress` scales shock frequency."""
    rng = np.random.default_rng(seed)
    inc0 = np.exp(rng.normal(np.log(17_000), 0.35, n))
    load = 0.06 + 0.34 * rng.beta(2.0, 3.2, n)
    emi = inc0 * load
    living = inc0 * rng.uniform(0.52, 0.80, n)
    buffer = inc0 * rng.uniform(0.15, 1.3, n)
    discipline = rng.normal(0, 1, n)
    prior = np.minimum(rng.poisson(1.4, n), 6)
    others = rng.binomial(2, 0.28, n).astype(float)
    other_emi = others * inc0 * rng.uniform(0.03, 0.09, n)
    base_answer = np.clip(rng.normal(0.84, 0.08, n), 0.5, 1.0)

    shock = np.zeros(n)
    recover = np.zeros(n)
    ar = np.zeros(n)
    arrears = np.zeros(n)
    since_shock = np.full(n, 99)
    out = {k: np.zeros((n, months)) for k in ("offset", "dpd", "income", "txn", "answer", "others", "new", "oemi")}

    for t in range(months):
        hit = rng.random(n) < 0.030 * stress
        shock = np.where(hit, np.maximum(shock, rng.uniform(0.15, 0.62, n)), shock * (1 - recover))
        recover = np.where(hit, rng.uniform(0.0, 0.30, n), recover)
        since_shock = np.where(hit, 0, since_shock + 1)
        ar = 0.55 * ar + rng.normal(0, 0.05, n)
        idx = np.clip((1 - shock) * (1 + ar), 0.15, 1.6)
        income = inc0 * idx

        # Borrowing to cover a gap is more likely just after a shock or with a thin buffer.
        thin = buffer < 0.35 * inc0
        new = rng.random(n) < 0.012 * stress + 0.10 * (since_shock <= 2) + 0.05 * thin
        others = others + new
        other_emi = other_emi + new * inc0 * rng.uniform(0.04, 0.16, n)
        buffer = buffer + new * inc0 * rng.uniform(0.2, 0.7, n)

        spend = living * np.where(buffer < 0.1 * inc0, 0.84, 1.0)
        # Events a lender never sees: a hospital bill drains the buffer, family help refills it.
        hidden_cost = (rng.random(n) < 0.055 * stress) * inc0 * rng.uniform(0.3, 1.5, n)
        family_help = (buffer < 0.2 * inc0) * (rng.random(n) < 0.16) * inc0 * rng.uniform(0.3, 1.2, n)
        buffer = np.minimum(buffer + income - spend - other_emi - hidden_cost + family_help, 1.5 * inc0)

        # How comfortably can this month's EMI be paid?
        cover = (buffer - emi) / inc0 + 0.06 * discipline
        p_miss = 1 / (1 + np.exp((cover + 0.10) * 9.0))
        missed = rng.random(n) < p_miss
        ease = np.tanh(np.clip(cover, -0.5, 2) * 1.7)
        offset = np.round(1.2 - 8.0 * ease + rng.normal(0, 2.0, n) - 0.9 * discipline)
        offset = np.clip(offset, -12, 14)
        offset = np.where(missed, UNPAID, offset)

        paid = ~missed
        buffer = buffer - emi * paid
        arrears = arrears + missed
        catch_up = paid & (arrears > 0) & (buffer > emi) & (rng.random(n) < 0.75)
        buffer = buffer - emi * catch_up
        arrears = np.maximum(arrears - catch_up, 0)
        buffer = np.maximum(buffer, -0.6 * inc0)
        dpd = np.where(arrears > 0, (arrears - 1) * 30 + rng.integers(3, 30, n), 0)

        strain = 1 / (1 + np.exp(cover * 5.0))
        out["offset"][:, t] = offset
        out["dpd"][:, t] = dpd
        out["income"][:, t] = income * (1 + rng.normal(0, 0.05, n))
        out["txn"][:, t] = np.maximum(np.round(46 * idx * (1 + rng.normal(0, 0.10, n))), 0)
        out["answer"][:, t] = np.clip(base_answer - 0.62 * strain + rng.normal(0, 0.14, n), 0.0, 1.0)
        out["others"][:, t] = others
        out["new"][:, t] = new
        out["oemi"][:, t] = other_emi

    return Panel(
        offset=out["offset"], dpd=out["dpd"], income=out["income"], txn=out["txn"], answer=out["answer"],
        others=out["others"], new_loan=out["new"], emi=emi, other_emi=out["oemi"], prior_loans=prior,
    )
