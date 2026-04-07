"""
api/routes.py  —  All FastAPI route handlers.
"""

import os
import glob
from typing import Optional
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from pipeline.segmentation_extractor import extract_gtv_mask
from pipeline.radiomics_extractor import extract_radiomics, estimate_stage
from pipeline.mesh_generator import generate_meshes
from pipeline.dicom_processor import get_patient_metadata
from ml.risk_classifier import predict_risk, get_treatment_recommendation
from ml.survival_predictor import (
    get_patient_clinical,
    predict_survival,
    get_survival_probabilities,
    get_treatment_response_probability,
    get_histology_risk_factor,
)
from simulation.treatment_simulator import simulate_treatment, compare_all_treatments, simulate_multi_treatment, DEFAULT_PARAMS
from simulation.side_effects_model import compute_side_effects, compute_combined_side_effects

router = APIRouter()

BASE_DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data",
                              "dicom", "manifest-1603198545583", "NSCLC-Radiomics")


# ── /health ───────────────────────────────────────────────────────────────────
@router.get("/health")
def health():
    return {"status": "ok", "service": "lung-digital-twin-v2"}


# ── /patients ─────────────────────────────────────────────────────────────────
@router.get("/patients")
def list_patients():
    if not os.path.isdir(BASE_DATA_DIR):
        raise HTTPException(status_code=500,
                            detail=f"Data directory not found: {BASE_DATA_DIR}")
    patients = sorted([
        d for d in os.listdir(BASE_DATA_DIR)
        if d.startswith("LUNG1-") and os.path.isdir(os.path.join(BASE_DATA_DIR, d))
    ])
    return {"patients": patients, "count": len(patients)}


# ── /patients/{id}/info ───────────────────────────────────────────────────────
@router.get("/patients/{patient_id}/info")
def patient_info(patient_id: str):
    try:
        # Try full radiomics first (cached after first call)
        features = extract_radiomics(patient_id)
        volume   = features["volume_cm3"]
        stage    = features["stage_estimate"]
        risk     = predict_risk(features)
        rec      = get_treatment_recommendation(
                        risk["risk_level"], volume, stage)
        meta     = get_patient_metadata(patient_id)
        # Detect which lung the tumor is in from mask centroid
        tumor_side = "right"
        try:
            from pipeline.segmentation_extractor import extract_gtv_mask, get_tumor_centroid
            gtv_info = extract_gtv_mask(patient_id)
            centroid = get_tumor_centroid(gtv_info["mask"])
            cols = gtv_info["cols"]
            # centroid[2] is X axis; right lung = X > center in image coords
            # In DICOM, left in image = patient's right (radiological convention)
            tumor_side = "left" if centroid[2] < cols / 2 else "right"
        except Exception:
            pass

        return {
            "patient_id":   patient_id,
            "volume_cm3":   volume,
            "stage":        stage,
            "risk":         risk,
            "recommendation": rec,
            "metadata":     meta,
            "tumor_side":   tumor_side,
        }
    except Exception as e:
        # Fallback: segmentation only (fast)
        try:
            gtv   = extract_gtv_mask(patient_id)
            vol   = gtv["volume_cm3"]
            stage = estimate_stage(vol)
            return {
                "patient_id": patient_id,
                "volume_cm3": vol,
                "stage":      stage,
                "risk":       {"risk_level": "Medium", "risk_score": 0.5,
                               "confidence": 0.5, "factors": ["Radiomics not yet computed"]},
                "recommendation": get_treatment_recommendation("Medium", vol, stage),
                "metadata":   {},
                "note":       f"Fast mode (radiomics unavailable): {str(e)[:100]}",
            }
        except Exception as e2:
            raise HTTPException(status_code=500, detail=str(e2))


