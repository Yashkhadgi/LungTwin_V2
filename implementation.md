# Digital Twin Lung Metaverse — Implementation Methodology

> **Last Updated:** 2026-03-22

---

## 1. Project Overview

The **Digital Twin Lung Metaverse** is a full-stack web application that creates personalized 3D digital twins of lung cancer patients from real DICOM CT scan data. It enables clinicians to simulate and compare treatment outcomes (Radiation, Chemotherapy, Immunotherapy, Combined Chemo-RT) with day-by-day tumor volume tracking, side-effect modeling, and AI-based risk classification.

**Dataset:** NSCLC-Radiomics (TCIA) — containing CT scans + segmentation masks for NSCLC patients.

---

## 2. Architecture

```
├── backend/              # FastAPI server (Python 3.9+)
│   ├── app.py            # Entry point, CORS, static files
│   ├── api/
│   │   └── routes.py     # REST API endpoints (9 routes)
│   ├── pipeline/
│   │   ├── dicom_processor.py        # CT DICOM loading + resampling
│   │   ├── segmentation_extractor.py # GTV-1 mask extraction from DICOM SEG
│   │   ├── radiomics_extractor.py    # PyRadiomics feature extraction
│   │   └── mesh_generator.py         # 3D GLB mesh generation
│   ├── ml/
│   │   ├── risk_classifier.py        # RF risk classifier + rule-based fallback
│   │   └── train_model.py            # (placeholder — not implemented)
│   ├── simulation/
│   │   ├── gompertz_model.py         # Gompertz tumor growth model
│   │   ├── treatment_simulator.py    # Day-by-day treatment simulation
│   │   └── side_effects_model.py     # Side-effect scoring (0–10 scale)
│   └── requirements.txt
│
├── frontend/             # Vite + React 19 SPA
│   ├── src/
│   │   ├── App.jsx                   # 4-step wizard shell
│   │   ├── main.jsx                  # React DOM entry
│   │   ├── index.css                 # Full design system (dark sci-fi theme)
│   │   ├── pages/
│   │   │   ├── UploadPage.jsx        # Patient selection & info preview
│   │   │   ├── VerificationPage.jsx  # 3D model verification
│   │   │   ├── TreatmentPage.jsx     # Treatment configuration
│   │   │   └── SimulationPage.jsx    # Live simulation + comparison
│   │   └── components/
│   │       ├── LungViewer3D.jsx      # Three.js 3D lung/tumor viewer
│   │       ├── SimulationScene.jsx   # Treatment simulation 3D scene
│   │       ├── ComparisonView.jsx    # Multi-treatment comparison charts
│   │       ├── DoseConfigurator.jsx  # Treatment parameter sliders
│   │       ├── SideEffectsPanel.jsx  # Side-effect severity display
│   │       └── TimelineScrubber.jsx  # Day-by-day timeline control
│   ├── package.json
│   └── vite.config.js
│
├── data/                 # Gitignored data directories (DICOM, meshes, features, models)
├── notebooks/            # Empty — reserved for Jupyter analysis
└── .gitignore
```

---

## 3. Implementation Methodologies

### 3.1 Backend — Data Pipeline

| Module | Methodology | Key Details |
|--------|------------|-------------|
| `dicom_processor.py` | **SimpleITK DICOM series reader** | Loads CT series via `GetGDCMSeriesFileNames()`, applies HU conversion (`sitkFloat32`), resamples to isotropic 1×1×1 mm using B-spline interpolation. Identifies CT folder by selecting the sub-directory with the most `.dcm` files, explicitly skipping segmentation/RTSTRUCT folders. |
| `segmentation_extractor.py` | **DICOM SEG frame-level GTV extraction** | Reads DICOM SEG files, locates the GTV/TUMOR segment by walking `SegmentSequence` labels. Extracts **only** GTV frames from `PerFrameFunctionalGroupsSequence` (not all frames — avoids inflated lung volume). Computes volume from voxel count × voxel spacing (from `SharedFunctionalGroupsSequence`). Also provides centroid and bounding-box helpers. |
| `radiomics_extractor.py` | **PyRadiomics feature extraction** | Extracts shape, first-order, GLCM, GLRLM, and GLSZM features from CT + GTV mask. Pads GTV mask to CT array shape before extraction. Results are `.npy`-cached per patient. Also computes a raw risk score as a weighted linear combination of volume, energy, entropy, sphericity, and contrast. Includes T-stage estimation from volume thresholds. |
| `mesh_generator.py` | **Marching cubes + Trimesh export** | Lung mesh: thresholds CT at −400 HU → removes small objects → keeps 2 largest connected components → fills holes → marching cubes (step_size=3) → Laplacian smoothing (15 iterations) → exported as `.glb`. Tumor mesh: takes GTV mask, pads to CT shape, marching cubes (step_size=1) → Laplacian smoothing (8 iterations) → `.glb`. Cached per patient. |

