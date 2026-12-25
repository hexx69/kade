# Kade's movements

`bake.mjs` retargets every movement to Kade's Bip01 skeleton and writes `src/kade/assets/moves.bin`
(24 clips, 53 bones, 30 samples a second, under 0.5 MB). It runs in plain Node; no Blender.

Downloads go into one folder, here `.cache/kade-home` (not in git):

```sh
mkdir -p .cache/kade-home/m2m
HOME="$PWD/.cache/kade-home" python3 -I tools/assets/itch.py \
  quaternius:universal-animation-library:Standard quaternius:universal-animation-library-2:Standard
base=https://raw.githubusercontent.com/Mesh2Motion/mesh2motion-app/main/static/assets/human/animations
for n in ledge-climb-up turn-left-180; do curl -sSf -o .cache/kade-home/m2m/$n.glb $base/$n.glb; done
node tools/assets/motion/bake.mjs .cache/kade-home
```

The skeleton is read from `lab/public/kade.glb`. A new model on the same skeleton needs no new bake unless its
rest pose or proportions change. `--compare --out <file>` adds the library's own walk, jog and sprint.

What the script does with each take:

- Arms, legs and fingers are first turned until they lie like the source's rest pose (T-pose to Kade's A-pose);
  hands and forearms also match the line across the knuckles, which fixes their twist. Torso, neck and head take
  only the change from rest, so Kade keeps his own posture.
- Hip movement is scaled by hip height. Travel is removed: the game moves the body.
- The lowest sole of each grounded clip is put on the floor. Frames where a foot carries weight are marked.
- Gaits are rolled so that they start on the left heel strike. Turns and the tall climb are stored by how far
  they have turned or risen, not by time.
