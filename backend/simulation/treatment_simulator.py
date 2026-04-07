"""
treatment_simulator.py

Runs the full simulation for a given patient + treatment + parameters.
Returns day-by-day results for tumor volume, side effects, and response metrics.

Supports:
  - Single treatment simulation (original)
  - Multi-treatment block scheduling with frequency-based sessions
  - Surgery (one-time volume reduction)
"""

import numpy as np
from .gompertz_model import GompertzParams, gompertz_volume
from .side_effects_model import (
    compute_side_effects,
    side_effects_overall_level,
    compute_combined_side_effects,
    get_tests_due,
)


# ── Kill rate calculations ─────────────────────────────────────────────────────

def _radiation_kill_rate(dose_gy: float, fractions: int) -> float:
    """
    kill_rate = 0.02 + (dose_gy / 74) × 0.05
    Effective net kill per day during treatment window.
    """
    return 0.02 + (dose_gy / 74.0) * 0.05


def _chemo_kill_rate(dose_mgm2: float, drug: str) -> float:
    """
    base_kill per drug × (dose_mgm2 / 75)
    """
    base = {"cisplatin": 0.025, "carboplatin": 0.020}.get(drug.lower(), 0.020)
    return base * (dose_mgm2 / 75.0)


def _immuno_kill_rate(agent: str) -> float:
    """Immunotherapy: slower but sustained kill."""
    base = {"pembrolizumab": 0.015, "nivolumab": 0.013}.get(agent.lower(), 0.013)
    return base


def _combined_kill_rate(params: dict) -> float:
    rad_kill   = _radiation_kill_rate(params.get("dose_gy", 54),
                                       params.get("fractions", 27))
    chemo_kill = _chemo_kill_rate(params.get("dose_mgm2", 60),
                                   params.get("drug", "carboplatin"))
    # 15% synergy bonus
    return (rad_kill + chemo_kill) * 1.15


# ── Main simulator (single treatment — backward compatible) ────────────────────

def simulate_treatment(patient_id: str,
                        treatment_type: str,
                        params: dict,
                        initial_volume: float,
                        days: int = 90) -> list[dict]:
    """
    Run day-by-day simulation for a single treatment.
    Backward compatible with existing API.
    """
    gompertz = GompertzParams(a=0.02, b=0.005)
    tt       = treatment_type.lower()

    # ── Kill rate ──────────────────────────────────────────────────────────────
    if tt == "radiation":
        kill_rate       = _radiation_kill_rate(params.get("dose_gy", 60),
                                                params.get("fractions", 30))
        treatment_start = 0
        treatment_end   = int(params.get("duration_weeks", 6) * 7)

    elif tt == "chemo":
        kill_rate       = _chemo_kill_rate(params.get("dose_mgm2", 75),
                                            params.get("drug", "carboplatin"))
        treatment_start = 0
        treatment_end   = params.get("cycles", 4) * 21

    elif tt == "immunotherapy":
        kill_rate       = _immuno_kill_rate(params.get("agent", "pembrolizumab"))
        treatment_start = 0
        treatment_end   = days   # continuous

    elif tt == "combined":
        kill_rate       = _combined_kill_rate(params)
        treatment_start = 0
        treatment_end   = int(params.get("duration_weeks", 5.5) * 7)

    elif tt == "surgery":
        # Surgery: one-time event, handled specially
        kill_rate       = 0.0
        treatment_start = 0
        treatment_end   = 0

    else:
        raise ValueError(f"Unknown treatment type: {treatment_type}")

    # ── Day-by-day simulation ─────────────────────────────────────────────────
    results = []
    V0      = initial_volume

    for day in range(days + 1):
        # Volume
        in_treatment = treatment_start <= day <= treatment_end

        if tt == "surgery" and day == treatment_start:
            # Surgery: instant volume reduction
            procedure = params.get("procedure", "lobectomy")
            removal_pct = 0.65 if procedure == "pneumonectomy" else 0.50
            V = V0 * (1.0 - removal_pct)
            V0_post = V  # reset baseline for post-op growth
        elif tt == "surgery" and day > treatment_start:
            # Post-surgery: slow regrowth from reduced volume
            V_at_ts = V0 * (1.0 - (0.65 if params.get("procedure") == "pneumonectomy" else 0.50))
            V = gompertz_volume(V_at_ts, day - treatment_start, gompertz)
        else:
            effective_a  = gompertz.a - (kill_rate if in_treatment else 0.0)
            t_since_start = day - treatment_start if day >= treatment_start else 0

            if day == 0:
                V = V0
            elif day < treatment_start:
                V = gompertz_volume(V0, day, gompertz)
            else:
                V_at_ts = gompertz_volume(V0, treatment_start, gompertz) if treatment_start > 0 else V0
                if effective_a == 0:
                    V = V_at_ts
                else:
                    exponent = (effective_a / gompertz.b) * (1.0 - np.exp(-gompertz.b * t_since_start))
                    V = max(V_at_ts * np.exp(exponent), 0.001)

        percent_change = round(((V - initial_volume) / initial_volume) * 100, 2)

        # Side effects
        effects = compute_side_effects(treatment_type, params, day)
        overall = side_effects_overall_level(effects)

        # Response category
        response = _categorise_response(percent_change, in_treatment)

        results.append({
            "day":                day,
            "volume":             round(float(V), 4),
            "percent_change":     percent_change,
            "side_effects":       effects,
            "side_effect_level":  overall,
            "in_treatment":       in_treatment,
            "response_category":  response,
        })

    return results


