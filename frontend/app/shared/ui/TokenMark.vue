<script setup lang="ts">
defineOptions({ name: 'TokenMark' })
</script>

<template>
  <svg class="token-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
    <circle cx="16" cy="16" r="14" fill="currentColor" fill-opacity=".1" stroke="currentColor" stroke-width="1.5" />
    <path d="m9 10 7 14 7-14M13 10l3 6 3-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="23" cy="9" r="2.2" fill="currentColor" />
  </svg>
</template>

<style scoped>
.token-mark { display: block; width: var(--token-size, 24px); height: var(--token-size, 24px); flex-shrink: 0; color: var(--accent); }
</style>