# ── /patients/{id}/lung-mesh ──────────────────────────────────────────────────
@router.get("/patients/{patient_id}/lung-mesh")
def get_lung_mesh(patient_id: str):
    try:
        paths = generate_meshes(patient_id)
        dims = paths.get("lung_dimensions_mm", {})
        return FileResponse(
            paths["lung_path"],
            media_type="model/gltf-binary",
            filename=f"{patient_id}_lung.glb",
            headers={
                "X-Lung-Width":  str(dims.get("width", "?")),
                "X-Lung-Height": str(dims.get("height", "?")),
                "X-Lung-Depth":  str(dims.get("depth", "?"))
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── /patients/{id}/tumor-mesh ─────────────────────────────────────────────────
@router.get("/patients/{patient_id}/tumor-mesh")
def get_tumor_mesh(patient_id: str):
    try:
        paths = generate_meshes(patient_id)
        return FileResponse(paths["tumor_path"],
                            media_type="model/gltf-binary",
                            filename=f"{patient_id}_tumor.glb")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── POST /simulate ────────────────────────────────────────────────────────────
class SimulationRequest(BaseModel):
    patient_id:     str
    treatment_type: str
    params:         dict
    days:           Optional[int] = 90


@router.post("/simulate")
def run_simulation(req: SimulationRequest):
    try:
        gtv    = extract_gtv_mask(req.patient_id)
        volume = gtv["volume_cm3"]
        results = simulate_treatment(
            patient_id      = req.patient_id,
            treatment_type  = req.treatment_type,
            params          = req.params,
            initial_volume  = volume,
            days            = req.days,
        )
        return {
            "patient_id":      req.patient_id,
            "treatment_type":  req.treatment_type,
            "initial_volume":  volume,
            "days":            req.days,
            "timeline":        results,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── POST /simulate-multi ──────────────────────────────────────────────────────
class TreatmentBlock(BaseModel):
    treatment_type: str   # radiation/chemo/immunotherapy/surgery
    start_day: int        # 0-indexed
    end_day: int          # inclusive
    frequency: str = "daily"  # daily/5_days_week/every_21_days/every_3_weeks/every_6_weeks/one_time
    params: dict = {}


class MultiSimulationRequest(BaseModel):
    patient_id: str
    blocks: list[TreatmentBlock]
    total_days: Optional[int] = 90


@router.post("/simulate-multi")
def run_multi_simulation(req: MultiSimulationRequest):
    try:
        gtv = extract_gtv_mask(req.patient_id)
        volume = gtv["volume_cm3"]

        results = simulate_multi_treatment(
            patient_id=req.patient_id,
            blocks=[b.dict() for b in req.blocks],
            initial_volume=volume,
            total_days=req.total_days or 90,
        )
        return {
            "patient_id": req.patient_id,
            "initial_volume": volume,
            "total_days": req.total_days,
            "blocks": [b.dict() for b in req.blocks],
            "timeline": results,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── GET /compare/{id} ─────────────────────────────────────────────────────────
@router.get("/compare/{patient_id}")
def compare_treatments(patient_id: str, days: int = 90):
    try:
        gtv    = extract_gtv_mask(patient_id)
        volume = gtv["volume_cm3"]
        comp   = compare_all_treatments(patient_id, volume, days)
        return {
            "patient_id":      patient_id,
            "initial_volume":  volume,
            "comparison":      comp,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── POST /side-effects ────────────────────────────────────────────────────────
class SideEffectRequest(BaseModel):
    treatment_type: str
    params:         dict
    day:            int = 30


@router.post("/side-effects")
def get_side_effects(req: SideEffectRequest):
    try:
        effects = compute_side_effects(req.treatment_type, req.params, req.day)
        return {"treatment_type": req.treatment_type,
                "day": req.day, "effects": effects}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── GET /patients/{id}/ct-slices ─────────────────────────────────────────────
@router.get("/patients/{patient_id}/ct-slices")
def get_ct_slices(patient_id: str, count: int = 9):
    """
    Return evenly-spaced axial CT slice PNGs (base64) with GTV overlay.
    Falls back to empty list if DICOM CT not loadable (frontend uses synthetic).
    """
    import base64, io
    try:
        import numpy as np
        import SimpleITK as sitk
        from PIL import Image as PILImage

        from pipeline.dicom_processor import load_ct_volume
        from pipeline.segmentation_extractor import extract_gtv_mask

        ct_image   = load_ct_volume(patient_id)
        ct_array   = sitk.GetArrayFromImage(ct_image)   # (Z, Y, X) HU values
        gtv_info   = extract_gtv_mask(patient_id)
        mask       = gtv_info["mask"]                   # (n_gtv_frames, rows, cols)

        Z = ct_array.shape[0]
        # Build a full-Z GTV mask aligned to CT
        full_mask = np.zeros(ct_array.shape, dtype=np.uint8)
        n = mask.shape[0]
        z0 = max(0, (Z - n) // 2)
        full_mask[z0:z0+n, :mask.shape[1], :mask.shape[2]] = mask[:min(n, Z-z0), :, :]

        # Pick evenly-spaced slice indices
        indices = [int(round(i * (Z - 1) / (count - 1))) for i in range(count)]

        slices_out = []
        for idx in indices:
            sl  = ct_array[idx].astype(float)
            seg = full_mask[idx]

            # Window/level for lung: W=1500, L=-600 → [-1350, 150] HU
            lo, hi = -1350, 150
            sl_clipped = np.clip(sl, lo, hi)
            sl_norm    = ((sl_clipped - lo) / (hi - lo) * 255).astype(np.uint8)

            # Convert to RGB
            rgb = np.stack([sl_norm, sl_norm, sl_norm], axis=-1)

            # Red overlay for GTV voxels
            if seg.any():
                overlay = seg.astype(bool)
                # make sure shapes match
                oy = min(overlay.shape[0], rgb.shape[0])
                ox = min(overlay.shape[1], rgb.shape[1])
                rgb[:oy, :ox][overlay[:oy, :ox]] = [220, 40, 40]

            img    = PILImage.fromarray(rgb, 'RGB').resize((256, 256), PILImage.NEAREST)
            buf    = io.BytesIO()
            img.save(buf, format='PNG')
            b64    = base64.b64encode(buf.getvalue()).decode()

            slices_out.append({
                "z_index": int(idx),
                "z_pct":   int(round(idx / (Z - 1) * 100)),
                "has_gtv": bool(seg.any()),
                "image_b64": b64,
            })

        return {"patient_id": patient_id, "slices": slices_out, "total_z": Z}

    except Exception as e:
        # Frontend will fall back to synthetic slices
        return {"patient_id": patient_id, "slices": [], "error": str(e)[:120]}


# ── GET /patients/{id}/clinical ──────────────────────────────────────────────
@router.get("/patients/{patient_id}/clinical")
def get_clinical(patient_id: str):
    data = get_patient_clinical(patient_id)
    if data is None:
        return {"error": "not found"}
    return data


# ── GET /patients/{id}/prognosis ──────────────────────────────────────────────
@router.get("/patients/{patient_id}/prognosis")
def get_prognosis(patient_id: str):
    try:
        clinical = get_patient_clinical(patient_id) or {}
        try:
            gtv = extract_gtv_mask(patient_id)
            volume = gtv["volume_cm3"]
        except Exception:
            volume = 50.0  # fallback if DICOM not available

        survival_pred  = predict_survival(patient_id, volume)
        survival_probs = get_survival_probabilities(patient_id)
        hist_risk      = get_histology_risk_factor(clinical.get("histology", "NOS"))

        return {
            "patient_id":             patient_id,
            "clinical":               clinical,
            "predicted_survival":     survival_pred,
            "survival_probabilities": survival_probs,
            "histology_risk":         hist_risk,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── POST /treatment-response ──────────────────────────────────────────────────
class TreatmentResponseRequest(BaseModel):
    patient_id:     str
    treatment_type: str
    volume_cm3:     float
    stage:          str


@router.post("/treatment-response")
def get_treatment_response(req: TreatmentResponseRequest):
    try:
        probs = get_treatment_response_probability(
            patient_id     = req.patient_id,
            treatment_type = req.treatment_type,
            volume_cm3     = req.volume_cm3,
            stage          = req.stage,
        )
        return {
            "treatment_type": req.treatment_type,
            "probabilities":  probs,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ── POST /combined-side-effects ──────────────────────────────────────────────
class CombinedSideEffectRequest(BaseModel):
    blocks: list[TreatmentBlock]
    day: int = 30


@router.post("/combined-side-effects")
def get_combined_effects(req: CombinedSideEffectRequest):
    try:
        active = [b.dict() for b in req.blocks]
        result = compute_combined_side_effects(active, req.day)
        return {"day": req.day, **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── GET /treatments ───────────────────────────────────────────────────────────
@router.get("/treatments")
def list_treatments():
    return {
        "treatments": [
            {
                "id":   "radiation",
                "name": "Radiation Therapy",
                "icon": "☢️",
                "color": "#3B82F6",
                "frequency_options": ["5_days_week"],
                "default_frequency": "5_days_week",
                "params": {
                    "dose_gy":        {"min": 45, "max": 74, "default": 60, "unit": "Gy"},
                    "fractions":      {"min": 15, "max": 35, "default": 30, "unit": "fractions"},
                    "duration_weeks": {"min": 3, "max": 7, "default": 6, "unit": "weeks"},
                },
            },
            {
                "id":   "chemo",
                "name": "Chemotherapy",
                "icon": "💊",
                "color": "#F59E0B",
                "frequency_options": ["every_21_days"],
                "default_frequency": "every_21_days",
                "params": {
                    "drug":      {"options": ["cisplatin", "carboplatin"], "default": "carboplatin"},
                    "dose_mgm2": {"min": 50, "max": 100, "default": 75, "unit": "mg/m²"},
                    "cycles":    {"min": 2, "max": 6, "default": 4, "unit": "cycles"},
                },
            },
            {
                "id":   "immunotherapy",
                "name": "Immunotherapy",
                "icon": "🧬",
                "color": "#10B981",
                "frequency_options": ["every_3_weeks", "every_6_weeks"],
                "default_frequency": "every_3_weeks",
                "params": {
                    "agent": {"options": ["pembrolizumab", "nivolumab"], "default": "pembrolizumab"},
                },
            },
            {
                "id":   "surgery",
                "name": "Surgical Intervention",
                "icon": "🔪",
                "color": "#8B5CF6",
                "frequency_options": ["one_time"],
                "default_frequency": "one_time",
                "params": {
                    "procedure": {"options": ["lobectomy", "pneumonectomy"], "default": "lobectomy"},
                },
            },
        ],
        "default_params": DEFAULT_PARAMS,
    }


# ── GET /patients/{id}/ct-slices ─────────────────────────────────────────────
@router.get("/patients/{patient_id}/ct-slices")
def get_ct_slices(patient_id: str, count: int = 9):
    """
    Return `count` evenly-spaced axial CT slice thumbnails as base64 PNG.
    Also returns GTV mask overlay coordinates for each slice.
    """
    import base64
    import io
    from fastapi.responses import JSONResponse

    try:
        import SimpleITK as sitk
        import numpy as np
        from PIL import Image as PILImage

        from pipeline.dicom_processor import load_ct_volume, find_ct_series_dir, get_patient_dir
        from pipeline.segmentation_extractor import extract_gtv_mask

        # Load CT
        ct_image = load_ct_volume(patient_id)
        ct_array = sitk.GetArrayFromImage(ct_image)   # (Z, Y, X), float32 HU
        z_total  = ct_array.shape[0]

        # Load GTV mask
        try:
            gtv       = extract_gtv_mask(patient_id)
            gtv_mask  = gtv["mask"]   # (n_frames, rows, cols)
            gtv_z_start = max(0, (z_total - gtv_mask.shape[0]) // 2)
        except Exception:
            gtv_mask = None
            gtv_z_start = 0

        # Pick evenly-spaced slices from middle 70% of volume (skip empty top/bottom)
        z_start = int(z_total * 0.15)
        z_end   = int(z_total * 0.85)
        slice_indices = [int(z_start + i * (z_end - z_start) / (count - 1))
                         for i in range(count)]

        slices_out = []
        for z in slice_indices:
            raw = ct_array[z].astype(np.float32)

            # Window / level: lung window W=1500 L=-600
            wl, ww = -600, 1500
            lo = wl - ww / 2
            hi = wl + ww / 2
            raw = np.clip(raw, lo, hi)
            raw = ((raw - lo) / (hi - lo) * 255).astype(np.uint8)

            # Make RGB (greyscale→RGB so PIL saves as PNG cleanly)
            rgb = np.stack([raw, raw, raw], axis=-1)

            # Overlay GTV mask in red if available
            has_gtv_overlay = False
            if gtv_mask is not None:
                gz = z - gtv_z_start
                if 0 <= gz < gtv_mask.shape[0]:
                    m = gtv_mask[gz]
                    if m.shape[0] != rgb.shape[0] or m.shape[1] != rgb.shape[1]:
                        # Resize mask to CT slice dims
                        from PIL import Image as _PI
                        m_img = _PI.fromarray((m * 255).astype(np.uint8))
                        m_img = m_img.resize((rgb.shape[1], rgb.shape[0]), _PI.NEAREST)
                        m = np.array(m_img) // 255
                    if m.sum() > 0:
                        # Red channel boost for tumor pixels
                        rgb[:, :, 0] = np.where(m > 0, 255, rgb[:, :, 0])
                        rgb[:, :, 1] = np.where(m > 0, rgb[:, :, 1] // 4, rgb[:, :, 1])
                        rgb[:, :, 2] = np.where(m > 0, rgb[:, :, 2] // 4, rgb[:, :, 2])
                        has_gtv_overlay = True

            # Downscale to 256×256 thumbnail
            pil = PILImage.fromarray(rgb).resize((256, 256), PILImage.LANCZOS)

            buf = io.BytesIO()
            pil.save(buf, format="PNG", optimize=True)
            b64 = base64.b64encode(buf.getvalue()).decode()

            slices_out.append({
                "z_index":      z,
                "z_total":      z_total,
                "z_pct":        round(z / z_total * 100, 1),
                "has_gtv":      has_gtv_overlay,
                "image_b64":    b64,
            })

        return {"patient_id": patient_id, "slices": slices_out}

    except ImportError as e:
        # PIL might not be installed — return synthetic placeholder info
        return JSONResponse(
            status_code=206,
            content={"patient_id": patient_id, "slices": [], "error": f"PIL missing: {e}"}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
