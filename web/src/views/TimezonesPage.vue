<!-- The time zone chart (/timezones; the old timezones.php): everyone with a zone, drawn
     by ZoneChart. Players set their zone in their profile. Login required. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { timezonesQuery } from 'cassy-shared/queries'
import { watchEffect } from 'vue'
import LoadState from '@/components/LoadState.vue'
import ZoneChart from '@/components/ZoneChart.vue'

watchEffect(() => (document.title = 'Time Zone Chart'))
const chart = useQuery(timezonesQuery)
</script>

<template>
  <LoadState :ready="!!chart.data.value" :error="chart.error.value" />
  <ZoneChart v-if="chart.data.value" :chart="chart.data.value" title="Time Zone Chart" />
  <p class="mt-2">Don't see your name? Fill out your profile (the time zone is on it).</p>
</template>
