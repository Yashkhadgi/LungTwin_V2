"""
gompertz_model.py

Implements the Gompertz tumor growth model:
    V(t) = V0 × exp((a/b) × (1 - exp(-b × t)))

Parameters from NSCLC literature:
    a = 0.02 / day   (growth rate)
    b = 0.005 / day  (growth deceleration)
"""

import numpy as np
from dataclasses import dataclass


@dataclass
class GompertzParams:
    a: float = 0.02    # growth rate coefficient (day⁻¹)
    b: float = 0.005   # retardation coefficient (day⁻¹)


def gompertz_volume(V0: float, t: float,
                     params: GompertzParams = None) -> float:
    """
    V(t) = V0 × exp((a/b) × (1 − exp(−b × t)))
    Returns volume in cm³.
    """
    if params is None:
        params = GompertzParams()
    exponent = (params.a / params.b) * (1.0 - np.exp(-params.b * t))
    return V0 * np.exp(exponent)


def gompertz_with_treatment(V0: float,
                              t_array: np.ndarray,
                              kill_rate: float,
                              treatment_start: int = 0,
                              params: GompertzParams = None) -> np.ndarray:
    """
    Modified Gompertz with treatment effect (net kill rate reduces growth).

    V(t) = V0 × exp(((a - kill_rate) / b) × (1 − exp(−b × t)))   for t ≥ treatment_start

    If (a - kill_rate) < 0 the tumor shrinks.

    Returns array of volumes, one per day.
    """
    if params is None:
        params = GompertzParams()

    volumes = np.zeros(len(t_array))
    V_current = V0

    for i, t in enumerate(t_array):
        day = int(t)
        if day < treatment_start:
            # Pre-treatment: pure growth
            volumes[i] = gompertz_volume(V0, t, params)
        else:
            t_since_start = t - treatment_start
            effective_a   = params.a - kill_rate
            if effective_a == 0:
                volumes[i] = V_current
            else:
                exponent    = (effective_a / params.b) * (1.0 - np.exp(-params.b * t_since_start))
                volumes[i]  = V_current * np.exp(exponent) if i == treatment_start else volumes[i - 1] * np.exp(effective_a)

    # Simpler continuous approach (more stable):
    vols = []
    V = V0
    for i, t in enumerate(t_array):
        if t < treatment_start:
            V = gompertz_volume(V0, t, params)
        else:
            t_eff = t - treatment_start
            effective_a = params.a - kill_rate
            exponent    = (effective_a / params.b) * (1.0 - np.exp(-params.b * t_eff))
            V_at_start  = gompertz_volume(V0, treatment_start, params)
            V           = max(V_at_start * np.exp(exponent), 0.01)  # floor at 0.01 cm³
        vols.append(round(float(V), 4))

    return np.array(vols)


def generate_growth_curve(V0: float, days: int = 90,
                           params: GompertzParams = None) -> list[dict]:
    """
    Generate untreated growth curve data points.
    """
    if params is None:
        params = GompertzParams()
    t_array = np.arange(0, days + 1, dtype=float)
    volumes = [gompertz_volume(V0, t, params) for t in t_array]
    return [{"day": int(t), "volume": round(v, 4)} for t, v in zip(t_array, volumes)]
