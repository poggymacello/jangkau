"""Router REST Jangkau (prefix /api)."""
from fastapi import APIRouter

from app.api import gunung, lembar, operator, zona

router = APIRouter(prefix="/api")
router.include_router(gunung.router)
router.include_router(zona.router)
router.include_router(lembar.router)
router.include_router(operator.router)
