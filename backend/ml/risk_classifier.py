import os
import numpy as np
import joblib

_MODEL_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "data", "models", "risk_model.pkl")
_model = None

def _load_model():
    global _model
    if _model is None and os.path.exists(_MODEL_PATH):
        try:
            _model = joblib.load(_MODEL_PATH)
            print("[risk_classifier] Loaded trained RF model")
        except Exception as e:
            print(f"[risk_classifier] Model load failed: {e}")
    return _model

def _build_features(features):
    age = float(features.get('age', 65.0))
    t = int(str(features.get('t_stage', features.get('stage', 'T2'))).replace('T', '').strip() or 2)
    n = int(features.get('n_stage', 0) or 0)
    m = int(features.get('m_stage', 0) or 0)
    h = str(features.get('histology', '')).lower()
    hist_map = {'squamous': 0, 'adenocarcinoma': 1, 'large cell': 2, 'small cell': 3}
    hist_enc = next((v for k, v in hist_map.items() if k in h), 4)
    gender_enc = 1 if 'male' in str(features.get('gender', '')).lower() else 0
    vol = float(features.get('volume_cm3', 50.0))
    return [age, t, n, m, hist_enc, gender_enc, vol]

def predict_risk(features: dict) -> dict:
    """
    Returns:
    {
        "risk_level":   "Low" | "Medium" | "High",
        "risk_score":   float 0–1,
        "confidence":   float 0–1,
        "factors":      list[str]   (main contributing factors)
    }
    """
    model = _load_model()
    if model is not None:
        try:
            feat = _build_features(features)
            pred = model.predict([feat])[0]
            proba = model.predict_proba([feat])[0]
            classes = model.classes_.tolist()
            risk_score = float(proba[classes.index('High')]) if 'High' in classes else 0.5
            return {
                "risk_level": pred,
                "risk_score": round(risk_score, 3),
                "confidence": round(float(proba.max()), 3),
                "factors": ["ML model prediction (Random Forest)"],
                "model": "trained_rf"
            }
        except Exception as e:
            print(f"[risk_classifier] ML prediction failed: {e}")
            # Fall through to rule-based

    # Fallback: rule-based
    score = features.get("risk_score_raw", 0.0)
    if score < 0.35:
        level = "Low"
    elif score < 0.65:
        level = "Medium"
    else:
        level = "High"

    return {
        "risk_level":  level,
        "risk_score":  round(score, 3),
        "confidence":  0.75,
        "factors":     _get_risk_factors(features),
        "model":       "rule_based"
    }

def _get_risk_factors(features: dict) -> list[str]:
    factors = []
    if features.get("volume_cm3", 0) > 60:
        factors.append("Large tumor volume")
    if features.get("firstorder_Entropy", 0) > 5:
        factors.append("High image heterogeneity")
    if features.get("shape_Sphericity", 1) < 0.6:
        factors.append("Irregular tumor shape")
    if features.get("glcm_Contrast", 0) > 50:
        factors.append("High tissue contrast variation")
    if not factors:
        factors.append("Standard risk profile")
    return factors

def get_treatment_recommendation(risk_level: str, volume_cm3: float, stage: str) -> dict:
    rec = {"recommended": "", "reasoning": "", "alternatives": []}
    if stage in ("T1", "T2") and risk_level == "Low":
        rec["recommended"] = "radiation"
        rec["reasoning"]   = "Early stage, low risk — SBRT curative intent"
        rec["alternatives"] = ["immunotherapy"]
    elif stage in ("T2", "T3") and risk_level == "Medium":
        rec["recommended"] = "combined"
        rec["reasoning"]   = "Intermediate stage — concurrent chemoradiation standard of care"
        rec["alternatives"] = ["radiation", "chemo"]
    elif stage in ("T3", "T4") or risk_level == "High":
        rec["recommended"] = "combined"
        rec["reasoning"]   = "Advanced stage — concurrent chemoradiation + immunotherapy"
        rec["alternatives"] = ["immunotherapy", "chemo"]
    else:
        rec["recommended"] = "immunotherapy"
        rec["reasoning"]   = "Immunotherapy monotherapy — assess PD-L1 status"
        rec["alternatives"] = ["combined"]
    return rec
