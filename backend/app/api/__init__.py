"""Router REST Jangkau (prefix /api)."""
from fastapi import APIRouter

from app.api import gunung, lembar, zona

router = APIRouter(prefix="/api")
router.include_router(gunung.router)
router.include_router(zona.router)
router.include_router(lembar.router)
