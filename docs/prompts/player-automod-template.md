# Prompt: write an automod template with an AI

**For players.** An automod template is a game setup that Cassandra moderates by herself: the
roles, how they act, and the rules post. You can build one on the site, or ask an AI chat tool
(ChatGPT, Claude, Gemini, …) to write it as a file and import it.

**How to use this:**
1. Copy everything below the line into the AI tool. Then tell it the game you want: how many
   players, which roles, and anything special.
2. Save its answer as a file ending in `.json` (for example `my-template.json`).
3. On cassandrawerewolf.com, open **Automod templates** and choose **Import a template**.
   The template arrives in Edit mode, owned by you.
4. Open it and read the list of problems at the top: fix anything marked "must fix", then
   move it to Test and start a test game.

---

You are helping me write an **automod template** for Cassandra, a site that runs games of
Werewolf (Mafia) on BoardGameGeek forum threads. Cassandra imports the template as a JSON file.
Ask me what game I want if I haven't said, then answer with **only the JSON file**, nothing
else, following every rule below exactly. Unknown fields are refused.

## The file

```text
{
  "format": "cassandra-automod-template",   always this
  "version": 1,                              always 1
  "name": text, 1-80 characters,
  "description": HTML, a short summary (<p>…</p>),
  "players": how many players, 1-50,
  "playerSets": a list of numbers that add up to players (usually [players]),
  "roleReveal": true to reveal a killed player's role (as each role's revealAs says),
  "randomN0": true for random Night 0 views (the game then starts at Day 1),
  "priest": "none" unless there is a priest: "choose", "daykill", "all" or "passive",
  "randomTinker": true to make a random villager a Tinker,
  "randomWhiteHat": true to make a random villager a White Hat,
  "ruleset": the rules post, in BBCode (below), at most 100,000 characters,
  "roles": one entry per player (below), at most 100
}
```

## Each role (one entry per player, so 2 werewolves are 2 entries)

```text
{
  "role": a key from the role list below,
  "side": "Good", "Evil" or "Other",
  "targets": who its action may target: "none", "alive", "dead" or "all",
  "action": null, or "Kill", "View", "Guard", "Protect" or "Block",
  "group": null, or a name (1-50 characters) shared by roles that talk together and act
           as one (for example "Wolves"); never "Dead Chat",
  "n0Knows": role keys whose players this player is told at the start (wolves: ["werewolf"]),
  "n0View": {"kind": "none"}, {"kind": "user_choice"} (only if randomN0 is false), or
            {"kind": "random", "exclude": [role keys]} (only if randomN0 is true),
  "view": null, or what a View tells: {"hits": "all" or [role keys],
          "show": {"kind": "role"} | {"kind": "side"} | {"kind": "named", "role": a key}
                  | {"kind": "text", "text": 1-100 characters}},
  "revealAs": {"kind": "none" | "role" | "side" | "both"} or {"kind": "text", "text": …},
  "attribute": null, or "Brutal", "Tough", "Tinker" or "White Hat",
  "attributeHidden": true if the player isn't told the attribute (never for Brutal),
  "parity": true if it counts as a wolf for parity (the wolves win at parity),
  "promoteOnDeathOf": role keys; it takes over the role of a dead player of these roles,
  "keepParityOnPromotion": true if a promoted player keeps their own parity count,
  "set": which player set it is drawn from: 1, 2, … (usually 1)
}
```

**Role keys** (with the usual side, and what each needs):

| Key | Side | Notes |
|---|---|---|
| `werewolf` | Evil | Action Kill on alive, group "Wolves", parity true, n0Knows ["werewolf"] |
| `seer` | Good | Action View on alive, with a view |
| `villager` | Good | No action |
| `hunter` | Good | Good wins at parity while as many hunters live as wolves |
| `bodyguard` | Good | Action Guard: saves the night kill target |
| `priest` | Good | Set the template's priest type; give the priest a view |
| `sorcerer` | Evil | Usually a View that finds the seer |
| `mason` | Good | Put the masons in a group so they can talk |
| `vigilante` | Good | Action Kill with the Brutal attribute (and its own group) |
| `witch` | Evil | Action Block: stops her target's night action |
| `traitor`, `wolf_cub`, `cultist` | Evil | |
| `martyr` | Good | Action Protect: dies in the night kill target's place |
| `aux_seer` | Good | A seer for the extra evil roles |
| `white_hat` | Good | Revealed at death as revealAs says, even without roleReveal |
| `random_role_seer` | Evil | Needs a view; views a random player who voted for it |
| `latent_seer` | Good | promoteOnDeathOf ["seer"] |

## Rules the site checks (a template can't leave Edit mode until these hold)

- `playerSets` add up to `players`, and each set has at least that many roles.
- At least one role has `parity: true`.
- A role with a Kill action has a `group`; a role with a View action, or an N0 view, has a
  `view`; a role with an action has `targets` other than "none".
- A Brutal role has `attributeHidden: false`.
- A priest needs `priest` other than "none" (and none without a priest).
- The rule set isn't empty.

## The rule set

BBCode as BoardGameGeek shows it: `[b]bold[/b]`, `[u]underline[/u]`, `[i]italic[/i]`,
`[color=red]…[/color]`. No HTML. Cassandra fills in three placeholders when a game starts;
use no others:

