"""Draw the poker table's original display lettering on a shared 28-unit grid."""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "clients/cocos/assets/resources/tavern/lettering.png"
# Each space separates pen strokes. Successive coordinate pairs follow the brush.
STROKES = {
    "底": "13,2 15,5  5,6 24,6  6,7 6,13 5,20 2,25  21,9 16,11 10,12  10,12 10,23 15,21  10,16 23,15  17,11 18,16 20,21 24,24 25,20  14,23 17,25",
    "池": "3,4 7,7  2,11 6,13  3,22 7,16  2,23 4,24  8,13 23,7 22,15 20,17 18,16  16,3 16,21  10,7 10,21 12,24 22,24 25,22 25,19",
    "加": "2,9 13,8 12,20 10,24 7,22  8,3 7,13 5,19 2,24  16,7 16,22  16,7 24,7 24,22  16,20 24,20",
    "注": "3,4 7,7  2,11 6,13  2,23 7,16  2,23 4,24  13,2 17,6  9,8 24,8  16,8 16,23  10,15 22,15  8,23 25,23",
    "跟": "3,4 3,12  3,4 9,4 9,12  3,11 9,11  7,12 7,22  7,16 10,16  3,15 3,23  2,24 11,21  13,3 13,24 18,21  13,3 23,3 23,14  13,8 23,8  13,13 23,13  16,14 19,20 25,24  19,18 24,15",
    "所": "11,3 7,5 4,5  4,6 4,17 2,24  4,9 11,9 11,15 4,15  23,3 19,5 15,6  15,6 15,14 14,20 11,25  15,11 25,11  21,12 21,25",
    "需": "6,3 22,3  3,8 3,12  4,7 24,7 23,11  14,4 14,13  6,10 10,10  6,13 10,13  17,10 21,10  17,13 21,13  3,16 24,16  14,16 12,19  5,19 5,25  5,19 23,19 23,25 21,25  11,20 11,25  17,20 17,25",
    "至": "4,4 23,4  13,5 7,12 21,11  18,8 23,13  14,14 14,23  6,17 22,17  3,24 25,24",
}
STROKES.update({
    "桌":"13,2 13,7  13,4 22,4  6,8 21,8 21,16 6,16 6,8  7,12 20,12  2,19 25,19  13,16 13,26  11,19 7,23 2,25  16,19 20,23 25,25",
    "边":"3,3 7,6  2,11 7,11 6,20 3,23  6,20 11,23 16,24 25,24  9,8 23,8 22,18 20,20 16,19  16,2 15,10 13,16 10,20",
    "记":"4,3 8,6  2,11 7,11 7,23 12,19  13,5 23,5 23,13  13,12 22,12  13,13 13,22 15,24 22,24 25,22 25,18",
    "录":"6,3 21,3 21,12  7,7 20,7  3,12 25,12  14,13 14,24 12,26 9,24  5,15 9,18  3,24 11,19  22,15 18,18  16,16 20,21 25,24",
})
DIGITS = {
    "0":"6,3 10,3 13,6 13,20 10,24 6,24 3,21 3,7 6,3",
    "1":"3,8 8,3 9,3 9,23  4,24 14,24",
    "2":"3,8 4,5 7,3 10,3 13,6 13,10 10,14 3,22 3,24 13,24 14,21",
    "3":"3,5 7,3 11,3 13,6 13,9 10,12 7,13 10,13 13,16 13,20 10,24 6,24 3,22",
    "4":"11,3 3,17 14,17  11,3 11,24  7,24 14,24",
    "5":"13,3 4,3 4,12 8,11 11,12 13,15 13,20 10,24 6,24 3,22",
    "6":"12,3 9,3 5,6 3,12 3,20 6,24 10,24 13,20 13,15 10,12 6,12 3,15",
    "7":"3,7 4,3 14,3 14,5 9,14 7,24",
    "8":"7,3 10,3 13,6 13,9 10,12 6,14 3,17 3,21 6,24 10,24 13,21 13,17 10,14 6,12 3,9 3,6 7,3",
    "9":"4,24 8,23 11,20 13,15 13,7 10,3 6,3 3,7 3,11 6,15 10,15 13,12",
    ",":"5,20 6,21 6,23 3,26",
}

def glyph(paths, numeral):
    scale = 2
    mask = Image.new("L", (56, 56))
    pen = ImageDraw.Draw(mask)
    for stroke in paths.split("  "):
        points = [tuple(int(v)*scale for v in point.split(",")) for point in stroke.split()]
        for a, b in zip(points, points[1:]):
            horizontal = abs(a[0]-b[0]) > abs(a[1]-b[1])
            pen.line((a,b), fill=255, width=(4 if horizontal else (6 if numeral else 5)))
        x,y = points[-1]
        if len(points)==2 and points[0][1]==y:
            pen.polygon([(x-5,y),(x-1,y-4),(x+2,y+1)], fill=255)
    # Quantize to actual pixels before beveling; keep corners square at display size.
    mask = mask.resize((28,28), Image.Resampling.BOX).point(lambda v: 255 if v >= 89 else 0)
    tile = Image.new("RGBA",(32,32))
    tile.paste("#412e24",(2,3,30,31),mask)
    tile.paste("#91613c",(1,2,29,30),mask)
    for y in range(28):
        for x in range(28):
            if not mask.getpixel((x,y)): continue
            light = y == 0 or not mask.getpixel((x,y-1))
            edge = x == 27 or not mask.getpixel((x+1,y))
            shade = (255,238,185) if light else ((185,131,76) if edge else (240,195,120))
            tile.putpixel((x+1,y+1),(*shade,255))
    tile=tile.resize((64,64),Image.Resampling.NEAREST)
    return tile

def make_sign():
    strokes = {
        '镇':'5,2 2,8  4,6 10,6  3,11 9,11  2,15 10,15  6,12 6,24 10,21  12,5 24,5  18,2 17,8  13,8 22,8 22,20  13,8 13,20  14,12 21,12  14,16 21,16  11,20 25,20  15,22 10,26  20,22 25,26',
        '酒':'2,3 6,6  2,10 5,12  2,23 6,17  8,4 25,4  14,5 14,12 12,15  18,5 18,14 22,14  9,9 9,25  9,9 24,9 24,25  10,18 23,18  10,24 23,24',
        '馆':'6,2 2,10  5,7 11,7 9,11  6,11 6,24 11,20  16,2 19,5  12,9 12,6 25,6 24,10  14,10 22,10 22,15 14,15  14,10 14,25  14,19 24,19 24,25 14,25',
    }
    sign=Image.new('RGBA',(250,62))
    d=ImageDraw.Draw(sign)
    d.polygon([(1,30),(28,2),(55,30),(28,58)],fill='#334e41',outline='#bd985d',width=3)
    d.line([(14,40),(27,13),(39,40)],fill='#f3d494',width=5)
    d.line((20,31,34,31),fill='#f3d494',width=4)
    for i,paths in enumerate(strokes.values()):
        sign.alpha_composite(glyph(paths,False),(62+61*i,0))
    sign.save(TARGET.with_name('tavernSign.png'))

if __name__ == "__main__":
    make_sign()
    atlas = Image.new("RGBA",(8*64,3*64))
    for i,(char,paths) in enumerate((STROKES | DIGITS).items()):
        atlas.alpha_composite(glyph(paths,char in DIGITS), ((i%8)*64,(i//8)*64))
    atlas.save(TARGET)

