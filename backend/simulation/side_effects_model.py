"""
side_effects_model.py

Computes side effect scores (0–10 scale) for each treatment type
given dose parameters. Effects scale with dose and accumulate over time.

Includes:
  - Per-treatment side effects (radiation, chemo, immunotherapy, surgery)
  - Combined multi-treatment side effects
  - Clinical test scheduling
"""

from dataclasses import dataclass, field
from typing import Optional
import numpy as np


# ─── Clinical test schedules ──────────────────────────────────────────────────

CLINICAL_TESTS = {
    "chemo": [
        {"test": "CBC (Complete Blood Count)", "frequency": "every_21_days",
         "description": "White blood cell, red blood cell, platelet counts"},
        {"test": "KFT/LFT (Kidney & Liver Function)", "frequency": "every_21_days",
         "description": "Kidney and liver function before each cycle"},
        {"test": "Weight Measurement", "frequency": "every_21_days",
         "description": "Monitor weight changes during treatment"},
    ],
    "radiation": [
        {"test": "CT Scan (Tumor Position)", "frequency": "weekly",
         "description": "Weekly CT to verify tumor position for beam targeting"},
        {"test": "Skin Assessment", "frequency": "weekly",
         "description": "Check radiation dermatitis on chest wall"},
        {"test": "Respiratory Rate", "frequency": "weekly",
         "description": "Monitor for radiation pneumonitis"},
    ],
    "immunotherapy": [
        {"test": "NGS / Genetic Testing", "frequency": "at_start",
         "description": "Baseline mutation and biomarker profiling"},
        {"test": "PD-L1 Level", "frequency": "at_start",
         "description": "PD-L1 protein expression level"},
        {"test": "Thyroid Panel", "frequency": "monthly",
         "description": "Monitor for autoimmune thyroiditis"},
        {"test": "Organ Inflammation Panel", "frequency": "monthly",
         "description": "Check for autoimmune reactions in organs"},
    ],
    "surgery": [
        {"test": "PFTs (Pulmonary Function Tests)", "frequency": "pre_op",
         "description": "Assess lung capacity before surgery"},
        {"test": "ECG / Echocardiogram", "frequency": "pre_op",
         "description": "Cardiac clearance for surgery"},
        {"test": "Vitals Monitoring", "frequency": "daily_post_op",
         "description": "SpO2, HR, BP monitoring post-surgery"},
    ],
}


def get_tests_due(treatment_type: str, day: int, start_day: int = 0) -> list[str]:
    """Return list of clinical test names due on the given day."""
    tests_due = []
    tt = treatment_type.lower()
    tests = CLINICAL_TESTS.get(tt, [])
    days_since_start = day - start_day

    for t in tests:
        freq = t["frequency"]
        if freq == "every_21_days" and days_since_start >= 0 and days_since_start % 21 == 0:
            tests_due.append(t["test"])
        elif freq == "weekly" and days_since_start >= 0 and days_since_start % 7 == 0:
            tests_due.append(t["test"])
        elif freq == "monthly" and days_since_start >= 0 and days_since_start % 30 == 0:
            tests_due.append(t["test"])
        elif freq == "at_start" and day == start_day:
            tests_due.append(t["test"])
        elif freq == "pre_op" and day == start_day:
            tests_due.append(t["test"])
        elif freq == "daily_post_op" and days_since_start >= 0 and days_since_start <= 14:
            tests_due.append(t["test"])

    return tests_due


# ─── Radiation side effects ───────────────────────────────────────────────────
def radiation_side_effects(dose_gy: float, fractions: int,
                            duration_weeks: float, day: int) -> dict:
    """
    Side effects ramp up during treatment, peak near end, then slowly resolve.
    Medically accurate: skin_burns (radiation dermatitis), lung_inflammation
    (radiation pneumonitis), esophagitis, dry_cough, fatigue.
    """
    dose_factor   = dose_gy / 74.0          # normalise to max dose
    total_days    = duration_weeks * 7
    progress      = min(day / max(total_days, 1), 1.0)

    # Fatigue peaks at end of treatment, then 50% recovery by day 90
    fatigue_peak  = 3.0 + dose_factor * 5.0
    if day <= total_days:
        fatigue   = fatigue_peak * progress
    else:
        recovery  = (day - total_days) / 30.0
        fatigue   = max(fatigue_peak * (1.0 - 0.5 * min(recovery, 1.0)), 0.5)

    skin_burns    = min(2.0 + dose_factor * 3.0, 10.0) * min(progress * 1.2, 1.0)
    lung_inflammation = dose_factor * 4.0 * min(progress + 0.1, 1.0)
    esophagitis   = dose_factor * 3.5 * min(progress * 1.5, 1.0)
    dry_cough     = dose_factor * 2.5 * min(progress * 1.3, 1.0)

    return {
        "fatigue":            round(min(fatigue, 10), 2),
        "skin_burns":         round(min(skin_burns, 10), 2),
        "lung_inflammation":  round(min(lung_inflammation, 10), 2),
        "esophagitis":        round(min(esophagitis, 10), 2),
        "dry_cough":          round(min(dry_cough, 10), 2),
    }


