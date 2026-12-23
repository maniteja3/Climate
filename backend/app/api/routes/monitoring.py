from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["monitoring"])


@router.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "ClimateExtremeAI backend",
        "message": "Backend is running.",
    }
