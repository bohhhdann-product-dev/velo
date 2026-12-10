import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fail } from '../media'

const require = createRequire(import.meta.url)
/** Resolve only when used: output-only deployments may intentionally supply native tools through PATH. */
export function mediaToolPath(tool: 'ffmpeg' | 'ffprobe', load: (name: string) => unknown = require): string {
  const override = process.env[tool === 'ffmpeg' ? 'VELA_FFMPEG_PATH' : 'VELA_FFPROBE_PATH']
  if (override) return override
  try {
    const loaded = load(tool === 'ffmpeg' ? 'ffmpeg-static' : '@ffprobe-installer/ffprobe')
    const bundled = tool === 'ffmpeg' ? loaded : (loaded as { path?: unknown } | null)?.path
    if (typeof bundled === 'string' && bundled && existsSync(bundled)) return bundled
  } catch { /* Native packages are optional in a standalone server artifact. */ }
  return tool
}
const MAX_LOG = 64 * 1024
let active = 0
/** Bounded, shell-free local conversion; inputs cannot open network URLs or playlists. */
export function runMediaTool(tool: 'ffmpeg' | 'ffprobe', args: string[], timeoutMs = 30_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const path = mediaToolPath(tool)
    const child = (() => {
      try { return spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }) }
      catch { throw new Error('audio_tools_unavailable') }
    })()
    let stdout = '', bytes = 0, settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true; clearTimeout(timer)
      if (error) { child.kill('SIGKILL'); reject(error) } else resolve(stdout)
    }
    const timer = setTimeout(() => finish(new Error('media_conversion_timeout')), timeoutMs)
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes > MAX_LOG) finish(new Error('media_conversion_output_limit'))
      else if (stream === child.stdout) stdout += chunk.toString()
    })
    child.once('error', () => finish(new Error('audio_tools_unavailable')))
    child.once('close', code => finish(code === 0 ? undefined : new Error('media_unreadable')))
  })
}
/** Convert deployment dependency failures at upload/probe boundaries without exposing executable paths. */
export function throwIfMediaToolUnavailable(error: unknown): void {
  const code = error && typeof error === 'object' && 'data' in error
    ? (error as { data?: { code?: string } }).data?.code : undefined
  if ((error instanceof Error && error.message === 'audio_tools_unavailable') || code === 'audio_tools_unavailable')
    fail(503, 'audio_tools_unavailable', 'Media processing is not available on this server yet.')
}
export async function mediaToolsAvailable() {
  try { await Promise.all([runMediaTool('ffmpeg', ['-version'], 3000), runMediaTool('ffprobe', ['-version'], 3000)]); return true }
  catch { return false }
}
export async function withMediaFiles<T>(work: (directory: string) => Promise<T>) {
  if (active >= 2) fail(429, 'audio_busy', 'Audio processing is busy. Try again shortly.')
  active++
  let directory: string | undefined
  try { directory = await mkdtemp(join(tmpdir(), 'vela-audio-')); return await work(directory) }
  finally { if (directory) await rm(directory, { recursive: true, force: true }); active-- }
}
const INPUT = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,mp3,wav,ogg,matroska,webm', '-enable_drefs', '0']
export async function probeMedia(path: string) {
  let facts: any
  try { facts = JSON.parse(await runMediaTool('ffprobe', ['-v', 'error', ...INPUT, '-show_streams', '-show_format', '-of', 'json', path])) }
  catch (error) { throwIfMediaToolUnavailable(error); fail(400, 'media_unreadable', 'This media file cannot be read.') }
  const durationMs = Math.round(Number(facts.format?.duration) * 1000)
  if (!Number.isSafeInteger(durationMs) || durationMs < 1 || durationMs > 360_000)
    fail(400, 'invalid_duration', 'Choose a media file up to six minutes long.')
  return { durationMs, streams: Array.isArray(facts.streams) ? facts.streams as Array<{codec_type?:string;codec_name?:string;avg_frame_rate?:string;r_frame_rate?:string;width?:number;height?:number}> : [] }
}
export async function inspectVideoBytes(bytes: Buffer) {
  if (!bytes.length || bytes.length > 200 * 1024 * 1024) fail(413, 'video_too_large', 'This video exceeds the size limit.')
  return withMediaFiles(async directory => {
    const path = join(directory, 'source.mp4'); await writeFile(path, bytes, { mode: 0o600 })
    const facts = await probeMedia(path)
    const stream = facts.streams.find(s => s.codec_type === 'video')
    if (!stream?.width || !stream.height || stream.width * stream.height > 3840 * 2160)
      fail(400, 'media_unreadable', 'Choose a video no larger than 4K.')
    const [num, den] = (stream.avg_frame_rate ?? stream.r_frame_rate ?? '0/1').split('/').map(Number)
    const fps = den ? num! / den : 0
    return { durationMs: facts.durationMs, width: stream.width, height: stream.height, fps }
  })
}
export function audioDemuxer(bytes: Buffer): string {
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') return 'wav'
  if (bytes.toString('ascii', 0, 4) === 'OggS') return 'ogg'
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'matroska'
  if (bytes.toString('ascii', 4, 8) === 'ftyp') return 'mov'
  if (bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1]! & 0xe6) === 0xe2)) return 'mp3'
  fail(400, 'voice_unreadable', 'Choose a WAV, MP3, M4A, Ogg or WebM audio file.')
}
export async function normalizeVoice(bytes: Buffer) {
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) fail(413, 'voice_too_large', 'Choose an audio file smaller than 10 MB.')
  const format = audioDemuxer(bytes)
  return withMediaFiles(async directory => {
    const input = join(directory, 'input'), output = join(directory, 'voice.wav')
    await writeFile(input, bytes, { mode: 0o600 })
    try { await runMediaTool('ffmpeg', ['-v', 'error', '-nostdin', '-threads', '1', '-protocol_whitelist', 'file', '-f', format,
      ...(format === 'mov' ? ['-enable_drefs', '0'] : []), '-i', input, '-map', '0:a:0', '-vn', '-t', '10', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', output]) }
    catch (error) { throwIfMediaToolUnavailable(error); fail(400, 'voice_unreadable', 'This file does not contain a readable audio track.') }
    const normalized = await readFile(output)
    const { durationMs } = await probeMedia(output)
    if (durationMs < 2000) fail(400, 'voice_too_short', 'Choose a voice sample at least two seconds long.')
    return { bytes: normalized, durationMs: Math.min(10_000, durationMs) }
  })
}
/** A replacement soundtrack is conditioned on the picture only. Preserve its compressed packets. */
export async function muteVideo(video: Buffer) {
  if (!video.length || video.length > 200 * 1024 * 1024) fail(413, 'video_too_large', 'This video exceeds the size limit.')
  return withMediaFiles(async directory => {
    const source = join(directory, 'source.mp4'), output = join(directory, 'silent.mp4')
    await writeFile(source, video, { mode: 0o600 })
    const { streams } = await probeMedia(source)
    const stream = streams.find(s => s.codec_type === 'video')
    if (!stream?.width || !stream.height || stream.width * stream.height > 3840 * 2160)
      fail(400, 'media_unreadable', 'Choose a video no larger than 4K.')
    await runMediaTool('ffmpeg', ['-v', 'error', '-nostdin', '-threads', '1', ...INPUT, '-i', source,
      '-map', '0:V:0', '-c:v', 'copy', '-an', '-map_metadata', '-1', '-movflags', '+faststart', '-f', 'mp4', output], 60_000)
    if ((await stat(output)).size > 200 * 1024 * 1024) throw new Error('audio_source_too_large')
    return readFile(output)
  })
}
export async function replaceSoundtrack(video: Buffer, audio: Buffer) {
  if (audioDemuxer(audio) !== 'wav' || audio.length > 128 * 1024 * 1024) fail(502, 'invalid_audio_output', 'The provider returned an unsupported soundtrack.')
  return withMediaFiles(async directory => {
    const source = join(directory, 'source.mp4'), sound = join(directory, 'sound.wav'), output = join(directory, 'result.mp4')
    await writeFile(source, video, { mode: 0o600 }); await writeFile(sound, audio, { mode: 0o600 })
    const { durationMs, streams } = await probeMedia(source)
    const stream = streams.find(s => s.codec_type === 'video')
    if (!stream?.width || !stream.height || stream.width * stream.height > 3840 * 2160) throw new Error('media_unreadable')
    const seconds = (durationMs / 1000).toFixed(3)
    await runMediaTool('ffmpeg', ['-v', 'error', '-nostdin', '-threads', '1', ...INPUT, '-i', source,
      '-protocol_whitelist', 'file', '-f', 'wav', '-i', sound, '-map', '0:V:0', '-map', '1:a:0', '-c:v', 'copy',
      '-af', `apad=whole_dur=${seconds}`, '-c:a', 'aac', '-b:a', '192k', '-t', seconds, '-movflags', '+faststart', '-f', 'mp4', output], 60_000)
    if ((await stat(output)).size > 200 * 1024 * 1024) throw new Error('audio_output_too_large')
    return { bytes: await readFile(output), durationMs, width: stream.width, height: stream.height }
  })
}
