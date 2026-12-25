<!-- The change log (/changes; the old change_log.html): the site's history, newest first,
     as the old page kept it (2006-2007). Player-facing wording follows the house rules
     ("day kill"); the spelling of the old entries is otherwise kept. A rebuild entry is
     added at go-live. Public. -->
<script setup lang="ts">
import { watchEffect } from 'vue'

watchEffect(() => (document.title = 'Cassandra Change Log'))

/** One entry: its date as written, what changed, and an optional BGG discussion link. */
interface Change {
  date: string
  text: string
  link?: { href: string; text: string }
}

/** The entries, newest first. */
const CHANGES: Change[] = [
  { date: 'August 9, 2007', text: 'Completely re-did the Cassandra Chat inferface.' },
  { date: 'June 21, 2007', text: 'Added a minor tool for moderators which allows them to randomly select players name during the game for any reason.' },
  { date: 'June 14, 2007', text: 'Upgraded the Auto-mod to add many more rule capabilities.' },
  { date: 'June 1, 2007', text: 'Added the ability for players to create their own Automod Templates' },
  { date: 'Mar 16, 2007', text: 'Finished Alpha testing the Auto-mod feature, and moved it to be public as a Beta testing.' },
  { date: 'Feb 21, 2007', text: 'Added a Game Order Assistant for Moderators to use. It allows the players to input their game orders via the chat rooms, and gives an easy to read summary of those orders for Moderators.' },
  { date: 'Feb 9, 2007', text: 'Added the ability for Moderators to make a broadcast message to all chat rooms at one time.' },
  { date: 'Jan 23, 2007', text: 'Added the ability for Moderators to record the day kill and night action deadlines in the Cassandra Database and on the game page.' },
  { date: 'Jan 04, 2007', text: 'Added a page to list the Wolves of the Week - also added a link on the players Stats and Profile page to take you to their wolf of the week thread.' },
  { date: 'Dec 21, 2006', text: 'Added an RSS feed for Games that have been added to Sign-up mode.' },
  { date: 'Dec 20, 2006', text: 'Added in a new caching scheme to speed up the front page loading time' },
  { date: 'Nov 27, 2006', text: 'Added a "Fun statistics" page which lets you choose from a variety of predefined statistical tables. (Request are being taken).' },
  { date: 'Oct 13, 2006', text: 'Added the ability to specify when a player can view a chat room.' },
  { date: 'Sep 29, 2006', text: 'Added a Missing Player Warning system. A moderator can now set a time limit, and if a player hasn\'t posted in that amount of time then a warning symbol is posted next to their name on the game page.' },
  { date: 'Sep 15, 2006', text: 'Upgraded the list of games played by any player to show roles, sides, results, and their personal editable comments. This is also accessable via the menu system "Games"' },
  { date: 'Sep 12, 2006', text: 'Finilized changes to the Communications system that allows rooms or players to have post limits.' },
  { date: 'Sep 08, 2006', text: 'Added the ability for Moderators to easily Mass PM players in their game.' },
  { date: 'Aug 25, 2006', text: 'Added the Cassandra Game Comminications System. It is game related chat rooms that are created by the moderators and are completely private but are revealed upon completion of the game.' },
  { date: 'Aug 21, 2006', text: 'Added the ability to send a player a GeekMail directly from their Stats or Profile page.' },
  { date: 'Aug 15, 2006', text: 'Just added the ability to mark a games complexity rating.' },
  { date: 'Aug 15, 2006', text: 'Added the ability to display a users Google Werewolf Calendar on their Stats page. Including detailed instructions on how to create a calendar if they want one.' },
  { date: 'Aug 04, 2006', text: 'Added the ability to record when a player died in the game.' },
  { date: 'Aug 03, 2006', text: 'Added the ability to post directly to the sign-up thread after you have signed up on Cassandra.' },
  { date: 'Aug 03, 2006', text: 'Added a page with Meebo widgets so visiters can chat with Melsana or Jmilum if they are logged on.' },
  { date: 'Aug 02, 2006', text: 'Added a link (camera icon) in frotn of players names to link to their profiles if they have one.' },
  { date: 'Aug 01, 2006', text: 'Added the ability for Moderators to activate the (CAVTS) Cassandra Automatic Vote Tally System. They can choose which type of tiebreaker they are using - or wish to have the votes displayed with if using a different tiebreaker.' },
  { date: 'July 28, 2006', text: 'Added a timezone chart for any players who have recorded their timzeone in their profile. It is shown at the bottom of a game page for players in that game and there is a universal page for all WW players. You can also enter a time into a timezone of your choice to find out what the equivalent time would be for another player.' },
  { date: 'July 26, 2006', text: 'Now allow users to choose to use cookies to remember their username and password longer than just the session. This is less secure, but more convienent. - Your choice. - Also added a log out ability.' },
  { date: 'July 25, 2006', text: 'Added Player Profile pages to replace the old "Get to Know your Fellow Werewolf Players" thread.' },
  { date: 'July 20, 2006', text: 'Moved the Balance creator from www.wildbunconline.org to www.thecasssandraproject.org - The system is exactly the same and not integrated with the Cassandra login system. (yet)' },
  { date: 'July 18, 2006', text: 'Added the Wolfy Awards to the DB and they now show on the game pages and the player stats pages.' },
  { date: 'July 14, 2006', text: 'Added to the Game sign up page the ability for Moderators to Randomly Assign roles.' },
  { date: 'July 14, 2006', text: 'Created this Change Log' },
  { date: 'July 12, 2006', text: 'Modified the Moderators ability to add players to their games so they can now add Newbies that are not in the database.' },
  { date: 'July 12, 2006', text: 'Added a "Currently active players and moderators" page.' },
  { date: 'July 8, 2006', text: 'Added a navigation menu to the top of the pages.' },
  { date: 'July 6, 2006', text: 'Cassandra Post to games in Sign-up mode and updates a player list according to her database. This also allows players to sign up for a game via Cassandra.' },
  { date: 'July 4, 2006', text: 'Cassandra Files Automated - Any game that switches from Sign-up mode to In Progress is automatically retrieved for the Cassandra Files.' },
  { date: 'July 3, 2006', text: 'Allowed Moderators to add games that are in Sign-up Mode. Also added a button to put the game on your google calendar.', link: { href: 'https://boardgamegeek.com/thread/116206', text: 'BGG discussion thread' } },
  { date: 'June 30, 2006', text: 'Moderators can now Edit their old games to show who was what.', link: { href: 'https://boardgamegeek.com/thread/115937', text: 'BGG discussion thread' } },
  { date: 'June 17, 2006', text: 'Cassandra Files created - took the old Cassandra stuff and incorporated it into the database.' },
  { date: 'June 12, 2006', text: 'Made the Cassandra pages public', link: { href: 'https://boardgamegeek.com/thread/113839', text: 'BGG discussion thread' } },
  { date: 'June 9, 2006', text: 'Gave Cassandra her own BGG user id so she could use the Geek Mail system and post to threads. (Future plans)' },
  { date: 'June 6, 2006', text: 'Database was set up so work could begin.' },
  { date: 'May 24, 2006', text: 'Melsana ask Jmilum if she can use the Cassandra website to host the BGG Werewolf Statistics, that she had been keeping in a spreadsheet, and the Idea for a fully functional Cassandra website is born.' },
]
</script>

<template>
  <h1 class="mb-3">Cassandra Change Log</h1>
  <p v-for="c in CHANGES" :key="c.date + c.text" class="mb-1">
    {{ c.date }} - {{ c.text }}
    <a v-if="c.link" :href="c.link.href">{{ c.link.text }}</a>
  </p>
</template>
