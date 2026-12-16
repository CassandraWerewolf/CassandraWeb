<!-- Opened by tapping the greeting on the games page: who you're logged in as,
     a way to the full site, and Log out. -->
<script setup lang="ts">
import AppSheet from '@/components/AppSheet.vue'
import { ref } from 'vue'
import { useSessionStore } from '@/stores/session'

const open = defineModel<boolean>({ default: false })
const session = useSessionStore()
const leaving = ref(false)

async function logOut() {
  leaving.value = true
  await session.logout() // reloads the app on the login screen
}
</script>

<template>
  <AppSheet v-model="open" max-width="520">
    <div class="sheet">
      <div class="who">
        <v-avatar size="48" color="primary" variant="tonal" class="initial" aria-hidden="true">
          {{ session.me?.name.charAt(0).toUpperCase() }}
        </v-avatar>
        <div>
          <div class="eyebrow">Logged in as</div>
          <div class="name display">{{ session.me?.name }}</div>
        </div>
      </div>

      <v-list-item
        class="row"
        href="https://cassandrawerewolf.com/"
        rounded="lg"
        prepend-icon="mdi-web"
        title="Open the full site"
      >
        <template #append><v-icon icon="mdi-open-in-new" size="16" class="end" /></template>
      </v-list-item>

      <v-btn
        block
        size="large"
        rounded="pill"
        variant="tonal"
        color="danger"
        prepend-icon="mdi-logout"
        class="mt-4"
        :loading="leaving"
        @click="logOut"
      >
        Log out
      </v-btn>
    </div>
  </AppSheet>
</template>

<style scoped>
.sheet {
  padding: 20px 18px calc(20px + env(safe-area-inset-bottom));
}
.who {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
}
.initial {
  font-weight: 700;
  font-size: 1.2rem;
}
.name {
  font-size: 1.35rem;
  font-weight: 600;
}
.row {
  padding: 14px 12px;
  border-radius: 16px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.row :deep(.v-list-item__spacer) {
  width: 12px !important;
}
.row .end {
  opacity: 0.5;
}
</style>
