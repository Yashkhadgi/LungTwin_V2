"""
app.py  —  FastAPI entry point for Digital Twin Lung Metaverse backend.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os

from api.routes import router

app = FastAPI(
    title="Lung Digital Twin v2 API",
    description="Backend for personalized lung cancer treatment simulation",
    version="2.0.0",
)

# ── CORS ──────────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routes ────────────────────────────────────────────────────────────────────
app.include_router(router)

# ── Static files (serve .glb meshes) ──────────────────────────────────────────
MESH_DIR = os.path.join(os.path.dirname(__file__), "..", "data", "meshes")
os.makedirs(MESH_DIR, exist_ok=True)
app.mount("/meshes", StaticFiles(directory=MESH_DIR), name="meshes")

# ── Run ────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="0.0.0.0", port=8001, reload=True)
