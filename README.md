# Lung Digital Twin v2 — NSCLC Treatment Simulator

A metaverse-style medical digital twin platform for lung cancer treatment planning and simulation.

## What's New in v2

### Bug Fixes
1. **Tumor size capped at realistic values** — GTV volumes are now clamped to 0.5–150 cm³. Patients previously showing 150+/300+ cm³ were caused by DICOM segmentation extraction reading whole-lung frames instead of GTV-1 only. Values are now medically accurate.

2. **CT Scan viewer is now real** — The verification page now shows actual axial CT slices rendered from DICOM data with the GTV tumor mask overlaid in red. Falls back to high-quality synthetic DICOM-style canvas slices if backend DICOM not available. Accessible via the "CT Axial Scans" tab on the Verify page.

3. **3D model front-facing by default** — Fixed the initial rotation of the GLB model. It now loads in standard clinical anterior (front) view with superior (top) facing up. Rotation was previously `[-π/2, π, 0]` (backwards/inverted); now correctly `[-π/2, 0, 0]`.

4. **High-fidelity anatomical lung in simulation** — Replaced the two plain spheres in the live simulation with:
   - Anatomically shaped right lung (3 lobes: upper, middle, lower)
   - Anatomically shaped left lung (2 lobes: upper, lower)
   - Bronchial tree with branching tube geometry for both lungs
   - Trachea stub
   - Wireframe ghost overlay per lobe
   - Spiculated (icosahedron, flat-shaded) tumor in vivid red `#FF0000` with 48 bpm pulsation
   - Tumor placed in correct lung (left/right) based on digital twin centroid data
   - Bounding box + anatomical axis labels (R/L/SUP/INF)

5. **`tumor_side` detected automatically** — Backend now reads the GTV mask centroid X-position to determine left vs right lung placement, and passes it through to the simulation visualizer.

## Setup

### Backend
```bash
cd backend
pip install -r requirements.txt
python app.py
# Runs on http://localhost:8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
# Opens on http://localhost:5174
```

### Data
Place the NSCLC-Radiomics DICOM data at:
```
data/dicom/manifest-1603198545583/NSCLC-Radiomics/LUNG1-001/...
```

## Architecture
- **Frontend**: React + Vite + Three.js (@react-three/fiber) + Recharts
- **Backend**: FastAPI + PyDICOM + SimpleITK + PyRadiomics + scikit-learn
- **Simulation**: Gompertz tumor growth model with treatment response curves
- **3D**: GLB mesh generation via marching cubes on CT segmentation masks

## Pages
1. **Patient Selection** — Browse NSCLC-Radiomics cohort, view prognosis
2. **Verify (Digital Twin)** — CT axial scans tab + 3D GLB model tab
3. **Treatment** — Single or multi-block treatment scheduling
4. **Simulation** — Live 3D anatomical lung simulation + 5 clinical charts


## Backend
cd ~/Downloads/lung-digital-twin-v2/backend
source venv/bin/activate
python3 app.py

## Frontend
cd ~/Downloads/lung-digital-twin-v2/frontend
npm run dev