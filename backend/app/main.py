import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api import router as api_router

log = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(_app: FastAPI):
    # DB + poller hanya saat server jalan sungguhan (TestClient tanpa `with` tidak memicu ini)
    from app import store
    store.init_db()
    jalan = os.getenv("JANGKAU_SCHEDULER", "1") != "0"
    panas = None
    if jalan:
        from app import scheduler
        from app.api import ubin
        scheduler.start()
        # tile peta beranda dan gunung demo diambil sekali ke cache server, di latar belakang
        panas = asyncio.create_task(ubin.panaskan())
    yield
    if jalan:
        from app import scheduler
        from app.api import ubin
        scheduler.stop()
        if panas is not None:
            panas.cancel()
        await ubin.tutup()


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
    resp.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
    p = request.url.path
    if p.startswith("/api/"):
        # API hanya mengembalikan JSON: tidak ada yang boleh dimuat atau di-frame dari jawabannya
        resp.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
    if p.startswith(("/api/lembar", "/api/paket", "/api/operator")):
        resp.headers["Cache-Control"] = "no-store"
    # HSTS hanya bila sampai lewat HTTPS (langsung atau di belakang Caddy/proksi)
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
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


@app.get("/api/kuota")
def kuota():
    """Jumlah permintaan Jangkau ke API MAGMA hari ini (hari UTC), per endpoint, dan batasnya.
    Hanya membaca penghitung di server; tidak memanggil MAGMA."""
    from app import config
    from app.gateway.client import client
    return {"mode": config.JANGKAU_MODE, **client().ringkasan_kuota()}
