# Prompt: write a physics setup with an AI

**For moderators.** Physics gives a game a map: places, the ways between them, and things
players can carry. You can build it on the game's Physics page, or ask an AI chat tool
(ChatGPT, Claude, Gemini, …) to write it as a file and import it. The full guide:
[docs/guides/physics.md](../guides/physics.md).

**How to use this:**
1. Copy everything below the line into the AI tool. Then describe your world: the places, how
   they connect, the items, and which items open which ways.
2. Save its answer as a file ending in `.json` (for example `my-world.json`).
3. On your game's page, open the Physics page, then **Settings**, and choose
   **Import a JSON file**. The game must be in Sign-up or In Progress.
4. Check the Locations, Exits and Items tabs, then place the seats on the Players tab.

---

You are helping me write a **physics setup** for Cassandra, a site that runs games of
Werewolf (Mafia) on BoardGameGeek forum threads. Physics is the game's map. Cassandra imports
it as a JSON file. Ask me about my world if I haven't described it, then answer with **only
the JSON file**, nothing else, following every rule below exactly. Unknown fields are refused,
and the whole file is refused if anything is wrong.

## The parts

- **Locations** are places a player can stand in. Each may have its own chat room: everyone
  standing there gets a place in it.
- **Exits** are ways from one place to another. Each **link** goes one way, `from` a location
  `to` another; a door both ways needs two links (or two exits). One exit has at most one link
  from each place. An exit may need a **key**: an item template; only someone holding an item
  of that template sees the exit and can use it.
- **Item templates** are kinds of things ("Brass key"); **items** are the things themselves.
  An item may lie in a location, or belong to nobody. Holding an item can give its holder a
  place in a chat room, under the item's room alias and color.

Parts refer to each other by **keys**: any positive whole numbers, each used once per kind
(rooms, templates, locations, exits), and only inside the file.

## The file

| Part | Fields |
|---|---|
| `format`, `version` | always `"cassandra-physics"` and `1` |
| `settings` (optional) | `moveLimit` and `itemLimit` (0-255, or null for no limit), `resetMoves`: `"none"`, `"dawn"` or `"dusk"` |
| `schedule` (optional, up to 2) | `type`: `"item"` or `"movement"`; `frequency`: `"15mins"`, `"30mins"`, `"hourly"`, `"2hourly"`, `"7daily"` (every day), `"5daily"` (weekdays) or `"immediate"`; `minute` 0-59; `hour` 0-23 for `7daily` and `5daily`, else null. Times are US Central |
| `rooms` | `key`, `name` (up to 100 characters) |
| `templates` | `key`, `name` (up to 100), `description`, `visibility`, `mobility`, `room` (a room key or null), `roomAlias` (up to 50, or null), `roomColor` (`"#rrggbb"` or null) |
| `locations` | `key`, `name` (up to 60), `description`, `comment` (for moderators only), `room` (a room key or null), `visibility`: `"Full"`, `lock`: `"Off"` |
| `exits` | `key`, `name` (up to 100; what players pick), `travelText` (shown on the way through, or null), `comment`, `keyTemplate` (a template key or null), `links`: a list of `{"from": location key, "to": location key}` |
| `items` | `template` (a template key), `name`, `description`, `visibility`, `mobility`, `room`, `roomAlias`, `roomColor` (usually the same as its template), `location` (a location key, or null for nobody) |

Every field in a row must be present (use null where allowed). Descriptions, comments and
travel text are short HTML (`<p>…</p>`, `<b>`, `<i>`), or null.

**Item visibility:** `"obvious"` or `"conceal"`: players see it where it lies and can pick it
up; `"hide"` or `"invis"`: players can't see or pick it up; a moderator hands it out.

**Item mobility:** `"mobile"`: carried and passed to someone in the same place; `"heavy"`:
carried, but its holder can't move; `"fixed"`: never moves; `"nonphys"`: not a physical thing
(a secret, a blessing), passed to anyone anywhere.

## An example

A hall with its own chat room, and a cellar behind a locked door. The key lies in the hall; a
lantern lies in the cellar, and whoever holds it joins the "Lantern bearers" room as "Lantern
bearer". Item orders run every day at 20:00 and moves at 20:05; each player gets two moves a
day and can hold three items.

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
