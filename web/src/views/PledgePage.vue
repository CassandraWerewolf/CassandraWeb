<!-- The secrecy pledge (/pledge; the old secrecy_pledge.html, as updated 2026-12-19): the
     admins' promise not to look at secret game data, and what the database holds. The
     text is the old page's, word for word; it now sits inside the site (menu and footer)
     with the site's own font and headings. Public. -->
<script setup lang="ts">
import { watchEffect } from 'vue'

watchEffect(() => (document.title = 'Cassandra Secrecy Agreement'))
</script>

<template>
  <article class="pledge">
    <h1 class="mb-3">Cassandra Secrecy Agreement</h1>
    <p class="date">Updated December 19, 2026 (first published October 22, 2018)</p>

    <p>
      <b>Admin:</b> Beowulf<br />
      <b>Admins Emeritus:</b> Melsana and Pilotbob
    </p>

    <p>
      We recognize that secrecy and confidentiality are sacrosanct when dealing with werewolf game data. This Policy
      applies to all of the information that we collect in our database. We, the admins named above, pledge not to view
      any data that should be kept secret until the games are over. The game pages are set up so that admins cannot view
      this information through the site until the Moderators switch their games to "Finished" status, and the database
      is set up so that we cannot accidentally see roles and other secret details. The people who run the server can
      still reach the database directly, so they could see that data by deliberately querying it. We promise never to do
      this. Passwords are required to view and edit the data, and they are stored as one-way hashes, so nobody,
      including us, can read them.
    </p>

    <h2 id="information" class="mt-4 mb-1">Information we collect and how we use it</h2>
    <ul>
      <li>
        <b>Player &amp; Moderator Names</b> - We track the players and moderators of every game. This allows us to see who
        plays the most, moderates the most, and monitor new users over time.
      </li>
      <li>
        <b>Game Information</b> - We track when the games start and end, who won, and also have a description field for a
        short summary of the game.
      </li>
      <li>
        <b>Game Posts</b> - Every post made by every player in every game is loaded into the database. You can read any
        player's posts through the (xx posts) link next to their name on the game page.
      </li>
      <li>
        <b>Chats</b> - Every chat message made by every player in every game is loaded into the database. During a game,
        only the players and moderators added to a chat can read it. When the game is closed, all chats become fully
        public. Do not share information or make comments you do not want exposed to the internet at large.
      </li>
      <li>
        <b>Player Role Types</b> - Role type information will allow us to do analyses on particular roles across all
        players. An example is who has won the most games as a Seer, or who has lost the most games as a Wolf. We would
        like Moderators to enter this information into the database when they start a game. We have set up the database
        so that only the Moderator can see all of the data. Individual players can see their role info, but not the
        comments field. The database maintainers have pledged not to look at this data either (see above).
      </li>
    </ul>

    <p>If you have any questions about this Policy, please feel free to <a href="mailto:admin@cassandrawerewolf.com">contact us</a>.</p>
  </article>
</template>

<style scoped>
/* Long text: the site's font and headings, at a readable line length (as the profile page). */
.pledge {
  max-width: 720px;
}
p {
  margin-bottom: 8px;
}
.date {
  color: #666;
}
ul,
ol {
  padding-left: 20px;
  margin-bottom: 8px;
}
li {
  margin-bottom: 4px;
}
</style>