def _categorise_response(pct_change: float, in_treatment: bool) -> str:
    if pct_change <= -50:
        return "major_response"
    elif pct_change <= -30:
        return "partial_response"
    elif pct_change <= 0:
        return "stable_disease"
    elif pct_change <= 20:
        return "minimal_progression"
    else:
        return "progressive_disease"


# ── Compare all treatments ─────────────────────────────────────────────────────

DEFAULT_PARAMS = {
    "radiation": {
        "dose_gy": 60, "fractions": 30, "duration_weeks": 6
    },
    "chemo": {
        "dose_mgm2": 75, "cycles": 4, "drug": "carboplatin"
    },
    "immunotherapy": {
        "agent": "pembrolizumab", "frequency": "every_3_weeks"
    },
    "combined": {
        "dose_gy": 54, "fractions": 27, "duration_weeks": 5.5,
        "dose_mgm2": 60, "cycles": 3, "drug": "carboplatin"
    },
}


def compare_all_treatments(patient_id: str, initial_volume: float,
                            days: int = 90) -> dict:
    """
    Run all 4 treatments with default parameters and return comparison.
    """
    comparison = {}
    for tt, params in DEFAULT_PARAMS.items():
        sim = simulate_treatment(patient_id, tt, params, initial_volume, days)
        comparison[tt] = {
            "params":        params,
            "final_volume":  sim[-1]["volume"],
            "final_change":  sim[-1]["percent_change"],
            "response":      sim[-1]["response_category"],
            "max_side_effect": max(d["side_effect_level"] for d in sim),
            "timeline":      [d for d in sim if d["day"] % 10 == 0],
        }
    return comparison


# ── Multi-treatment scheduling ─────────────────────────────────────────────────

MULTI_KILL_RATES = {
    "radiation":     0.015,
    "chemo":         0.010,
    "immunotherapy": 0.008,
    "surgery":       0.000,  # surgery has instant volume reduction, not daily kill
    "combined":      0.020,
}

# Frequency patterns: returns True if a treatment session happens on `day`
def _is_session_day(frequency: str, day: int, start_day: int) -> bool:
    """Check if a treatment session occurs on this day based on frequency."""
    days_since_start = day - start_day
    if days_since_start < 0:
        return False

    freq = frequency.lower().replace(" ", "_")

    if freq in ("daily", "daily_5_days_week", "5_days_week"):
        # Monday-Friday pattern: skip weekends (day % 7 in [5, 6])
        return (day % 7) not in (5, 6)
    elif freq in ("every_21_days", "every_3_weeks"):
        return days_since_start % 21 == 0
    elif freq in ("every_6_weeks", "every_42_days"):
        return days_since_start % 42 == 0
    elif freq == "one_time":
        return day == start_day
    elif freq == "continuous":
        return True
    else:
        # Default: daily
        return True


