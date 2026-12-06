import { onScopeDispose } from 'vue'
// A browser has one preview playing at a time. No user data survives a scope.
let current: (() => void) | undefined
export function useHoverPlayback(stop: () => void) {
  onScopeDispose(() => { stop(); if (current === stop) current = undefined })
  return { claim() { if (current !== stop) current?.(); current = stop } }
}
