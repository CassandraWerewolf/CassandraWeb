# Physics: a guide for moderators

Physics gives a game a small world. Players stand in places, walk through
exits from one place to another, and pick up, pass and drop items. Cassandra
carries out their orders on a schedule you choose, and opens and closes chat
rooms as they go: a place can have its own room, and so can an item.

This guide explains how to build a world on the game's Physics page, what
players can do in it, and how their orders are carried out. To start a new
physics game, click **Add a Game in Sign-up** on the front page and tick
**Physics game**: the game is added in Sign-up, then its Physics page
opens. For a game you already run,
open the Physics page from **Activate/Configure Physics System** in the game
page's Moderator Controls. It has a tab for each part: Players, Locations,
Exits, Items, Templates and Settings.

## Who can set it up, and when

- The game's moderators set up physics. A sub-thread has its own moderators.
- You can change the setup while the game is in **Sign-up** or **In
  Progress**. Before and after that, you can still look at it and export
  it, but not change it.
- Players give orders only while the game is **In Progress**, and only from
  a living seat.
- When the game is Finished, its physics schedule is removed.

## Building the world

A world has four kinds of parts: **locations** (places), **exits** (the ways
between places), **item templates** (kinds of things) and **items** (the
things themselves). Then you place the seats.

### Locations

A location is a place a seat can stand in. It has:

- a **name** (up to 60 characters; left blank, it is "Unnamed Location");
- a **description**, which a seat is shown each time it arrives there;
- a **comment**, a note for the moderators only;
- a **chat room** (optional): every seat standing there gets a place in that
  room. You can pick one of the game's rooms or ask for a **new** one, which
  is named after the location and has every moderator in it;
- a **sub-thread** (optional): a seat standing there also gets a seat in
  that sub-thread of the game. It loses that seat again when it leaves,
  unless it already took part there (wrote, reacted or gave orders).

Locations also have a **visibility** (None, Search, Full) and a **lock**
(Off, On, Secure). They are kept from the old site but change nothing yet.

If you change a location's room or sub-thread later, the seats standing
there move with it: they leave the old room and join the new one.

You can't delete a location while a seat stands in it: move the seat first,
so its rooms and sub-thread follow. Items lying there belong to nobody
afterwards.

### Exits

An exit is a way from one place to another. It has:

- a **name** (up to 100 characters; left blank, it is "Out"), which is what
  players pick on their order form;
- **links**: where it leads from each place. A link goes one way, from one
  location to another. One exit can have links from several places, but at
  most one from each place. For a door you can walk through both ways, give
  it two links (Hall to Cellar, and Cellar to Hall), or make two exits;
- **travel text** (optional): what the seat is told when it goes through;
- a **comment**, a note for the moderators only;
- a **key** (optional): an item template. A seat must hold an item of that
  template to see the exit and pass through it.

**All exits** makes, for each location, an exit named after it that leads
there from every other location. It skips the ones that already exist, so
you can use it again after adding places.

You can't delete an exit that players have given move orders for.

### Item templates and items

An **item template** is a kind of thing, like "Brass key". An **item** is
one of those things in the game. A template can be used for many items, and
an exit's key is a template, so any item of it works as the key.

Templates and items have the same fields:

- a **name** (up to 100 characters; left blank, it is "Unnamed Item");
- a **description**, sent to a seat's mod chat when it gets the item;
- a **visibility**:
  - **obvious** and **conceal**: players see it where it lies and can pick
    it up;
  - **hide** and **invis**: players don't see it lying around and can't
    pick it up. A moderator gives it out; its holder can still pass or
    drop it.
- a **mobility**:
  - **mobile**: can be carried, and passed to a seat in the same place;
  - **heavy**: can be carried, but a seat holding it can't move;
  - **fixed**: never moves; players can't pick it up, pass it or drop it;
  - **nonphys**: not a physical thing (a secret, a blessing): it can be
    passed to a seat anywhere, not only in the same place.
- a **chat room** (optional): whoever holds the item gets a place in that
  room, shown with the item's **room alias** and **room color** when you
  give them, else under their usual name. When they no longer hold it, and
  have no other way into the room, they lose their place there.

Changing a template can also change every item made from it, if you ask
for that. Deleting a template deletes its items too, and exits it was the
key for need no key afterwards. You can't delete a template, or an item,
while players have orders for one of its items.

When you add an item without a template, Cassandra makes a template from the
item for you. A new item takes its template's values for any field you
leave out.

### Who holds an item

Each item has one holder:

- a **seat**: the player in that seat holds it (a replacement takes it
  over);
- a **moderator** of the game;
- a **location**: it lies there;
- or **nobody**.

When you give an item to a seat, the seat joins the item's room and is sent
its description, just as if a player had passed it.

### Placing the seats

For each seat you can set:

- **where it stands**: a location, or nowhere. Placing or moving a seat
  works like walking: it leaves the old place's room and sub-thread, joins
  the new ones, and its mod chat is told "Current Location:" with the
  place's description;
- **moves used** this phase;
- its own **move limit** and **item limit**, which replace the game's for
  that seat;
