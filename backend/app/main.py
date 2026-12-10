from fastapi import FastAPI

from app.gateway.client import client

ATRIBUSI = {
    "sumber": "MAGMA Indonesia, PVMBG",
    "catatan": "Bukan kanal peringatan resmi PVMBG. Ikuti arahan resmi PVMBG dan BPBD setempat.",
}

app = FastAPI(title="Jangkau API")


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/status-gunung")
def status_gunung():
    data = client().get("/api/v2/volcano/list/status-date", ttl=300)
    return {"data": data, **ATRIBUSI}
