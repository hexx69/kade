# Rocketbox people

Run from the repository root with the project’s existing Node dependencies and a Python virtual environment for Pillow.

```sh
python3 -m venv /tmp/kade-people/venv
/tmp/kade-people/venv/bin/pip install Pillow
python3 tools/yard/people/fetch.py /tmp/kade-people
node tools/yard/people/convert.mjs /tmp/kade-people
```

The source manifest pins the [Rocketbox revision](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9). Downloads are checked against the revision’s Git blob digests. The converter writes the GLBs and the MIT notice to `public/yard/people/`.

Each avatar exposes `near`, `far`, and `motion_root`. Hide `far` after loading, and toggle `near` and `far` as a pair when switching LODs. Play clips from `motions.glb` on the avatar’s root scene. `motion_root` animates hip height relative to the avatar’s bind pose. Use `motions.json` for loop modes, durations in seconds, and nominal locomotion speeds in metres per second. The contact-speed estimate uses the median backward speed of low toe markers on the retargeted player. The error field records the median absolute deviation from that speed during the measured contacts.

The [daylight review page](http://localhost:5190/tools/yard/people/view.html) opens on the full cast. Choose a clip, view, mesh level, or individual character. For deterministic captures, pass `peopleReview.set({clip: 'run', angle: 'side', time: 0.27})` to the locked screenshot script. Set `time: null` to play continuously.

## Round two

Append avatar names or `motions` to both commands to rebuild selected assets. A partial avatar build updates those entries in `people.json`. The earlier motion-reference rig is pinned separately so changing the player cannot alter the original clips. New and rebuilt crowd textures are capped at 512 pixels per side. The player cap is 1024.

Use `KADE_PEOPLE_OUTPUT=public/yard/people/round2` for a staged conversion and open `view.html?stage` to review that folder. Seed it with the current delivery when staging only part of the catalog.

`peopleReview.set({clip: 'walk_relaxed_f', sheet: true})` shows `woman_3` above `man_3`. The first three columns show the front and the next three show the side, each at the start, midpoint and end. Looping clips show the last frame before the wrap. Supply three times in seconds as `sampleTimes` to inspect a particular gesture or seam. For a perspective close-up use `peopleReview.set({clip: 'idle_1', sheet: false, person: 'player', angle: 'front', distance: 1, time: 0.7})` or use `angle: 'back', distance: 2.9` for the follow-camera distance.
