<!-- The moderators' guide (/help/moderators; rewrites the old editgame_userguide.html
     for the step 7.4 tools): how a game's moderators edit its page, its players and its
     settings, and what stays secret until the game is Finished. Linked from the game
     page's Moderator Controls. Public, as the old guide was. -->
<script setup lang="ts">
import { watchEffect } from 'vue'

watchEffect(() => (document.title = "Cassandra Moderator's Guide"))
</script>

<template>
  <article class="guide">
    <h1 class="mb-3">Moderator's Guide</h1>
    <p class="date">For the game page's moderator tools (December 2026)</p>

    <p>
      As a game's moderator you can change almost everything Cassandra knows about your game, straight from its game
      page. Wherever you see a pencil, click it: a small editor opens next to the thing you're changing, with
      <b>Save</b> and <b>Cancel</b>. Nothing changes until you press Save, and Cassandra tells you at the bottom of the
      page when it's done (or why it couldn't do it).
    </p>
    <p>
      <b>Secrets stay secret.</b> Roles, role types, teams, results and your comments on players are hidden from
        everyone but the game's moderators until you mark the game <b>Finished</b>. Each player also sees their own
        seat's role. Admins can't see them either: they can only edit a game once it's Finished.
    </p>

    <h2 class="mt-4 mb-1">Starting a game</h2>
    <p>
      Start the thread on BoardGameGeek first. Then choose <b>Add a Game in Sign-up</b> on the front page and fill in the
      form: the game's name, the BGG thread number (the number in the thread's address), the speed, when it starts (a
      date, or "as soon as the game is full"), the deadlines, the expected length, the most players and the complexity.
      Cassandra checks on BGG that the thread exists and that no other game uses it, then opens your new game's page. You
      are its moderator, players can sign up, and Cassandra posts the player list in the thread and keeps it up to date.
    </p>

    <h2 class="mt-4 mb-1">The game's details</h2>
    <ul>
      <li>
        <b>Title</b> (the pencil next to the title): keep it the same as the game's name in the BGG thread.
      </li>
      <li>
        <b>Moderators:</b> add a co-moderator by name, or take one off. A game always keeps at least one moderator, so
        be careful not to remove yourself by mistake: you would lose the tools at once. Someone taken off the list can
        never join the game as a player or a guest (they know the roles), unless you make them a moderator again.
      </li>
      <li>
        <b>Dates:</b> the start day, and the end day once the game is over. During sign-up you can choose "as soon as
        the game is full" instead of a start day. Fast games also have a start time. Days and times are on BGG's clock.
      </li>
      <li>
        <b>Status:</b> a game moves from Sign-up to In Progress when it starts, and to Finished when it ends. If you
        finish a game by mistake, you can set it back to In Progress. Set the phase (day or night) and the day number
        here too. A sub-thread's status never changes: it follows its main game.
      </li>
      <li>
        <b>Speed and deadlines:</b> a Standard game has a dusk and a dawn at BGG clock times; a Fast game has a day and a
        night length in minutes.
      </li>
      <li><b>Max Players</b> (during sign-up) and <b>Complexity</b>.</li>
      <li>
        <b>Winner:</b> once the game is over, choose Good, Evil, or Other for a game that wasn't good against evil. You can
        say more in the description.
      </li>
      <li>
        <b>BGG Thread:</b> change it only if the game moves to a new thread, for example from its sign-up thread to the
        game thread. The game page's address changes with it.
      </li>
      <li>
        <b>Sub-Threads:</b> add a side thread (for a team to talk in) by its BGG thread number; its own page then has its
        own tools. Remove one only if you added it by mistake: removing it deletes everything Cassandra collected from
        it.
      </li>
      <li>
        <b>Description:</b> a few lines about the game and its highlights. Don't paste your rules here; links are fine.
      </li>
    </ul>

    <h2 class="mt-4 mb-1">Players</h2>
    <p>
      <b>Adding players.</b> During sign-up, the pencil next to "Players" adds someone: pick a player who already has a
      Cassandra account, or type the BGG name of someone new (Cassandra checks the name on BGG and makes their account).
      Players can also sign themselves up.
    </p>
    <p>
      <b>Each seat.</b> The pencil in a player's row opens their seat:
    </p>
    <ul>
      <li><b>Role name:</b> the role's name in your game. Generic names like "Villager" are up to you.</li>
      <li>
        <b>Role type:</b> pick the generic type (Werewolf, Seer, Villager…). The statistics use it, so please don't stretch
        it to fit a one-off role: choose the nearest type and put the special name in the role name.
      </li>
      <li>
        <b>Team:</b> Good, Evil or Other. Win statistics count Good and Evil; Other isn't counted.
      </li>
      <li>
        <b>Result:</b> normally "Team's": the player won or lost with their team. Choose Won or Lost for a player whose
        own result was different, for example in a game with several teams or a role with its own win condition.
      </li>
      <li><b>Died:</b> day or night, and on which day. Leave it on Alive while they live.</li>
      <li>
        <b>Alias and color</b> (only when the game uses aliases): the name the player goes by in this game.
      </li>
      <li>
        <b>Moderator's comment:</b> your notes on the player, shown to everyone once the game is Finished. A role the
        player isn't told goes here, not in the role name, since players see their own seat's role.
      </li>
    </ul>
    <p>
      <b>Edit all seats</b> (the button next to "Players") turns the whole table into boxes, so you can type every
      role, type, team, alias and death at once. Press <b>Save all</b> at the bottom when you're done; only the seats you
      changed are sent.
    </p>
    <p>
      <b>Replacements.</b> Once the game has started, never remove a player who leaves: open their seat and use
      <b>Replace with</b>, choosing the new player and the day or night they came in. The seat keeps its role, votes and
      chat places, and the table shows who held it when. If you made a mistake, <b>Undo latest replacement</b> takes the
      newest player out again. Players can also ask for a replacement themselves, and others can step in.
    </p>
    <p>
      <b>Removing a player</b> is only possible before the game starts (the button at the bottom of their seat). After
      that, replace them instead.
    </p>
    <p>
      <b>Your own notes.</b> While the game runs, the players table has a <b>Notes</b> column for you, as it does for
      each player: a private note on any seat, which only you ever read (not your co-moderators). Unlike the
      moderator's comment, notes are never shown to anyone else, even once the game is Finished; they become read-only
      then.
    </p>
    <p>
      <b>Guests and mentors.</b> To let someone into chat rooms without a seat, such as an experienced player mentoring
      a newcomer, add them with the pencil on the <b>Guests</b> table, below the players. Then put them in the rooms
      they should see on the Game Communications page, under <b>+ Add a member</b>; giving them an alias like
      "Beowulf (Mentor)" there tells the room who they are. Guests never vote, aren't voted for and don't show in the
      tally. In the app they find their rooms under Chat, but the game gets no card on their My Games page. Taking
      someone off the guest list takes them out of every room; their messages stay, under the alias and color they had,
      as they do when you remove anyone from a room. Guests can keep their own private notes in the players table too,
      as long as they're on the list. A game's players and moderators, and anyone who used to moderate it, can't be its
      guests.
    </p>

    <h2 class="mt-4 mb-1">Moderator Controls</h2>
    <ul>
      <li>
        <b>Randomly Assign Roles:</b> type one role per seat; Cassandra deals them out at random and saves them on the
        seats. Tick "hidden" for a role the player isn't told: it goes into your comment for that seat instead.
      </li>
      <li>
        <b>Remove this game</b> and <b>Cancel this game</b> (during sign-up): removing deletes the game completely;
        canceling keeps it, marked Canceled, and Cassandra edits her sign-up post to say so.
      </li>
      <li>
        <b>Auto Vote Tally:</b> turn on Cassandra's vote counter, choose how ties are broken (Longest Held Last Vote or
        Longest Held Vote), and whether nightfall and no day kill votes count. Cassandra posts the rules in the thread
        when the counter is turned on or changed. <b>Force Vote Tally Post</b> makes her read the thread and post the
        tally now (once a minute at most).
      </li>
      <li>
        <b>Game Order Assistant:</b> give each seat its night actions (several separated by commas), who they may target,
        whether they can add a note, and a group name: players in the same group (wolves, masons) see each other's
        orders. <b>Game Order Log</b> shows every order given, by day.
      </li>
      <li>
        <b>Missing Player Warning:</b> mark players who haven't posted for the number of hours you choose.
      </li>
      <li>
        <b>Alias Settings:</b> whether players have aliases and who sees them (only the player and you, or everyone), and
        whether votes and physics use them.
      </li>
      <li>
        <b>Dawn Chat Reset:</b> when on, every chat room's post limits start over at each dawn, and rooms locked by their
        limit unlock (rooms you locked yourself stay locked).
      </li>
      <li>
        <b>GeekMail players:</b> one GeekMail, sent on BGG as you, to the players (tick <i>Only living players</i> to leave
        out the dead) and the game's other moderators. A "Cc:" line at the top names everyone it went to. It needs your
        BGG password, which is used only to send it.
      </li>
      <li><b>Random Selector Tool:</b> pick players at random from the ones you tick. Nothing is saved or posted.</li>
      <li>
        <b>Physics</b> and <b>Game Communications</b> (chat rooms) have their own setup pages; the
        <router-link to="/help/physics">Physics Guide</router-link> explains physics.
      </li>
    </ul>

    <h2 class="mt-4 mb-1">Finishing a game</h2>
    <ol>
      <li>Set each seat's role, type, team and death (Edit all seats is quickest).</li>
      <li>Set the <b>Winner</b>, and Won or Lost for any player whose result differs from their team's.</li>
      <li>Set the end day in <b>Dates</b>.</li>
      <li>Set the <b>Status</b> to Finished: everything you entered becomes visible to everyone.</li>
    </ol>
    <p>
      If a game's moderators disappear for good, a site admin can close it as it stands, so its roles show and its
      players are free.
    </p>
  </article>
</template>

<style scoped>
/* Long text: the site's font and headings, at a readable line length (as the profile page). */
.guide {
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
