"""Build two indexed speech banks. Run from ~/kade-build/audio on the server."""
import io
import json
import subprocess
import wave
from pathlib import Path

import numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro

def load(name):
    return json.loads(Path(name + '.json').read_text())

def takes():
    cast = load('cast')
    voices = cast['voices']
    for kind, group in load('barks').items():
        for mood, phrases in group.items():
            pair = cast['street'][mood]
            for number, phrase in enumerate(phrases):
                preset, speed, _ = voices[pair[number % len(pair)]]
                yield f'{kind}.{mood}.{number}', phrase, preset, speed, 'street'
    actors = {actor['id']: actor for actor in load('characters')}
    for line in load('lines'):
        if line['scene'] != 'opening':
            continue
        preset, speed, _ = voices[actors[line['speaker']]['voice']]
        yield line['id'], line['text'], preset, speed, line['direction']

def prepare(samples, rate):
    if not np.all(np.isfinite(samples)) or len(samples) < rate / 5:
        raise ValueError('empty, nonfinite or too short')
    audible = np.flatnonzero(np.abs(samples) > .004)
    if len(audible) < rate / 25:
        raise ValueError('insufficient speech signal')
    samples = samples[max(0, audible[0] - rate // 30):audible[-1] + rate // 12].copy()
    rms = np.sqrt(np.mean(samples ** 2))
    if rms < .008 or len(samples) > rate * 9:
        raise ValueError(f'bad speech duration or RMS ({len(samples)/rate:.2f}s, {rms:.4f})')
    gain = min(.11 / rms, .85 / np.max(np.abs(samples)))
    samples *= gain
    fade = np.linspace(0, 1, rate // 125)
    samples[:len(fade)] *= fade
    samples[-len(fade):] *= fade[::-1]
    return samples

def encode(samples, rate, direction, args):
    pcm = io.BytesIO()
    with wave.open(pcm, 'wb') as wav:
        wav.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        wav.writeframes((samples * 32767).astype('<i2').tobytes())
    band = 'highpass=f=75'
    if direction in {'earpiece', 'drive'}:
        band = 'highpass=f=290,lowpass=f=3300'
    return subprocess.run(['ffmpeg', '-loglevel', 'error', '-threads', '1',
                           '-i', 'pipe:0', '-af', band, *args, 'pipe:1'],
                          input=pcm.getvalue(), stdout=subprocess.PIPE, check=True).stdout

def main():
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession('models/kokoro.onnx', options, providers=['CPUExecutionProvider'])
    tts = Kokoro.from_session(session, 'models/voices.bin')
    output = Path('out')
    output.mkdir(exist_ok=True)
    codecs = {
        'webm': ['-c:a', 'libopus', '-b:a', '27k', '-f', 'webm'],
        'aac': ['-c:a', 'aac', '-b:a', '30k', '-f', 'adts'],
    }
    banks = {codec: (output / f'voice-{codec}.bin').open('wb') for codec in codecs}
    index = {}
    durations = []
    retries = 0
    try:
        for key, phrase, preset, speed, direction in takes():
            for attempt in range(2):
                try:
                    raw, rate = tts.create(phrase, voice=preset, speed=speed - attempt * .04, lang='en-us')
                    samples = prepare(raw, rate)
                    break
                except ValueError:
                    if attempt:
                        raise
                    retries += 1
            durations.append(len(samples) / rate)
            index[key] = {}
            for codec, args in codecs.items():
                clip = encode(samples, rate, direction, args)
                bank = banks[codec]
                index[key][codec] = [bank.tell(), len(clip)]
                bank.write(clip)
            if len(index) % 50 == 0:
                print(f'{len(index)} takes rendered', flush=True)
    finally:
        for bank in banks.values():
            bank.close()
    (output / 'voice-index.json').write_text(json.dumps(index, separators=(',', ':')) + '\n')
    print(f'{len(index)} takes passed signal gates; {retries} retakes; '
          f'{sum(durations):.1f}s total, range {min(durations):.2f}–{max(durations):.2f}s')

if __name__ == '__main__':
    main()
