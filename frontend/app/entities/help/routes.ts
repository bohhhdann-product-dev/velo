// Unknown article slugs reach the documentation 404 instead of the sign-in gate.
// This page namespace never includes API or workspace routes.
export function isPublicHelpRoute(path: string): boolean {
  return /^\/help(?:\/[a-z0-9-]+)?\/*$/.test(path)
}
