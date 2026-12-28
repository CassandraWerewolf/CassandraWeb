# Automod: games Cassandra moderates herself

In an automod game, Cassandra is the moderator. She posts the rules, keeps
the player list, deals the roles, counts the votes, carries out the night
orders and posts every dawn and dusk, all on her own, day or night.

Each automod game comes from a **template**: a set of roles and a rule set
someone wrote once, ready to be played again and again. This guide covers
playing in an automod game, starting one, and writing a template of your
own. Everything starts at **[Automod Templates](/automod)** (also
"Create your own Automod Template" in the footer).

## Playing in an automod game

### Signing up

Automod games appear in the front page's sign-up lists like any other game,
with **Auto-mod:** at the start of their name. Sign up on the game's page.

Cassandra checks that her players are still around. A week after you sign
up (or last confirm), she sends you a GeekMail asking you to **confirm**
on the game's page. If you don't confirm within 24 hours, she takes you off
the list. A game no one signs up for in a week is canceled.

### The start

Once the list is full and everyone has confirmed, the game starts as soon
as its start time comes (or at once, if it starts when full). Cassandra
then:

- deals the roles at random and GeekMails every player that the game is
  starting;
- shows **your role** on the game page;
- gives each player a private **Mod chat** room with her, where she tells
  you what your role learns and why an order didn't work;
- gives each group (the wolves, the masons) a chat room of its own;
- posts the vote counting rules in the thread.

Most games open with **Night 0**, when some roles learn something before
Day 1. Templates with random Night 0 views skip it and open at Day 1.

### Days

Vote in the thread, by the rules Cassandra posts there (they're the usual
Cassandra vote tally rules). At dusk, the player with the most votes is
killed; a tie goes to the tied player with the longest held vote or the
longest held last vote, as the game's rules say.

If every living player votes **nightfall**, dusk comes sooner.

### Nights

Give your night orders on the **Game Orders** tab of the game's chat. Your
group's newest order counts: one wolf's Kill order is enough for the pack.
Orders not given by dawn are lost.

When you're done for the night, click **Lock my orders for today**. If every
living player locks, dawn comes sooner, so lock even if your role has no
night action.

At dawn, Cassandra posts who died, and each player's view results arrive in
their Mod chat.

### Deaths, replacements and the end

- When you die, you join the **Dead Chat** room, and you can no longer write
  in your group's room. Whether your role is shown in the thread depends
  on the template.
- From Day 2, a living player who hasn't posted in the thread since the last
  dawn is marked as needing a replacement, and Cassandra asks for one in the
  thread.
- The game ends when no wolves are left (Good wins), or when the wolves are
  as many as everyone else (Evil wins, unless enough hunters are alive).
  Cassandra posts the result.

