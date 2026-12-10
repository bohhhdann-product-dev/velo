import { stat } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { createError } from 'h3'
import type { DeveloperSetup } from '../../../app/entities/developer/types'

/** Called only after verified development-session authentication. No token is included. */
export async function developerSetup(url: URL, localAddress?: string, cwd = process.cwd()): Promise<DeveloperSetup> {
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || url.username || url.password) {
    throw createError({ statusCode: 503, statusMessage: 'Local MCP setup is unavailable' })
  }
  const origin = new URL(url.origin)
  if (origin.hostname === 'localhost') origin.hostname = localAddress === '::1' ? '[::1]' : '127.0.0.1'
  // Nuxt development runs from frontend; repository-root invocation is also supported.
  const root = basename(cwd) === 'frontend' ? resolve(cwd, '..') : cwd
  const entry = resolve(root, 'integrations/vela-mcp/src/index.mjs')
  const file = await stat(entry).catch(() => null)
  if (!file?.isFile()) throw createError({ statusCode: 503, statusMessage: 'Local MCP setup is unavailable' })
  return {
    apiOrigin: origin.origin,
    apiBaseUrl: `${origin.origin}/api/v1`,
    mcp: { command: process.execPath, args: [entry], transport: 'stdio' },
  }
}
