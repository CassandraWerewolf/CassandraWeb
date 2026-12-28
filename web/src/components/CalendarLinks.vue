<!-- Beside a game's dates: the old "Add to Google Calendar" button (the same image, now
     opening Google's current address), and "Add to calendar (.ics)", a file for Apple
     Calendar, Outlook and the rest, made in the browser when clicked. Hand-typed links:
     they sit inline in the dates cell, as on the old page. -->
<script setup lang="ts">
import { computed } from 'vue'
import { googleCalendarUrl, icsFileName, icsFor, type CalendarGame } from '@/lib/calendar'

const props = defineProps<{ game: CalendarGame }>()
const google = computed(() => googleCalendarUrl(props.game))

function downloadIcs() {
  const url = URL.createObjectURL(new Blob([icsFor(props.game)], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = icsFileName(props.game)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <span class="calendar-links">
    <a :href="google" target="_blank" rel="noopener" title="Add to Google Calendar">
      <img src="/images/gc_button1.gif" alt="Add to Google Calendar" />
    </a>
    <a href="#" title="For Apple Calendar, Outlook and other calendar apps" @click.prevent="downloadIcs">Add to calendar (.ics)</a>
  </span>
</template>

<style scoped>
.calendar-links {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.calendar-links img {
  vertical-align: middle;
}
</style>
