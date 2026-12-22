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
