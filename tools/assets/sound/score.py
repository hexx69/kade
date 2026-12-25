"""Prepare the three oud phrases, six battle loops and quay ending from the authorised sample library."""
import argparse
from array import array
import math
from pathlib import Path
import subprocess
import wave

RATE = 44100
BEAT = 60 / 95
BATTLE_BARS = 8
PHRASES = (
    (10.6, [(0.00, 12), (1.08, 15), (2.35, 19), (3.68, 17), (5.08, 15), (6.45, 12), (8.10, 10)]),
    (11.1, [(0.00, 7), (1.44, 12), (2.30, 14), (3.78, 19), (5.18, 14), (6.80, 10), (8.40, 12)]),
    (11.7, [(0.00, 12), (1.35, 13), (2.77, 17), (4.30, 20), (5.62, 19), (7.05, 17), (8.93, 12)]),
)
ENDING = (4.95, [(0.00, 12), (.74, 15), (1.46, 19), (2.23, 24), (3.08, 12)])
BATTLE = (
    ("fight-1", "Troubadeck 20 Long Lonely Road.ogg", False, (0, 2, 3.5)),
    ("fight-2", "Troubadeck 23 Soldier's Lament.ogg", False, (0, 1.5, 3)),
    ("fight-3", "Troubadeck 30 Bandit's Ballad.ogg", False, (0, 1, 2.5, 3)),
    ("boss-1", "Troubadeck 16 Cloak of Darkness.ogg", True, (0, .75, 1.5, 2, 3, 3.5)),
    ("boss-2", "Troubadeck 25 Deep Dark Sea.ogg", True, (0, 1, 1.75, 2.5, 3, 3.75)),
    ("boss-3", "Troubadeck 37 Weight of the Crown.ogg", True, (0, .5, 1.5, 2.25, 3, 3.5)),
)


def read(path, channels, seconds, filters):
    pcm = subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-i", str(path), "-t", str(seconds),
        "-af", filters, "-ac", str(channels), "-ar", str(RATE), "-f", "f32le", "-",
    ])
    result = array("f")
    result.frombytes(pcm)
    return result


def write(path, samples):
    pcm = array("h", (round(max(-1, min(1, s)) * 32767) for s in samples))
    with wave.open(str(path), "wb") as output:
        output.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        output.writeframes(pcm.tobytes())


def add(pcm, sample, start, transpose, volume, spread=0):
    scale = 2 ** (transpose / 12)
    start = round(start * RATE)
    duration = min(int((len(sample) - 1) / scale), len(pcm) // 2 - start)
    for i in range(duration):
        source = i * scale
        j = int(source)
        point = sample[j] + (sample[j + 1] - sample[j]) * (source - j)
        env = min(1, i / (.012 * RATE), (duration - i) / (.09 * RATE))
        level = point * env * volume
        pos = (start + i) * 2
        pcm[pos] += level * (1 - spread)
        pcm[pos + 1] += level * (1 + spread)


def phrase(duration, notes, oud):
    pcm = array("f", [0]) * (2 * math.ceil(RATE * duration))
    for i, (when, transpose) in enumerate(notes):
        add(pcm, oud, when, transpose, (.79, .65, .71, .58)[i % 4], .03 * (-1)**i)
        add(pcm, oud, when + .055, transpose, .11, -.09 * (-1)**i)
    return pcm


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    args = parser.parse_args()
    output = args.inputs / "score"
    output.mkdir(exist_ok=True)
    oud = read(args.inputs / "fs-music/328871.mp3", 1, 2.88, "highpass=f=100,lowpass=f=5100,silenceremove=start_periods=1:start_duration=0.005:start_threshold=-45dB")
    drum = read(args.inputs / "fs-music/345636.mp3", 1, .67, "highpass=f=45,lowpass=f=3300,silenceremove=start_periods=1:start_duration=0.005:start_threshold=-45dB")
    for i, (seconds, notes) in enumerate(PHRASES, 1):
        write(output / f"explore-{i}.wav", phrase(seconds, notes, oud))
    write(output / "ending.wav", phrase(*ENDING, oud))

    for name, title, boss, accents in BATTLE:
        length = 4 * BATTLE_BARS * BEAT
        backing = read(args.inputs / "music" / title, 2, length, "highpass=f=65,lowpass=f=4200")
        pcm = array("f", (v * (.50 if boss else .57) for v in backing))
        for bar in range(BATTLE_BARS):
            for i, beat in enumerate(accents):
                strength = (1 if i == 0 else .62) * (.37 if boss else .23)
                pitch = (-5 if i == 0 else -1) if boss else (0 if i == 0 else 3)
                add(pcm, drum, (bar * 4 + beat) * BEAT, pitch, strength, (-1)**i * .07)
        write(output / f"{name}.wav", pcm)


if __name__ == "__main__":
    main()
