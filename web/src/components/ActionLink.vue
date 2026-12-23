<!-- A link that does something (signs you up, replaces a player, opens a moderator
     tool): it looks like the classic blue link but sends a request instead of opening
     an address, so no action is ever a GET link. A plain <a href="#"> with a click
     handler (not a javascript: URL, which the Content Security Policy blocks): it can be
     focused and used from the keyboard. Mockup: it shows what it would do. -->
<script setup lang="ts">
import { useMockActionStore } from '@/stores/mockAction'

const props = defineProps<{ action: string }>()
const mock = useMockActionStore()
</script>

<template>
  <a href="#" @click.prevent="mock.show(props.action)"><slot /></a>
</template>
