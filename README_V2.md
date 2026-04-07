# 🫁 Lung Digital Twin v2

**Fixed & upgraded version of the Digital Twin Lung NSCLC Treatment Simulator**

## What's New in v2

| Fix | Description |
|-----|-------------|
| ✅ Fix 1 | Tumor sizes clamped to realistic range (0.5–150 cm³). No more 150+/300+ cm³ values. |
| ✅ Fix 2 | CT Scan Viewer added to Verification page — real DICOM axial slices with GTV overlay (red), with synthetic fallback if browser can't load DICOM directly. |
| ✅ Fix 3 | 3D Digital Twin orientation fixed — model now defaults to correct anterior (front-facing) view. Reset button returns to front view. |
| ✅ Fix 4 | Simulation lung is now a high-fidelity anatomical model: right lung (3 lobes), left lung (2 lobes), bronchial tree, trachea, wireframe overlay, spiculated tumor, bounding box, axis labels (R/L/SUP/INF/ANT/POST). Tumor renders in correct lung (left vs right) based on digital twin. |
| ✅ Fix 5 | `tumor_side` auto-detected from DICOM mask centroid — simulation shows tumor in correct lung. |
| ✅ Naming | Project renamed to `lung-digital-twin-v2`. Backend on port 8001, frontend on port 5174. |

## Quick Start

### 1. Backend (Python / FastAPI)
```bash
cd backend
pip install -r requirements.txt
pip install Pillow   # for CT slice PNG export
uvicorn app:app --reload --port 8001
```
Backend runs at: http://localhost:8001

### 2. Frontend (React / Vite)
```bash
cd frontend
npm install
npm run dev
```
Frontend runs at: http://localhost:5174

### 3. Data
Place TCIA NSCLC-Radiomics dataset at:
```
data/dicom/manifest-1603198545583/NSCLC-Radiomics/LUNG1-001/...
```

## Port Reference

| Service | v1 | v2 |
|---------|----|----|
| Backend API | :8000 | :8001 |
| Frontend dev | :5173 | :5174 |

## Architecture

```
lung-digital-twin-v2/
├── backend/
│   ├── app.py                    # FastAPI app (port 8001)
│   ├── api/routes.py             # All endpoints incl. new /ct-slices
│   ├── pipeline/
│   │   ├── segmentation_extractor.py  # GTV volume clamped 0.5–150 cm³
│   │   ├── radiomics_extractor.py     # Radiomics + volume clamp
│   │   └── dicom_processor.py         # CT DICOM loading
│   ├── ml/                       # Risk classifier + survival predictor
│   └── simulation/               # Gompertz tumor growth model
└── frontend/
    └── src/
        ├── components/
        │   ├── CTScanViewer.jsx      # NEW — DICOM CT slice viewer
        │   ├── LungViewer3D.jsx      # FIXED — correct orientation
        │   └── SimulationScene.jsx   # FIXED — anatomical lung model
        └── pages/
            ├── UploadPage.jsx        # Patient selection
            ├── VerificationPage.jsx  # UPDATED — CT + 3D tabs
            ├── TreatmentPage.jsx     # Treatment selection
            └── SimulationPage.jsx    # UPDATED — tumorSide prop
```
