import { isIP } from 'node:net'
import { getHeader, type H3Event } from 'h3'

export const MAX_LEGAL_USER_AGENT_LENGTH = 512
export type LegalDeviceType = 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown'
export interface LegalRequestContext {
  ipAddress: string | null
  ipSource: 'socket'
  userAgent: string
  device: { type: LegalDeviceType; browser: string; os: string }
}

/** Coarse, reported UA labels, never verified identity or a device fingerprint. */
export function describeLegalUserAgent(value: unknown): Pick<LegalRequestContext, 'userAgent' | 'device'> {
  const userAgent = (typeof value === 'string' ? value : '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, MAX_LEGAL_USER_AGENT_LENGTH)
  const browser = /Edg(?:A|iOS)?\//i.test(userAgent) ? 'Edge'
    : /(?:OPR|Opera)\//i.test(userAgent) ? 'Opera'
      : /SamsungBrowser\//i.test(userAgent) ? 'Samsung Internet'
        : /(?:Firefox|FxiOS)\//i.test(userAgent) ? 'Firefox'
          : /(?:Chrome|CriOS)\//i.test(userAgent) ? 'Chrome'
            : /Version\/[\d.]+.*Safari\//i.test(userAgent) ? 'Safari' : 'Unknown'
  const os = /(?:iPhone|iPad|iPod)/i.test(userAgent) ? 'iOS'
    : /Android/i.test(userAgent) ? 'Android'
      : /CrOS/i.test(userAgent) ? 'ChromeOS'
        : /Windows/i.test(userAgent) ? 'Windows'
          : /Macintosh|Mac OS X/i.test(userAgent) ? 'macOS'
            : /Linux/i.test(userAgent) ? 'Linux' : 'Unknown'
  const type: LegalDeviceType = /bot\b|crawler|spider/i.test(userAgent) ? 'bot'
    : /iPad|Tablet/i.test(userAgent) || (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent)) ? 'tablet'
      : /Mobile|iPhone|iPod/i.test(userAgent) ? 'mobile'
        : ['Windows', 'macOS', 'Linux', 'ChromeOS'].includes(os) ? 'desktop' : 'unknown'
  return { userAgent, device: { type, browser, os } }
}

/** Ignore Forwarded/X-Forwarded-For/X-Real-IP. Behind a proxy this records the
 * proxy peer, explicitly labelled socket, rather than trusting spoofable headers. */
export function legalRequestContext(event: H3Event): LegalRequestContext {
  const peer = event.node.req.socket.remoteAddress
  return { ipAddress: peer && isIP(peer) ? peer : null, ipSource: 'socket',
    ...describeLegalUserAgent(getHeader(event, 'user-agent')) }
}
