# Audio build and inspection

## Self-hosted auditions

The model workstation is under `~/kade-build/audio/studio` on the KADE build host. Use `studio.py` from the repository and keep generated auditions under `out/` on the server. Qwen3-TTS VoiceDesign is for original spoken performances. ACE-Step 1.5 Turbo is for original instrumental cues. Both are offline asset tools. Keep the existing codec bank and subtitle IDs when replacing an approved dialogue take.

Use separate Python environments. The voice worker uses `qwen-tts==0.1.1` and matching `torch==2.11.0+cu128` and `torchaudio==2.11.0+cu128` packages from the PyTorch CUDA 12.8 index. The music worker uses the ACE-Step checkout at `2e59c9d00d62c86ddb3d3b779203a20663f001f7` and its locked dependencies. Install and cache the checkpoints with the Hugging Face CLI in the voice environment and with `acestep-download --dir "$PWD/checkpoints"` from the ACE-Step checkout. The weights stay on the server.

Run one GPU job at a time. Check available VRAM before acquiring `gpu.lock` and coordinate with hardware game tests.

```sh
cd ~/kade-build/audio/studio
export HF_HOME="$PWD/cache/huggingface"
flock gpu.lock qwen/bin/python studio.py voice --language English \
  --text "The last ferry leaves in ten minutes." \
  --direction "Original adult harbor dispatcher, calm and clear, close dry microphone." \
  --output out/dispatch.wav
flock gpu.lock ace-step/.venv/bin/python studio.py music --checkout ace-step \
  --prompt "Instrumental dusk waterfront underscore, restrained and spacious, room for dialogue" \
  --duration 20 --output out/score
```

Record the model revision, prompt, seed, source line ID and audition outcome when promoting a take. Review pronunciation and voice consistency in context. For music, listen in the scene and verify transition and loop points before shipping. Keep the dialogue text in the existing story catalogue.

### First server run

On 24 December 2026 both providers generated audio on the RTX 4070 SUPER. The auditions used seed 214.

| Server output under `out/` | Model revision | Content | Decoded duration and peak |
|---|---|---|---|
| `kade-opening.wav` | Qwen VoiceDesign `5ecdb67327fd37bb2e042aab12ff7391903235d3` | Story line `opening-01`, dry New York harbor delivery | 4.56 s, −4.0 dBFS |
| `grocery-spanish.wav` | Same VoiceDesign revision | Original Spanish grocery greeting, warm Puerto Rican accent direction | 4.72 s, −1.5 dBFS |
| `score/4377f3ef-0168-da78-c430-27c04d72eecd.flac` | ACE-Step 1.5 Turbo main snapshot `19671f406d603126926c1b7e2adc169acbcade22` | Restrained instrumental waterfront dusk cue | 20 s, −1.0 dBFS |

FFmpeg decoded all three outputs. The WAV files are mono at 24 kHz and the cue is stereo at 48 kHz. Accent, mix, and the loop point still need listening review before the auditions enter a production bank.

## Existing game assets

- Story catalogues and the score live in `story/`. `node story/validate.mjs --audio` checks IDs, cast, bark coverage and both voice-bank indexes.
- Render the score with `node tools/audio/score.mjs`. FFmpeg encodes the same 24 kHz mix to WebM Opus and an M4A fallback. The four cue mixes in each era share a bar length and carry their instrument tails through the loop boundary.
- For street foley, save the high-quality Freesound previews in a temporary directory as `<sound-id>.mp3` using the pages in the asset register. Run `node tools/audio/street.mjs <directory>`. The script prints duration and signal level for each output.
- Copy `voices.py` and the story JSON for barks, cast, characters and lines into `~/kade-build/audio` on the build server. In that folder, create a Python virtual environment and install `kokoro-onnx==0.4.9`. Set `TMPDIR`, `XDG_CACHE_HOME` and `HF_HOME` to writable subdirectories there. Store Kokoro ONNX's `kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` from its `model-files-v1.0` release in `models/` as `kokoro.onnx` and `voices.bin`. Run `OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=2 nice -n 15 .venv/bin/python -u voices.py` and copy `out/voice-*` into `public/audio/`. FFmpeg and eSpeak must be available on the server. The Python build limits ONNX to two threads and processes one take at a time.
- Voice records are standalone WebM Opus and AAC ADTS clips concatenated into banks. `voice-index.json` maps each cue ID to byte offset and length. Worker fetching and slicing keep the encoded banks off the shell thread. The shell uses Web Audio decoding for only the selected clip. Signal gates cover duration, peak, RMS and presence of speech energy. Human audition remains part of voice approval.

The approval mixer consumes the shell's existing snapshot event arguments. The listener model has lateral offset and range. True wall occlusion would require source/listener coordinates and a collision or acoustic scene query. Surface-specific playback needs a material tag from the snapshot producer or a location query. The 2226 cues, ending, scene narration and alternate surface samples are prepared for those consumers.
