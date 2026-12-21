# The Director: an AI that keeps the story going (later milestone, designed for now)

**Decision (user, 2026-12-22):** switched on once our written story is finished; it opens with our story, then branches. It may be
tested earlier in the sandbox behind a flag.

**Idea (the user's):** the written story has a fixed spine and endings. Around and after it, an AI continues the world for each
player according to how they play, so no two players live the same story.

## Shape
1. **Fixed by us:** the main story, its twists, the possible endings, who the characters are, what is true in the world.
2. **Written by the Director:** side missions, consequences, conversations, rumours, news, who holds a grudge, and new
   chapters after the ending. Every piece must move the player towards one of the endings or deepen a character.
3. **Never decided live by AI:** physics, moment-to-moment NPC behaviour, combat. Those run locally at 60 fps.

## How it works
Game events -> a short **player chronicle** (who they hurt, helped, betrayed; habits; places) -> the Director (server side)
-> a **mission file** in the same data format our own missions use -> a validator -> the game.
- The Director may only use what exists: catalogue assets, places, CLIP activities, characters, objective types.
- The validator rejects anything impossible: missing assets, unreachable places, dead characters, contradictions with the
  spine, unfinishable objectives. On failure the game uses a written mission, so the player never waits or gets stuck.
- Missions are prepared one or two ahead, in the background.
- The AI key stays on the server. Per-player limits on cost. Clear content limits: dark, violent and vulgar comedy is in;
  sexual content involving minors, real people and real-world hate campaigns are out.
- Building the world: the Director may arrange approved pieces (dress a room, change a shop, close a street), using the same
  layout files the world agent writes by hand.

## What this requires from today's work
- Layouts, actors, missions, dialogue and cutscenes are **data with a schema and a validator**, never code.
- Every asset has a stable name and a plain description. Every place has a name and tags.
- Important game events are recorded with who, what and where.
