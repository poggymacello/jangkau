import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api import router as api_router
from app.gateway.client import client

log = logging.getLogger(__name__)

ATRIBUSI = {
    "sumber": "MAGMA Indonesia, PVMBG",
    "catatan": "Bukan kanal peringatan resmi PVMBG. Ikuti arahan resmi PVMBG dan BPBD setempat.",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # DB + poller hanya saat server jalan sungguhan (TestClient tanpa `with` tidak memicu ini)
    from app import store
    store.init_db()
    jalan = os.getenv("JANGKAU_SCHEDULER", "1") != "0"
    if jalan:
        from app import scheduler
        scheduler.start()
    yield
    if jalan:
        from app import scheduler
        scheduler.stop()


app = FastAPI(title="Jangkau API", version="0.1.0", lifespan=lifespan)

# CORS terbatas: daftar origin dari env CORS_ORIGINS (dipisah koma), tanpa kredensial
_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
if _origins:
    app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_credentials=False,
                       allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


@app.middleware("http")
async def header_keamanan(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")  # token ada di URL lembar
    resp.headers.setdefault("X-Frame-Options", "DENY")
    p = request.url.path
    if p.startswith(("/api/lembar", "/api/paket")):
        resp.headers["Cache-Control"] = "no-store"
    return resp


app.include_router(api_router)


@app.get("/api/health")
def health():
    from app import config
    hasil = {"ok": True, "mode": config.JANGKAU_MODE}
    try:
        from app import store
        hasil["umur_data"] = store.umur_data()
    except Exception as e:  # noqa: BLE001 - store belum siap tidak boleh membuat health gagal
        log.warning("umur_data tidak tersedia: %s", e)
    return hasil


@app.get("/api/status-gunung")
def status_gunung():
    data = client().get("/api/v2/volcano/list/status-date", ttl=300)
    return {"data": data, **ATRIBUSI}
