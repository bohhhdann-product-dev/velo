import assert from 'node:assert/strict'
import test from 'node:test'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { normalizeVoice, runMediaTool, withMediaFiles } from '../../server/services/audio/ffmpeg'
import { normalizeReferenceVideo } from '../../server/services/media-video'

test('video and voice upload boundaries return sanitized 503 when native processing tools are missing', async () => {
  const overrides = { ffmpeg: process.env.VELA_FFMPEG_PATH, ffprobe: process.env.VELA_FFPROBE_PATH }
  const unavailable = (error: unknown) => {
    const value = error as { statusCode?: number; statusMessage?: string; data?: { code?: string }; message?: string }
    assert.equal(value.statusCode, 503)
    assert.equal(value.data?.code, 'audio_tools_unavailable')
    assert.equal(value.statusMessage, 'Media processing is not available on this server yet.')
    assert.doesNotMatch(value.message ?? '', /ENOENT|missing-private|ffprobe|ffmpeg/)
    return true
  }
  try {
    await withMediaFiles(async directory => {
      const videoPath = join(directory, 'source.mp4'), voicePath = join(directory, 'voice.wav')
      await runMediaTool('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=960x540:d=2:r=24',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', videoPath])
      await runMediaTool('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
        '-c:a', 'pcm_s16le', voicePath])
      const video = await readFile(videoPath), voice = await readFile(voicePath)
      process.env.VELA_FFPROBE_PATH = '/missing-private-runtime/ffprobe'
      await assert.rejects(normalizeReferenceVideo(video, 'video/mp4'), unavailable)
      // Conversion succeeds, but the post-conversion duration probe is unavailable.
      await assert.rejects(normalizeVoice(voice), unavailable)
      if (overrides.ffprobe === undefined) delete process.env.VELA_FFPROBE_PATH
      else process.env.VELA_FFPROBE_PATH = overrides.ffprobe
      process.env.VELA_FFMPEG_PATH = '/missing-private-runtime/ffmpeg'
      await assert.rejects(normalizeReferenceVideo(video, 'video/mp4'), unavailable)
      await assert.rejects(normalizeVoice(voice), unavailable)
    })
  } finally {
    for (const [name, previous] of [['VELA_FFMPEG_PATH', overrides.ffmpeg], ['VELA_FFPROBE_PATH', overrides.ffprobe]] as const)
      if (previous === undefined) delete process.env[name]
      else process.env[name] = previous
  }
})
