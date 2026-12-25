"""Assemble CPU review pictures and reference-aligned half-opacity silhouettes."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

folder = Path(sys.argv[1])
paper = "#e7d9bf"
reference = Image.open("hound.jpg").convert("RGB").resize((1450,906))
view_names = ("side","front","back")
w,h = 720,630
scale = 720/1.30
pixel = .00213*scale
baseline = h/2 + .46*scale


def lay(pic, color=paper):
    image = Image.new("RGB", pic.size, color)
    image.paste(pic, mask=pic.getchannel("A"))
    return image


drawing = Image.new("RGB",(w*2,h),paper)
plate = Image.new("RGB",(w*3,h*2),paper)
blacks = Image.new("RGB",(w*3,h),paper)
for i,(view,x) in enumerate(zip(view_names,(700,1056,1247))):
    pic = Image.open(folder/f"{view}.png").convert("RGBA")
    mask = pic.getchannel("A")
    ref = reference.transform((w,h),Image.Transform.AFFINE,
          (1/pixel,0,x-w/(2*pixel),0,1/pixel,504-baseline/pixel),Image.Resampling.BICUBIC)
    if i:
        # The narrow frontal drawings are separated by other artwork on the source.
        crop = round(93*pixel)
        ref_clean = Image.new("RGB",(w,h),paper)
        ref_clean.paste(ref.crop((w//2-crop,0,w//2+crop,h)),(w//2-crop,0))
        ref = ref_clean
    combined = ref.copy()
    combined.paste("#265679",mask=mask.point(lambda v: v//2))
    plate.paste(lay(pic),(i*w,0))
    plate.paste(combined,(i*w,h))
    blacks.paste("#141311",(i*w,0,(i+1)*w,h),mask)
    if i==0:
        drawing.paste(ref,(0,0))
        drawing.paste(lay(pic),(w,0))

drawing.save(folder/"side-by-side.jpg",quality=94)
plate.resize((1440,840),Image.Resampling.LANCZOS).save(folder/"overlays.jpg",quality=94)
blacks.resize((1440,420),Image.Resampling.LANCZOS).save(folder/"silhouettes.png")

for name in ("walk","trot","gallop"):
    frames = sorted(folder.glob(f"{name}-0.*.png"))
    assert len(frames)==8, (name,len(frames))
    frame_w, frame_h = Image.open(frames[0]).size
    contact = Image.new("RGB",(frame_w*4,(frame_h+20)*2),paper)
    caption = ImageDraw.Draw(contact)
    for i,path in enumerate(frames):
        x,y = (i%4)*frame_w,(i//4)*(frame_h+20)
        contact.paste(lay(Image.open(path).convert("RGBA")),(x,y))
        caption.text((x+10,y+frame_h),f"{name.capitalize()}  {i}/8",fill="#342c23")
    contact.save(folder/f"{name}-sheet.jpg",quality=92)