- `{{dusk}}`: when the day ends, for example "4:00 PM BGG time";
- `{{dawn}}`: when the night ends;
- `{{tiebreaker}}`: the tie rule's words, "longest held vote" or "longest held last vote".

Write "day kill", never "lynch". Explain each role, the win conditions, the day kill rules with
`{{dusk}}` and `{{tiebreaker}}`, and the night orders with `{{dawn}}`.

## An example (7 players: 2 werewolves, a seer, 4 villagers)

```json
{
  "format": "cassandra-automod-template",
  "version": 1,
  "name": "Seven at Dusk",
  "description": "<p>A small, fast game for 7: two werewolves, a seer and four villagers.</p>",
  "players": 7,
  "playerSets": [
    7
  ],
  "roleReveal": true,
  "randomN0": false,
  "priest": "none",
  "randomTinker": false,
  "randomWhiteHat": false,
  "ruleset": "Seven at Dusk: a 7-player game\n\n[b]Good Roles:[/b]\n\n[u]Seer[/u] - Each night chooses a living player to view, and learns whether that player is a werewolf.\n\n[u]4 Villagers[/u] - Ordinary villagers with no special powers.\n\n[b]Evil Roles:[/b]\n\n[u]2 Werewolves[/u] - The werewolves know each other and share a chat room. Each night they choose one living player to kill.\n\n[b]Victory Conditions:[/b]\n\n[u]Good[/u] wins when every werewolf is dead. [u]Evil[/u] wins when the living werewolves are as many as everyone else alive.\n\n[b]Day Kill Rules:[/b]\n\nEach day players vote for one player to be killed. The player with the most votes is killed. If there is a tie, the tied player with the {{tiebreaker}} is killed. A killed player's role and side are revealed.\n\nDusk is at {{dusk}}. Votes cast after dusk are invalid.\n\n[b]Night Orders:[/b]\n\nDawn is at {{dawn}}. Any night actions not set by dawn are forfeit. Set your night orders with the Cassandra Game Order system in the Cassandra Chat System.\n",
  "roles": [
    {
      "role": "werewolf",
      "side": "Evil",
      "targets": "alive",
      "action": "Kill",
      "group": "Wolves",
      "n0Knows": [
        "werewolf"
      ],
      "n0View": {
        "kind": "none"
      },
      "view": null,
      "revealAs": {
        "kind": "both"
      },
      "attribute": null,
      "attributeHidden": false,
      "parity": true,
      "promoteOnDeathOf": [],
      "keepParityOnPromotion": false,
      "set": 1
    },
    {
      "role": "werewolf",
      "side": "Evil",
      "targets": "alive",
      "action": "Kill",
      "group": "Wolves",
      "n0Knows": [
        "werewolf"
      ],
      "n0View": {
        "kind": "none"
      },
      "view": null,
      "revealAs": {
        "kind": "both"
      },
      "attribute": null,
      "attributeHidden": false,
      "parity": true,
      "promoteOnDeathOf": [],
      "keepParityOnPromotion": false,
      "set": 1
    },
    {
      "role": "seer",
      "side": "Good",
      "targets": "alive",
      "action": "View",
      "group": null,
      "n0Knows": [],
      "n0View": {
        "kind": "none"
      },
      "view": {
        "hits": [
          "werewolf"
        ],
        "show": {
          "kind": "named",
          "role": "werewolf"
        }
      },
      "revealAs": {
        "kind": "both"
      },
      "attribute": null,
      "attributeHidden": false,
      "parity": false,
      "promoteOnDeathOf": [],
      "keepParityOnPromotion": false,
      "set": 1
    },
    {
      "role": "villager",
      "side": "Good",
      "targets": "none",
      "action": null,
      "group": null,
      "n0Knows": [],
      "n0View": {
        "kind": "none"
      },
      "view": null,
      "revealAs": {
        "kind": "both"
      },
      "attribute": null,
      "attributeHidden": false,
      "parity": false,
      "promoteOnDeathOf": [],
      "keepParityOnPromotion": false,
      "set": 1
    },
    {
      "role": "villager",
      "side": "Good",
      "targets": "none",
      "action": null,
      "group": null,
      "n0Knows": [],
      "n0View": {
        "kind": "none"
      },
      "view": null,
      "revealAs": {
        "kind": "both"
      },
      "attribute": null,
      "attributeHidden": false,
      "parity": false,
      "promoteOnDeathOf": [],
      "keepParityOnPromotion": false,
      "set": 1
    },
    {
      "role": "villager",
      "side": "Good",
      "targets": "none",
      "action": null,
      "group": null,
      "n0Knows": [],
      "n0View": {
        "kind": "none"
      },
      "view": null,
      "revealAs": {
        "kind": "both"
      },
      "attribute": null,
      "attributeHidden": false,
      "parity": false,
      "promoteOnDeathOf": [],
      "keepParityOnPromotion": false,
      "set": 1
    },
    {
      "role": "villager",
      "side": "Good",
      "targets": "none",
      "action": null,
      "group": null,
      "n0Knows": [],
      "n0View": {
        "kind": "none"
      },
      "view": null,
      "revealAs": {
        "kind": "both"
      },
      "attribute": null,
      "attributeHidden": false,
      "parity": false,
      "promoteOnDeathOf": [],
      "keepParityOnPromotion": false,
      "set": 1
    }
  ]
}
```
