# Comprehensive Project Report: Digital Twin Lung Metaverse

> **Date:** 2026-03-28
> **Overall Progress:** ~85% Complete

## 1. Project Overview
The **Digital Twin Lung Metaverse** is a full-stack web application designed to create personalized 3D digital twins of lung cancer patients from DICOM CT scan data. It serves as an advanced clinical tool to simulate and compare treatment outcomes—such as Radiation, Chemotherapy, Immunotherapy, and Combined Chemo-RT—with deep AI-based risk classification, day-by-day tumor volume tracking, and side-effect modeling.

---

## 2. What Has Been Done (Progress)

The project is largely functional with the core backbone completely implemented.

### ✅ Completed Modules:
1. **Backend Data Pipeline (100%)**:
   - DICOM processing, HU conversion, and isotropic resampling.
   - Frame-level GTV-1 (Gross Tumor Volume) extraction from DICOM SEG.
   - Radiomics feature extraction using `PyRadiomics` (shape, GLCM, GLRLM, etc.).
   - 3D Mesh Generation (Lung + Tumor) via marching cubes and Laplacian smoothing into `.glb` format.
2. **Backend Simulation Engine (100%)**:
   - Implemented Gompertz tumor growth modeling.
   - Day-by-day treatment Simulator with defined kill rates.
   - Comprehensive side-effects phase-aware modeling (fatigue, nausea, hair loss, etc.).
3. **API & Routing (100%)**:
   - FastAPI server with 9+ REST endpoints handling predictions, patient info, mesh serving, and simulations.
4. **Frontend UI & 3D Visualization (100%)**:
   - 4-step wizard: patient selection, verification, treatment configuration, and simulation.
   - Dynamic 3D lung viewer using Three.js and `@react-three/fiber` with procedurally falling back models.
   - Live Simulation playback with `TimelineScrubber` and comparison charts logic implemented.

### 🟡 Work In Progress / Pending:
- **Machine Learning (50%)**: Risk Classifier and Survival Predictor implemented with Random Forest and Kaplan-Meier estimators, but model training (`train_model.py`) is pending. Reverting to rule-based fallback currently.
- **Deployment & Notebooks (0%)**: Dockerization not started. Notebooks empty.

---

## 3. Technology Stack & Tools Used

### Backend Stack
- **Language**: Python 3.9+
- **Framework**: FastAPI (0.111.0), Uvicorn, Pydantic
- **Medical Imaging Data & Processing**: `pydicom` (DICOM reader), `SimpleITK` (Image processing), `pyradiomics` (Feature extraction), `trimesh` (3D Meshes), `scikit-image`
- **Data Science & ML**: `NumPy`, `SciPy`, `pandas`, `scikit-learn`, `xgboost`, `matplotlib`

### Frontend Stack
- **Language & Framework**: JavaScript, React 19, Node.js 18+
- **Bundler**: Vite 8.0
- **3D Graphics & Visualization**: `three`, `@react-three/fiber`, `@react-three/drei`
- **Charting & Data Visualization**: `recharts`
- **API Requests**: `axios`
- **Styling**: Custom CSS (dark medical/sci-fi theme using CSS variables)

---

## 4. Implementation Methodology

1. **DICOM Ingestion**: 
   Reads CT scans and ignores RTSTRUCT. Applies HU bounds masking. GTV-1 segmentation frames are strictly selected to calculate exact tumor volume and avoid overall lung mass.
2. **Feature Extraction & Risk Allocation**: 
   Radiomics generates features, caching them to `.npy` to prevent long load times. A Random Forest heuristic categorizes patient risks.
3. **Simulation Math**: 
   Operates using Gompertz differential growth parameters: $V(t) = V0 \times \exp((a/b) \times (1 - \exp(-b \times t)))$. Treatments mathematically reduce the 'a' growth parameter mimicking realistic tumor shrinkage.
4. **UI/UX Strategy**: 
   A strict, linear 4-step process ensures correct sequential data pipeline validation. 3D objects are served as GLB directly to the Three.js canvas.

---

## 5. Project Folder Structure

```text
digital-twin-lung-metaverse/
├── backend/                  # Python 3.9+ FastAPI server
│   ├── app.py                # App entry point, CORS config, server config
│   ├── api/
│   │   └── routes.py         # REST api endpoints definition
│   ├── pipeline/
│   │   ├── dicom_processor.py        # DICOM to voxel operations
│   │   ├── segmentation_extractor.py # Isolate tumor arrays
│   │   ├── radiomics_extractor.py    # Math/Statistical extraction
│   │   └── mesh_generator.py         # 3D .GLB conversions
│   ├── ml/
│   │   ├── risk_classifier.py        # Fallback heuristic / RF classifier
│   │   ├── survival_predictor.py     # Kaplan-Meier survival estimators
│   │   └── train_model.py            # Pending implementation
│   ├── simulation/
│   │   ├── gompertz_model.py         # Algorithm base
│   │   ├── treatment_simulator.py    # Time step treatment applier
│   │   └── side_effects_model.py     # Toxicity mapping
│   └── requirements.txt
│
├── frontend/                 # Vite + React 19 Frontend App
│   ├── src/
│   │   ├── App.jsx                   # Main Wrapper
│   │   ├── main.jsx
│   │   ├── index.css                 # Main Stylesheets (Sci-fi Theme)
│   │   ├── pages/
│   │   │   ├── UploadPage.jsx
│   │   │   ├── VerificationPage.jsx
│   │   │   ├── TreatmentPage.jsx
│   │   │   └── SimulationPage.jsx
│   │   └── components/
│   │       ├── LungViewer3D.jsx      # 3D Component Instance
│   │       ├── SimulationScene.jsx
│   │       ├── ComparisonView.jsx
│   │       ├── DoseConfigurator.jsx
│   │       ├── SideEffectsPanel.jsx
│   │       └── TimelineScrubber.jsx
│   ├── package.json
│   └── vite.config.js
│
├── data/                     # Ignored Data Directory (DICOM files, models, GLBs)
├── notebooks/                # Jupyter analytical explorations space
├── implementation.md         # Extended Implementation docs
├── progress.md               # Raw progress tracking sheet
└── README.md                 # Project Setup & Execution instructions
```

---

## 6. How to Run the Project

**1. Backend (Terminal 1)**
```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```
Server is accessible via: `http://localhost:8000`

**2. Frontend (Terminal 2)**
```bash
cd frontend
npm install
npm run dev
```
Web App is accessible via: `http://localhost:5173`

---

## 7. Next Steps & Known Issues

1. **Train Model (`train_model.py`)**: Needs an actual pipeline to compile the dataset and train the `risk_model.pkl` Random Forest risk classifier rather than relying purely on the rule-based backup.
2. **Environment Variables Configs**: Backend URL (`localhost:8000`) is hardcoded in the frontend components and requires an `.env` migration.
3. **Automated Testing Suite**: Neither frontend components nor backend API currently possess integration/unit tests frameworks.
4. **DevOps**: Project requires Containerization via `Dockerfile` and `docker-compose.yml` for unified distribution.
5. **Mobile View**: Optimization is largely desktop-driven. Needs media-query checks.
