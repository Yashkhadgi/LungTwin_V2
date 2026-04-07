"""
radiomics_extractor.py

Extracts PyRadiomics features from CT + GTV mask.
Returns a flat dict of feature_name → float value.
Also computes a simplified clinical staging estimate.
"""

import os
import logging
import numpy as np
import SimpleITK as sitk

# suppress radiomics verbosity
logging.getLogger("radiomics").setLevel(logging.ERROR)

from radiomics import featureextractor

from .dicom_processor import load_ct_volume, resample_to_isotropic
from .segmentation_extractor import extract_gtv_mask

FEATURES_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data", "features")
os.makedirs(FEATURES_DIR, exist_ok=True)


# ── PyRadiomics settings ─────────────────────────────────────────────────────
_EXTRACTOR_PARAMS = {
    "imageType": {"Original": {}},
    "featureClass": {
        "shape":       {},
        "firstorder":  {},
        "glcm":        {"distances": [1]},
        "glrlm":       {},
        "glszm":       {},
    },
    "setting": {
        "binWidth": 25,
        "resampledPixelSpacing": None,   # we pre-resample
        "interpolator": "sitkBSpline",
        "label": 1,
        "minimumROISize": 10,
        "geometryTolerance": 1e-4,
    },
}


def extract_radiomics(patient_id: str, force: bool = False) -> dict:
    """
    Extract radiomics features for patient_id.
    Returns dict with all PyRadiomics features + derived clinical values.
    Results are cached in data/features/.
    """
    cache_path = os.path.join(FEATURES_DIR, f"{patient_id}_features.npy")

    if not force and os.path.exists(cache_path):
        return dict(np.load(cache_path, allow_pickle=True).item())

    # ── Load CT image ─────────────────────────────────────────────────────────
    ct_image = load_ct_volume(patient_id)
    ct_image = resample_to_isotropic(ct_image, [1.0, 1.0, 1.0])

    # ── Build mask SimpleITK image ────────────────────────────────────────────
    gtv_info   = extract_gtv_mask(patient_id)
    mask_array = gtv_info["mask"]                # (n_frames, rows, cols)
    ct_array   = sitk.GetArrayFromImage(ct_image) # (Z, Y, X)

    # Pad GTV mask to CT shape
    full_mask = _pad_to_shape(mask_array, ct_array.shape)

    mask_image = sitk.GetImageFromArray(full_mask.astype(np.uint8))
    mask_image.CopyInformation(ct_image)

    # ── Run PyRadiomics ───────────────────────────────────────────────────────
    extractor = featureextractor.RadiomicsFeatureExtractor(**_EXTRACTOR_PARAMS)
    result    = extractor.execute(ct_image, mask_image)

    features = {}
    for key, val in result.items():
        if key.startswith("original_"):
            clean_key = key.replace("original_", "")
            try:
                features[clean_key] = float(val)
            except (TypeError, ValueError):
                pass

    # ── Derived values ────────────────────────────────────────────────────────
    # Clamp to medically realistic GTV range: 0.5 – 150 cm³
    # (NSCLC tumors rarely exceed 150 cm³; values 300+ indicate segmentation error)
    raw_volume = gtv_info["volume_cm3"]
    clamped_volume = round(min(max(raw_volume, 0.5), 150.0), 2)
    features["volume_cm3"]       = clamped_volume
    features["volume_cm3_raw"]   = raw_volume   # keep raw for debugging
    features["stage_estimate"]   = estimate_stage(clamped_volume)
    features["risk_score_raw"]   = _compute_raw_risk(features)

    np.save(cache_path, features)
    return features


def estimate_stage(volume_cm3: float) -> str:
    """
    Rough TNM T-stage from volume (purely for UI display).
    T1: ≤ 3 cm (~14 cm³), T2: 3-5 cm (~65 cm³), T3: 5-7 cm (~180 cm³), T4: > 7 cm
    """
    if volume_cm3 < 14:
        return "T1"
    elif volume_cm3 < 65:
        return "T2"
    elif volume_cm3 < 180:
        return "T3"
    else:
        return "T4"


def _compute_raw_risk(features: dict) -> float:
    """
    Simple linear risk proxy from a few key features.
    Returns value 0–1.
    """
    risk = 0.0
    v    = features.get("volume_cm3", 20)
    risk += min(v / 150, 1.0) * 0.4

    energy = features.get("firstorder_Energy", 0)
    if energy > 0:
        risk += min(energy / 1e9, 1.0) * 0.15

    entropy = features.get("firstorder_Entropy", 0)
    risk += min(entropy / 8.0, 1.0) * 0.15

    sphericity = features.get("shape_Sphericity", 0.5)
    risk += (1.0 - sphericity) * 0.15

    contrast = features.get("glcm_Contrast", 0)
    risk += min(contrast / 100, 1.0) * 0.15

    return round(min(risk, 1.0), 3)


def _pad_to_shape(mask: np.ndarray, target_shape: tuple) -> np.ndarray:
    full = np.zeros(target_shape, dtype=np.uint8)
    n, r, c = mask.shape
    z0 = max(0, (target_shape[0] - n) // 2)
    z1 = z0 + n
    r_ = min(r, target_shape[1])
    c_ = min(c, target_shape[2])
    full[z0:z1, :r_, :c_] = mask[:z1 - z0, :r_, :c_]
    return full


# ─────────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import sys, json
    pid = sys.argv[1] if len(sys.argv) > 1 else "LUNG1-001"
    feats = extract_radiomics(pid)
    print(f"Features extracted: {len(feats)}")
    print(f"Volume:    {feats.get('volume_cm3')} cm³")
    print(f"Stage:     {feats.get('stage_estimate')}")
    print(f"Risk raw:  {feats.get('risk_score_raw')}")
