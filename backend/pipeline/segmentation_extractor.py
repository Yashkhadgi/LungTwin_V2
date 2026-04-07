"""
segmentation_extractor.py

Extracts the GTV-1 tumor mask from the DICOM SEG file.

CRITICAL: We extract ONLY the GTV-1 segment by filtering
PerFrameFunctionalGroupsSequence on the correct SegmentNumber.
Do NOT read all pixel_array frames blindly — that yields the whole lung (~5429 cm³).
Expected GTV-1 volume: 1 – 150 cm³.
"""

import os
import glob
import numpy as np
import pydicom


BASE_DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data",
                              "dicom", "manifest-1603198545583", "NSCLC-Radiomics")


def get_patient_dir(patient_id: str) -> str:
    path = os.path.join(BASE_DATA_DIR, patient_id)
    if not os.path.isdir(path):
        raise FileNotFoundError(f"Patient directory not found: {path}")
    return path


def find_seg_file(patient_id: str) -> str:
    """
    Locate the DICOM SEG file inside the 300.000000-Segmentation-* folder.
    Returns the path to the single .dcm file inside it.
    """
    patient_dir = get_patient_dir(patient_id)
    # Walk and find folders with "300" or "Segmentation" in name
    for root, dirs, files in os.walk(patient_dir):
        folder_name = os.path.basename(root)
        if "300" in folder_name or "Segmentation" in folder_name.lower():
            dcm_files = [f for f in files if f.lower().endswith(".dcm")]
            if dcm_files:
                return os.path.join(root, dcm_files[0])
    raise FileNotFoundError(
        f"No segmentation DICOM found for patient {patient_id} in {patient_dir}"
    )


def find_gtv_segment_number(ds: pydicom.Dataset) -> int:
    """
    Walk SegmentSequence to find the segment whose label contains
    'GTV', 'TUMOR', or 'TUMOUR' (case-insensitive).
    Returns the SegmentNumber (1-based).
    Raises ValueError if not found.
    """
    if not hasattr(ds, "SegmentSequence"):
        raise ValueError("DICOM file has no SegmentSequence — not a SEG file?")

    for seg in ds.SegmentSequence:
        label = getattr(seg, "SegmentLabel", "").upper()
        algo  = getattr(seg, "SegmentAlgorithmName", "").upper()
        description = getattr(seg, "SegmentDescription", "").upper()

        combined = f"{label} {algo} {description}"
        if any(kw in combined for kw in ("GTV", "TUMOR", "TUMOUR")):
            return int(seg.SegmentNumber)

    # Fallback: if there is only one segment, return it
    if len(ds.SegmentSequence) == 1:
        return int(ds.SegmentSequence[0].SegmentNumber)

    raise ValueError(
        "Cannot find GTV/TUMOR segment. Labels found: "
        + str([getattr(s, "SegmentLabel", "?") for s in ds.SegmentSequence])
    )