### 3.2 Backend — Machine Learning

| Module | Methodology | Key Details |
|--------|------------|-------------|
| `risk_classifier.py` | **Random Forest with rule-based fallback** | Defines 13 radiomics feature keys for the feature vector. Attempts to load a pre-trained `risk_model.pkl` via joblib; if absent, falls back to a rule-based scorer that buckets `risk_score_raw` into Low/Medium/High. Also identifies risk factors (large volume, high heterogeneity, irregular shape, high contrast). Treatment recommendations are rule-based by T-stage and risk level. |
| `survival_predictor.py`| **Random Forest Survival + Kaplan-Meier** | Implements survival prediction using scikit-survival. Predicts survival months/years based on clinical data (GTV volume, age, stage). Computes Kaplan-Meier survival curves for 1, 2, and 5-year probabilities. Includes histology-based risk factor association. |
| `train_model.py` | **Not yet implemented** | Placeholder file — model training logic has not been written yet. |

### 3.3 Backend — Simulation Engine

| Module | Methodology | Key Details |
|--------|------------|-------------|
| `gompertz_model.py` | **Gompertz tumor growth model** | `V(t) = V0 × exp((a/b) × (1 − exp(−b×t)))` with NSCLC literature parameters (a=0.02/day, b=0.005/day). Includes a treatment-modified variant where `effective_a = a − kill_rate`. Volume floored at 0.01 cm³. |
| `treatment_simulator.py` | **Day-by-day treatment simulation** | Computes kill rates per treatment type: Radiation (dose-dependent), Chemo (drug + dose-dependent, cyclic), Immunotherapy (agent-based, continuous), Combined (additive with 15% synergy bonus). Runs 0–90 day loop computing volume, % change, side effects, and RECIST response category (CR/PR/SD/PD). Also includes `compare_all_treatments()` using default parameters. |
| `side_effects_model.py` | **Phase-aware toxicity modeling** | Radiation: effects ramp during treatment, peak near end, then 50% recovery. Chemo: cyclical 21-day pattern with Gaussian peak at days 3–7. Immunotherapy: slow 60-day ramp, mild. Combined: additive radiation + chemo effects (capped at 10). Tracks fatigue, nausea, hair loss, immune drop, skin damage, lung fibrosis, esophagitis, immune reactions, joint pain. |

