import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'
import { validImageCrop, type ImageCrop } from '../../app/entities/studio/imageCrop'
import { getDb } from '../utils/db'
import { getStorage } from './storage'
import { assetDto, fail, lockOwner, MAX_IMAGE_PIXELS, ownedAsset, persistImage, rollbackFiles, withImageSlot, type NormalizedImage } from './media'
import { inheritRealCharacterProvenance } from './character-identity'
import { replayReceipt } from './mutation-receipts'

const MAX_SOURCE_BYTES = 32 * 1024 * 1024
const pixel = z.number().int().min(0).max(MAX_IMAGE_PIXELS)
const requestSchema = z.object({
  crop: z.object({ x: pixel, y: pixel, width: pixel.positive(), height: pixel.positive(),
    outputWidth: z.number().int().min(1).max(4096), outputHeight: z.number().int().min(1).max(4096) }).strict(),
  clientMutationId: z.string().regex(/^[A-Za-z0-9_-]{8,120}$/),
}).strict()

/** Decode and write new image pixels; never change the source asset or its pins. */
export async function cropImageBytes(bytes: Buffer, crop: ImageCrop): Promise<NormalizedImage> {
  if (!bytes.length || bytes.length > MAX_SOURCE_BYTES) fail(413, 'image_too_large', 'This source image is too large to edit')
  try {
    const options = { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' as const }
    const metadata = await sharp(bytes, options).metadata()
    if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) !== 1
      || !metadata.width || !metadata.height) fail(415, 'invalid_image', 'Choose a single JPG, PNG or WebP image')
    const rotated = (metadata.orientation ?? 1) >= 5
    const width = rotated ? metadata.height : metadata.width
    const height = rotated ? metadata.width : metadata.height
    if (!validImageCrop(crop, width, height)) fail(400, 'invalid_crop', 'Keep the crop inside the image and the output within 4096 pixels per side')
    const source = await sharp(bytes, options).rotate()
      .extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height })
      .resize(crop.outputWidth, crop.outputHeight, { fit: 'fill' }).webp({ quality: 90 }).toBuffer()
    const preview = await sharp(source, options).resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 }).toBuffer()
    return { source, preview, width: crop.outputWidth, height: crop.outputHeight }
  } catch (cause) {
    if (cause && typeof cause === 'object' && 'statusCode' in cause) throw cause
    fail(415, 'invalid_image', 'This image could not be edited safely')
  }
}

export async function createImageCrop(ownerId: string, sourceId: string, input: unknown) {
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) fail(400, 'invalid_crop', 'Choose a valid crop and output size')
  const request = parsed.data
  const fingerprint = createHash('sha256').update(JSON.stringify([sourceId, request.crop])).digest('hex')
  const written: string[] = []
  try {
    return await withImageSlot(() => getDb().begin(async (tx) => {
      await lockOwner(tx, ownerId)
      const [receipt] = await tx`SELECT fingerprint, reply, created_at > now() - interval '7 days' AS replayable
        FROM mutation_receipts WHERE owner_id = ${ownerId} AND scope = 'assets:crop' AND client_mutation_id = ${request.clientMutationId}`
      if (receipt) {
        if (receipt.fingerprint !== fingerprint) fail(409, 'mutation_id_reused', 'This edit ID was already used for a different crop')
        return replayReceipt(receipt.reply, receipt.replayable) as ReturnType<typeof assetDto>
      }
      const original = await ownedAsset(tx, ownerId, sourceId)
      // Character sheets carry identity policy that an ordinary library image
      // cannot represent. Never turn one into an unlabelled reference copy.
      if (original.kind === 'sheet') fail(400, 'character_sheet_edit_unsupported', 'Choose a finished image result; character sheets cannot be edited as ordinary images')
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(original.mime_type)) fail(415, 'invalid_image', 'Only finished images can be cropped')
      const storage = getStorage()
      if ((await storage.stat(original.source_key)).size > MAX_SOURCE_BYTES) fail(413, 'image_too_large', 'This source image is too large to edit')
      const image = await cropImageBytes(await storage.get(original.source_key), request.crop)
      const asset = assetDto(await persistImage(tx, ownerId, `${original.name} (edited)`, image, 'upload', written))
      await inheritRealCharacterProvenance(tx, ownerId, asset.id, [sourceId])
      await tx`INSERT INTO mutation_receipts(owner_id, scope, client_mutation_id, fingerprint, reply)
        VALUES (${ownerId}, 'assets:crop', ${request.clientMutationId}, ${fingerprint}, ${tx.json(asset)})`
      return asset
    }))
  } catch (cause) { await rollbackFiles(ownerId, written); throw cause }
}
