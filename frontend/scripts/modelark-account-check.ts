import { modelArkControlClient, ModelArkControlFailure } from '../server/services/generation/modelark-control'
import { MODELARK_IMAGE_MODEL, MODELARK_VIDEO_MODELS } from '../server/services/generation/modelark-models'

// Only read actions: never activate a paid service, create a group, upload photos or generate.
const catalog = [{ id: 'seedream-5-pro', providerModel: MODELARK_IMAGE_MODEL }, ...MODELARK_VIDEO_MODELS]
const names = catalog.map(model => model.providerModel.replace(/-\d{6}$/, ''))
const object = (value: unknown): Record<string, unknown> | undefined => value !== null && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : undefined
const state = (value: unknown) => value === 'Available' ? 'Available' : value === 'Unavailable' ? 'Unavailable' : 'unknown'
const boolean = (value: unknown) => value === true ? 'yes' : value === false ? 'no' : 'unknown'
const client = modelArkControlClient()
async function check(label: string, run: () => Promise<void>) {
  try { await run() }
  catch (error) {
    // Never log provider messages, request headers, raw results, group IDs or portrait URLs.
    console.error(`${label}: ${error instanceof ModelArkControlFailure ? `${error.code} (HTTP ${error.status ?? 'not received'})` : 'invalid_response'}`)
    process.exitCode = 1
  }
}
if (process.argv.length > 2) {
  console.error('Usage: pnpm modelark:check-account')
  process.exitCode = 1
} else {
  await check('Model activation', async () => {
    const result = await client.call('ListModelActivations', { Filter: { FoundationModelNames: names }, PageNumber: 1, PageSize: 100 })
    if (!Array.isArray(result.Items)) throw new Error('invalid_response')
    for (const [index, model] of catalog.entries()) {
      const item = result.Items.map(object).find(item => item?.FoundationModelName === names[index])
      const services = Array.isArray(item?.SubServices) ? item.SubServices.map(object) : []
      const service = services.find(item => item?.SubService === 'base' || item?.SubService === 'Inference')
      console.log(`${model.id}: activation ${state(item?.State)}; inference ${state(service?.Status)}; overdue ${boolean(item?.IsOverdue)}; limited activation ${boolean(item?.IsLimitedActivation)}`)
      if (!item || item.State !== 'Available' || item.IsOverdue !== false || service?.Status !== 'Available') process.exitCode = 1
    }
  })
  for (const groupType of ['AIGC', 'LivenessFace']) await check(`${groupType} library`, async () => {
    const result = await client.call('ListAssetGroups', { Filter: { GroupType: groupType }, MaxResults: 1, ProjectName: 'default' })
    if (!Array.isArray(result.Items)) throw new Error('invalid_response')
    console.log(`${groupType} library: read access accepted; ${result.Items.length ? 'groups exist' : 'no groups in this project'}`)
  })
  console.log('Read-only check: no activation, uploads or charges. Library reads do not confirm registration rights; real-person verification and a paid generation are separate checks.')
}
