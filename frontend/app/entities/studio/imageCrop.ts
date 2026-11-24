export const MAX_CROP_SIDE = 4096

export interface ImageCropSource {
  projectId: string
  nodeId: string
  assetId?: string | null
  url: string
  name: string
}

export interface ImageCrop {
  x: number
  y: number
  width: number
  height: number
  outputWidth: number
  outputHeight: number
}

export function imageCropMutationKey(assetId: string, crop: ImageCrop) {
  return `asset:crop:${assetId}:${JSON.stringify([crop.x, crop.y, crop.width, crop.height, crop.outputWidth, crop.outputHeight])}`
}

/** Pixel coordinates refer to the orientation-corrected, immutable source. */
export function validImageCrop(crop: ImageCrop, sourceWidth: number, sourceHeight: number): boolean {
  const values = [crop.x, crop.y, crop.width, crop.height, crop.outputWidth, crop.outputHeight]
  return values.every(Number.isSafeInteger) && crop.x >= 0 && crop.y >= 0
    && crop.width > 0 && crop.height > 0
    && crop.x + crop.width <= sourceWidth && crop.y + crop.height <= sourceHeight
    && crop.outputWidth > 0 && crop.outputHeight > 0
    && crop.outputWidth <= MAX_CROP_SIDE && crop.outputHeight <= MAX_CROP_SIDE
    // Permit one pixel of aspect-ratio rounding, without stretching the crop.
    && Math.abs(crop.outputWidth * crop.height - crop.outputHeight * crop.width) <= Math.max(crop.width, crop.height)
}

export function cropOutputSize(width: number, height: number, requestedWidth = width) {
  const factor = Math.min(requestedWidth / width, MAX_CROP_SIDE / width, MAX_CROP_SIDE / height)
  return { outputWidth: Math.max(1, Math.round(width * factor)), outputHeight: Math.max(1, Math.round(height * factor)) }
}

export function centeredImageCrop(sourceWidth: number, sourceHeight: number, ratio = sourceWidth / sourceHeight): ImageCrop {
  const width = Math.max(1, Math.min(sourceWidth, Math.round(sourceHeight * ratio)))
  const height = Math.max(1, Math.min(sourceHeight, Math.round(width / ratio)))
  return { x: Math.floor((sourceWidth - width) / 2), y: Math.floor((sourceHeight - height) / 2),
    width, height, ...cropOutputSize(width, height) }
}
