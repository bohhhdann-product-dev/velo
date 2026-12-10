import type { GenerationCapabilities } from '../../../app/entities/studio/generation'
import { imageModel as imageModelDefinition } from '../../../app/entities/studio/catalog'
import { VOPLICA_CATALOG } from '../../../app/entities/studio/voplicaCatalog'
import { videoReferenceReadiness } from './video-references'
import { voplicaConfig } from './voplica-config'
import { MODELARK_BASE_URL, MODELARK_IMAGE_MODELS, MODELARK_VIDEO_MODELS, isModelArkProviderModel } from './modelark-models'

export interface ModelArkModelConfig {
  providerModel: string
  configured: boolean
  enabled: boolean
}

export function generationConfig() {
  const key = process.env.ARK_API_KEY?.trim() ?? ''
  const baseUrl = process.env.ARK_BASE_URL ?? MODELARK_BASE_URL
  const connectionConfigured = !!key && baseUrl === MODELARK_BASE_URL
  const active = process.env.VELA_GENERATION_ENABLED === 'true'
  const modelConfig = (providerModel: string, expected: string): ModelArkModelConfig => {
    const configured = connectionConfigured && isModelArkProviderModel(providerModel, expected)
    return { providerModel, configured, enabled: active && configured }
  }
  const modelArkModels: Record<string, ModelArkModelConfig> = {}
  for (const model of MODELARK_IMAGE_MODELS) {
    const override = process.env[model.env] ?? (model.id === 'seedream-5-pro' ? process.env.ARK_IMAGE_MODEL : undefined)
    modelArkModels[model.id] = modelConfig(override?.trim() ?? model.providerModel, model.providerModel)
  }
  const imageModel = modelArkModels['seedream-5-pro']!.providerModel
  for (const model of MODELARK_VIDEO_MODELS) {
    const override = process.env[model.env] ?? (model.id === 'seedance-2-5' ? process.env.ARK_VIDEO_MODEL : undefined)
    modelArkModels[model.id] = modelConfig(override?.trim() ?? model.providerModel, model.providerModel)
  }
  const videoModel = modelArkModels['seedance-2-5']!.providerModel
  const configured = Object.values(modelArkModels).some(model => model.configured)
  const modelArkEnabled = active && configured
  const voplica = voplicaConfig()
  const enabled = modelArkEnabled || voplica.enabled
  return { key, baseUrl, imageModel, videoModel, modelArkModels, enabled, modelArkEnabled, modelArkConfigured: connectionConfigured,
    reason: enabled ? null : configured || voplica.configured ? 'Generation is paused.' : 'Generation is not connected yet.' }
}

export function modelArkModelConfig(modelId: string, config = generationConfig()): ModelArkModelConfig | undefined {
  return Object.hasOwn(config.modelArkModels, modelId) ? config.modelArkModels[modelId] : undefined
}

export function generationCapabilities(): GenerationCapabilities {
  const { enabled, reason, modelArkModels } = generationConfig()
  const voplica = voplicaConfig()
  const unavailable = (configured: boolean, name: string) => configured ? `${name} generation is paused.` : `${name} is not connected yet.`
  const imageSettings: NonNullable<GenerationCapabilities['modelSettings']> = {}
  for (const model of MODELARK_IMAGE_MODELS) {
    const settings = modelArkModels[model.id]!
    imageSettings[model.id] = { enabled: settings.enabled,
      reason: settings.enabled ? null : unavailable(settings.configured, 'Seedream'),
      imageQualities: ['1k', '2k'], maxImageReferences: imageModelDefinition({ modelId: model.id }).maxReferences }
  }
  const videoSettings: NonNullable<GenerationCapabilities['modelSettings']> = {}
  for (const model of MODELARK_VIDEO_MODELS) {
    const settings = modelArkModels[model.id]!
    videoSettings[model.id] = { enabled: settings.enabled,
      reason: settings.enabled ? null : unavailable(settings.configured, 'Seedance'),
      videoQualities: ['480p', '720p'], videoDuration: { min: 4, max: model.maxDuration, step: 1 },
      maxVideoReferences: model.maxReferences, maxReferenceVideos: 3, videoReferenceReason: videoReferenceReadiness(), characterVideo: false, sound: true, mixedFrames: true }
  }
  const voplicaSettings: NonNullable<GenerationCapabilities['modelSettings']> = {}
  for (const model of VOPLICA_CATALOG) {
    const prepared = model.recipe !== 'unverified-video'
    voplicaSettings[model.id] = {
      enabled: voplica.enabled && prepared,
      reason: !prepared ? 'This model is in the provider catalog. Its generation settings are being verified.'
        : voplica.enabled ? null : unavailable(voplica.configured, model.name),
      maxImageReferences: model.mode === 'image' ? model.maxReferences : 0,
      maxVideoReferences: model.mode === 'video' ? model.maxReferences : 0,
      imageQualities: ['1k', '2k'], videoQualities: ['720p'],
      videoDuration: { min: 5, max: 15, step: 5 }, characterVideo: model.recipe === 'h3-video',
      sound: false, mixedFrames: false,
      referenceModes: model.mode === 'image' || model.id === 'h3-eros-max' ? ['images'] : ['images', 'start-end'],
    }
  }
  return { enabled, reason, imageModel: 'seedream-5-pro',
    imageModels: [...MODELARK_IMAGE_MODELS.map(model => model.id), ...VOPLICA_CATALOG.filter(model => model.mode === 'image').map(model => model.id)],
    videoModels: [...MODELARK_VIDEO_MODELS.map(model => model.id), ...VOPLICA_CATALOG.filter(model => model.mode === 'video').map(model => model.id)],
    imageQualities: ['1k', '2k'], videoQualities: ['480p', '720p'],
    aspects: ['1:1', '16:9', '9:16'], counts: [1, 2, 3, 4],
    videoDuration: { min: 4, max: 30, step: 1 }, referenceModes: ['images', 'start-end'],
    maxImageReferences: 6, maxVideoReferences: 15, trial: false, characterVideo: false, sound: false, mixedFrames: false,
    modelSettings: { ...imageSettings, ...videoSettings, ...voplicaSettings } }
}
