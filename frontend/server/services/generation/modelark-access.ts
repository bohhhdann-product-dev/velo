import { generationConfig } from './config'
import { MODELARK_IMAGE_MODEL, MODELARK_VIDEO_MODELS } from './modelark-models'

interface ReadCheck { ok: boolean; httpStatus: number | null }

/** Read-only diagnostics: no generation, no request bodies, no task content in the result.
 * Visibility and task-list access do not establish activation, credit balance or paid readiness.
 */
export async function checkModelArkAccess(fetcher: typeof fetch = fetch) {
  const config = generationConfig()
  if (!config.modelArkConfigured) throw new Error('modelark_connection_not_configured')
  async function read(path: string, field: 'data' | 'items') {
    try {
      const response = await fetcher(config.baseUrl + path, { method: 'GET',
        headers: { Authorization: `Bearer ${config.key}` }, redirect: 'error', signal: AbortSignal.timeout(20_000) })
      const body = await response.json().catch(() => null)
      return { ok: response.ok && Array.isArray(body?.[field]), httpStatus: response.status,
        // Only model IDs are needed; task bodies and error messages never leave this function.
        ids: field === 'data' && response.ok && Array.isArray(body?.data)
          ? new Set<string>(body.data.flatMap((item: unknown) => item && typeof item === 'object' && 'id' in item && typeof item.id === 'string' ? [item.id] : []))
          : new Set<string>() }
    } catch { return { ok: false, httpStatus: null, ids: new Set<string>() } }
  }
  const catalog = await read('/models', 'data')
  const models: { modelId: string; configured: boolean; visible: boolean | null; taskRead: ReadCheck | null }[] = []
  for (const model of [{ id: 'seedream-5-pro', providerModel: MODELARK_IMAGE_MODEL }, ...MODELARK_VIDEO_MODELS]) {
    const selected = config.modelArkModels[model.id]!
    let taskRead: ReadCheck | null = null
    if (selected.configured && model.id !== 'seedream-5-pro') {
      const query = new URLSearchParams({ page_size: '1', 'filter.model': selected.providerModel })
      const result = await read(`/contents/generations/tasks?${query}`, 'items')
      taskRead = { ok: result.ok, httpStatus: result.httpStatus }
    }
    models.push({ modelId: model.id, configured: selected.configured,
      visible: catalog.ok ? catalog.ids.has(model.providerModel) : null, taskRead })
  }
  return { catalog: { ok: catalog.ok, httpStatus: catalog.httpStatus }, models }
}
