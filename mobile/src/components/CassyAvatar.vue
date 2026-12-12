<!-- Cassy's round avatar. Tap it to see her full portrait; tap anywhere, the ✕,
     Esc or the back gesture to close. The full image loads only when opened. -->
<script setup lang="ts">
import { ref } from 'vue'
import avatar from '@/assets/cassy.webp'
import portrait from '@/assets/cassy-full.webp'

withDefaults(defineProps<{ size?: number }>(), { size: 32 })

const open = ref(false)
</script>

<template>
  <button class="cassy-avatar" aria-label="View Cassy's portrait" @click="open = true">
    <img :src="avatar" alt="" :width="size" :height="size" />
  </button>

  <v-dialog
    v-model="open"
    max-width="520"
    content-class="cassy-portrait"
    scrim="#050812"
    transition="dialog-bottom-transition"
  >
    <figure @click="open = false">
      <img
        :src="portrait"
        alt="Cassy as the High Priestess: a veiled seer with glowing green eyes and a triple-moon crown, seated between two pillars beneath a full moon, an owl at her side."
      />
      <v-btn
        class="close"
        icon="mdi-close"
        size="small"
        variant="flat"
        aria-label="Close"
        @click.stop="open = false"
      />
    </figure>
  </v-dialog>
</template>

<style scoped>
.cassy-avatar {
  appearance: none;
  border: 0;
  padding: 0;
  background: none;
  cursor: pointer;
  border-radius: 50%;
  line-height: 0;
  transition: transform 0.15s ease;
}
.cassy-avatar:active {
  transform: scale(0.92);
}
.cassy-avatar img {
  border-radius: 50%;
  object-fit: cover;
  box-shadow:
    0 0 0 1.5px rgba(var(--v-theme-primary), 0.55),
    0 0 12px rgba(201, 211, 255, 0.25);
}
</style>

<!-- Unscoped: the dialog is rendered outside this component. -->
<style>
.cassy-portrait figure {
  position: relative;
  margin: 0;
  cursor: zoom-out;
}
.cassy-portrait figure img {
  display: block;
  width: 100%;
  max-height: 86vh;
  object-fit: contain;
  border-radius: 18px;
  box-shadow:
    0 0 0 1px rgba(201, 211, 255, 0.25),
    0 20px 60px rgba(0, 0, 0, 0.6),
    0 0 80px rgba(150, 170, 255, 0.18);
}
.cassy-portrait .close {
  position: absolute;
  top: 10px;
  right: 10px;
  background: rgba(10, 15, 31, 0.6) !important;
  color: #e7eaf4 !important;
  backdrop-filter: blur(8px);
}
.v-overlay:has(.cassy-portrait) .v-overlay__scrim {
  opacity: 0.86;
  backdrop-filter: blur(6px);
}
</style>