### 3.4 Backend — REST API

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/health` | GET | Health check |
| `/patients` | GET | List NSCLC-Radiomics patient directories |
| `/patients/{id}/info` | GET | Full patient analysis (radiomics + risk + recommendation) with segmentation-only fallback |
| `/patients/{id}/clinical`| GET | Retrieve raw clinical CSV data |
| `/patients/{id}/prognosis`| GET | Full prognosis combining clinical data, predicted survival, KM probabilities, and histology risk |
| `/treatment-response` | POST | Predict treatment response probabilities (major/partial response, stable, progression) |
| `/patients/{id}/lung-mesh` | GET | Serve generated lung `.glb` mesh |
| `/patients/{id}/tumor-mesh` | GET | Serve generated tumor `.glb` mesh |
| `/simulate` | POST | Run single treatment simulation |
| `/compare/{id}` | GET | Compare all 4 treatments with default params |
| `/side-effects` | POST | Compute side effects for given treatment + day |
| `/treatments` | GET | List available treatment types with parameter schemas |

### 3.5 Frontend — UI/UX Design

| Aspect | Methodology |
|--------|-------------|
| **Framework** | Vite + React 19 (no TypeScript) |
| **Design System** | Custom dark sci-fi/medical theme with CSS variables. Fonts: Rajdhani (display), JetBrains Mono (mono), Exo 2 (body). Color palette: deep navy backgrounds with cyan/teal/amber/red accents. |
| **Page Flow** | 4-step wizard: Patient → Verify → Treatment → Simulate. Steps tracked in `App.jsx` state. Navigation restricted to completed steps. |
| **3D Rendering** | `@react-three/fiber` + `@react-three/drei`. Supports GLB mesh loading from backend with procedural sphere fallback. Auto-rotation, orbit controls, HUD overlays with scan-line animation. |
| **Charting** | Recharts `LineChart` with custom dark-themed tooltips. Used for tumor volume trajectory and toxicity curves. |
| **HTTP Client** | Axios for all API calls to `localhost:8000`. |
| **Simulation Visualization** | Real-time 3D scene with pulsing tumor (color-coded by response category), treatment particle effects (directional toward tumor), damage zone wireframe, and autoplay timeline scrubber with play/pause. |

### 3.6 Frontend — Component Architecture

| Component | Responsibility |
|-----------|---------------|
| `UploadPage` | Fetches patient list, search/filter, loads patient info (GTV volume, T-stage, risk, AI recommendation) |
| `VerificationPage` | Displays 3D lung model with tumor toggle + wireframe mode, shows tumor metrics and risk factors, requires manual verification checkbox |
| `TreatmentPage` | 4 treatment cards (Radiation, Chemo, Immunotherapy, Combined), `DoseConfigurator` for parameter tuning, displays kill rate calculations, triggers simulation via POST `/simulate` |
| `SimulationPage` | Tabbed view (Live Simulation / Compare All Treatments), day-by-day playback with `TimelineScrubber`, real-time `SimulationScene` 3D with tumor scaling/particles, `SideEffectsPanel` with severity bars, volume + toxicity charts |
| `ComparisonView` | Fetches `/compare/{id}`, displays 4-column summary cards (final volume, % change, response, max toxicity), overlaid multi-line chart |

---

## 4. Key Technical Decisions

1. **GTV-only extraction** — The segmentation extractor filters `PerFrameFunctionalGroupsSequence` by segment number to extract only GTV-1 frames, avoiding the common pitfall of reading all segments (which yields whole-lung volume ~5429 cm³ instead of the expected 1–150 cm³ GTV).

2. **Procedural 3D fallback** — When GLB meshes fail to generate (e.g., missing DICOM data), the frontend falls back to procedural sphere geometry for lungs + tumor, ensuring the UI always shows a 3D model.

3. **Caching strategy** — Radiomics features (`.npy`), generated meshes (`.glb`), and CT volumes are cached on first computation to avoid re-processing on subsequent API calls.

4. **Rule-based ML fallback** — Since `train_model.py` is not yet implemented, the risk classifier uses a weighted heuristic combining volume, entropy, sphericity, and contrast features, providing reasonable risk estimates without a trained model.

5. **Gompertz + kill-rate treatment model** — Treatment effects are modeled by modifying the Gompertz growth rate constant, with treatment-specific kill rates derived from clinical dose parameters. This provides biologically plausible tumor volume curves without requiring a full PDE simulation.

6. **CORS configuration** — Backend allows origins `localhost:5173` and `localhost:5174` (Vite dev server ports) to support frontend development.

---

## 5. Dependencies

### Backend (Python)
- FastAPI 0.111.0, Uvicorn 0.30.1, Pydantic 2.7.1
- pydicom 2.4.4, SimpleITK 2.3.1
- NumPy 1.26.4, SciPy 1.13.0, scikit-image 0.23.2
- trimesh 4.3.2 (mesh generation)
- pyradiomics 3.1.0 (feature extraction)
- scikit-learn 1.5.0, XGBoost 2.0.3 (ML)
- pandas 2.2.2, matplotlib 3.9.0

### Frontend (JavaScript)
- React 19.2.4, ReactDOM 19.2.4
- @react-three/fiber 9.5.0, @react-three/drei 10.7.7, Three.js 0.183.2
- Recharts 3.8.0
- Axios 1.13.6
- Vite 8.0.1

---
