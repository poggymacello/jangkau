"""Router REST Jangkau (prefix /api)."""
from fastapi import APIRouter

from app.api import gunung, kutipan, laporan, lembar, notifikasi, operator, replay, ubin, zona

router = APIRouter(prefix="/api")
router.include_router(gunung.router)
router.include_router(zona.router)
router.include_router(lembar.router)
router.include_router(kutipan.router)
router.include_router(notifikasi.router)
router.include_router(operator.router)
router.include_router(replay.router)
router.include_router(laporan.router)
router.include_router(ubin.router)
