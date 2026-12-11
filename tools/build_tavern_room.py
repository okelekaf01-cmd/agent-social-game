"""Prepare the starlit tavern and its blank, independently placeable furnishings."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'clients/cocos/assets/resources/tavern'

def octagon(x,y,w,h,cut):
    return [(x+cut,y),(x+w-cut,y),(x+w,y+cut),(x+w,y+h-cut),
            (x+w-cut,y+h),(x+cut,y+h),(x,y+h-cut),(x,y+cut)]


def build():
    scene = Image.open(ROOT / 'design/raw/starlight-room.webp').convert('RGB')
    # Match the far rail, velvet field and near rail to the existing seat/card anchors.
    stage = Image.new('RGB', (1280, 680))
    for source_top, source_bottom, y, height in [(0, 344, 0, 214), (344, 730, 214, 235),
                                                 (730, 941, 449, 231)]:
        strip = scene.crop((0, source_top, scene.width, source_bottom))
        stage.paste(strip.resize((1280, height), Image.Resampling.LANCZOS), (0, y))
    stage.save(OUT / 'stage.png')
    stage.crop((0, 204, 1280, 458)).save(OUT / 'tableTop.png')
    scene.crop((0, 0, scene.width, 325)).resize((960, 288), Image.Resampling.LANCZOS).save(OUT / 'rearWall.png')
    scene.crop((0, 301, scene.width, 751)).resize((610, 254), Image.Resampling.LANCZOS).save(OUT / 'phoneTable.png')

    sheet = Image.open(ROOT / 'design/raw/starlight-fittings.webp').convert('RGBA')
    for name, bounds, size in [
        ('ledger', (12, 27, 752, 455), (740, 428)),
        ('nameplate', (817, 158, 1487, 334), (512, 135)),
        ('medal', (152, 508, 614, 993), (205, 215)),
        ('hangingSign', (756, 537, 1518, 944), (480, 256)),
    ]:
        sheet.crop(bounds).resize(size, Image.Resampling.LANCZOS).save(OUT / (name + '.png'))
    # Stepped brass, inset enamel and rivets, with the portrait in the central opening.
    ring=Image.new('RGBA',(68,68))
    r=ImageDraw.Draw(ring)
    for a,c in [(1,'#241c19'),(2,'#e0bb79'),(3,'#9c7447'),(4,'#47382b'),(5,'#467065'),(7,'#b39a6a'),(8,'#252d28')]:
        r.polygon(octagon(a,a,67-2*a,67-2*a,10-a//2),fill=c)
    for x,y in [(8,8),(59,8),(8,59),(59,59)]:
        r.rectangle((x-1,y-1,x+1,y+1),fill='#835c3c')
        r.point((x-1,y-1),fill='#fff1bb')
    for x in (25,31,37):
        r.line((x,4,x+2,4),fill='#ebc47e')
    ring.resize((136,136),Image.Resampling.NEAREST).save(OUT/'brass.png')

    for name, side, tone in [('active',78,'#8ee1c3'),('me',74,'#e9be76')]:
        halo=Image.new('RGBA',(side,side))
        pen=ImageDraw.Draw(halo)
        pad=(side-68)//2
        pen.line(octagon(pad,pad,67,67,10)+[(pad+10,pad)],fill=tone,width=2)
        pen.polygon([(side//2-4,side-pad),(side//2,side-pad+3),(side//2+4,side-pad)],fill=tone)
        halo.resize((side*2,side*2),Image.Resampling.NEAREST).save(OUT/(name+'.png'))

if __name__=='__main__':
    build()

