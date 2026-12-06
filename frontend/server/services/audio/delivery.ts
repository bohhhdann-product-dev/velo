import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { fail, ownedAsset } from '../media'
import { getDb } from '../../utils/db'
export function audioDeliveryConfigured() {
  return process.env.VELA_STORAGE_DRIVER === 's3' && !!process.env.AWS_S3_BUCKET && !!process.env.AWS_REGION
}
/** Short-lived read access to one owner-checked object, never a client-supplied URL or key. */
export async function audioVideoUrl(ownerId: string, assetId: string) {
  if (!audioDeliveryConfigured()) fail(503, 'audio_delivery_unavailable', 'Private video delivery is not configured yet.')
  const asset = await ownedAsset(getDb(), ownerId, assetId)
  if (asset.kind !== 'generated_video') fail(400, 'invalid_audio_source', 'Choose a finished video take.')
  return getSignedUrl(new S3Client({ region: process.env.AWS_REGION }), new GetObjectCommand({
    Bucket: process.env.AWS_S3_BUCKET, Key: asset.source_key,
  }), { expiresIn: 600 })
}
