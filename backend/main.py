from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import text
from database import engine

app = FastAPI(title="IoT Backend")

# Frontend ko API call karne ki permission
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

class Reading(BaseModel):
    device_id: str
    temperature: float
    humidity: float

@app.get("/health")
def health():
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return {"status": "ok", "db": "connected"}

@app.get("/devices")
def get_devices():
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT * FROM devices ORDER BY device_id")).mappings().all()
    return [dict(r) for r in rows]

@app.get("/telemetry")
def get_telemetry(limit: int = 50):
    with engine.connect() as conn:
        rows = conn.execute(
            text("SELECT * FROM telemetry ORDER BY recorded_at DESC LIMIT :limit"),
            {"limit": limit},
        ).mappings().all()
    return [dict(r) for r in rows]

@app.post("/telemetry")
def add_reading(r: Reading):
    with engine.begin() as conn:
        conn.execute(
            text("INSERT INTO telemetry (device_id, temperature, humidity) VALUES (:d, :t, :h)"),
            {"d": r.device_id, "t": r.temperature, "h": r.humidity},
        )
    return {"message": "reading saved"}