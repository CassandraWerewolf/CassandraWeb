<!-- Cassy's round avatar. Tap it to see her full portrait; tap anywhere, the ✕,
     Esc or the back gesture to close. The full image loads only when opened. -->
<script setup lang="ts">
import { ref } from 'vue'
// The players' long-time avatar. To switch to the High Priestess portrait,
// import cassy-priestess.webp and cassy-priestess-full.webp instead (and
// swap the alt text below). Only the imported pair goes into the build.
import avatar from '@/assets/cassy-rome.webp'
import portrait from '@/assets/cassy-rome-full.webp'

withDefaults(defineProps<{ size?: number }>(), { size: 32 })

const open = ref(false)
</script>

<template>
  <v-btn
    class="cassy-avatar"
    icon
    variant="text"
    :width="size"
    :height="size"
    aria-label="View Cassandra's portrait"
    @click="open = true"
  >
    <v-avatar :image="avatar" :size="size" class="ring" />
  </v-btn>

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
        alt="Cassandra: a young Roman woman in a sheer golden veil, holding red flowers, seated between two stone pillars before a dark arch carved with cherubs."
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
  transition: transform 0.15s ease;
}
.cassy-avatar:active {
  transform: scale(0.92);
}
.ring {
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
