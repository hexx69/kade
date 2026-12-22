"""Prepare source pixels and explicit alpha-coverage mips for toktx."""
from concurrent.futures import ProcessPoolExecutor
import json
import sys
from pathlib import Path
from PIL import Image, ImageChops

def preserve_coverage(alpha, coverage, threshold):
    histogram = alpha.histogram()
    total = alpha.width * alpha.height
    against = coverage * total
    remainder = total
    best, error = 1, float("inf")
    for value in range(1, 256):
        remainder -= histogram[value - 1]
        distance = abs(remainder - against)
        if distance < error:
            best, error = value, distance
    scale = threshold / best
    return alpha.point([min(255, round(value * scale)) for value in range(256)])

def write_mips(image, work, cutoff, explicit):
    work.mkdir(parents=True, exist_ok=True)
    size = image.size
    levels = [str(work / "mip-0.png")]
    image.save(levels[0], compress_level=1)
    if not explicit:
        return levels
    threshold = round(cutoff * 255)
    alpha = image.getchannel("A") if image.mode == "RGBA" else None
    coverage = None
    if threshold and alpha is not None and alpha.getextrema()[0] < 255:
        coverage = sum(alpha.histogram()[threshold:]) / (size[0] * size[1])
    width, height = size
    while width > 1 or height > 1:
        width, height = max(1, width // 2), max(1, height // 2)
        mip = image.resize((width, height), Image.Resampling.LANCZOS)
        if coverage is not None:
            mip.putalpha(preserve_coverage(mip.getchannel("A"), coverage, threshold))
        levels.append(str(work / f"mip-{len(levels)}.png"))
        mip.save(levels[-1], compress_level=1)
    return levels


def stack_part(job):
    source, work, size, cutoff, start = job
    paths = []
    with Image.open(source) as raw:
        for index, top in enumerate(range(0, raw.height, size), start):
            image = raw.crop((0, top, size, top + size)).convert("RGBA" if cutoff else "RGB")
            image.info.clear()
            paths.extend(write_mips(image, work / str(index), cutoff, bool(cutoff)))
    return paths


def stack(work, size, layers, cutoff, files):
    jobs = []
    layer = 0
    for source in files:
        with Image.open(source) as raw:
            if raw.width != size or raw.height % size:
                raise ValueError(f"Stack part has unexpected dimensions: {source}")
            jobs.append((source, work, size, cutoff, layer))
            layer += raw.height // size
    if layers != layer:
        raise ValueError(f"Expected {layers} layers, found {layer}")
    with ProcessPoolExecutor(max_workers=min(3, len(jobs))) as pool:
        paths = [path for part in pool.map(stack_part, jobs) for path in part]
    print(json.dumps(paths))


def prepare(source, work, maximum, flip, cutoff):
    with Image.open(source) as raw:
        before = raw.size
        if maximum == 0:
            raw.save(work / "optimized.png", optimize=True)
            with Image.open(work / "optimized.png") as copy:
                different = ImageChops.difference(raw.convert("RGBA"), copy.convert("RGBA"))
                if copy.size != before or any(high for _, high in different.getextrema()):
                    raise ValueError("Lossless PNG optimization changed decoded pixels")
            print(json.dumps({"before": before, "after": before, "levels": []}))
            return
        has_alpha = "A" in raw.getbands() or "transparency" in raw.info
        image = raw.convert("RGBA" if has_alpha else "RGB")
        image.info.clear()
    if flip:
        image = image.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    scale = min(1, maximum / max(before))
    size = tuple(max(4, round(value * scale / 4) * 4) for value in before)
    image = image.resize(size, Image.Resampling.LANCZOS)
    levels = write_mips(image, work, cutoff, has_alpha and bool(cutoff))
    print(json.dumps({"before": before, "after": size, "levels": levels}))

def source_layers(work, size, cutoff, manifest):
    files = json.loads(Path(manifest).read_text())
    paths = []
    for index, filename in enumerate(files):
        if filename:
            with Image.open(filename) as original:
                image = original.convert("RGBA" if cutoff else "RGB")
                image.info.clear()
                image = image.resize((size, size), Image.Resampling.LANCZOS)
        else:
            image = Image.new("RGB", (size, size), (128, 128, 255))
        paths.extend(write_mips(image, work / str(index), cutoff, bool(cutoff)))
    print(json.dumps(paths))


if sys.argv[1] == "layers":
    _, _, work, size, cutoff, manifest = sys.argv
    source_layers(Path(work), int(size), float(cutoff), manifest)
elif sys.argv[1] == "stack":
    _, _, work, size, layers, cutoff, *files = sys.argv
    stack(Path(work), int(size), int(layers), float(cutoff), files)
else:
    _, source, work, maximum, flip, cutoff = sys.argv
    prepare(source, Path(work), int(maximum), flip == "1", float(cutoff))
