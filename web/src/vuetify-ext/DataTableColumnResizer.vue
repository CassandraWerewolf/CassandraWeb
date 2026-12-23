<!-- The drag handle on a header's trailing edge (hand-typed: Vuetify has none). A
     vertical separator in ARIA terms, so it can be focused: Left/Right resize by 10 px
     (50 with Shift), Home goes to the narrowest, Enter or a double-click fits the
     column to its contents. Clicks on it never sort the column. -->
<script setup lang="ts">
import { computed } from 'vue'
import { useRtl } from 'vuetify'
import { KEYBOARD_STEP, useResize, type ResizableColumn } from './dataTableResize'

const props = defineProps<{ column: ResizableColumn }>()
const resize = useResize()
const { isRtl } = useRtl()

const bounds = computed(() => resize.bounds(props.column))

function onKeydown(e: KeyboardEvent) {
  const step = KEYBOARD_STEP * (e.shiftKey ? 5 : 1)
  const forward = isRtl.value ? 'ArrowLeft' : 'ArrowRight'
  const back = isRtl.value ? 'ArrowRight' : 'ArrowLeft'
  if (e.key === forward) resize.resizeBy(props.column, step)
  else if (e.key === back) resize.resizeBy(props.column, -step)
  else if (e.key === 'Home') resize.resizeBy(props.column, -Number.MAX_SAFE_INTEGER)
  else if (e.key === 'Enter') void resize.fit(props.column)
  else return
  e.preventDefault()
}
</script>

<template>
  <div
    v-if="resize.isResizable(column)"
    class="v-data-table-header__resizer"
    :class="{ 'v-data-table-header__resizer--active': resize.resizing.value === column.key }"
    role="separator"
    aria-orientation="vertical"
    tabindex="0"
    :aria-label="`Resize column ${column.title ?? column.key}`"
    :aria-valuenow="resize.width(column)"
    :aria-valuemin="bounds.min"
    :aria-valuemax="Number.isFinite(bounds.max) ? bounds.max : undefined"
    title="Drag to resize. Double-click to fit the contents."
    @pointerdown.stop.prevent="resize.start(column, $event)"
    @click.stop
    @dblclick.stop="resize.fit(column)"
    @keydown.stop="onKeydown"
  />
</template>
