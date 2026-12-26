# Styles and playing against each other

Owner, 26 December 2026: "for fight I should be able to get Tekken sort of effects but from my point of view, not the way Tekken does it. Tekken has different styles of fights. And we need 2v2 or 1v2 or 1v1 so multiplayer can play well."

Read as: the depth, variety and hit effects of a good fighting game, but free in the round and seen by our camera behind the fighter. No side view. Take ideas and rules of the craft; no names, characters, moves, sounds or pictures from any other game.

## What makes such fights deep, in our terms

- **Styles are bodies, not skins.** Each has its own stance, step, rhythm, reach and favourite answer. One can tell the style from the silhouette standing still.
- **High, middle, low, throw.** High is ducked, low is jumped or blocked low, middle beats ducking, throws beat blocking. Blade path height decides which one a cut is; no invisible labels.
- **Strings with choices.** Two to five moves that may end differently: stop, delay, go low, throw. Every string has a gap a good player can find.
- **Launch, carry, wall.** A few risky moves lift the other one; two to four follow-ups while he falls, each weaker; near a wall he is pinned for one more. Never longer than 3 s without control.
- **Punish.** Every big move that misses or is blocked leaves its owner open for a known time. Numbers in `fight.json`, shown in a training mode.
- **Side steps.** Lock on, step round: straight moves miss, sweeping ones catch.
- **Effects say what happened:** plain hit is a short red-black splash; counter hit is larger, with paper cracks; block is a dull white arc; parry a white ring; launch a rising brush stroke; last blow as in COMBAT-PLAN.md. A stop of 60 to 140 ms, both bodies.

## First four styles

| Style | Who | Feels like | Best at | Weak at |
|---|---|---|---|---|
| **Sword and shield** | Halvar | Heavy, patient | Blocking, one big answer | Slow steps |
| **Long sword, two hands** | Halvar without shield | Wide, flowing | Groups, reach | Close up |
| **Bare hands and wrestling** | Guard captain, later Halvar | Close, rude | Throws, walls | Reach |
| **Tools and tricks** | Kade | Clumsy, clever | Traps, the place, surprise | A straight fight |

Later: spear, twin blades, the monsters as playable guests. Each new style is a file of cuts, strings and a stance (`fight/cuts.ts` shows how), so it costs days, not weeks.

## Modes

| Mode | Fighters | Note |
|---|---|---|
| Training | 1 and a dummy | Shows reach, timing, who may move first |
| 1 v 1 | two players, or player and computer | Best of three, 60 s |
| 1 v 2 | one strong against two | The one has more health and balance; the two share one life pool |
| 2 v 2 | two teams | Own team is not hurt but is pushed; a partner can lift a fallen friend, 3 s |
| Story together | Kade and Halvar | After the above works |

Places: the quay, the upper terrace, the boat deck at sea (it rocks), later the workshop. Each has one thing that can be used.

## How it is built

1. **Fighter slots.** Today there are two heroes and three guards with fixed roles. Make one list of fighters: body, style, team, and who steers it: this player, a second controller, the computer, or somebody far away. All steer with the same `Commands`. The story uses the same list.
2. **Versus on one machine.** Two controllers, or keyboard and controller; one shared camera that keeps both in the frame, or two halves of the screen, whichever keeps 60 frames. Computer opponents for every slot. This proves the fights before any network.
3. **Same inputs, same fight.** The simulation already runs in fixed steps. Add a seed instead of `Math.random` in anything that decides a fight, a checksum of the state each second, and a test that replays 60 s of recorded commands to the same end.
4. **Far away.** Direct connection between browsers (WebRTC data channel). One browser is host and decides hits; the other shows its own moves at once and is corrected softly. Goal: good up to 120 ms, playable to 200. Aim for 1 v 1 first, then four.
   Joining: a short room code. Finding each other needs a small meeting point. First try with a copied invitation link, which costs nothing. A server of any kind, an account or a cost is the owner's decision: ask before.
5. **Fair and safe.** No chat, no names from accounts, no addresses shown. Leaving a fight is always possible. A page that does not get answers returns to the menu.

## Order

| Id | What | Done when | State |
|---|---|---|---|
| V1 | High, middle, low, throw, side step, punish times, training place | A film for each rule; a player who only clicks loses to the computer at middle strength | todo |
| V2 | Second style, two hands | Told apart as black silhouettes; each wins some fights computer against computer (between 40 and 60 of 100) | todo |
| V3 | Launch, carry, wall and the effects table | Film; nobody without control longer than 3 s | todo |
| V4 | Fighter slots and versus on one machine: 1 v 1, 1 v 2, 2 v 2 with computer players | 60 frames with four fighters; story unchanged | todo |
| V5 | Bare hands, tools | as V2 | todo |
| V6 | Repeatable simulation | Replay test | todo |
| V7 | 1 v 1 far away by invitation link | Two browsers on two networks, 10 minutes, no drift | todo |
| V8 | 2 v 2 far away, room code | as V7 | todo |

V1 to V3 after F1 to F5 of COMBAT-PLAN.md, V4 before the long story work of batch C, the rest in between.
