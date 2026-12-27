# Old automod rule sets: what the conversion changes

67 of 91 rule sets change, 369 lines in all. Each line shows the old text (-) and the new (+). Made by `npm run automod:rulesets -- --dir <folder> --review <file>`.

## 01_ruleset.txt (template 1)

```diff
@@ line 30 @@
- Each day players vote for one player to be killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 32 @@
- Dusk time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 43 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 02_ruleset.txt (template 2)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 36 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 41 @@
- Wolf, Seer, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolf, Seer, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 03_ruleset.txt (template 3)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 36 @@
- The player's role will be revealed upon lynch.
+ The player's role will be revealed upon day kill.
@@ line 41 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 04_ruleset.txt (template 4)

```diff
@@ line 7 @@
- [u]Priest[/u] - Each night receives a vision of the lynched player. The vision tells the priest that player's alignment (good or evil). The priest recieves this vision at dawn.
+ [u]Priest[/u] - Each night receives a vision of the day killed player. The vision tells the priest that player's alignment (good or evil). The priest recieves this vision at dawn.
@@ line 14 @@
- [u]White Hat[/u] - When he dies (lynch or night kill) his role will be
+ [u]White Hat[/u] - When he dies (day kill or night kill) his role will be
@@ line 36 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 38 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the  <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the  {{tiebreaker}} is killed.
@@ line 40 @@
- Lynch time is  <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at  {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 46 @@
- Neither the player's role or team is revealed upon lynch, except for the White
+ Neither the player's role or team is revealed upon day kill, except for the White
@@ line 52 @@
- Wolves, Seer, Sorcerer and Bodyguard must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer and Bodyguard must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 05_ruleset.txt (template 5)

```diff
@@ line 27 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 29 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 31 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 37 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 42 @@
- Wolf and Seer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolf and Seer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 09_ruleset.txt (template 9)

```diff
@@ line 1 @@
- <b><u>Evil</u></b><br>
+ [b][u]Evil[/u][/b]
@@ line 2 @@
- <b>Brutal Wolf</b> - may kill any other player on death<br>
+ [b]Brutal Wolf[/b] - may kill any other player on death
@@ line 3 @@
- <b>Standard Wolf</b><br>
+ [b]Standard Wolf[/b]
@@ line 4 @@
- <b>Sorcerer</b> - views for seer<br>
+ [b]Sorcerer[/b] - views for seer
@@ line 5 @@
- <b>Cultist</b> - learns the identity of the wolves Night Zero<br><br>
+ [b]Cultist[/b] - learns the identity of the wolves Night Zero
+ 
@@ line 7 @@
- <u>Good</u><br>
+ [u]Good[/u]
@@ line 8 @@
- <b>Seer</b> - views for evil (gets a hit on any evil, but does not learn the specific role)<br>
+ [b]Seer[/b] - views for evil (gets a hit on any evil, but does not learn the specific role)
@@ line 9 @@
- <b>Bodyguard</b> - (martyr type) may choose a player each night, if that player is killed, the they will die instead<br>
+ [b]Bodyguard[/b] - (martyr type) may choose a player each night, if that player is killed, the they will die instead
@@ line 10 @@
- <b>Vigilante</b> - may kill any other player on death<br>
+ [b]Vigilante[/b] - may kill any other player on death
@@ line 11 @@
- <b>6 Villagers</b><br><br>
+ [b]6 Villagers[/b]
+ 
@@ line 13 @@
- <b><u>Rules</u></b><br>
+ [b][u]Rules[/u][/b]
@@ line 14 @@
- - standard rules<br>
+ - standard rules
@@ line 15 @@
- - lynch deadline - <lynch><br>
+ - dusk deadline - {{dusk}}
@@ line 16 @@
- - night action deadline - <night><br>
+ - night action deadline - {{dawn}}
@@ line 17 @@
- - tiebreak - <tiebreaker><br>
+ - tiebreak - {{tiebreaker}}
@@ line 18 @@
- - alignment reveal only on death.<br>
+ - alignment reveal only on death.
@@ line 19 @@
- - seer and sorcerer receive random negative night zero views<br>
+ - seer and sorcerer receive random negative night zero views
```

## 12_ruleset.txt (template 12)

```diff
@@ line 30 @@
- [u]White Hat[/u] - Will be revealed upon death or lynch as a VILLAGER. This villager does not know his or her status as the White Hat.
+ [u]White Hat[/u] - Will be revealed upon death or day kill as a VILLAGER. This villager does not know his or her status as the White Hat.
@@ line 39 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 41 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the longest held last vote is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the longest held last vote is killed.
@@ line 43 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 45 @@
- All votes must conform to the Cassandra Vote Tally System rules. (Will be posted once the game starts). If all living players vote night fall it will speed up the dusk. If two player recieve the same amount of votes, the tie will be broken by <tiebreaker>
+ All votes must conform to the Cassandra Vote Tally System rules. (Will be posted once the game starts). If all living players vote night fall it will speed up the dusk. If two player recieve the same amount of votes, the tie will be broken by {{tiebreaker}}
@@ line 47 @@
- The player's role will not be revealed upon lynch or kill.
+ The player's role will not be revealed upon day kill or kill.
@@ line 52 @@
- Wolves, Seer, bodygaurd, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, bodygaurd, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 19_ruleset.txt (template 19)

```diff
@@ line 7 @@
- [u]Priest[/u] - Passive Priest.  If the priest is alive lynch and night kills roles will be revealed.  If priest is dead, nothing will be revealed.
+ [u]Priest[/u] - Passive Priest.  If the priest is alive day kill and night kills roles will be revealed.  If priest is dead, nothing will be revealed.
@@ line 28 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 30 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 32 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 43 @@
- Wolves, Seer, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 21_ruleset.txt (template 21)

```diff
@@ line 23 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 25 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 27 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 33 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 37 @@
- Wolf and Seer must both submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolf and Seer must both submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 22_ruleset.txt (template 22)

```diff
@@ line 19 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 21 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 23 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 29 @@
- The player's role will be revealed upon lynch.
+ The player's role will be revealed upon day kill.
@@ line 34 @@
- Wolves and Seer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves and Seer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 23_ruleset.txt (template 23)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 36 @@
- The player's role will be revealed upon lynch.
+ The player's role will be revealed upon day kill.
@@ line 41 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 24_ruleset.txt (template 24)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 41 @@
- Wolves and Seer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves and Seer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 26_ruleset.txt (template 26)

```diff
@@ line 5 @@
- [u]Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf. He is brutal when lynched or killed.
+ [u]Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf. He is brutal when day killed or killed.
@@ line 13 @@
- [u]2 Werewolves[/u] - The werewolves know each other's identity, and may private message/chat without restriction. Each night the wolves choose one target player to kill. There is no kill on Night 0. [i]One of the wolves is brutal and may kill another player if lynched. [/i]
+ [u]2 Werewolves[/u] - The werewolves know each other's identity, and may private message/chat without restriction. Each night the wolves choose one target player to kill. There is no kill on Night 0. [i]One of the wolves is brutal and may kill another player if day killed. [/i]
@@ line 24 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 26 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the longest held last vote is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the longest held last vote is killed.
@@ line 28 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 32 @@
- speed up the dusk. If there is a tie in the lynch votes, it will be broken by <tiebreaker>
+ speed up the dusk. If there is a tie in the day kill votes, it will be broken by {{tiebreaker}}
@@ line 39 @@
- Wolves, Seer, Bodygaurd, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Bodygaurd, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 32_ruleset.txt (template 32)

```diff
@@ line 24 @@
- [b]Turbo Lynch Rules:[/b]
+ [b]Turbo Day Kill Rules:[/b]
@@ line 26 @@
- Each day players vote once for a player to be lynched. The vote must then be automatically nightfalled (to accommodate turbo play). So, when you vote you must do the following:
+ Each day players vote once for a player to be day killed. The vote must then be automatically nightfalled (to accommodate turbo play). So, when you vote you must do the following:
@@ line 29 @@
- The player receiving the most votes is killed, and if a player has clear majority they are lynched and it is automatically night.
+ The player receiving the most votes is killed, and if a player has clear majority they are day killed and it is automatically night.
@@ line 31 @@
- Lynch time is <lynch> BGG time, if a clear majority has not been reached prior to then. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}, if a clear majority has not been reached prior to then. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 33 @@
- All votes must conform to the Cassandra Vote Tally System rules. (Will be posted once the game starts). If two players receive the same amount of votes, the tie will be broken by <tiebreaker>
+ All votes must conform to the Cassandra Vote Tally System rules. (Will be posted once the game starts). If two players receive the same amount of votes, the tie will be broken by {{tiebreaker}}
@@ line 35 @@
- While the priest is alive: the player's role will be revealed upon lynch or kill if they are good, the player's alignment (Evil) will be revealed upon lynch of kill if they are evil.
+ While the priest is alive: the player's role will be revealed upon day kill or kill if they are good, the player's alignment (Evil) will be revealed upon day kill of kill if they are evil.
@@ line 44 @@
- Wolves, Seer, and Sorcerer must all submit their night orders by <night> BGG time. In turbo, the submitted action then needs to be locked (need above). They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, and Sorcerer must all submit their night orders by {{dawn}}. In turbo, the submitted action then needs to be locked (need above). They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 35_ruleset.txt (template 35)

```diff
@@ line 7 @@
- [u]1 Random Role Seer:[/u] The wolf of this game. May kill 1 player each night. On N0 he will be told the identity of his traitors and a random person who is not a seer. Also, each night following that he will be told the name of someone who voted for him and will be told if they are a seer or not. Tinkers will show up as seer to this view. He is tough and will survive the first lynch or kill.
+ [u]1 Random Role Seer:[/u] The wolf of this game. May kill 1 player each night. On N0 he will be told the identity of his traitors and a random person who is not a seer. Also, each night following that he will be told the name of someone who voted for him and will be told if they are a seer or not. Tinkers will show up as seer to this view. He is tough and will survive the first day kill or kill.
@@ line 25 @@
- [u]5 Villagers:[/u] Everyone else is a villager. There will be one or two tinkers. (show as evil to seer and sorcerer, but don't know it.) One villager, possibly a tinker, will be a white hat. (revealed as villager on death, but doesn't know it) Another villager, possibly a tinker or a white hat (or both!) will be tough and will survive the first lynch or kill. (but again, won't know it until it happens). 
+ [u]5 Villagers:[/u] Everyone else is a villager. There will be one or two tinkers. (show as evil to seer and sorcerer, but don't know it.) One villager, possibly a tinker, will be a white hat. (revealed as villager on death, but doesn't know it) Another villager, possibly a tinker or a white hat (or both!) will be tough and will survive the first day kill or kill. (but again, won't know it until it happens). 
```

## 36_ruleset.txt (template 36)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 36 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 41 @@
- Wolf, Seer, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolf, Seer, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 38_ruleset.txt (template 38)

```diff
@@ line 1 @@
- There's a strange village somewhere with a vigilante group with 2 or 3 people, a religious cult and a lonely wolf. What are you supposed to do? Lynch, hide or kill. 2 of them Lynch and kill before the cult gets your and you feel a bit wolfish.
+ There's a strange village somewhere with a vigilante group with 2 or 3 people, a religious cult and a lonely wolf. What are you supposed to do? Day kill, hide or kill. 2 of them Day kill and kill before the cult gets your and you feel a bit wolfish.
```

## 39_ruleset.txt (template 39)

```diff
@@ line 54 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 56 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 61 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 65 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 42_ruleset.txt (template 42)

```diff
@@ line 24 @@
- g{[u][b]1 Tough Villager[/b][/u]}g - This Villager will survive one lynch or nightkill but will not know he is tough.
+ g{[u][b]1 Tough Villager[/b][/u]}g - This Villager will survive one day kill or nightkill but will not know he is tough.
@@ line 47 @@
- [b]All 4 sorcerer roles are tough (will survive one lynch or nightkill)[/b]
+ [b]All 4 sorcerer roles are tough (will survive one day kill or nightkill)[/b]
@@ line 54 @@
- All lynched and nightkilled players will have their [u]alignment[/u] revealed upon death.       
+ All day killed and nightkilled players will have their [u]alignment[/u] revealed upon death.       
@@ line 64 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 66 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 71 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 75 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 43_ruleset.txt (template 43)

```diff
@@ line 5 @@
- All went well for a while and the villagers were able to lynch all the wolves before they became a huge threat. But because of that, the local gravedigger saw his livelihood in great danger with people no longer dying in the night and he decided to betray the village. He became a spy for the werewolves and now works with them to find out out who the secret seers are.
+ All went well for a while and the villagers were able to day kill all the wolves before they became a huge threat. But because of that, the local gravedigger saw his livelihood in great danger with people no longer dying in the night and he decided to betray the village. He became a spy for the werewolves and now works with them to find out out who the secret seers are.
@@ line 49 @@
- All lynched and nightkilled players will have their [u]alignment[/u] revealed upon death.       
+ All day killed and nightkilled players will have their [u]alignment[/u] revealed upon death.       
@@ line 59 @@
- [COLOR=#7722bb][b][u]Lynch Rules:[/u][/b][/COLOR]
+ [COLOR=#7722bb][b][u]Day Kill Rules:[/u][/b][/COLOR]
@@ line 61 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 77 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 81 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 44_ruleset.txt (template 44)

```diff
@@ line 15 @@
- The Werewolf may target one player to kill each night. The Werewolf counts for parity. The Werewolf receives a random view of one of the 3 Priests on N0, he will not learn the alignment of the Priest. The Werewolf is tough and will survive one lynch or nightkill attempt.
+ The Werewolf may target one player to kill each night. The Werewolf counts for parity. The Werewolf receives a random view of one of the 3 Priests on N0, he will not learn the alignment of the Priest. The Werewolf is tough and will survive one day kill or nightkill attempt.
@@ line 46 @@
- The Vigilante is brutal and may kill one other player upon lynch or nightkill.
+ The Vigilante is brutal and may kill one other player upon day kill or nightkill.
@@ line 56 @@
- :chalice: This game uses <tiebreaker> as a tiebreaker.
+ :chalice: This game uses {{tiebreaker}} as a tiebreaker.
@@ line 57 @@
- :chalice: Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ :chalice: Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 58 @@
- :chalice: Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ :chalice: Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
@@ line 62 @@
- :chalice: If the majority of living players vote nightfall in such a way that the other players cannot change the lynch victim after that, it will speed up Dusk. 
+ :chalice: If the majority of living players vote nightfall in such a way that the other players cannot change the day kill victim after that, it will speed up Dusk. 
```

## 49_ruleset.txt (template 49)

```diff
@@ line 5 @@
- [u]Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf. He is brutal when lynched or killed.
+ [u]Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf. He is brutal when day killed or killed.
@@ line 13 @@
- [u]2 Werewolves[/u] - The werewolves know each other's identity, and may private message/chat without restriction. Each night the wolves choose one target player to kill. There is no kill on Night 0. [i]One of the wolves is brutal and may kill another player if lynched. [/i]
+ [u]2 Werewolves[/u] - The werewolves know each other's identity, and may private message/chat without restriction. Each night the wolves choose one target player to kill. There is no kill on Night 0. [i]One of the wolves is brutal and may kill another player if day killed. [/i]
@@ line 24 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 26 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the longest held last vote is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the longest held last vote is killed.
@@ line 28 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 32 @@
- speed up the dusk. If there is a tie in the lynch votes, it will be broken by <tiebreaker>
+ speed up the dusk. If there is a tie in the day kill votes, it will be broken by {{tiebreaker}}
@@ line 39 @@
- Wolves, Seer, Bodygaurd, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Bodygaurd, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 50_ruleset.txt (template 50)

```diff
@@ line 68 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 70 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 75 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 79 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 52_ruleset.txt (template 52)

```diff
@@ line 1 @@
- <lynch>
+ {{dusk}}
@@ line 2 @@
- <night>
+ {{dawn}}
@@ line 3 @@
- <tiebreaker>
+ {{tiebreaker}}
```

## 53_ruleset.txt (template 53)

```diff
@@ line 1 @@
- Lynch Time=<lynch>
+ Dusk={{dusk}}
@@ line 2 @@
- Night Order Deadline=<night>
+ Night Order Deadline={{dawn}}
@@ line 3 @@
- Tiebreaker=<tiebreaker>
+ Tiebreaker={{tiebreaker}}
```

## 54_ruleset.txt (template 54)

```diff
@@ line 9 @@
- I'm pretty sure that cassy will attach something to this that will tell you lynch times and whatnot, but just in case:
+ I'm pretty sure that cassy will attach something to this that will tell you day kill times and whatnot, but just in case:
@@ line 11 @@
- Lynchtime: <lynch>
+ Dusk: {{dusk}}
@@ line 12 @@
- Night Orders deadline: <night>
+ Night Orders deadline: {{dawn}}
@@ line 13 @@
- Tiebreaker: <tiebreaker>
+ Tiebreaker: {{tiebreaker}}
```

## 55_ruleset.txt (template 55)

```diff
@@ line 1 @@
- Lynch Time=<lynch>
+ Dusk={{dusk}}
@@ line 2 @@
- Night Order Deadline=<night>
+ Night Order Deadline={{dawn}}
@@ line 3 @@
- Tiebreaker=<tiebreaker>
+ Tiebreaker={{tiebreaker}}
```

## 87_ruleset.txt (template 87)

```diff
@@ line 31 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 33 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 35 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 45 @@
- Wolf, sorcerer, bodyguard, priest, and Seer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolf, sorcerer, bodyguard, priest, and Seer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 91_ruleset.txt (template 91)

```diff
@@ line 22 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 24 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 26 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 32 @@
- The player's role will NOT be revealed upon lynch.
+ The player's role will NOT be revealed upon day kill.
@@ line 37 @@
- Wolves and Seer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves and Seer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 98_ruleset.txt (template 98)

```diff
@@ line 32 @@
- [b]Lynch rules[/b]
+ [b]Day kill rules[/b]
@@ line 34 @@
- Each day the person who ends the day with the most votes in lynched. A lynched person is dead. How to vote is explained in a post cassy will make when the game starts. Lynch time is <lynch>. Tiebreaker is <tiebreaker>. 
+ Each day the person who ends the day with the most votes in day killed. A day killed person is dead. How to vote is explained in a post cassy will make when the game starts. Dusk is at {{dusk}}. Tiebreaker is {{tiebreaker}}. 
@@ line 40 @@
- Night orders are due by <night>. The seer and sorcerer get a view every night, and the wolves get to kill someone each night. A killed person is dead. [-]Don't post night view info before dawn. (that means YOU, seer and sorcerers.[/-] Actually, that rule is usually in place because people don't want dead seers sharing thier last view. I don't think that will matter here, personally...  
+ Night orders are due by {{dawn}}. The seer and sorcerer get a view every night, and the wolves get to kill someone each night. A killed person is dead. [-]Don't post night view info before dawn. (that means YOU, seer and sorcerers.[/-] Actually, that rule is usually in place because people don't want dead seers sharing thier last view. I don't think that will matter here, personally...  
@@ line 44 @@
- People who are lynched or nightkilled are dead.
+ People who are day killed or nightkilled are dead.
```

## 99_ruleset.txt (template 99)

```diff
@@ line 50 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 52 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 57 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 61 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 100_ruleset.txt (template 100)

```diff
@@ line 51 @@
- r{[u][b]1 Traitor[/b][/u]}r - The Traitor may kill one player each night if the Werewolf and Wolf Cub are dead. He is tough and will survive one lynch or nightkill attempt. He also has a chat with the Werewolf and the Aux Seer.
+ r{[u][b]1 Traitor[/b][/u]}r - The Traitor may kill one player each night if the Werewolf and Wolf Cub are dead. He is tough and will survive one day kill or nightkill attempt. He also has a chat with the Werewolf and the Aux Seer.
@@ line 82 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 84 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 89 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 93 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 101_ruleset.txt (template 101)

```diff
@@ line 24 @@
- [u]1 Brutal Werewolf[/u] - Will kill 1 player if lynched.
+ [u]1 Brutal Werewolf[/u] - Will kill 1 player if day killed.
@@ line 38 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 40 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 42 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 48 @@
- The player's role will be revealed upon lynch.
+ The player's role will be revealed upon day kill.
@@ line 53 @@
- Wolves and Seer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves and Seer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 102_ruleset.txt (template 102)

```diff
@@ line 8 @@
- [u]3 werewolves:[/u] The werewolves have a chat room and kill one player each night. They will know if a wolf cub exists in the game or not and who it is. One of the wolves is brutal and may kill another player in death. Another is tough and can survive 1 lynch or kill.
+ [u]3 werewolves:[/u] The werewolves have a chat room and kill one player each night. They will know if a wolf cub exists in the game or not and who it is. One of the wolves is brutal and may kill another player in death. Another is tough and can survive 1 day kill or kill.
@@ line 10 @@
- [u]1 Passive Priest:[/u] As long as this priest of alive, roles are revealed on death. He is tough and can survive 1 lynch or kill.
+ [u]1 Passive Priest:[/u] As long as this priest of alive, roles are revealed on death. He is tough and can survive 1 day kill or kill.
@@ line 12 @@
- [u]1 Vigilante:[/u] When lynched or killed, can take another player with him. 
+ [u]1 Vigilante:[/u] When day killed or killed, can take another player with him. 
@@ line 44 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 46 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 48 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 54 @@
- The player's role will be revealed upon lynch if the priest is alive.
+ The player's role will be revealed upon day kill if the priest is alive.
@@ line 59 @@
- All roles with night actions must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ All roles with night actions must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 104_ruleset.txt (template 104)

```diff
@@ line 26 @@
- g{[u][b]1 Vigilante[/b][/u]}g - The vigilante can kill another player when lynched or killed. He must submit the order prior to dying.
+ g{[u][b]1 Vigilante[/b][/u]}g - The vigilante can kill another player when day killed or killed. He must submit the order prior to dying.
@@ line 37 @@
- r{[b][u]1 Wolf Cub[/b][/u]}r - The Cub knows the identity of both wolves and will be promoted to full wolf on the death of one of the wolves. The wolf cub is tough (will survive a single lynch or kill). 
+ r{[b][u]1 Wolf Cub[/b][/u]}r - The Cub knows the identity of both wolves and will be promoted to full wolf on the death of one of the wolves. The wolf cub is tough (will survive a single day kill or kill). 
@@ line 56 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 58 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 63 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 67 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 110_ruleset.txt (template 110)

```diff
@@ line 71 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 73 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 78 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 82 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 111_ruleset.txt (template 111)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 36 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 41 @@
- Wolf, Seer, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolf, Seer, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 113_ruleset.txt (template 113)

```diff
@@ line 46 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 48 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 53 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 57 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 118_ruleset.txt (template 118)

```diff
@@ line 31 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 33 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 35 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 41 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 46 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 131_ruleset.txt (template 131)

```diff
@@ line 12 @@
- [u]Priest[/u] This is a passive priest.  As long as the priest is alive, there will be full role reveal on death.  If the priest dies, players will no longer learn the roles of their lynches and nightkills
+ [u]Priest[/u] This is a passive priest.  As long as the priest is alive, there will be full role reveal on death.  If the priest dies, players will no longer learn the roles of their day kills and nightkills
@@ line 25 @@
- [u]Wolf Cub[/u] - The wolf cub does not know the identity of the wolves.  When a wolf is lynched the wolf cub will be promoted to full wolf status.  The cub will gain access to wolfchat and the ability to NK with the remaining wolf.  If viewed by the seer before this transformation the cub will appear as "not wolf."
+ [u]Wolf Cub[/u] - The wolf cub does not know the identity of the wolves.  When a wolf is day killed the wolf cub will be promoted to full wolf status.  The cub will gain access to wolfchat and the ability to NK with the remaining wolf.  If viewed by the seer before this transformation the cub will appear as "not wolf."
@@ line 35 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 37 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 39 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 48 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 132_ruleset.txt (template 132)

```diff
@@ line 12 @@
- [u]Priest[/u] This is a passive priest.  As long as the priest is alive, there will be full role reveal on death.  If the priest dies, players will no longer learn the roles of their lynches and nightkills
+ [u]Priest[/u] This is a passive priest.  As long as the priest is alive, there will be full role reveal on death.  If the priest dies, players will no longer learn the roles of their day kills and nightkills
@@ line 25 @@
- [u]Wolf Cub[/u] - The wolf cub does not know the identity of the wolves.  When a wolf is lynched the wolf cub will be promoted to full wolf status.  The cub will gain access to wolfchat and the ability to NK with the remaining wolf.  If viewed by the seer before this transformation the cub will appear as 'not wolf.'
+ [u]Wolf Cub[/u] - The wolf cub does not know the identity of the wolves.  When a wolf is day killed the wolf cub will be promoted to full wolf status.  The cub will gain access to wolfchat and the ability to NK with the remaining wolf.  If viewed by the seer before this transformation the cub will appear as 'not wolf.'
@@ line 35 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 37 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 39 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 48 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 134_ruleset.txt (template 134)

```diff
@@ line 42 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 44 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 49 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 53 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 140_ruleset.txt (template 140)

```diff
@@ line 45 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 47 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 49 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 55 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 60 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 144_ruleset.txt (template 144)

```diff
@@ line 43 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 45 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 47 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 53 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 58 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 145_ruleset.txt (template 145)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 36 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 41 @@
- Wolf, Seer, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolf, Seer, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 153_ruleset.txt (template 153)

```diff
@@ line 8 @@
- [u]Bodyguard[/u] - The Bodyguard protects 1 player each night. If they are targeted for a kill, the bodyguard will die in their place. When lynched or killed, the bodyguard can take someone else out with him.
+ [u]Bodyguard[/u] - The Bodyguard protects 1 player each night. If they are targeted for a kill, the bodyguard will die in their place. When day killed or killed, the bodyguard can take someone else out with him.
@@ line 19 @@
- [u]Werewolf[/u] - The werewolf knows the identity of the evil priest, and the two may private message/chat without restriction. Each night the wolf and evil priest choose one target player to kill. There is no kill on Night 0. When lynched, the wolf can take another player out with him.
+ [u]Werewolf[/u] - The werewolf knows the identity of the evil priest, and the two may private message/chat without restriction. Each night the wolf and evil priest choose one target player to kill. There is no kill on Night 0. When day killed, the wolf can take another player out with him.
@@ line 23 @@
- [u]Sorcerer[/u] - Each night receives a vision of a target player as 'seer' or 'not seer.' The sorcerer receives a vision on Night 0 of one randomly chosen player that is 'not seer.' Thereafter, the sorcerer chooses which player to view.  The sorcerer knows the identity of the wolf cub. The sorcerer can kill another player when lynched or killed.
+ [u]Sorcerer[/u] - Each night receives a vision of a target player as 'seer' or 'not seer.' The sorcerer receives a vision on Night 0 of one randomly chosen player that is 'not seer.' Thereafter, the sorcerer chooses which player to view.  The sorcerer knows the identity of the wolf cub. The sorcerer can kill another player when day killed or killed.
@@ line 25 @@
- [u]Wolf Cub[/u] - The wolf cub knows the identity of the Sorcerer and the Werewolf.  When the Werewolf is lynched the wolf cub will be promoted to full wolf status.  The cub will gain access to wolfchat and the ability to NK with the evil priest (if still alive). The wolf cub counts for parity before promotion.
+ [u]Wolf Cub[/u] - The wolf cub knows the identity of the Sorcerer and the Werewolf.  When the Werewolf is day killed the wolf cub will be promoted to full wolf status.  The cub will gain access to wolfchat and the ability to NK with the evil priest (if still alive). The wolf cub counts for parity before promotion.
@@ line 37 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed and their side (good or evil) is revealed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed and their side (good or evil) is revealed.
@@ line 39 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 48 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 158_ruleset.txt (template 158)

```diff
@@ line 1 @@
- <b><u>Evil</u></b><br>
+ [b][u]Evil[/u][/b]
@@ line 2 @@
- <b>Brutal Wolf</b> - may kill any other player on death<br>
+ [b]Brutal Wolf[/b] - may kill any other player on death
@@ line 3 @@
- <b>Standard Wolf</b><br>
+ [b]Standard Wolf[/b]
@@ line 4 @@
- <b>Sorcerer</b> - views for seer<br>
+ [b]Sorcerer[/b] - views for seer
@@ line 5 @@
- <b>Cultist</b> - learns the identity of the wolves Night Zero<br><br>
+ [b]Cultist[/b] - learns the identity of the wolves Night Zero
+ 
@@ line 7 @@
- <u>Good</u><br>
+ [u]Good[/u]
@@ line 8 @@
- <b>Seer</b> - views for evil (gets a hit on any evil, but does not learn the specific role)<br>
+ [b]Seer[/b] - views for evil (gets a hit on any evil, but does not learn the specific role)
@@ line 9 @@
- <b>Bodyguard</b> - (martyr type) may choose a player each night, if that player is killed, the they will die instead<br>
+ [b]Bodyguard[/b] - (martyr type) may choose a player each night, if that player is killed, the they will die instead
@@ line 10 @@
- <b>Vigilante</b> - may kill any other player on death<br>
+ [b]Vigilante[/b] - may kill any other player on death
@@ line 11 @@
- <b>6 Villagers</b><br><br>
+ [b]6 Villagers[/b]
+ 
@@ line 13 @@
- <b><u>Rules</u></b><br>
+ [b][u]Rules[/u][/b]
@@ line 14 @@
- - standard rules<br>
+ - standard rules
@@ line 15 @@
- - lynch deadline - <lynch><br>
+ - dusk deadline - {{dusk}}
@@ line 16 @@
- - night action deadline - <night><br>
+ - night action deadline - {{dawn}}
@@ line 17 @@
- - tiebreak - <tiebreaker><br>
+ - tiebreak - {{tiebreaker}}
@@ line 18 @@
- - alignment reveal only on death.<br>
+ - alignment reveal only on death.
@@ line 19 @@
- - seer and sorcerer receive random negative night zero views<br>
+ - seer and sorcerer receive random negative night zero views
```

## 160_ruleset.txt (template 160)

```diff
@@ line 5 @@
- [b][u]Hunter[/u][/b] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf. The hunter can also make a kill when he dies by nightkill or lynch.
+ [b][u]Hunter[/u][/b] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf. The hunter can also make a kill when he dies by nightkill or day kill.
@@ line 16 @@
- [b][u]Brutal Werewolf[/u][/b] - This werewolf is just like a normal werewolf, except that he/she can choose to kill another person when he is lynched.
+ [b][u]Brutal Werewolf[/u][/b] - This werewolf is just like a normal werewolf, except that he/she can choose to kill another person when he is day killed.
@@ line 27 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 29 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 31 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 42 @@
- Wolves, Seer, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
@@ line 44 @@
- The wolves' night kill choice is revealed with the DAWN post. The players' team are revealed on both lynch and nightkill. 
+ The wolves' night kill choice is revealed with the DAWN post. The players' team are revealed on both day kill and nightkill. 
```

## 168_ruleset.txt (template 168)

```diff
@@ line 13 @@
- 1 Reveals as Happy:  When lynched or killed will be revealed as the wrong alignment.  
+ 1 Reveals as Happy:  When day killed or killed will be revealed as the wrong alignment.  
```

## 172_ruleset.txt (template 172)

```diff
@@ line 25 @@
- Lynch: <lynch>
+ Dusk: {{dusk}}
@@ line 26 @@
- Night Actions: <night>
+ Night Actions: {{dawn}}
@@ line 27 @@
- Tie Breaker: <tiebreaker>
+ Tie Breaker: {{tiebreaker}}
```

## 174_ruleset.txt (template 174)

```diff
@@ line 8 @@
- [u]Bodyguard[/u] - The Bodyguard protects 1 player each night. If they are targeted for a kill, the bodyguard will die in their place. When lynched or killed, the bodyguard can take someone else out with him.
+ [u]Bodyguard[/u] - The Bodyguard protects 1 player each night. If they are targeted for a kill, the bodyguard will die in their place. When day killed or killed, the bodyguard can take someone else out with him.
@@ line 19 @@
- [u]The man (Werewolf)[/u] - The man knows the identity of the boy, and the two have a chat room. Each night the man chooses one target player to kill. There is no kill on Night 0. When lynched, the man can take another player out with him.
+ [u]The man (Werewolf)[/u] - The man knows the identity of the boy, and the two have a chat room. Each night the man chooses one target player to kill. There is no kill on Night 0. When day killed, the man can take another player out with him.
@@ line 23 @@
- [u]Ely (Sorcerer)[/u] - Each night receives a vision of a target player as 'seer' or 'not seer' (views the Roaster). Ely receives a vision on Night 0 of one randomly chosen player that is 'not seer.' Thereafter, Ely chooses which player to view.  Ely knows the identity of the man with the yellow parka. The sorcerer can kill another player when lynched or killed. Ely does not count for parity.
+ [u]Ely (Sorcerer)[/u] - Each night receives a vision of a target player as 'seer' or 'not seer' (views the Roaster). Ely receives a vision on Night 0 of one randomly chosen player that is 'not seer.' Thereafter, Ely chooses which player to view.  Ely knows the identity of the man with the yellow parka. The sorcerer can kill another player when day killed or killed. Ely does not count for parity.
@@ line 25 @@
- [u]The man with the yellow parka (Wolf Cub)[/u] - The man with the yellow parka knows the identity of the man and the boy.  When the man is lynched, the man with the yellow parka will be promoted to full wolf status.  He will gain access to wolfchat with the boy (if still alive) and the ability to NK. The man with the yellow parka counts for parity before promotion.
+ [u]The man with the yellow parka (Wolf Cub)[/u] - The man with the yellow parka knows the identity of the man and the boy.  When the man is day killed, the man with the yellow parka will be promoted to full wolf status.  He will gain access to wolfchat with the boy (if still alive) and the ability to NK. The man with the yellow parka counts for parity before promotion.
@@ line 35 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 37 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed and their side (good or evil) is revealed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed and their side (good or evil) is revealed.
@@ line 39 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 48 @@
- Wolves, Seer and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 176_ruleset.txt (template 176)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 36 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 41 @@
- Wolf, Seer, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolf, Seer, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 177_ruleset.txt (template 177)

```diff
@@ line 27 @@
- g{[u][b]1 Hunter[/b][/u]}g - The Hunter will defeat evil parity if left alone with a werewolf or wolf cub. The hunter may view for werewolf/not werewolf each night and will see "werewolf" when viewing a wolf cub or tinker. The hunter may kill a player of his choice when lynched or killed.
+ g{[u][b]1 Hunter[/b][/u]}g - The Hunter will defeat evil parity if left alone with a werewolf or wolf cub. The hunter may view for werewolf/not werewolf each night and will see "werewolf" when viewing a wolf cub or tinker. The hunter may kill a player of his choice when day killed or killed.
@@ line 39 @@
- g{[b]-1 Tough Villager[/b]}g - This Villager will survive one lynch or nightkill but will not know he is tough. He will become self-aware if he loses his tough.
+ g{[b]-1 Tough Villager[/b]}g - This Villager will survive one day kill or nightkill but will not know he is tough. He will become self-aware if he loses his tough.
@@ line 53 @@
- r{[u][b]1 Werewolf[/b][/u]}r - The werewolf can kill 1 player each night and will know at the start of the game who his cubs are (but not which is which) as well as one player who is a villager. The werewolf is brutal and can kill one other person when lynched or killed. The wolf will have a chat room in cassy in which he may leave notes for promoted cubs to read.
+ r{[u][b]1 Werewolf[/b][/u]}r - The werewolf can kill 1 player each night and will know at the start of the game who his cubs are (but not which is which) as well as one player who is a villager. The werewolf is brutal and can kill one other person when day killed or killed. The wolf will have a chat room in cassy in which he may leave notes for promoted cubs to read.
@@ line 55 @@
- r{[u][b]2 Wolfcubs[/b][/u]}r - The wolfcubs know who the wolf is and can chat together. Each has a viewing power. One will be able to view a living or dead player for special/not special each night and will get a result of "special" if viewing the mason or bodyguard. The other will be tough (survive 1 lynch or kill) and can view a living or dead player for special/not speical each night, getting a result of "special" on either the priest or the hunter, but not both. When the wolf dies, a random cub will get the kill ability. When that cub dies, the other will get the kill ability.
+ r{[u][b]2 Wolfcubs[/b][/u]}r - The wolfcubs know who the wolf is and can chat together. Each has a viewing power. One will be able to view a living or dead player for special/not special each night and will get a result of "special" if viewing the mason or bodyguard. The other will be tough (survive 1 day kill or kill) and can view a living or dead player for special/not speical each night, getting a result of "special" on either the priest or the hunter, but not both. When the wolf dies, a random cub will get the kill ability. When that cub dies, the other will get the kill ability.
@@ line 64 @@
- All lynched and nightkilled players will have their [u]alignment[/u] revealed upon death as long as the priest is alive. If the priest dies nothing will be revealed on death.       
+ All day killed and nightkilled players will have their [u]alignment[/u] revealed upon death as long as the priest is alive. If the priest dies nothing will be revealed on death.       
@@ line 74 @@
- [b][u]Lynch Rules:[/u][/b]
+ [b][u]Day Kill Rules:[/u][/b]
@@ line 76 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 81 @@
- Dusk is at <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 85 @@
- Dawn is at <night> BGG time. All night actions must be submitted in the Cassandra Chat System before this time.
+ Dawn is at {{dawn}}. All night actions must be submitted in the Cassandra Chat System before this time.
```

## 179_ruleset.txt (template 179)

```diff
@@ line 8 @@
- <b>Evil:</b>
+ [b]Evil:[/b]
@@ line 12 @@
- <b>Good:</b>
+ [b]Good:[/b]
@@ line 18 @@
- <Lynch>
+ {{dusk}}
@@ line 20 @@
- <night>
+ {{dawn}}
@@ line 22 @@
- <tiebreaker>
+ {{tiebreaker}}
```

## 188_ruleset.txt (template 188)

```diff
@@ line 10 @@
- - Lynch will be at <lynch> BGG time.
+ - Day kill will be at {{dusk}}.
@@ line 12 @@
- - Night orders are due by <night> BGG time.  Failure to submit night orders will result in a forfeiture of your action for that night.  Don't pull a &quot;Royalwulf&quot; and forget to submit.  Enter your orders early, and revise them as often as you like.
+ - Night orders are due by {{dawn}}.  Failure to submit night orders will result in a forfeiture of your action for that night.  Don't pull a &quot;Royalwulf&quot; and forget to submit.  Enter your orders early, and revise them as often as you like.
@@ line 32 @@
- - The deadline minute will count.  Votes posted at <lynch> will affect the tally.  Votes posted one minute later will not.
+ - The deadline minute will count.  Votes posted at {{dusk}} will affect the tally.  Votes posted one minute later will not.
@@ line 36 @@
- - Any ties will be broken by the <tiebreaker>.
+ - Any ties will be broken by the {{tiebreaker}}.
@@ line 49 @@
- [b]White Hat[/b]: when killed or lynched, will be revealed in the public thread as &quot;white hat.&quot;  This player is unaware of her own status as the white hat.
+ [b]White Hat[/b]: when killed or day killed, will be revealed in the public thread as &quot;white hat.&quot;  This player is unaware of her own status as the white hat.
@@ line 63 @@
- The village wins if they lynch both Wolves.
+ The village wins if they day kill both Wolves.
```

## 197_ruleset.txt (template 197)

```diff
@@ line 7 @@
- [u]Brutal Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins. If he gets killed or lynched, he kills another player.
+ [u]Brutal Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins. If he gets killed or day killed, he kills another player.
@@ line 23 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 25 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 27 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 33 @@
- The player's role is revealed upon lynch.
+ The player's role is revealed upon day kill.
@@ line 38 @@
- Werewolves, Seer and Hunter must all submit their night orders by <night> BGG time (The hunter must also submit his order by <lynch> BGG time in case he is going to be lynched). They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Werewolves, Seer and Hunter must all submit their night orders by {{dawn}} (The hunter must also submit his order by {{dusk}} in case he is going to be day killed). They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 198_ruleset.txt (template 198)

```diff
@@ line 26 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 28 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 30 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 36 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 41 @@
- Wolves, Seer, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 205_ruleset.txt (template 205)

```diff
@@ line 28 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 30 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 32 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 38 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 43 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 206_ruleset.txt (template 206)

```diff
@@ line 28 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 30 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 32 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 38 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 43 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 207_ruleset.txt (template 207)

```diff
@@ line 28 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 30 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 32 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 38 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 43 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 221_ruleset.txt (template 221)

```diff
@@ line 5 @@
- Each day the players vote to lynch somebody.  Whoever gets the most votes will be killed.
+ Each day the players vote to day kill somebody.  Whoever gets the most votes will be killed.
@@ line 37 @@
- Deadline for voting is <lynch>.
+ Deadline for voting is {{dusk}}.
@@ line 39 @@
- Deadline for night actions is <night>.
+ Deadline for night actions is {{dawn}}.
@@ line 41 @@
- Tied votes will be broken by <tiebreaker>.
+ Tied votes will be broken by {{tiebreaker}}.
```

## 223_ruleset.txt (template 223)

```diff
@@ line 9 @@
- [u]Witch[/u] - This is the good witch.  They will be viewed by the Aux seer as 'witch or wolf cub'.  They can block any night order except the wolf kill.  They can also block a brutal kill.  If the brutal kill happens at lynch their order must be submitted prior to lynch and their order will be locked so they can not choose to block a different player during the night.  If their orders are on the lynch target at lynch time their orders will be locked until the next dawn.
+ [u]Witch[/u] - This is the good witch.  They will be viewed by the Aux seer as 'witch or wolf cub'.  They can block any night order except the wolf kill.  They can also block a brutal kill.  If the brutal kill happens at day kill their order must be submitted prior to day kill and their order will be locked so they can not choose to block a different player during the night.  If their orders are on the day kill target at dusk their orders will be locked until the next dawn.
@@ line 11 @@
- [u]4 Villagers[/u] - Ordinary villagers with no special powers, or so most of them think.  One of the villagers will have a brutal ability and of course will know it.  One of the villagers will be tough, but won't know it until he survives a lynch or kill attempt (he will be told specifically that he survived a kill attempt).  One of the villagers will be a latent seer. They will not know they are the latent seer until either the seer or the aux seer dies.  Then they will gain that players abilities. They will not learn the information that the dead seer died with, nor will they receive the views submitted by the seer the night of their death.  If however the seer is lynched the latent seer will be able to submit orders during the night phase.  One random villager (possibly the one with the brutal, tough or the latent) will unknowingly be a tinker.
+ [u]4 Villagers[/u] - Ordinary villagers with no special powers, or so most of them think.  One of the villagers will have a brutal ability and of course will know it.  One of the villagers will be tough, but won't know it until he survives a day kill or kill attempt (he will be told specifically that he survived a kill attempt).  One of the villagers will be a latent seer. They will not know they are the latent seer until either the seer or the aux seer dies.  Then they will gain that players abilities. They will not learn the information that the dead seer died with, nor will they receive the views submitted by the seer the night of their death.  If however the seer is day killed the latent seer will be able to submit orders during the night phase.  One random villager (possibly the one with the brutal, tough or the latent) will unknowingly be a tinker.
@@ line 19 @@
- [u]Witch[/u] - This is the evil witch. They will be viewed by the Aux seer as 'witch or wolf cub'. Each night chooses one player to block their night actions.  Can not block the wolf kill. The Witch wins if the wolves win, but does not count as a werewolf for parity purposes.  If their orders are on the lynch target at lynch time their orders will be locked until the next dawn.
+ [u]Witch[/u] - This is the evil witch. They will be viewed by the Aux seer as 'witch or wolf cub'. Each night chooses one player to block their night actions.  Can not block the wolf kill. The Witch wins if the wolves win, but does not count as a werewolf for parity purposes.  If their orders are on the day kill target at dusk their orders will be locked until the next dawn.
@@ line 28 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 30 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 32 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 38 @@
- The player's role but not team is revealed upon lynch.
+ The player's role but not team is revealed upon day kill.
@@ line 43 @@
- Wolves, Seer, Aux Seer, and Witches must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Aux Seer, and Witches must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 230_ruleset.txt (template 230)

```diff
@@ line 29 @@
- Lynch: <lynch>
+ Dusk: {{dusk}}
@@ line 31 @@
- Night Action Deadline: <night>
+ Night Action Deadline: {{dawn}}
@@ line 33 @@
- Tie-breaker: <tiebreaker>
+ Tie-breaker: {{tiebreaker}}
```

## 231_ruleset.txt (template 231)

```diff
@@ line 5 @@
- [u]Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf. He is brutal when lynched or killed.
+ [u]Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf. He is brutal when day killed or killed.
@@ line 13 @@
- [u]2 Werewolves[/u] - The werewolves know each other's identity, and may private message/chat without restriction. Each night the wolves choose one target player to kill. There is no kill on Night 0. [i]One of the wolves is brutal and may kill another player if lynched. [/i]
+ [u]2 Werewolves[/u] - The werewolves know each other's identity, and may private message/chat without restriction. Each night the wolves choose one target player to kill. There is no kill on Night 0. [i]One of the wolves is brutal and may kill another player if day killed. [/i]
@@ line 24 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 26 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the longest held last vote is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the longest held last vote is killed.
@@ line 28 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 32 @@
- speed up the dusk. If there is a tie in the lynch votes, it will be broken by <tiebreaker>
+ speed up the dusk. If there is a tie in the day kill votes, it will be broken by {{tiebreaker}}
@@ line 39 @@
- Wolves, Seer, Bodygaurd, and Sorcerer must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Bodygaurd, and Sorcerer must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 233_ruleset.txt (template 233)

```diff
@@ line 45 @@
- [size=12][b]Lynch Rules:[/b][/size]
+ [size=12][b]Day Kill Rules:[/b][/size]
@@ line 49 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 51 @@
- All votes must conform to the Cassandra Vote Tally System rules. (Will be posted once the game starts). If there is a tie in the lynch votes, it will be broken by <tiebreaker>.
+ All votes must conform to the Cassandra Vote Tally System rules. (Will be posted once the game starts). If there is a tie in the day kill votes, it will be broken by {{tiebreaker}}.
@@ line 58 @@
- Cylons, Cylon Sympathizer, Seer and Martyr must all submit their night orders by  <night>  BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Cylons, Cylon Sympathizer, Seer and Martyr must all submit their night orders by  {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```

## 236_ruleset.txt (template 236)

```diff
@@ line 1 @@
- <i>Ate Player Game - Weird 8 setup</i>
+ [i]Ate Player Game - Weird 8 setup[/i]
@@ line 3 @@
- <u>Victory</u>
+ [u]Victory[/u]
@@ line 5 @@
- <b>Good</b> - Kill all werewolves.
+ [b]Good[/b] - Kill all werewolves.
@@ line 6 @@
- <b>Evil</b> - Werewolf parity with village.
+ [b]Evil[/b] - Werewolf parity with village.
@@ line 9 @@
- <u>Roles</u>
+ [u]Roles[/u]
@@ line 11 @@
- <b>2 Werewolves:</b> Kill each night.  Share chat.
+ [b]2 Werewolves:[/b] Kill each night.  Share chat.
@@ line 12 @@
- <b>2 Sorcs:</b>  View for seer each night.  Sees fellow sorc as seer.
+ [b]2 Sorcs:[/b]  View for seer each night.  Sees fellow sorc as seer.
@@ line 14 @@
- <b>2 Seers:</b> View for wolf each night.  sees other seer as wolf.
+ [b]2 Seers:[/b] View for wolf each night.  sees other seer as wolf.
@@ line 15 @@
- <b>2 Vigilantes:</b> Can kill in the night.
+ [b]2 Vigilantes:[/b] Can kill in the night.
@@ line 21 @@
- <u>Other</u>
+ [u]Other[/u]
@@ line 25 @@
- Other rules (lynch time etc) please see scheduled details.
+ Other rules (dusk etc) please see scheduled details.
```

## 240_ruleset.txt (template 240)

```diff
@@ line 28 @@
- [b]Lynch Rules:[/b]
+ [b]Day Kill Rules:[/b]
@@ line 30 @@
- Each day players vote for one player to be lynched. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.
+ Each day players vote for one player to be day killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the {{tiebreaker}} is killed.
@@ line 32 @@
- Lynch time is <lynch> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
+ Dusk is at {{dusk}}. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.
@@ line 38 @@
- Neither the player's role or team is revealed upon lynch.
+ Neither the player's role or team is revealed upon day kill.
@@ line 43 @@
- Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
+ Wolves, Seer, Sorcerer, and Priest must all submit their night orders by {{dawn}}. They do this by using the Cassandra Game Order system in the Cassandra Chat System.
```
