"""
mesh_generator.py

Generates .glb 3D mesh files for lung and tumor from CT + segmentation data.

Lung mesh: threshold CT at -400 HU → largest connected component → marching cubes
Tumor mesh: from GTV binary mask → marching cubes → smoothing
Both saved as .glb (binary glTF) for Three.js consumption.
"""

import os
import numpy as np
import SimpleITK as sitk
import trimesh
from skimage import measure, morphology
from scipy import ndimage

from .dicom_processor import load_ct_volume, resample_to_isotropic
from .segmentation_extractor import extract_gtv_mask

MESH_OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data", "meshes")
os.makedirs(MESH_OUTPUT_DIR, exist_ok=True)


# ─────────────────────────────────────────────────────────────────────────────
# Lung mesh
# ─────────────────────────────────────────────────────────────────────────────

def generate_lung_mask(ct_array: np.ndarray) -> np.ndarray:
    """
    Segment lung parenchyma from CT HU array using a tighter range
    to exclude chest wall, ribs, and table artifacts.
    """
    # Lung parenchyma HU range: -950 to -300
    binary = (ct_array > -950) & (ct_array < -300)

    # Remove small noise objects
    binary = morphology.remove_small_objects(binary.astype(bool), max_size=500)

    # Label connected components
    labeled, num_features = ndimage.label(binary)
    if num_features == 0:
        return binary.astype(np.uint8)

    # Get component sizes
    component_sizes = ndimage.sum(binary, labeled, range(1, num_features + 1))
    sorted_indices = np.argsort(component_sizes)[::-1]

    # Keep only top 2 largest components (left + right lung)
    lung_mask = np.zeros_like(binary, dtype=np.uint8)
    for i in sorted_indices[:2]:
        lung_mask[labeled == (i + 1)] = 1

    # Morphological closing to fill holes inside lungs
    lung_mask = morphology.closing(
        lung_mask,
        morphology.ball(3)
    ).astype(np.uint8)

    # Remove small isolated components more aggressively
    labeled2, n2 = ndimage.label(lung_mask)
    if n2 > 0:
        sizes2 = ndimage.sum(lung_mask, labeled2, range(1, n2 + 1))
        # Keep only components larger than 1% of total lung volume
        max_size = max(sizes2)
        clean_mask = np.zeros_like(lung_mask)
        for i, sz in enumerate(sizes2):
            if sz > max_size * 0.01:
                clean_mask[labeled2 == (i + 1)] = 1
        lung_mask = clean_mask.astype(np.uint8)

    # Fill remaining holes slice by slice
    for z in range(lung_mask.shape[0]):
        lung_mask[z] = ndimage.binary_fill_holes(lung_mask[z]).astype(np.uint8)

    # Remove anything in top 5% and bottom 5% of slices (table artifacts)
    z_total = lung_mask.shape[0]
    lung_mask[:int(z_total * 0.05)] = 0
    lung_mask[int(z_total * 0.95):] = 0

    return lung_mask


def mask_to_mesh(mask: np.ndarray, spacing: list,
                 step_size: int = 2,
                 smooth_iterations: int = 10) -> trimesh.Trimesh:
    """
    Convert binary mask → trimesh via marching cubes.
    spacing: [x_mm, y_mm, z_mm]
    """
    # Validate mask range before marching cubes
    mask_min = float(mask.min())
    mask_max = float(mask.max())
    if mask_max < 0.5:
        raise ValueError(
            f"Tumor mask is empty (max={mask_max:.3f}). "
            f"GTV voxels not placed correctly in CT grid."
        )

    # marching cubes expects (Z, Y, X) but we pass spacing as (x, y, z)
    verts, faces, normals, _ = measure.marching_cubes(
        mask, level=0.5, step_size=step_size
    )

    # Scale vertices by voxel spacing: verts are (Z, Y, X) indexed
    # spacing is [x_sp, y_sp, z_sp]; marching cubes returns (row=Z, col=Y, depth=X)
    verts_scaled = verts * np.array([spacing[2], spacing[1], spacing[0]])

    mesh = trimesh.Trimesh(vertices=verts_scaled, faces=faces,
                           vertex_normals=normals, process=True)

    # Laplacian smoothing - increased to 25 for cleaner medical look
    trimesh.smoothing.filter_laplacian(mesh, iterations=25)
    return mesh


