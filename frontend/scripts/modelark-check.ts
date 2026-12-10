import { checkModelArkAccess } from '../server/services/generation/modelark-access'

try {
  if (process.argv.length > 2) throw new Error('unexpected_arguments')
  const result = await checkModelArkAccess()
  console.log(`Model catalog: ${result.catalog.ok ? 'accessible' : 'unavailable'} (HTTP ${result.catalog.httpStatus ?? 'connection failed'})`)
  for (const model of result.models) {
    const visibility = model.visible === null ? 'not checked' : model.visible ? 'visible' : 'not visible'
    const access = model.taskRead ? `${model.taskRead.ok ? 'accepted' : 'failed'} (HTTP ${model.taskRead.httpStatus ?? 'connection failed'})` : 'not checked'
    console.log(`${model.modelId}: ${model.configured ? 'configured' : 'disabled or invalid configuration'}; catalog ${visibility}; task read ${access}`)
  }
  console.log('Read-only check. No generation or charge. Model activation, balance and paid generation remain unverified.')
  if (!result.catalog.ok || result.models.some(model => model.taskRead && !model.taskRead.ok)) process.exitCode = 1
} catch {
  // No raw response, headers, keys or provider error messages in terminal output.
  console.error('ModelArk check failed. Check ARK_API_KEY, the trusted AP base URL, and command arguments.')
  process.exitCode = 1
}
