from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

RiskPriority = Literal["critical", "attention", "healthy", "unavailable"]
PredictionStatus = Literal["available", "pending", "unavailable", "failed"]


class EngineSummary(BaseModel):
    engine_id: str
    current_cycle: int | None
    predicted_rul_cycles: float | None
    priority: RiskPriority
    suggested_next_step: str | None
    prediction_status: PredictionStatus


class FleetDistribution(BaseModel):
    critical: int
    attention: int
    healthy: int
    unavailable: int


class FleetResponse(BaseModel):
    total_engines: int
    matched_engines: int
    predictions_available: int
    critical_max_cycles: int
    attention_max_cycles: int
    distribution: FleetDistribution
    engines: list[EngineSummary]
    total_pages: int
    page: int
    page_size: int


class SeriesPoint(BaseModel):
    cycle: int
    predicted_rul_cycles: float


class SensorPoint(BaseModel):
    cycle: int
    sensors: dict[str, float]


class ModelExplanation(BaseModel):
    status: Literal["available", "unavailable", "pending"]
    message: str
    contributions: list[dict[str, float | str]] | None = None


class MaintenanceGuidance(BaseModel):
    status: Literal["available", "unavailable", "pending"]
    rule: str | None
    message: str


class EngineDetails(EngineSummary):
    dataset: str
    official_rul_cycles: int | None
    rul_history: list[SeriesPoint] | None
    sensor_history: list[SensorPoint] | None
    explanation: ModelExplanation
    maintenance_guidance: MaintenanceGuidance


class CostScenarioRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attention_threshold_cycles: int = Field(ge=1, le=125)
    scenario_horizon_cycles: int = Field(ge=1, le=10_000)
    preventive_cost_usd: float = Field(ge=0, le=1_000_000_000, allow_inf_nan=False)
    failure_cost_usd: float = Field(ge=0, le=1_000_000_000, allow_inf_nan=False)
    fixed_interval_cycles: int = Field(ge=1, le=100_000)
    preventive_effectiveness_pct: float = Field(default=80, ge=0, le=100, allow_inf_nan=False)


class CostStrategy(BaseModel):
    key: Literal["run_to_failure", "fixed_schedule", "model_driven"]
    label: str
    total_cost_usd: float | None
    preventive_interventions: int | None
    assumed_failures: float | None
    preventive_cost_usd: float | None
    failure_cost_usd: float | None
    explanation: str


class CostScenarioResponse(BaseModel):
    status: Literal["available", "pending", "unavailable"]
    assumptions: CostScenarioRequest
    engine_count: int
    dataset_name: str
    strategies: list[CostStrategy]
    savings_vs_run_to_failure_usd: float | None
    provenance: Literal["scenario_assumption"]


class EvaluationPoint(BaseModel):
    engine_id: str
    actual_rul_cycles: int
    predicted_rul_cycles: float
    residual_cycles: float


class RulRangeMetric(BaseModel):
    range: str
    engines: int
    mae_cycles: float
    rmse_cycles: float
    nasa_score: float
    error_direction: str


class ModelPerformance(BaseModel):
    split: str
    engine_count: int
    mae_cycles: float
    rmse_cycles: float
    r2: float
    nasa_score: float
    median_absolute_error_cycles: float | None
    prediction_cap_cycles: int
    evaluation_points: list[EvaluationPoint]
    residual_distribution: list[dict[str, int]]
    by_rul_range: list[RulRangeMetric]
    limitations: list[str]


class HealthResponse(BaseModel):
    status: Literal["ready", "not_ready"]
    dataset: str
    model: str
    model_version: str | None
    model_ready: bool
    engine_count: int
    reserved_upload_engine_count: int
    reserved_upload_engine_ids: list[str]
    feature_count: int
    detail: str | None = None