# ─── Chemo side effects ───────────────────────────────────────────────────────
def chemo_side_effects(dose_mgm2: float, cycles: int,
                        drug: str, day: int) -> dict:
    """
    Cyclical pattern: spikes after each infusion (~every 21 days), then recovers.
    Medically accurate: hair_loss (alopecia), immune_drop, nausea, weight_loss, fatigue.
    """
    cycle_length  = 21  # days
    dose_factor   = dose_mgm2 / 100.0
    drug_mult     = 1.1 if drug == "cisplatin" else 0.9   # cisplatin is harsher

    # Which cycle are we in?
    current_cycle = min(day // cycle_length, cycles - 1)
    days_into_cycle = day % cycle_length
    # Peak at days 3-7 post infusion, nadir by day 14
    cycle_curve   = np.exp(-((days_into_cycle - 5) ** 2) / 30)

    nausea        = dose_factor * drug_mult * 7.0 * cycle_curve
    hair_loss     = dose_factor * 6.0 * min((day / 21), 1.0)   # accumulates
    fatigue       = dose_factor * drug_mult * 5.0 * (0.3 + 0.7 * cycle_curve)
    immune_drop   = dose_factor * drug_mult * 6.5 * (0.5 + 0.5 * cycle_curve)
    weight_loss   = dose_factor * 3.0 * min(day / 60.0, 1.0)   # gradual

    return {
        "nausea":       round(min(nausea, 10), 2),
        "hair_loss":    round(min(hair_loss, 10), 2),
        "fatigue":      round(min(fatigue, 10), 2),
        "immune_drop":  round(min(immune_drop, 10), 2),
        "weight_loss":  round(min(weight_loss, 10), 2),
    }


# ─── Immunotherapy side effects ───────────────────────────────────────────────
def immuno_side_effects(agent: str, day: int) -> dict:
    """
    Immunotherapy: generally mild but can have delayed immune reactions.
    Medically accurate: auto_immune_reaction, skin_rash, flu_symptoms, fatigue.
    """
    agent_factor = 1.1 if agent == "pembrolizumab" else 1.0
    # Slow ramp over first 60 days
    ramp  = min(day / 60.0, 1.0)

    fatigue           = agent_factor * 2.5 * ramp
    auto_immune       = agent_factor * 1.5 * ramp
    skin_rash         = agent_factor * 2.0 * ramp * (1 + 0.2 * np.sin(day / 14))
    flu_symptoms      = agent_factor * 1.8 * ramp * (1 + 0.3 * np.sin(day / 14))

    return {
        "fatigue":              round(min(fatigue, 10), 2),
        "auto_immune_reaction": round(min(auto_immune, 10), 2),
        "skin_rash":            round(min(skin_rash, 10), 2),
        "flu_symptoms":         round(min(flu_symptoms, 10), 2),
    }


# ─── Surgery side effects ─────────────────────────────────────────────────────
def surgery_side_effects(procedure: str, day: int, surgery_day: int = 0) -> dict:
    """
    Surgical intervention: lobectomy or pneumonectomy.
    One-time event with long recovery. Permanent lung capacity reduction.
    """
    days_post_op = max(day - surgery_day, 0)
    is_pneumonectomy = procedure.lower() == "pneumonectomy"
    severity_mult = 1.5 if is_pneumonectomy else 1.0

    if day < surgery_day:
        # Pre-op: no side effects
        return {
            "lung_capacity_drop": 0.0,
            "post_op_pain": 0.0,
            "stamina_loss": 0.0,
            "fatigue": 0.0,
        }

    # Lung capacity: permanent drop, slight adaptation over months
    base_capacity_drop = 6.0 if is_pneumonectomy else 3.5
    adaptation = min(days_post_op / 90.0, 0.3)  # max 30% adaptation
    lung_capacity_drop = base_capacity_drop * (1.0 - adaptation)

    # Post-op pain: peaks day 1-3, resolves over 4-6 weeks
    if days_post_op <= 3:
        post_op_pain = 8.0 * severity_mult
    elif days_post_op <= 14:
        post_op_pain = 8.0 * severity_mult * (1.0 - (days_post_op - 3) / 11.0 * 0.5)
    elif days_post_op <= 42:
        post_op_pain = 4.0 * severity_mult * (1.0 - (days_post_op - 14) / 28.0 * 0.7)
    else:
        post_op_pain = max(1.0 * severity_mult * (1.0 - (days_post_op - 42) / 48.0), 0.3)

    # Stamina: drops sharply, recovers partially over weeks
    if days_post_op <= 7:
        stamina_loss = 7.0 * severity_mult
    elif days_post_op <= 30:
        stamina_loss = 7.0 * severity_mult * (1.0 - (days_post_op - 7) / 23.0 * 0.4)
    else:
        stamina_loss = max(4.0 * severity_mult * (1.0 - (days_post_op - 30) / 60.0 * 0.5), 1.5)

    # Fatigue: high initially, gradual recovery
    if days_post_op <= 14:
        fatigue = 6.0 * severity_mult
    else:
        fatigue = max(6.0 * severity_mult * (1.0 - (days_post_op - 14) / 76.0 * 0.6), 1.0)

    return {
        "lung_capacity_drop": round(min(lung_capacity_drop, 10), 2),
        "post_op_pain":       round(min(post_op_pain, 10), 2),
        "stamina_loss":       round(min(stamina_loss, 10), 2),
        "fatigue":            round(min(fatigue, 10), 2),
    }


# ─── Combined (legacy chemo-radiation) ───────────────────────────────────────
def combined_side_effects(dose_gy: float, fractions: int, duration_weeks: float,
                           dose_mgm2: float, cycles: int, drug: str,
                           day: int) -> dict:
    """
    Combined chemo-radiation: additive (capped at 10 per effect).
    Kept for backward compatibility.
    """
    rad   = radiation_side_effects(dose_gy, fractions, duration_weeks, day)
    chemo = chemo_side_effects(dose_mgm2, cycles, drug, day)

    combined = {
        "fatigue":            min(rad["fatigue"] + chemo["fatigue"], 10),
        "nausea":             chemo["nausea"],
        "skin_burns":         rad["skin_burns"],
        "lung_inflammation":  rad["lung_inflammation"],
        "esophagitis":        rad["esophagitis"],
        "hair_loss":          chemo["hair_loss"],
        "immune_drop":       chemo["immune_drop"],
    }
    return {k: round(v, 2) for k, v in combined.items()}


# ─── Unified interface ────────────────────────────────────────────────────────
def compute_side_effects(treatment_type: str, params: dict, day: int) -> dict:
    """
    Dispatch to the correct model.
    Returns dict of side_effect_name → score (0–10).
    """
    tt = treatment_type.lower()

    if tt == "radiation":
        return radiation_side_effects(
            dose_gy        = params.get("dose_gy", 60),
            fractions      = params.get("fractions", 30),
            duration_weeks = params.get("duration_weeks", 6),
            day            = day,
        )
    elif tt == "chemo":
        return chemo_side_effects(
            dose_mgm2 = params.get("dose_mgm2", 75),
            cycles    = params.get("cycles", 4),
            drug      = params.get("drug", "carboplatin"),
            day       = day,
        )
    elif tt == "immunotherapy":
        return immuno_side_effects(
            agent = params.get("agent", "pembrolizumab"),
            day   = day,
        )
    elif tt == "surgery":
        return surgery_side_effects(
            procedure   = params.get("procedure", "lobectomy"),
            day         = day,
            surgery_day = params.get("surgery_day", 0),
        )
    elif tt == "combined":
        return combined_side_effects(
            dose_gy        = params.get("dose_gy", 54),
            fractions      = params.get("fractions", 27),
            duration_weeks = params.get("duration_weeks", 5.5),
            dose_mgm2      = params.get("dose_mgm2", 60),
            cycles         = params.get("cycles", 3),
            drug           = params.get("drug", "carboplatin"),
            day            = day,
        )
    else:
        raise ValueError(f"Unknown treatment type: {treatment_type}")


def side_effects_overall_level(effects: dict) -> float:
    """Return 0-10 overall severity from individual effects."""
    if not effects:
        return 0.0
    return round(min(max(effects.values()), 10), 2)


# ─── Combined multi-treatment side effects ────────────────────────────────────

def compute_combined_side_effects(
    active_blocks: list[dict],
    day: int,
) -> dict:
    """
    Compute combined side effects from multiple active treatment blocks.

    Parameters
    ----------
    active_blocks : list of dicts with keys: treatment_type, params, start_day
    day           : current simulation day

    Returns
    -------
    {
        "combined": { symptom: score, ... },
        "per_treatment": { treatment_type: { symptom: score, ... }, ... },
        "combined_toxicity_warning": bool,
        "tests_due": [ "CBC", "CT Scan", ... ],
        "overall_level": float
    }
    """
    per_treatment = {}
    combined = {}
    all_tests_due = []

    for block in active_blocks:
        tt = block["treatment_type"]
        params = block.get("params", {})
        start_day = block.get("start_day", 0)

        # For surgery, pass surgery_day
        if tt == "surgery":
            params = {**params, "surgery_day": start_day}

        # Compute per-treatment effects
        effects = compute_side_effects(tt, params, day)
        per_treatment[tt] = effects

        # Add to combined (additive, capped at 10)
        for symptom, score in effects.items():
            combined[symptom] = min(10.0, combined.get(symptom, 0.0) + score)

        # Gather tests due
        tests = get_tests_due(tt, day, start_day)
        all_tests_due.extend(tests)

    # Round combined values
    combined = {k: round(v, 2) for k, v in combined.items()}

    # Check toxicity warning
    warning = any(v > 7.0 for v in combined.values())

    overall = side_effects_overall_level(combined)

    return {
        "combined": combined,
        "per_treatment": per_treatment,
        "combined_toxicity_warning": warning,
        "tests_due": list(set(all_tests_due)),  # deduplicate
        "overall_level": overall,
    }
