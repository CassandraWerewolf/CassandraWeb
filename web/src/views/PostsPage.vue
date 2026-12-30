<!-- Posts in a game (/game/:thread/:who, the old get_user_post.php) on real data (step
     7.2): every post ("all"), every post but Cassandra's ("users"), or one person's (their
     name, looked up in the seat list, moderators, guests and other posters; decision 5.3 d). The
     server sends the text cleaned (safeHtml, BGG profile) and pages it: more load as you
     scroll down (decision 5.3 c). Posts before Cassandra's first tally post are marked. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { GamePost, GamePostsQuery } from 'cassy-shared/api'
import { gamePosts } from 'cassy-shared/client'
import { gameSeatsQuery } from 'cassy-shared/queries'
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import LoadState from '@/components/LoadState.vue'
import { useThreadGame } from '@/composables/useThreadGame'
import { articleUrl, playerUrl } from '@/lib/game'
import { postedText } from '@/lib/gamePage'

const route = useRoute()
const { thread, gameId, game, error, ready } = useThreadGame()
const who = computed(() => String(route.params.who))
const mode = computed<'all' | 'users' | 'player'>(() => (who.value === 'all' ? 'all' : who.value === 'users' ? 'users' : 'player'))
const heading = computed(() => (mode.value === 'all' ? 'all players' : mode.value === 'users' ? 'all players (without system posts)' : who.value))

const seatsQ = useQuery(() => ({ ...gameSeatsQuery(gameId.value ?? 0), enabled: gameId.value !== null && mode.value === 'player' }))

/** Whose posts to ask for: "all", "players", a user id, null while unknown, or 0 for a name not in the game. */
const whoParam = computed<GamePostsQuery['who'] | null>(() => {
  if (mode.value === 'all') return 'all'
  if (mode.value === 'users') return 'players'
  const seats = seatsQ.data.value
  if (!seats || !game.value) return null
  const people = [...seats.seats.flatMap((s) => s.holders), ...seats.guests, ...seats.otherPosters, ...game.value.moderators]
  const wanted = who.value.toLowerCase()
  return people.find((p) => p.name.toLowerCase() === wanted)?.id ?? 0
})

watchEffect(() => {
  if (game.value) document.title = `Cassandra Files for ${heading.value} in "${game.value.title}"`
})

const PAGE = 50
const posts = ref<GamePost[]>([])
const next = ref<number | undefined>(undefined)
const loaded = ref(false)
const loadError = ref<Error | null>(null)
watch([gameId, whoParam], () => {
  posts.value = []
  next.value = undefined
  loaded.value = false
  loadError.value = null
})

/** Loads the next page as the list's end scrolls into view. */
async function load({ done }: { done: (status: 'ok' | 'empty' | 'error') => void }) {
  if (gameId.value === null || !whoParam.value) return done('empty')
  try {
    const page = await gamePosts(gameId.value, { who: whoParam.value, after: next.value, limit: PAGE })
    posts.value.push(...page.posts)
    loaded.value = true
    if (page.next === null) return done('empty')
    next.value = page.next
    done('ok')
  } catch (e) {
    loadError.value = e as Error
    done('error')
  }
}
</script>

<template>
  <LoadState :ready="ready && whoParam !== null" :error="error ?? seatsQ.error.value" />
  <template v-if="game && whoParam !== null">
    <h2 class="mb-2">Cassandra Files for {{ heading }} in "{{ game.title }}"</h2>
    <p>Return to <router-link :to="`/game/${thread}`">Game Page</router-link></p>
    <p v-if="mode === 'all'"><router-link :to="`/game/${thread}/users`">Remove System posts</router-link></p>
    <p v-if="mode === 'users'"><router-link :to="`/game/${thread}/all`">Add System posts</router-link></p>

    <p v-if="whoParam === 0" class="mt-4">{{ who }} isn't a player, moderator, guest or poster in this game.</p>
    <template v-else>
      <v-alert v-if="loadError" type="error" density="compact" class="mt-3">{{ loadError.message }}</v-alert>
      <v-infinite-scroll :key="`${gameId}/${whoParam}`" class="mt-3" :empty-text="loaded && !posts.length ? `${heading} did not post in this game.` : 'No more posts.'" @load="load">
        <table v-for="p in posts" :key="p.articleId" class="post" :class="{ pregame: p.pregame }" :title="p.pregame ? 'Posted before the game started' : undefined">
          <tbody>
            <tr v-if="mode !== 'player'">
              <th><router-link :to="playerUrl(p.author.name)">{{ p.author.name }}</router-link> wrote:</th>
            </tr>
            <tr>
              <!-- Cleaned on the server (safeHtml, BGG profile): only BGG's own markup is left. -->
              <td class="post-text" v-html="p.html" />
            </tr>
            <tr>
              <td class="text-right">
                <span class="post-date">
                  <a :href="articleUrl(p.articleId)" target="_blank" rel="noopener">Posted {{ postedText(p.postedAt) }}</a>
                  <template v-if="p.edits"> (edited)</template>
                  [<a :href="`https://boardgamegeek.com/article/reply/${p.articleId}`" target="_blank" rel="noopener">Reply</a>]
                  [<a :href="`https://boardgamegeek.com/article/quote/${p.articleId}`" target="_blank" rel="noopener">Quote</a>]
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </v-infinite-scroll>
    </template>
  </template>
</template>

<style scoped>
/* The old .forum_table, one per post. */
.post {
  width: 100%;
  border: 1px solid #8888ff;
  border-collapse: collapse;
  margin-bottom: 12px;
  font-size: 12px;
  background: #f5f5ff;
}
.post th {
  text-align: left;
  background: rgb(var(--v-theme-table-head));
  padding: 2px 6px;
}
.post td {
  padding: 4px 6px;
}
/* Before Cassandra's first tally post (the old .forum_table--pregame). */
.post.pregame {
  background: #e1e1f1;
  border: 1px dashed #8888ff;
  opacity: 0.8;
}
.post-date {
  font-size: 10px;
  font-weight: bold;
}
/* BGG's quote boxes (the old .quote and .quotetitle). */
/* Pictures (BGG's, and Giphy or Tenor through /ext/) never wider than the column. */
.post-text :deep(img) {
  max-width: 100%;
}
.post-text :deep(.quote) {
  font-size: 10px;
  margin: 0 5px 5px 2em;
  border: 1px solid #000;
  background: #ccf;
}
.post-text :deep(.quotetitle) {
  padding: 2px 5px;
  background: #88f;
  color: #fff;
}
.post-text :deep(.quotebody) {
  padding: 4px 5px;
}
.post-text :deep(p) {
  margin: 0 0 6px;
}
</style>