- its **mod chat**: the room where Cassandra tells the seat what happens
  (where it is, why an order failed, item descriptions) and where the
  player's orders show up. **Mod chat for each player** on the game's chat
  setup page makes one for every seat at once. A seat with no mod chat gets
  no physics messages.

### Settings

- **Move limit**: how many moves each seat may make, 0-255, or no limit.
- **Item limit**: how many items each seat may hold at once, 0-255, or no
  limit.
- **Reset moves**: when every seat's moves used go back to 0: at **dawn**
  (when day starts), at **dusk** (when night starts), or **never**.
- In the game's own settings, **physics by alias** makes Cassandra's
  notices use the seats' aliases instead of the players' names.

## What players can do

A player gives orders on the chat page's **Game Orders** tab, under their
game orders. The physics part shows only when their seat stands somewhere
or holds an item. It shows where their seat stands, the exits they can take, the items lying there
that they can see, what they hold, the other living seats, their orders
waiting to be carried out, and when the next run is.

- **Move** through an exit. A seat has one move order at a time; a new one
  replaces the old. The player can also cancel it.
- **Pick up** an item lying where the seat stands.
- **Pass** an item it holds to another living seat. A physical item can only
  go to a seat in the same place; a nonphys item can go to anyone.
- **Drop** an item it holds: it lies where the seat stands.
- **Keep** an item: cancel its waiting order.

A player can send up to 50 item orders at once, one per item. Each new order
for an item replaces the waiting one. Every order shows up in the seat's
mod chat as a line from the player ("Move: Cellar door", "Pickup Lantern",
"Pass Lantern to Ann", "Move order canceled"), so the moderators see it
too.

There is no search order. Concealed items are listed like obvious ones, and
hidden or invisible items are never listed.

Orders belong to the seat, not the player. If a player is replaced, the new
player takes over the seat's orders, items and place.

### Limits

When an order is carried out, Cassandra checks it again, because the world
may have changed since it was given. An order that can't be done is
refused, and the seat's mod chat says why:

| Order | Refused when | Cassandra says |
|---|---|---|
| Move | the exit doesn't lead from where the seat stands now, or the seat stands nowhere | You can't go that way from where you are. |
| Move | the exit needs a key the seat doesn't hold | You need the right key to go that way. |
| Move | the seat holds a heavy item | You try to move, but you are holding too much! |
| Move | the seat has used all its moves | You are too exhausted to travel any further for now. |
| Pick up | the item is no longer there, or is hidden | That item is no longer here. |
| Pick up | the seat already holds as many items as its limit | You cannot hold any more items. |
| Pass | the seat no longer holds the item | You no longer have that item. |
| Pass | the other seat has died, is in another place (for a physical item) or is full | You were unable to pass an item. |
| Drop | the seat no longer holds the item | You no longer have that item. |
| Drop | the seat stands nowhere | You have nowhere to drop that. |
| Any item order | the item is fixed | That item can't be moved. |

Orders from a seat that has died are dropped without a message.

A move that works uses one move, sends the exit's travel text to the seat's
mod chat, and then places the seat in the new location, with its rooms,
notices and sub-thread.

### When a seat dies

When a seat dies (a day kill or a night kill), it leaves its location. If
it stood somewhere, the items it held are left lying there, along with its
corpse (a heavy item named after the player, such as "Ann's corpse").

## How orders are carried out

### The schedule

You choose when item orders are carried out, and separately when move
orders are. Each can be:

| Frequency | When |
|---|---|
| Every 15 minutes | every quarter hour, at the minute you set (for example :05, :20, :35, :50) |
| Every 30 minutes | every half hour, at the minute you set |
| Hourly | every hour, at the minute you set |
| Every 2 hours | every even hour (0:00, 2:00, ...), at the minute you set |
| Daily | every day, at the hour and minute you set |
| Weekdays | Monday to Friday, at the hour and minute you set |
| Immediately | as soon as the player gives the order; they see the result at once |
| Off | not on a schedule: orders wait until a moderator runs them |

Times are on the game clock, US Central time, like the game's deadlines.

A new schedule starts counting from the moment you save it. Cassandra checks
the schedules about once a minute, so a run can be a minute or so late. If
it falls behind (say the server was down), it runs once for the latest time
it missed, not once for each.

Scheduled runs happen only while the game is In Progress. When both kinds
are due at the same time, item orders go first, then moves, so a seat can
pick up a key and walk through the door in the same run.

### A run

A run carries out the game's waiting orders of one kind, oldest first, until
none are left. Because they go in order, the first of two players to ask
for the same item gets it; the second is told it is no longer there.

### Running orders yourself

While the game is In Progress, you can run the waiting item orders or move
orders at any time, with **Process now** beside each schedule on the
Settings tab. This doesn't change the schedule. The physics setup
page's **Orders** tab lists every order: who gave it, when, and how it
ended. Orders still waiting are in bold.

## Copying a world

All three are on the Settings tab:

- **Copy from another game** brings another game's whole world into this
  one. You must be able to edit that other game too.
