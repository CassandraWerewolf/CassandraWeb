<!-- Opened by tapping the greeting on the games page: who you're logged in as,
     a way to the full site, and Log out. -->
<script setup lang="ts">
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
  <v-bottom-sheet v-model="open" inset max-width="520">
    <v-card class="sheet">
      <div class="who">
        <div class="initial" aria-hidden="true">{{ session.me?.name.charAt(0).toUpperCase() }}</div>
        <div>
          <div class="eyebrow">Logged in as</div>
          <div class="name display">{{ session.me?.name }}</div>
        </div>
      </div>

      <a class="row" href="https://cassandrawerewolf.com/">
        <v-icon icon="mdi-web" size="20" />
        <span>Open the full site</span>
        <v-icon icon="mdi-open-in-new" size="16" class="end" />
      </a>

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
    </v-card>
  </v-bottom-sheet>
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
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  font-weight: 700;
  font-size: 1.2rem;
  background: rgba(var(--v-theme-primary), 0.18);
  color: rgb(var(--v-theme-primary));
}
.name {
  font-size: 1.35rem;
  font-weight: 600;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 12px;
  border-radius: 16px;
  text-decoration: none;
  color: inherit;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.row .end {
  margin-left: auto;
  opacity: 0.5;
}
</style>
