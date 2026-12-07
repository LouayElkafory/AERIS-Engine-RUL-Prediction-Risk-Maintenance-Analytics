import { afterEach, describe, expect, it, vi } from 'vitest'
import { getEngine, getFleet, postCostScenario, postTestCaseFile } from './client'

function jsonResponse(body: unknown = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('active uploaded dataset API wiring', () => {
  it('uses the active dataset for Fleet Overview queries', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse())
    vi.stubGlobal('fetch', fetchMock)

    await getFleet({
      criticalMaxCycles: 15,
      attentionMaxCycles: 30,
      search: '',
      priority: 'all',
      page: 1,
      pageSize: 6,
      sort: 'predicted_rul_asc',
    }, undefined, 'upload-123')

    expect(String(fetchMock.mock.calls[0][0])).toContain('dataset_id=upload-123')
  })

  it('uses the active dataset for engine details and cost scenarios', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse())
    vi.stubGlobal('fetch', fetchMock)
    const scenario = {
      attention_threshold_cycles: 30,
      scenario_horizon_cycles: 30,
      preventive_cost_usd: 8000,
      failure_cost_usd: 40000,
      fixed_interval_cycles: 150,
      preventive_effectiveness_pct: 80,
    }

    await getEngine('ENG-008', 'planning', undefined, 15, 30, 'upload-123')
    await postCostScenario(scenario, undefined, 'upload-123')

    expect(String(fetchMock.mock.calls[0][0])).toContain('dataset_id=upload-123')
    expect(String(fetchMock.mock.calls[1][0])).toContain('dataset_id=upload-123')
  })

  it('sends the selected file name and raw sensor text to the predictor', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'available', engines: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const contents = 'unit,cycle,op1,op2,op3,s1,s2,s3,s4,s5,s6,s7,s8,s9,s10,s11,s12,s13,s14,s15,s16,s17,s18,s19,s20,s21\n'
    const file = { name: 'reserved-sample.csv', text: async () => contents } as File

    await postTestCaseFile(file, 15, 30)

    const [, options] = fetchMock.mock.calls[0]
    expect(options.method).toBe('POST')
    expect(options.body).toBe(contents)
    expect(options.headers).toMatchObject({
      'Content-Type': 'text/plain',
      'X-Upload-Filename': 'reserved-sample.csv',
    })
  })
})
