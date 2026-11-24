import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { cropImageBytes } from '../../server/services/image-crops'
import { centeredImageCrop, cropOutputSize, validImageCrop } from '../../app/entities/studio/imageCrop'

test('crop changes pixels and dimensions, retains orientation and strips metadata', async () => {
  const red = await sharp({ create: { width: 80, height: 80, channels: 3, background: '#ff0000' } }).png().toBuffer()
  const source = sharp({ create: { width: 160, height: 80, channels: 3, background: '#0000ff' } })
    .composite([{ input: red, left: 0, top: 0 }])
  const png = await source.png().toBuffer()
  const image = await cropImageBytes(png, { x: 80, y: 0, width: 80, height: 80, outputWidth: 40, outputHeight: 40 })
  const metadata = await sharp(image.source).metadata()
  assert.equal(metadata.width, 40)
  assert.equal(metadata.height, 40)
  assert.equal(metadata.format, 'webp')
  const pixel = await sharp(image.source).extract({ left: 20, top: 20, width: 1, height: 1 }).raw().toBuffer()
  assert.ok(pixel[2]! > 200 && pixel[0]! < 30, 'The saved image contains the selected blue half')
  const rotated = await sharp(png).withMetadata({ orientation: 6 }).jpeg().toBuffer()
  const oriented = await cropImageBytes(rotated, { x: 0, y: 80, width: 80, height: 80, outputWidth: 40, outputHeight: 40 })
  const orientedPixel = await sharp(oriented.source).extract({ left: 20, top: 20, width: 1, height: 1 }).raw().toBuffer()
  assert.ok(orientedPixel[2]! > 200 && orientedPixel[0]! < 30, 'Crop coordinates follow the displayed EXIF orientation')
  assert.equal((await sharp(oriented.source).metadata()).exif, undefined)
  assert.equal((await sharp(image.preview).metadata()).width, 40)
})

test('crop rejects out-of-bounds, stretched, fractional and oversized requests', async () => {
  const bytes = await sharp({ create: { width: 100, height: 80, channels: 3, background: '#777777' } }).png().toBuffer()
  const base = { x: 0, y: 0, width: 100, height: 80, outputWidth: 100, outputHeight: 80 }
  for (const patch of [{ x: -1 }, { x: 1 }, { width: 0 }, { x: 0.5 }, { width: NaN }, { outputWidth: 8192 }, { outputHeight: 100 }]) {
    const crop = { ...base, ...patch }
    assert.equal(validImageCrop(crop, 100, 80), false)
    await assert.rejects(cropImageBytes(bytes, crop), { statusCode: 400 })
  }
  await assert.rejects(cropImageBytes(Buffer.from('not an image'), base), { statusCode: 415 })
  const square = centeredImageCrop(160, 80, 1)
  assert.deepEqual(square, { x: 40, y: 0, width: 80, height: 80, outputWidth: 80, outputHeight: 80 })
  assert.deepEqual(cropOutputSize(8000, 4000), { outputWidth: 4096, outputHeight: 2048 })
})
