"""Lay out the server's full-size character pictures next to the concept crops."""
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageOps


def board(cells, size, columns, destination):
    w, h = size
    result = Image.new("RGB", (columns * w, ((len(cells) + columns - 1) // columns) * (h + 24)), "#ded6c7")
    labels = ImageDraw.Draw(result)
    for i, (name, im) in enumerate(cells):
        x, y = i % columns * w, i // columns * (h + 24)
        im = ImageOps.contain(im, (w, h), Image.Resampling.LANCZOS)
        result.paste(im, (x + (w - im.width) // 2, y + (h - im.height) // 2))
        labels.text((x + 8, y + h + 6), name, fill="#31291f")
    result.save(destination, quality=91, subsampling=0)


def scene_shot(directory, view, w=560, h=1030):
    path = directory / f"{view}.png"
    original = Image.open(path if path.exists() else path.with_suffix(".jpg")).convert("RGB")
    x, y = original.width // 2, original.height // 2
    return original.crop((x - w // 2, y - h // 2, x + w // 2, y + h // 2))


def compare(directory, reference):
    sheet = Image.open(reference)
    body_crops = {"front": (671, 12, 954, 942), "side": (987, 17, 1261, 946),
                  "back": (1267, 11, 1597, 943)}
    body = [(view.title(), scene_shot(directory, view, 540, 1030)) for view in body_crops]
    body.extend((f"Sheet · {view}", sheet.crop(box)) for view, box in body_crops.items())
    board(body, (290, 530), 3, directory / "beside-sheet.jpg")
    face_crops = {"facefront": (39, 480, 316, 775), "faceangle": (42, 17, 300, 296),
                  "faceside": (1069, 29, 1252, 212)}
    head = [(view.removeprefix("face").title(), scene_shot(directory, view, 1040, 960)) for view in face_crops]
    head.extend((f"Sheet · {view.removeprefix('face')}", sheet.crop(box)) for view, box in face_crops.items())
    board(head, (340, 380), 3, directory / "head-study.jpg")
    # Eye-line and chin anchors register the artwork at half opacity.
    anchors = {
        "facefront": ("Front", (170, 594), (191, 751), (950, 418), (951, 697), False),
        "faceangle": ("Three-quarter", (161, 121), (218, 255), (962, 432), (913, 690), True),
        "faceside": ("Side", (1200, 117), (1187, 174), (818, 424), (832, 690), True),
    }
    overlays = []
    for view, (name, eye, chin, model_eye, model_chin, flip) in anchors.items():
        path = directory / f"{view}.png"
        frame = Image.open(path if path.exists() else path.with_suffix(".jpg")).convert("RGB")
        rect = (705, 65, 1249, 765)
        model = frame.crop(rect)
        sketch = sheet.crop(face_crops[view]).convert("RGBA")
        sx, sy, _, _ = face_crops[view]
        a = complex(eye[0] - sx, eye[1] - sy)
        b = complex(chin[0] - sx, chin[1] - sy)
        if flip:
            sketch = ImageOps.mirror(sketch)
            a, b = (sketch.width - 1 - a.conjugate(), sketch.width - 1 - b.conjugate())
        c = complex(model_eye[0] - rect[0], model_eye[1] - rect[1])
        d = complex(model_chin[0] - rect[0], model_chin[1] - rect[1])
        rotation = (b - a) / (d - c)
        offset = a - c * rotation
        mapped = sketch.transform(model.size, Image.Transform.AFFINE,
                                  (rotation.real, -rotation.imag, offset.real,
                                   rotation.imag, rotation.real, offset.imag),
                                  Image.Resampling.BICUBIC)
        mapped.putalpha(mapped.getchannel("A").point(lambda value: value // 2))
        model.paste(mapped, mask=mapped.getchannel("A"))
        overlays.append((name, model))
    board(overlays, (340, 420), 3, directory / "head-overlay.jpg")
    pose_views = ("walk", "run", "crouch", "armsup", "sit")
    poses = [(view.title(), scene_shot(directory, view, 810, 1000)) for view in pose_views]
    board(poses, (260, 327), 5, directory / "poses.jpg")


def round_sheet(directory, reference, name):
    """Collect one capture strip in three compact contact sheets."""
    sheet = Image.open(reference).convert("RGB")
    sheet = sheet.resize((1600, 1000), Image.Resampling.LANCZOS)

    def frame(index, box):
        return Image.open(directory / f"{name}-{index}.png").convert("RGB").crop(box)

    body = []
    for i, (view, ref) in enumerate((
        ("Front", (671, 12, 954, 942)),
        ("Side", (987, 17, 1261, 946)),
        ("Back", (1267, 11, 1597, 943)),
    ), start=1):
        model = frame(i, (743, 58, 1177, 1013))
        if view == "Side":
            model = ImageOps.mirror(model)
        body.extend(((view, model), ("Drawing", sheet.crop(ref))))
    board(body, (196, 460), 6, directory / f"{name}-turnaround.jpg")
    details = [("Face · 1 m", frame(4, (620, 6, 1300, 850))),
               ("Jacket · 1.5 m", frame(5, (500, 30, 1420, 1030))),
               ("Boots", frame(6, (530, 140, 1380, 1060)))]
    board(details, (360, 385), 3, directory / f"{name}-details.jpg")
    poses = [(view, frame(i, (535, 40, 1385, 1040))) for i, view in enumerate(
        ("Run", "Crouch", "Arms up", "Sit", "15 m"), start=7)]
    board(poses, (213, 260), 5, directory / f"{name}-poses.jpg")


if __name__ == "__main__":
    if len(sys.argv) == 4:
        round_sheet(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3])
    else:
        compare(Path(sys.argv[1]), Path(sys.argv[2]))
