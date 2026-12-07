from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.app.schemas import (
    CostScenarioRequest,
    CostScenarioResponse,
    EngineDetails,
    FleetResponse,
    HealthResponse,
    ModelPerformance,
)
from backend.app.services.model_service import CmapssService, DataUnavailableError
from backend.app.services.upload_service import UploadValidationError, predict_uploaded_test_case

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 5 * 1024 * 1024


@asynccontextmanager
async def lifespan(app: FastAPI):
    service = CmapssService()
    app.state.service = None
    app.state.service_error = None
    try:
        service.initialize()
        app.state.service = service
        logger.info("Aeris API is ready: %s", service.validation_info)
    except Exception as error:  # Keep health and error responses available when local artifacts are absent.
        app.state.service_error = str(error)
        logger.exception("Aeris model service could not initialize")
    yield


app = FastAPI(
    title="Aeris FD001 API",
    description="Local API for the NASA C-MAPSS FD001 RUL research dashboard.",
    version="1.0.0",
    lifespan=lifespan,
)

origins = [
    origin.strip()
    for origin in os.getenv(
        "CMAPSS_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Accept", "Content-Type", "X-Upload-Filename"],
)


def _service(request: Request) -> CmapssService:
    service = getattr(request.app.state, "service", None)
    if service is None:
        detail = getattr(request.app.state, "service_error", None) or "The FD001 model service is not ready."
        raise HTTPException(status_code=503, detail=detail)
    return service


@app.get("/api/v1/health", response_model=HealthResponse, tags=["health"])
def health(request: Request) -> dict:
    service = getattr(request.app.state, "service", None)
    if service is None:
        detail = getattr(request.app.state, "service_error", None)
        return CmapssService().health(detail)
    return service.health()


@app.get("/api/v1/fleet", response_model=FleetResponse, tags=["fleet"])
def fleet(
    request: Request,
    critical_max_cycles: int = Query(default=15, ge=1, le=124),
    attention_max_cycles: int = Query(default=30, ge=2, le=125),
    search: str = Query(default="", max_length=32),
    priority: Literal["critical", "attention", "healthy"] | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=6, ge=1, le=100),
    sort: Literal["predicted_rul_asc", "current_cycle_asc", "engine_id_asc"] = "predicted_rul_asc",
    dataset_id: str | None = Query(default=None, max_length=32),
) -> dict:
    if critical_max_cycles >= attention_max_cycles:
        raise HTTPException(status_code=422, detail="attention_max_cycles must be greater than critical_max_cycles.")
    try:
        return _service(request).get_fleet(
            critical_max_cycles,
            attention_max_cycles,
            search,
            priority,
            page,
            page_size,
            sort,
            dataset_id,
        )
    except KeyError as error:
        raise HTTPException(status_code=404, detail=str(error).strip("'")) from error


@app.get("/api/v1/engines/{engine_id}", response_model=EngineDetails, tags=["engines"])
def engine(
    engine_id: str,
    request: Request,
    mode: Literal["planning", "evaluation"] = "planning",
    critical_max_cycles: int = Query(default=15, ge=1, le=124),
    attention_max_cycles: int = Query(default=30, ge=2, le=125),
    dataset_id: str | None = Query(default=None, max_length=32),
) -> dict:
    if critical_max_cycles >= attention_max_cycles:
        raise HTTPException(status_code=422, detail="attention_max_cycles must be greater than critical_max_cycles.")
    try:
        return _service(request).get_engine(engine_id, mode, critical_max_cycles, attention_max_cycles, dataset_id)
    except KeyError as error:
        raise HTTPException(status_code=404, detail=str(error).strip("'")) from error


@app.post("/api/v1/cost-scenarios", response_model=CostScenarioResponse, tags=["scenarios"])
def cost_scenario(
    body: CostScenarioRequest,
    request: Request,
    dataset_id: str | None = Query(default=None, max_length=32),
) -> dict:
    try:
        return _service(request).calculate_cost_scenario(body, dataset_id)
    except KeyError as error:
        raise HTTPException(status_code=404, detail=str(error).strip("'")) from error


@app.get("/api/v1/model/performance", response_model=ModelPerformance, tags=["evaluation"])
def model_performance(request: Request) -> dict:
    return _service(request).get_performance()


@app.get("/api/v1/model/performance/export", tags=["evaluation"])
def model_performance_export(request: Request) -> Response:
    csv_data = _service(request).export_performance_csv()
    return Response(
        content=csv_data,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="cmapss-fd001-model-performance.csv"'},
    )


@app.post("/api/v1/test-cases/predict", tags=["test-cases"])
async def predict_test_case(
    request: Request,
    critical_max_cycles: int = Query(default=15, ge=1, le=124),
    attention_max_cycles: int = Query(default=30, ge=2, le=125),
) -> dict:
    if critical_max_cycles >= attention_max_cycles:
        raise HTTPException(status_code=422, detail="attention_max_cycles must be greater than critical_max_cycles.")
    service = _service(request)

    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="The uploaded file is larger than 5 MB.")
    body = await request.body()
    if len(body) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="The uploaded file is larger than 5 MB.")
    try:
        text = body.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise HTTPException(status_code=422, detail="The file must be a UTF-8 text file.") from error

    try:
        return predict_uploaded_test_case(
            service,
            text,
            critical_max_cycles,
            attention_max_cycles,
            request.headers.get("x-upload-filename"),
        )
    except UploadValidationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.get("/api/v1/test-cases/sample", tags=["test-cases"])
def test_case_sample(request: Request) -> Response:
    try:
        content = _service(request).export_test_case_sample_csv()
    except DataUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="fd001-reserved-20-engine-test-case.csv"'},
    )


@app.get("/api/v1/test-cases/{dataset_id}", tags=["test-cases"])
def uploaded_test_case(dataset_id: str, request: Request) -> dict:
    try:
        return _service(request).get_uploaded_prediction(dataset_id)
    except KeyError as error:
        raise HTTPException(status_code=404, detail=str(error).strip("'")) from error


# Keep this last: it serves the built frontend (Docker deployment) and must not shadow /api routes.
_dist = Path(__file__).resolve().parents[2] / "frontend_dist"
if _dist.exists():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="frontend")
