<script setup lang="ts">
import LegalDocument from '~/features/legal/LegalDocument.vue'
import { LEGAL_DOCUMENTS } from '~/entities/legal/documents'
definePageMeta({ layout: 'marketing' })
</script>
<template><LegalDocument :document="LEGAL_DOCUMENTS['acceptable-use']" /></template>