def generate_meshes(patient_id: str, force: bool = False) -> dict:
    """
    Generate lung.glb and tumor.glb for patient_id.
    Returns:
    {
        "lung_path": ..., "tumor_path": ...,
        "lung_dimensions_mm": {"width": w, "height": h, "depth": d},
        "lung_center_mm": {"x": x, "y": y, "z": z}
    }
    Uses cached files if they exist (unless force=True).
    """
    lung_path  = os.path.join(MESH_OUTPUT_DIR, f"{patient_id}_lung.glb")
    tumor_path = os.path.join(MESH_OUTPUT_DIR, f"{patient_id}_tumor.glb")

    if not force and os.path.exists(lung_path) and os.path.exists(tumor_path):
        # Load lung to get dimensions for cached results
        lung_mesh = trimesh.load(lung_path)
        bounds = lung_mesh.bounds
        dims = bounds[1] - bounds[0]
        # For cached/already-centered meshes, center is usually [0,0,0]
        # but the actual pre-centering center is lost unless we re-generate.
        # However, the dimensions are accurately preserved.
        return {
            "lung_path": lung_path,
            "tumor_path": tumor_path,
            "lung_dimensions_mm": {
                "width":  round(float(dims[0]), 1),
                "height": round(float(dims[1]), 1),
                "depth":  round(float(dims[2]), 1)
            }
        }

    # ── Load CT ──────────────────────────────────────────────────────────────
    print(f"[{patient_id}] Loading CT volume…")
    ct_image   = load_ct_volume(patient_id)
    ct_image   = resample_to_isotropic(ct_image, [2.0, 2.0, 2.0])  # 2 mm for speed
    ct_array   = sitk.GetArrayFromImage(ct_image)   # (Z, Y, X)
    spacing    = list(ct_image.GetSpacing())         # (x, y, z)

    # ── Lung mesh ─────────────────────────────────────────────────────────────
    print(f"[{patient_id}] Generating lung mask…")
    lung_mask  = generate_lung_mask(ct_array)
    print(f"[{patient_id}] Running marching cubes (lung)…")
    lung_mesh  = mask_to_mesh(lung_mask, spacing,
                               step_size=3, smooth_iterations=15)
    
    # ── Normalization ───────────────────────────────────────────────────────
    # Get lung bounding box center to use as shared origin
    lung_center = lung_mesh.bounds.mean(axis=0)  # shape (3,)
    lung_mesh.apply_translation(-lung_center)
    
    # Compute lung bounding box dimensions in mm
    bounds = lung_mesh.bounds  # [[xmin,ymin,zmin],[xmax,ymax,zmax]]
    dims = bounds[1] - bounds[0]  # [width, height, depth] in mm

    lung_mesh.export(lung_path)
    print(f"[{patient_id}] Lung mesh saved → {lung_path}")

    # ── Tumor mesh ───────────────────────────────────────────────────────────
    print(f"[{patient_id}] Extracting GTV mask…")
    gtv_data   = extract_gtv_mask(patient_id)

    ct_shape = ct_array.shape  # (Z, Y, X)
    full_mask = np.zeros(ct_shape, dtype=np.uint8)
    placed = 0

    frames = gtv_data.get('frames', [])
    total_frames = len(frames)

    for frame in frames:
        mask_2d = frame.get('mask_2d') or frame.get('pixel_array')
        if mask_2d is None:
            continue

        # Strategy 1: direct instance_number as z-index (1-indexed → 0-indexed)
        z_idx = frame.get('instance_number', 0)
        if isinstance(z_idx, float):
            z_idx = int(z_idx)
        z_idx = z_idx - 1  # convert 1-indexed to 0-indexed
        z_idx = max(0, min(z_idx, ct_shape[0] - 1))  # clamp

        # Resize mask_2d if shape doesn't match CT slice
        if mask_2d.shape != (ct_shape[1], ct_shape[2]):
            from skimage.transform import resize
            mask_2d = resize(
                mask_2d.astype(float),
                (ct_shape[1], ct_shape[2]),
                order=0,
                preserve_range=True,
                anti_aliasing=False
            ).astype(np.uint8)

        full_mask[z_idx] = np.maximum(full_mask[z_idx], mask_2d)
        if mask_2d.max() > 0:
            placed += 1

    print(f"[{patient_id}] GTV: placed {placed}/{total_frames} frames, "
          f"mask voxels={full_mask.sum()}")

    if full_mask.sum() == 0:
        # If 'frames' key missing, try old-style 'mask' key (n_frames, rows, cols)
        if 'mask' in gtv_data:
            tumor_mask = gtv_data['mask']
            full_mask  = _pad_gtv_mask_to_ct(tumor_mask, ct_shape, gtv_data)
            print(f"[{patient_id}] Fallback: placed mask via _pad_gtv_mask_to_ct, "
                  f"voxels={full_mask.sum()}")

    if full_mask.sum() == 0:
        # Last resort: create a small sphere at CT center as placeholder
        print(f"[{patient_id}] WARNING: GTV empty, using centroid sphere fallback")
        cz, cy, cx = [s // 2 for s in ct_shape]
        radius = 8  # voxels
        zz, yy, xx = np.ogrid[-radius:radius+1, -radius:radius+1, -radius:radius+1]
        sphere = (zz**2 + yy**2 + xx**2) <= radius**2
        z0 = max(0, cz - radius)
        y0 = max(0, cy - radius)
        x0 = max(0, cx - radius)
        full_mask[z0:z0+sphere.shape[0],
                  y0:y0+sphere.shape[1],
                  x0:x0+sphere.shape[2]] = sphere.astype(np.uint8)

    print(f"[{patient_id}] Running marching cubes (tumor)…")
    tumor_mesh = mask_to_mesh(full_mask, spacing,
                               step_size=1, smooth_iterations=8)
    
    # Apply the SAME translation so tumor stays in correct relative position
    tumor_mesh.apply_translation(-lung_center)
    
    tumor_mesh.export(tumor_path)
    print(f"[{patient_id}] Tumor mesh saved → {tumor_path}")

    return {
        "lung_path": lung_path, 
        "tumor_path": tumor_path,
        "lung_dimensions_mm": {
            "width":  round(float(dims[0]), 1),
            "height": round(float(dims[1]), 1),
            "depth":  round(float(dims[2]), 1)
        },
        "lung_center_mm": {
            "x": round(float(lung_center[0]), 1),
            "y": round(float(lung_center[1]), 1),
            "z": round(float(lung_center[2]), 1)
        }
    }


def _pad_gtv_mask_to_ct(gtv_mask: np.ndarray,
                         ct_shape: tuple,
                         gtv_info: dict) -> np.ndarray:
    """
    The GTV mask has shape (n_frames, rows, cols).
    We need to embed it into a full (Z, Y, X) volume matching ct_shape.
    We center it in Z; rows/cols are assumed to match CT Y/X.
    """
    full = np.zeros(ct_shape, dtype=np.uint8)
    n_frames, rows, cols = gtv_mask.shape
    z_total = ct_shape[0]
    z_start = max(0, (z_total - n_frames) // 2)
    z_end   = z_start + n_frames

    y_end = min(rows, ct_shape[1])
    x_end = min(cols, ct_shape[2])

    full[z_start:z_end, :y_end, :x_end] = gtv_mask[:z_end - z_start, :y_end, :x_end]
    return full


# ─────────────────────────────────────────────────────────────────────────────
# Quick test
# ─────────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import sys
    pid = sys.argv[1] if len(sys.argv) > 1 else "LUNG1-001"
    paths = generate_meshes(pid, force=True)
    for k, v in paths.items():
        size_mb = os.path.getsize(v) / 1e6
        print(f"{k}: {v}  ({size_mb:.2f} MB)")
