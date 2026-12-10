import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { fail, ownedAsset } from '../media'
import { getDb } from '../../utils/db'
import { randomUUID } from 'node:crypto'
import { getStorage, type MediaStorage } from '../storage'
import { muteVideo } from './ffmpeg'
export function audioDeliveryConfigured() {
  return process.env.VELA_STORAGE_DRIVER === 's3' && !!process.env.AWS_S3_BUCKET && !!process.env.AWS_REGION
}
/**
 * Server-owned temporary media uses the normal private object namespace. A worker crash
 * leaves an unreferenced object, collected by cleanupMedia after its 24-hour safety window.
 * Never falls back to delivering the original soundtrack if preparation fails.
 */
export async function prepareMutedVideo(storage: MediaStorage, sourceKey: string, sign: (key: string) => Promise<string>) {
  const key = `media/${randomUUID()}/source.mp4`
  const dispose = () => storage.remove(key).catch(() => { /* Explicit orphan maintenance retries failed deletes. */ })
  try {
    const muted = await muteVideo(await storage.get(sourceKey))
    await storage.put(key, muted, 'video/mp4')
    return { url: await sign(key), dispose }
  } catch (error) { await dispose(); throw error }
}

/** Short-lived read access to a muted copy of one owner-checked video. */
export async function prepareAudioVideo(ownerId: string, assetId: string) {
  if (!audioDeliveryConfigured()) fail(503, 'audio_delivery_unavailable', 'Private video delivery is not configured yet.')
  const asset = await ownedAsset(getDb(), ownerId, assetId)
  if (asset.kind !== 'generated_video') fail(400, 'invalid_audio_source', 'Choose a finished video take.')
  return prepareMutedVideo(getStorage(), asset.source_key, key => getSignedUrl(
    new S3Client({ region: process.env.AWS_REGION }), new GetObjectCommand({
      Bucket: process.env.AWS_S3_BUCKET, Key: key,
    }), { expiresIn: 600 }))
}