- **Download as a JSON file** saves this game's world.
- **Import a JSON file** adds a world from such a file (at most 1 MB).

Copy and import **add** to what this game already has; nothing already there
is changed or removed. The file's settings and schedule, when it has them,
replace this game's.

What is copied: the settings and schedule, the chat rooms the world uses,
the item templates, the locations, the exits with their links and keys, and
the items. What isn't:

- **Seats**, because they belong to a game. Items held by a seat or a
  moderator come over lying nowhere, held by nobody; you give them out
  again.
- **Sub-threads**, for the same reason; set them on the locations again.
- **Chat rooms' contents**. Each room in the file becomes a new, empty room
  with every moderator of this game in it.

## The JSON file

An export is one JSON object. Its parts refer to each other by **keys**: a
number for each room, template, location and exit, used only inside the
file. (An export uses the old game's ids as keys; when you write a file
yourself, any positive whole numbers will do, as long as each one is used
once per kind.)

| Part | What it holds |
|---|---|
| `format`, `version` | always `"cassandra-physics"` and `1` |
| `settings` | `moveLimit`, `itemLimit` (null: no limit), `resetMoves` (`none`, `dawn` or `dusk`). Optional |
| `schedule` | up to two runs: `type` (`item` or `movement`), `frequency` (`15mins`, `30mins`, `hourly`, `2hourly`, `7daily`, `5daily` or `immediate`), `minute`, and `hour` (daily runs only, else null). Optional |
| `rooms` | `key`, `name` |
| `templates` | `key`, `name`, `description`, `visibility`, `mobility`, `room` (a room key or null), `roomAlias`, `roomColor` (`#rrggbb` or null) |
| `locations` | `key`, `name`, `description`, `comment`, `room` (a room key or null), `visibility`, `lock` |
| `exits` | `key`, `name`, `travelText`, `comment`, `keyTemplate` (a template key or null), `links` (a list of `{from, to}` location keys) |
| `items` | `template` (a template key or null), `name`, `description`, `visibility`, `mobility`, `room`, `roomAlias`, `roomColor`, `location` (a location key, or null: nobody) |

Descriptions, comments and travel text are HTML; Cassandra cleans them when
they come in. To have an AI chat tool write a file for you, give it the prompt in
[docs/prompts/player-physics-setup.md](../prompts/player-physics-setup.md). `7daily` is Daily and `5daily` is Weekdays.

An import is refused, and nothing is added, if the file isn't this format
and version, a key is used twice, a key names something the file doesn't
have, or a value doesn't fit (a name too long, an unknown visibility, a
color that isn't `#` and six hex digits).

### An example

A hall with its own chat room, and a cellar behind a locked door. The key
lies in the hall; a lantern lies in the cellar, and whoever holds it joins
the "Lantern bearers" room as "Lantern bearer". Item orders run every day at
20:00 and moves at 20:05; each seat gets two moves a day and can hold three
items.

```json
{
  "format": "cassandra-physics",
  "version": 1,
  "settings": { "moveLimit": 2, "itemLimit": 3, "resetMoves": "dawn" },
  "schedule": [
    { "type": "item", "frequency": "7daily", "minute": 0, "hour": 20 },
    { "type": "movement", "frequency": "7daily", "minute": 5, "hour": 20 }
  ],
  "rooms": [
    { "key": 901, "name": "Great Hall" },
    { "key": 902, "name": "Lantern bearers" }
  ],
  "templates": [
    { "key": 11, "name": "Brass key", "description": "<p>A small brass key.</p>", "visibility": "conceal", "mobility": "mobile", "room": null, "roomAlias": null, "roomColor": null },
    { "key": 12, "name": "Lantern", "description": "<p>It lights the way.</p>", "visibility": "obvious", "mobility": "mobile", "room": 902, "roomAlias": "Lantern bearer", "roomColor": "#cc9900" }
  ],
  "locations": [
    { "key": 21, "name": "Great Hall", "description": "<p>A long, cold hall.</p>", "comment": null, "room": 901, "visibility": "Full", "lock": "Off" },
    { "key": 22, "name": "Cellar", "description": "<p>Damp stone steps lead down.</p>", "comment": "Only the key gets you in.", "room": null, "visibility": "Full", "lock": "Off" }
  ],
  "exits": [
    { "key": 31, "name": "Cellar door", "travelText": "<p>You unlock the door and go down.</p>", "comment": null, "keyTemplate": 11, "links": [ { "from": 21, "to": 22 } ] },
    { "key": 32, "name": "Stairs up", "travelText": null, "comment": null, "keyTemplate": null, "links": [ { "from": 22, "to": 21 } ] }
  ],
  "items": [
    { "template": 11, "name": "Brass key", "description": "<p>A small brass key.</p>", "visibility": "conceal", "mobility": "mobile", "room": null, "roomAlias": null, "roomColor": null, "location": 21 },
    { "template": 12, "name": "Lantern", "description": "<p>It lights the way.</p>", "visibility": "obvious", "mobility": "mobile", "room": 902, "roomAlias": "Lantern bearer", "roomColor": "#cc9900", "location": 22 }
  ]
}
```
