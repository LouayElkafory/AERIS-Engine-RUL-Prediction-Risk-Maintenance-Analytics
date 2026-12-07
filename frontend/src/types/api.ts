export type RiskPriority = 'critical' | 'attention' | 'healthy' | 'unavailable'
export type PredictionStatus = 'available' | 'pending' | 'unavailable' | 'failed'

export interface EngineSummary {
  engine_id: string
  current_cycle: number | null
  predicted_rul_cycles: number | null
  priority: RiskPriority
  suggested_next_step: string | null
  prediction_status: PredictionStatus
}

export interface FleetResponse {
  total_engines: number
  matched_engines: number
  predictions_available: number
  critical_max_cycles: number
  attention_max_cycles: number
  distribution: Record<RiskPriority, number>
  engines: EngineSummary[]
  total_pages: number
  page: number
  page_size: number
}

export interface SeriesPoint {
  cycle: number
  value: number
  series?: string
}

export interface EngineDetails extends EngineSummary {
  dataset: string
  official_rul_cycles: number | null
  rul_history: Array<{ cycle: number; predicted_rul_cycles: number }> | null
  sensor_history: Array<{ cycle: number; sensors: Record<string, number> }> | null
  explanation: {
    status: 'available' | 'unavailable' | 'pending'
    message: string
    contributions?: Array<{ feature: string; contribution: number }>
  }
  maintenance_guidance: {
    status: 'available' | 'unavailable' | 'pending'
    rule: string | null
    message: string
  }
}

export interface CostScenarioRequest {
  attention_threshold_cycles: number
  scenario_horizon_cycles: number
  preventive_cost_usd: number
  failure_cost_usd: number
  fixed_interval_cycles: number
  preventive_effectiveness_pct: number
}

export interface CostStrategy {
  key: 'run_to_failure' | 'fixed_schedule' | 'model_driven'
  label: string
  total_cost_usd: number | null
  preventive_interventions: number | null
  assumed_failures: number | null
  preventive_cost_usd: number | null
  failure_cost_usd: number | null
  explanation: string
}

export interface CostScenarioResponse {
  status: 'available' | 'pending' | 'unavailable'
  assumptions: CostScenarioRequest
  engine_count: number
  dataset_name: string
  strategies: CostStrategy[]
  savings_vs_run_to_failure_usd: number | null
  provenance: 'scenario_assumption'
}

export interface EvaluationPoint {
  engine_id: string
  actual_rul_cycles: number
  predicted_rul_cycles: number
  residual_cycles: number
}

export interface RulRangeMetric {
  range: string
  engines: number
  mae_cycles: number
  rmse_cycles: number
  nasa_score: number
  error_direction: string
}

export interface ModelPerformance {
  split: string
  engine_count: number
  mae_cycles: number
  rmse_cycles: number
  r2: number
  nasa_score: number
  median_absolute_error_cycles: number | null
  prediction_cap_cycles: number
  evaluation_points: EvaluationPoint[] | null
  residual_distribution: Array<{ residual_cycles: number; count: number }> | null
  by_rul_range: RulRangeMetric[] | null
  limitations: string[]
}
