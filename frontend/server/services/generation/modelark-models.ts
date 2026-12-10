export const MODELARK_BASE_URL = 'https://ark.ap-southeast.bytepluses.com/api/v3'
export const MODELARK_IMAGE_MODEL = 'dola-seedream-5-0-pro-260628'
export const MODELARK_IMAGE_MODELS = [
  { id: 'seedream-5-pro', providerModel: MODELARK_IMAGE_MODEL, env: 'ARK_SEEDREAM_5_PRO_MODEL' },
  { id: 'seedream-5-5', providerModel: 'dola-seedream-5-5-261028', env: 'ARK_SEEDREAM_5_5_MODEL' },
  { id: 'seedream-5-flash', providerModel: 'dola-seedream-5-0-flash-260915', env: 'ARK_SEEDREAM_5_FLASH_MODEL' },
] as const

/** Provider IDs are account-independent defaults; a local endpoint can override each model. */
export const MODELARK_VIDEO_MODELS = [
  { id: 'seedance-2-5', providerModel: 'dreamina-seedance-2-5-260628', env: 'ARK_SEEDANCE_2_5_MODEL', maxDuration: 30, maxReferences: 15 },
  { id: 'seedance-2-5-flash', providerModel: 'dreamina-seedance-2-5-flash-261115', env: 'ARK_SEEDANCE_2_5_FLASH_MODEL', maxDuration: 30, maxReferences: 10 },
  { id: 'seedance-2-0', providerModel: 'dreamina-seedance-2-0-260128', env: 'ARK_SEEDANCE_2_0_MODEL', maxDuration: 15, maxReferences: 9 },
  { id: 'seedance-2-0-fast', providerModel: 'dreamina-seedance-2-0-fast-260128', env: 'ARK_SEEDANCE_2_0_FAST_MODEL', maxDuration: 15, maxReferences: 9 },
  { id: 'seedance-2-0-mini', providerModel: 'dreamina-seedance-2-0-mini-260615', env: 'ARK_SEEDANCE_2_0_MINI_MODEL', maxDuration: 15, maxReferences: 9 },
] as const

export function isModelArkProviderModel(value: string, expected: string): boolean {
  return value === expected || /^ep-[a-zA-Z0-9-]+$/.test(value)
}
