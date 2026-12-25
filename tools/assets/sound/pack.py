"""Encode the selected recordings on the build server under bin/heavy."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile


def ffmpeg(path, *args):
    result = subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", "-i", str(path), *args],
        capture_output=True, text=True,
    )
    if result.returncode:
        raise RuntimeError(result.stderr)
    return result.stderr


def meter(path, filters, target=-20):
    report = ffmpeg(path, "-af", filters + f"loudnorm=I={target}:TP=-6:LRA=7:print_format=json", "-f", "null", "-")
    return json.loads(report[report.rindex("{"):])


def pack(source, target, start, length, channels, loudness=-20, colour=""):
    fade = min(.018, length / 4)
    trim = (
        f"atrim=start={start}:duration={length},asetpts=PTS-STARTPTS,"
        f"aformat=channel_layouts={'mono' if channels == 1 else 'stereo'},"
        f"afade=d={fade},afade=t=out:st={length - fade}:d={fade},"
    )
    if colour:
        trim += colour + ","
    # Integrated loudness is measured in blocks of at least 400 ms.
    pad = "apad=whole_dur=0.42," if length < .42 else ""
    measured = meter(source, trim + pad, loudness)
    normal = f"loudnorm=I={loudness}:TP=-6:LRA=7:linear=true"
    for option, key in [
        ("measured_I", "input_i"), ("measured_TP", "input_tp"),
        ("measured_LRA", "input_lra"), ("measured_thresh", "input_thresh"),
        ("offset", "target_offset"),
    ]:
        normal += f":{option}={measured[key]}"
    ffmpeg(source, "-y", "-af", trim + pad + normal + f",atrim=duration={length}", "-ar", "44100",
           "-c:a", "aac", "-b:a", "80k" if channels == 1 else "112k",
           "-movflags", "+faststart", str(target))
    encoded = meter(target, pad)
    if float(encoded["input_tp"]) >= -1:
        raise ValueError(f"{target.name} exceeds the true peak limit: {encoded['input_tp']} dBTP")
    print(f"{target.name}: {length:.3f} s, {target.stat().st_size} bytes, {encoded['input_i']} LUFS, {encoded['input_tp']} dBTP")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    clips = json.loads(Path(__file__).with_name("clips.json").read_text())
    args.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output) as staging:
        staged = []
        for name, (path, *options) in clips.items():
            if not re.fullmatch(r"[a-z0-9-]+", name):
                raise ValueError(f"Invalid clip name: {name}")
            target = Path(staging) / f"{name}.m4a"
            pack(args.source / path, target, *options)
            staged.append(target)
        total = sum(clip.stat().st_size for clip in staged)
        if total > 6_000_000:
            raise ValueError(f"Audio exceeds 6 MB: {total} bytes")
        for clip in staged:
            clip.replace(args.output / clip.name)


if __name__ == "__main__":
    main()