def simulate_multi_treatment(patient_id: str,
                              blocks: list[dict],
                              initial_volume: float,
                              total_days: int = 90) -> list[dict]:
    """
    Simulates multiple treatment blocks day by day.
    Blocks can overlap — kill rates are additive (capped at 4%/day).
    Supports frequency-based session scheduling and surgery.
    """
    gompertz = GompertzParams(a=0.02, b=0.005)

    # Build day → active-blocks map (only on actual session days)
    day_blocks: dict[int, list[dict]] = {d: [] for d in range(total_days + 1)}
    day_all_blocks: dict[int, list[dict]] = {d: [] for d in range(total_days + 1)}

    for block in blocks:
        start = block["start_day"]
        end = min(block["end_day"], total_days)
        freq = block.get("frequency", "daily")
        tt = block["treatment_type"]

        for d in range(start, end + 1):
            # Track all blocks in range (for side effects + labeling)
            day_all_blocks[d].append(block)

            # Only add to active if session happens today
            if tt == "surgery":
                # Surgery is one-time on start_day
                if d == start:
                    day_blocks[d].append(block)
            elif _is_session_day(freq, d, start):
                day_blocks[d].append(block)

    timeline = []
    current_volume = initial_volume
    surgery_applied = False

    for day in range(total_days + 1):
        active_session = day_blocks[day]       # blocks with active session today
        active_range = day_all_blocks[day]     # all blocks covering today

        # Check for surgery
        surgery_block = None
        for b in active_session:
            if b["treatment_type"] == "surgery" and not surgery_applied:
                surgery_block = b
                break

        if surgery_block:
            # Apply surgery: instant volume reduction
            procedure = surgery_block.get("params", {}).get("procedure", "lobectomy")
            removal = 0.65 if procedure == "pneumonectomy" else 0.50
            current_volume = max(current_volume * (1.0 - removal), 0.1)
            surgery_applied = True
        else:
            # Gompertz natural growth for 1 day
            natural_volume = gompertz_volume(current_volume, 1, gompertz)

            # Combined kill rate from all active treatment sessions (not surgery)
            total_kill_rate = sum(
                MULTI_KILL_RATES.get(b["treatment_type"], 0.01)
                for b in active_session
                if b["treatment_type"] != "surgery"
            )
            total_kill_rate = min(total_kill_rate, 0.04)  # cap at 4%/day

            if active_session and total_kill_rate > 0:
                new_volume = natural_volume * (1 - total_kill_rate)
            else:
                new_volume = natural_volume

            current_volume = max(new_volume, 0.1)

        # Active treatment types for labeling
        active_types = list(set(b["treatment_type"] for b in active_range))
        session_types = list(set(b["treatment_type"] for b in active_session))

        # Combined side effects from all blocks in range
        side_fx = compute_combined_side_effects(active_range, day)

        # Response category
        pct_change = ((current_volume - initial_volume) / initial_volume) * 100
        response = _categorise_response(pct_change, len(active_session) > 0)

        # Determine in_treatment
        in_treatment = len(active_range) > 0

        # Combined kill rate for this day
        total_kill_rate = sum(
            MULTI_KILL_RATES.get(b["treatment_type"], 0.01)
            for b in active_session
            if b["treatment_type"] != "surgery"
        )

        timeline.append({
            "day":                   day,
            "volume":                round(current_volume, 3),
            "percent_change":        round(pct_change, 2),
            "active_treatments":     active_types,
            "session_treatments":    session_types,
            "in_treatment":          in_treatment,
            "response_category":     response,
            "side_effects":          side_fx["combined"],
            "side_effect_level":     side_fx["overall_level"],
            "per_treatment_effects": side_fx["per_treatment"],
            "toxicity_warning":      side_fx["combined_toxicity_warning"],
            "tests_due":             side_fx["tests_due"],
            "kill_rate":             round(min(total_kill_rate, 0.04), 4),
        })

    return timeline
