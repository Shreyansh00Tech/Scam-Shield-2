from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.database import store
from app.routes.api import router
from app.services.inference import get_engine


@asynccontextmanager
async def lifespan(_: FastAPI):
    store.init_db()
    get_engine()  # load all trained artefacts once
    yield


app = FastAPI(title="ScamShield AI", version="1.0.0", lifespan=lifespan,
              description="Explainable multimodal scam detection - advisory risk intelligence, not an automatic blocker.")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"], allow_methods=["*"], allow_headers=["*"])
app.include_router(router)

# Optional: serve the built React app from the same process (npm run build -> frontend/dist)
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = DIST / path
        return FileResponse(f if f.is_file() else DIST / "index.html")
