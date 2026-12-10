import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { getDb } from '../../utils/db'
import { fail, ownedAsset } from '../media'

export async function videoReferenceUrl(ownerId: string, assetId: string) {
  if (process.env.VELA_STORAGE_DRIVER !== 's3' || !process.env.AWS_S3_BUCKET || !process.env.AWS_REGION)
    fail(503, 'video_reference_unavailable', 'Private cloud video delivery is not configured.')
  const asset = await ownedAsset(getDb(), ownerId, assetId)
  if (asset.mime_type !== 'video/mp4') fail(400, 'invalid_video_reference', 'Choose a stored video.')
  return getSignedUrl(new S3Client({ region: process.env.AWS_REGION }), new GetObjectCommand({
    Bucket: process.env.AWS_S3_BUCKET, Key: asset.source_key,
  }), { expiresIn: 3600 })
}