No one is on duty to police the thread, so please limit your posts once you
are dead. Questions about automod games go to the
[Create your own Automod Template](https://boardgamegeek.com/thread/168792/create-your-own-automod-template)
thread on BGG.

## Starting an automod game

Click **[Start an automod game](/automod/new)** on Automod Templates, then
fill in the form:

- **Template**: any **Active** template. Its description shows under it.
- **Game Name**: Cassandra adds "Auto-mod:" in front.
- **BGG Thread ID**: optional. Leave it empty and Cassandra makes the thread
  in the Werewolf forum herself. Or make the thread on BGG first and give
  its number.
- **Tie Break**: longest held last vote, or longest held vote.
- **Speed and deadlines**: a Standard game has a dusk and a dawn time (BGG
  time); a Fast game has a day and a night length in minutes. Untick
  **Deadlines may fall on Saturday and Sunday** to keep weekends free.
- **Start**: as soon as the game is full, or not before a day you choose.

Click **Start the Game**. Cassandra posts the rules and the player list in
the thread, and the game shows in the front page's sign-up lists within a
minute or two.

You can have two automod games in sign-up at a time, and start up to five
in any 30 days.

## Writing a template

### Making one

Questions and ideas about templates are welcome in the
[Create your own Automod Template](https://boardgamegeek.com/thread/168792/create-your-own-automod-template)
thread on BGG. On Automod Templates you can:

- click **New template** and give it a name. It starts with an example
  rule set for nine players, ready for you to change;
- click **[copy]** beside any template: the copy is yours to change;
- click **Import a template** to load a template file (JSON, at most 1 MB),
  such as one downloaded with **Download as a JSON file** from a template's
  page.

### Modes

A template is always in one of three modes:

| Mode | What it means |
|---|---|
| **Edit** | Being written. Only its owner (or an admin) changes it. |
| **Test** | Checked by an admin. Its owner and the admins can start games with it, to try it out. |
| **Active** | Anyone can start games with it. |

When nothing on the template is marked **Must fix**, an admin moves it to
Test for a trial game. After that, its owner or an admin moves it to
Active. To change an Active or Test template, move it back to Edit; that
works only while none of its games is still running.

### Settings

- **Name** and **Description**: the description is shown when someone picks
  the template. Links and simple formatting are kept.
- **Players** and **player sets**: how many players the game takes, and how
  the roles are drawn. With one set, every role in it is dealt. With sets
  like **7,1,1**, Cassandra draws 7 roles from set 1, one from set 2 and one
  from set 3, at random from the roles in each set, so a set can hold more
  roles than it draws. The sets add up to the players.
- **Options**:
  - **Deaths reveal the role**: the thread is told about each dead player's
    role, as that role's **Death reveals** says.
  - **Random Night 0 views**: some roles get a random view before the game
    starts, which then opens at Day 1 with no Night 0.
  - **Random Tinker** and **Random White Hat**: a random villager gets that
    attribute.
- **Priest**: what a priest learns, if there is one:
  - the priest chooses a dead player to view;
  - the priest gets every day kill victim's view;
  - the priest gets every death's view;
  - passive: roles are revealed while a priest lives.

### Roles

Click **Add a role** above the roles table, or the pencil on a role's row to
change it. Each role has:

- **Role** and **Side** (Good, Evil or Other), and the **set** it is drawn
  from.
- **Night action**: Kill, View, Guard, Protect or Block, and whom it may
  target: living players, dead players or anyone.
- **Group**: roles in the same group share a chat room and their orders;
  the group's newest order counts. A Kill action needs a group.
- **Before Day 1**: which roles this one **knows** (the wolves usually know
  each other), and its **Night 0 view**: none, chosen by the player, or
  random (and which roles it never lands on).
- **View**: what a view tells the player: the target's role, its side,
  "is it this role?", or your own words, such as "is a wolf". **Hits** says
  which roles count as a yes; empty means any role. A Tinker target turns a
  yes into a no and a no into a yes.
- **Death reveals**: what the thread is told when this role dies: nothing,
  the role, the side, both, or your own words.
- **Attribute**: **Brutal** (kills someone as it dies), **Tough** (survives a
  kill), **Tinker** (views of it come out backwards) or **White Hat**
  (revealed at death). An attribute can be kept secret from the player,
  except Brutal, which the player needs to know to give the Brutal Kill
  order.
- **Parity**: counts with the wolves. The game ends when the roles that
  count for parity are as many as everyone else. At least one role must
  count.
- **Takes over from**: when a player with one of these roles dies, a player
  with this role takes it over, actions, group and chat room included. A
  latent seer, for example, takes over when the seer dies.

Some roles work in a special way:

| Role | What Cassandra does with it |
|---|---|
| Werewolf | Put the wolves in a group: the group is their chat room, and one wolf's Kill order is enough. |
| Hunter | Good wins at parity while as many hunters are alive as wolves. |
| Bodyguard | Its **Guard** saves the night kill target, but not the same player two nights running. |
| Martyr | Its **Protect** makes it die in the night kill target's place. |
| Witch | Her **Block** stops her target's night action, but not the same player two nights running. |
| Priest | Gets views by the template's priest setting. Give it a view. |
| Vigilante | Give it the Brutal attribute. |
| Mason | Put the masons in a group so they can talk. |
| White Hat | Revealed at death, even when the template doesn't reveal roles. |
| Random Role Seer | Views a random player who voted for it that day. Give it a view. |
| Latent Seer | Set it to take over from the seer. |
| Aux Seer | For seers who see the extra evil roles rather than wolves. |

### The rule set

The rule set is the first post of every game made from the template,
written in BBCode as on BGG. Three placeholders are filled in for each game:

| Placeholder | Becomes |
|---|---|
| `{{dusk}}` | "4:00 PM BGG time", or "1 hour 30 minutes after dawn" in a Fast game |
| `{{dawn}}` | "8:00 AM BGG time", or "45 minutes after dusk" in a Fast game |
| `{{tiebreaker}}` | "longest held vote" or "longest held last vote" |

The preview beside the rule set shows it as a game's first post, with a dusk
at 4:00 PM and a dawn at 8:00 AM. Cassandra adds a short notice under the
rules saying that she moderates the game.

### Problems

The Mode box lists what Cassandra found wrong with the template:

- **Must fix** keeps the template in Edit mode: the player sets don't add
  up, a set has fewer roles than it draws, there's no rule set, a Kill
  action has no group, no role counts for parity, and the like.
- **Worth checking** is advice, such as a bodyguard without the Guard
  action.

A warning sign on a role's row says which role a problem is about; hover
over it to read it.

### Deleting a template

**Delete this template** works only in Edit mode, and only for a template
no game has been played with. Every template lists the games played with
it at the bottom of its page.

## For admins

- Admins move a template from Edit to Test once it has no Must fix problems,
  and can change any template.
- **[Automod games](/admin/automod)** lists every automod game still going:
  where it is, its next deadline, the post it waits for and its latest log
  lines. A game stopped on a post BGG may not have received can be resumed
  there. From the same page, Cassandra can post a message in every running
  automod game.
- Admins aren't held to the limits on starting games.
