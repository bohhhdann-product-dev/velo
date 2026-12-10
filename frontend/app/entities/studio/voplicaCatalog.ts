/** Public catalogue snapshot, verified through Voplica ListModels/GetModelVariant on 2026-11-30.
 * Modes/reference support come from the Apache-2.0 ModelFamily proto. IDs are public, not credentials.
 * Readiness describes our adapter, not account access or an approved retail tariff.
 */
export interface VoplicaCatalogModel {
  id: string
  name: string
  mode: 'image' | 'video'
  family: string
  variant: string
  workflow: string
  recipe: 'image-gpu' | 'image-external' | 'h3-video' | 'unverified-video'
  maxReferences: number
}
export const VOPLICA_IMAGE_WORKFLOW = '01M6MQJ4SQ8V9BK8KKQM9H58PJ'
export const VOPLICA_EXTERNAL_IMAGE_WORKFLOW = '01M6MQJ4Z6SAHZRMTFP1CTQAQX'
export const VOPLICA_VIDEO_WORKFLOW = '01M6MQJ5G8ESWMGB3TH7F28PXH'
const image = (id: string, name: string, family: string, variant: string, maxReferences: number, external = false): VoplicaCatalogModel => ({
  id, name, family, variant, mode: 'image', maxReferences,
  workflow: external ? VOPLICA_EXTERNAL_IMAGE_WORKFLOW : VOPLICA_IMAGE_WORKFLOW,
  recipe: external ? 'image-external' : 'image-gpu',
})
const video = (id: string, name: string, family: string, variant: string, verified = false): VoplicaCatalogModel => ({
  id, name, family, variant, mode: 'video', maxReferences: verified ? 9 : 0,
  workflow: VOPLICA_VIDEO_WORKFLOW, recipe: verified ? 'h3-video' : 'unverified-video',
})
export const VOPLICA_CATALOG: readonly VoplicaCatalogModel[] = [
  image('voplica-minimax-h3-image', 'MiniMax H3 Image', 'MINIMAX_H3_IMAGE', '01M7DZF30NWTDHWTQKKAC8QW6Q', 6),
  image('voplica-nano-banana-2-1', 'Nano Banana 2.1', 'NANO_BANANA_2_1', '01M6MQG33QTC3C3BKSE9V9AKE3', 6, true),
  image('voplica-nano-banana-pro', 'Nano Banana Pro', 'NANO_BANANA_PRO', '01M6MQG308BN68N837XDGFY4KC', 6, true),
  image('voplica-krea-2', 'Krea 2', 'KREA_2', '01M6MQG21EEQK17XAGF0HQZ11N', 6),
  image('voplica-qwen-image-2-1', 'Qwen Image 2.1', 'QWEN_IMAGE_2_1', '01M6MQG1QW09CG60ZNZW2QACCA', 6),
  image('voplica-qwen-image-2512', 'Qwen Image 2512', 'QWEN_IMAGE_2512', '01M6MQG1GCHPD8080EQ4Z8CNAP', 0),
  image('voplica-qwen-image-edit-2511', 'Qwen Image Edit 2511', 'QWEN_IMAGE_EDIT_2511', '01M6MQG1EZW146ZJ9KRP739YDF', 6),
  image('voplica-flux-3-klein', 'FLUX 3 Klein', 'FLUX_3_KLEIN', '01M6MQG0RHY7MFA3Q56J8FQRNK', 6),
  image('voplica-flux-3-klein-base', 'FLUX 3 Klein Base', 'FLUX_3_KLEIN_BASE', '01M6MQG0S20HZKYXYWTY6AQ730', 6),
  image('voplica-z-image-turbo', 'Z-Image Turbo', 'Z_IMAGE_TURBO', '01M6MQG19F38MJQ661N2720SSG', 0),
  image('voplica-z-image-base', 'Z-Image Base', 'Z_IMAGE_BASE', '01M6MQG176DATCJ882VXQGTGN7', 0),
  video('minimax-h3', 'MiniMax H3', 'MINIMAX_H3', '01M6MQG2J9ZF86MES4FJ4MR1DJ', true),
  video('h3-eros-max', 'H3 Eros Max · Beta7', 'MINIMAX_H3', '01M765CW9DP2X9GD4MG8G54P2V', true),
  video('voplica-ltx-2-5', 'LTX 2.5', 'LTX_2_5', '01M6MQG2C7CEYR6H234YEB0547'),
  video('voplica-wan-3-0', 'WAN 3.0', 'WAN_3_0', '01M6MQG37DGY8KJYQ9NPA59VHS'),
  video('voplica-wan-3-0-prime', 'WAN 3.0 Prime', 'WAN_3_0_PRIME', '01M6MQG3AJ521C2J5DWFJHB04B'),
  video('voplica-seedance-2-5', 'Seedance 2.5 · Voplica', 'SEEDANCE_2_5', '01M6MQG2WH971BA10FRHPV7Y4H'),
]
export function voplicaCatalogModel(id: string) { return VOPLICA_CATALOG.find(model => model.id === id) }
