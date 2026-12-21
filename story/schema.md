# Story data, version 1

Run `node story/validate.mjs` from any directory. IDs are stable, lowercase words with optional numeric suffixes and hyphens. The schema describes authored material for the approval block and later story playback.

| File | Shape |
|---|---|
| `characters.json` | Array of `{id, name, eras, voice, fate}`. `voice` is a cast key or null. `fate` is a continuity note, not a current state. Dates in `eras` list playable appearances, including evidence. |
| `places.json` | Array of `{id, name, eras, tags}`. Place IDs denote one location across listed eras. Tags are authored affordances. |
| `missions.json` | Array of `{id, title, era, outline, requires}`. Order is authored play order. `requires` holds earlier mission IDs. Outlines are editorial text. |
| `lines.json` | Array of `{id, scene, speaker, direction, text}`. Order is script order. `scene` is a mission ID or `opening`. `speaker` is a character ID. Branch conditions remain in the script. |
| `barks.json` | Object keyed by playable names in `BARK` from the shared contract. Each value maps four temperaments to twelve ordered, unique subtitle strings. |
| `cast.json` | `{voices, street}`. Each voice maps to `[preset, speed, direction]`. Each street temperament maps to a pair of voices and alternates them by variant index. |
| `score.json` | `{theme, bars, beatsPerBar, cues, beatsPerMinute}`. Theme is five MIDI pitches. Each cue contains `[instrument, beat, MIDI pitch, length in beats, velocity]` tuples. |

Audio cue IDs for the opening equal line IDs. Bark cue IDs join the contract name, temperament and zero-based variant with dots, for example `GREET.weary.0`. Approval free roam uses only street barks. The authored opening's audio awaits cutscene integration.

Missions and dialogue are catalogued for later runtime consumers. A Director proposal still needs validation against the active fork, era, phase, world layout and executable objective rules when the Director is implemented.