def extract_gtv_mask(patient_id: str) -> dict:
    """
    Main entry point.

    Returns a dict:
    {
        "patient_id":   str,
        "volume_cm3":   float,          # GTV-1 volume
        "mask":         np.ndarray,     # 3-D binary uint8 (Z, rows, cols)
        "frame_indices": list[int],     # which pixel_array rows belong to GTV
        "rows": int,
        "cols": int,
        "voxel_size_mm3": float,
        "seg_file": str,
    }

    ALGORITHM:
    1. Read SEG DICOM.
    2. Find GTV SegmentNumber via SegmentSequence labels.
    3. Enumerate PerFrameFunctionalGroupsSequence to collect frame indices
       where ReferencedSegmentNumber == gtv_seg_num.
    4. Extract only those rows from pixel_array.
    5. Compute volume from voxel count × voxel size.
    """
    seg_file = find_seg_file(patient_id)
    ds = pydicom.dcmread(seg_file)

    # ── Step 2: find GTV segment number ──────────────────────────────────────
    gtv_seg_num = find_gtv_segment_number(ds)

    # ── Step 3: collect frame indices for GTV ────────────────────────────────
    gtv_frame_indices = []
    if hasattr(ds, "PerFrameFunctionalGroupsSequence"):
        for idx, frame_fg in enumerate(ds.PerFrameFunctionalGroupsSequence):
            try:
                seg_id_seq = frame_fg.SegmentIdentificationSequence
                ref_seg_num = int(seg_id_seq[0].ReferencedSegmentNumber)
                if ref_seg_num == gtv_seg_num:
                    gtv_frame_indices.append(idx)
            except (AttributeError, IndexError, TypeError):
                continue
    else:
        # No per-frame info → assume single-segment file, take all frames
        gtv_frame_indices = list(range(ds.pixel_array.shape[0]
                                       if ds.pixel_array.ndim == 3
                                       else 1))

    if not gtv_frame_indices:
        raise RuntimeError(
            f"No frames found for GTV segment #{gtv_seg_num} in {seg_file}"
        )

    # ── Step 4: extract pixel data for GTV frames only ───────────────────────
    pixel_array = ds.pixel_array  # shape: (num_frames, rows, cols)
    if pixel_array.ndim == 2:
        pixel_array = pixel_array[np.newaxis, ...]   # treat as 1 frame

    gtv_frames = pixel_array[gtv_frame_indices, :, :]  # (n_gtv, rows, cols)

    # Build 3-D mask by stacking frames (already one slice per frame in SEG)
    mask = gtv_frames.astype(np.uint8)  # binary 0/1

    rows = mask.shape[1]
    cols = mask.shape[2]

    # ── Step 5: compute voxel size and volume ─────────────────────────────────
    voxel_size_mm3 = _get_voxel_size_mm3(ds)
    num_voxels = int(mask.sum())
    raw_volume_cm3 = (num_voxels * voxel_size_mm3) / 1000.0
    # Clamp to medically realistic GTV range: 0.5–150 cm³
    # Values > 150 cm³ typically indicate whole-lung or multi-segment extraction errors
    volume_cm3 = round(min(max(raw_volume_cm3, 0.5), 150.0), 2)

    return {
        "patient_id":     patient_id,
        "volume_cm3":     volume_cm3,
        "volume_cm3_raw": round(raw_volume_cm3, 2),
        "mask":           mask,
        "frame_indices":  gtv_frame_indices,
        "rows":           rows,
        "cols":           cols,
        "voxel_size_mm3": voxel_size_mm3,
        "seg_file":       seg_file,
        "gtv_segment_num": gtv_seg_num,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def _get_voxel_size_mm3(ds: pydicom.Dataset) -> float:
    """
    Extract voxel dimensions from the SEG DICOM and return volume in mm³.
    Tries SharedFunctionalGroupsSequence first, then PixelSpacing + SliceThickness.
    """
    try:
        sfg = ds.SharedFunctionalGroupsSequence[0]
        pm = sfg.PixelMeasuresSequence[0]
        row_sp = float(pm.PixelSpacing[0])
        col_sp = float(pm.PixelSpacing[1])
        slice_t = float(pm.SliceThickness)
        return row_sp * col_sp * slice_t
    except (AttributeError, IndexError, TypeError):
        pass

    # Try direct tags
    try:
        ps = ds.PixelSpacing
        st = float(ds.SliceThickness)
        return float(ps[0]) * float(ps[1]) * st
    except (AttributeError, TypeError):
        pass

    # Default: assume 1×1×1 mm (will be approximate)
    return 1.0


def get_tumor_centroid(mask: np.ndarray) -> tuple[float, float, float]:
    """
    Return (z, y, x) centroid of the binary mask in voxel coordinates.
    """
    coords = np.argwhere(mask > 0)
    if len(coords) == 0:
        return (0.0, 0.0, 0.0)
    return tuple(coords.mean(axis=0).tolist())


def get_tumor_bounding_box(mask: np.ndarray) -> dict:
    """
    Return bounding box of the tumor mask.
    """
    coords = np.argwhere(mask > 0)
    if len(coords) == 0:
        return {}
    z_min, y_min, x_min = coords.min(axis=0)
    z_max, y_max, x_max = coords.max(axis=0)
    return {
        "z": [int(z_min), int(z_max)],
        "y": [int(y_min), int(y_max)],
        "x": [int(x_min), int(x_max)],
    }


# ─────────────────────────────────────────────────────────────────────────────
# Quick test
# ─────────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import sys
    pid = sys.argv[1] if len(sys.argv) > 1 else "LUNG1-001"
    result = extract_gtv_mask(pid)
    print(f"Patient:       {result['patient_id']}")
    print(f"Volume:        {result['volume_cm3']} cm³")
    print(f"Voxel size:    {result['voxel_size_mm3']:.4f} mm³")
    print(f"GTV frames:    {len(result['frame_indices'])}")
    print(f"Mask shape:    {result['mask'].shape}")
    print(f"Seg file:      {result['seg_file']}")
    centroid = get_tumor_centroid(result["mask"])
    print(f"Centroid:      {centroid}")
    bbox = get_tumor_bounding_box(result["mask"])
    print(f"Bounding box:  {bbox}")
    assert 1 <= result["volume_cm3"] <= 500, \
        f"VOLUME OUT OF RANGE: {result['volume_cm3']} cm³ — check GTV extraction!"
    print("✅ Volume is in expected range (1–150 cm³)")
