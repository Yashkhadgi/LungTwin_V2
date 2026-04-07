"""
dicom_processor.py
Loads a patient's CT DICOM series, applies HU conversion,
and resamples to 1×1×1 mm isotropic spacing using SimpleITK.
"""

import os
import glob
import numpy as np
import SimpleITK as sitk
import pydicom


BASE_DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data",
                              "dicom", "manifest-1603198545583", "NSCLC-Radiomics")


def get_patient_dir(patient_id: str) -> str:
    path = os.path.join(BASE_DATA_DIR, patient_id)
    if not os.path.isdir(path):
        raise FileNotFoundError(f"Patient directory not found: {path}")
    return path


def find_ct_series_dir(patient_dir: str) -> str:
    """
    Return the sub-directory that contains the raw CT slices.
    We identify it as the folder with the most .dcm files
    (excluding segmentation / RTSTRUCT folders).
    """
    best_dir = None
    best_count = 0
    for root, dirs, files in os.walk(patient_dir):
        dcm_files = [f for f in files if f.lower().endswith(".dcm")]
        folder_name = os.path.basename(root).lower()
        # skip segmentation and rtstruct folders
        if any(x in folder_name for x in ["segmentation", "rtstruct", "300.000"]):
            continue
        if len(dcm_files) > best_count:
            best_count = len(dcm_files)
            best_dir = root
    if best_dir is None:
        raise FileNotFoundError(f"No CT series found in {patient_dir}")
    return best_dir


def load_ct_volume(patient_id: str) -> sitk.Image:
    """
    Load CT DICOM series → SimpleITK Image (float32, HU).
    """
    patient_dir = get_patient_dir(patient_id)
    ct_dir = find_ct_series_dir(patient_dir)

    reader = sitk.ImageSeriesReader()
    dicom_names = reader.GetGDCMSeriesFileNames(ct_dir)
    if not dicom_names:
        raise RuntimeError(f"No DICOM series found in {ct_dir}")
    reader.SetFileNames(dicom_names)
    image = reader.Execute()
    image = sitk.Cast(image, sitk.sitkFloat32)
    return image


def resample_to_isotropic(image: sitk.Image,
                           new_spacing: list = None) -> sitk.Image:
    """
    Resample image to isotropic voxel spacing (default 1×1×1 mm).
    Uses B-spline interpolation for soft tissue.
    """
    if new_spacing is None:
        new_spacing = [1.0, 1.0, 1.0]

    original_spacing = image.GetSpacing()
    original_size = image.GetSize()

    new_size = [
        int(round(osz * osp / nsp))
        for osz, osp, nsp in zip(original_size, original_spacing, new_spacing)
    ]

    resample = sitk.ResampleImageFilter()
    resample.SetOutputSpacing(new_spacing)
    resample.SetSize(new_size)
    resample.SetOutputDirection(image.GetDirection())
    resample.SetOutputOrigin(image.GetOrigin())
    resample.SetTransform(sitk.Transform())
    resample.SetDefaultPixelValue(-1024)
    resample.SetInterpolator(sitk.sitkBSpline)
    return resample.Execute(image)


def get_ct_array(patient_id: str,
                 resample: bool = True) -> tuple[np.ndarray, list, list]:
    """
    Returns (hu_array, spacing_mm, origin) for downstream use.
    hu_array shape: (Z, Y, X)
    """
    image = load_ct_volume(patient_id)
    if resample:
        image = resample_to_isotropic(image)
    array = sitk.GetArrayFromImage(image)   # (Z, Y, X)
    spacing = list(image.GetSpacing())       # (X, Y, Z)
    origin = list(image.GetOrigin())
    return array, spacing, origin


def get_patient_metadata(patient_id: str) -> dict:
    """
    Pull basic metadata from the first CT slice.
    """
    patient_dir = get_patient_dir(patient_id)
    ct_dir = find_ct_series_dir(patient_dir)
    dcm_files = sorted(glob.glob(os.path.join(ct_dir, "*.dcm")))
    if not dcm_files:
        return {}
    ds = pydicom.dcmread(dcm_files[0], stop_before_pixels=True)
    meta = {}
    for tag, key in [
        ("PatientID", "patient_id"),
        ("PatientAge", "age"),
        ("PatientSex", "sex"),
        ("StudyDate", "study_date"),
        ("Modality", "modality"),
        ("Manufacturer", "manufacturer"),
    ]:
        try:
            meta[key] = str(getattr(ds, tag, ""))
        except Exception:
            meta[key] = ""
    return meta
