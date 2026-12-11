"""Render the tavern deck at 2x for a logical card size of 76 x 100."""
from pathlib import Path
from math import cos, sin, pi
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'clients/cocos/assets/resources/tavern'
PAPER = '#faf0d8'
GOLD = '#b09462'
INKS = ['#243836', '#a93233', '#243836', '#a93233']
RANKS = '23456789TJQKA'
# Positions in the central five-row field. Values in a row run from -1 to +1.
PIPS = {
    2: [(0,-2),(0,2)], 3: [(0,-2),(0,0),(0,2)],
    4: [(-1,-2),(1,-2),(-1,2),(1,2)],
}
PIPS[5] = PIPS[4] + [(0,0)]
PIPS[6] = PIPS[4] + [(-1,0),(1,0)]
PIPS[7] = PIPS[6] + [(0,-1)]
PIPS[8] = PIPS[7] + [(0,1)]
PIPS[9] = PIPS[4] + [(-1,-.68),(1,-.68),(-1,.68),(1,.68),(0,0)]
PIPS[10] = PIPS[9][:-1] + [(0,-1.35),(0,1.35)]

def emblem(suit, color, size, invert=False):
    im = Image.new('RGBA',(80,86))
    d = ImageDraw.Draw(im)
    if suit in (0,1):
        d.ellipse((3,9,43,50),fill=color)
        d.ellipse((35,9,75,50),fill=color)
        d.polygon([(5,37),(73,37),(40,79)], fill=color)
        if suit == 0:
            im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            ImageDraw.Draw(im).polygon([(39,37),(48,74),(57,81),(22,81),(31,73)],fill=color)
    elif suit == 2:
        d.polygon([(39,34),(48,73),(57,81),(22,81),(31,73)],fill=color)
        for box in [(20,3,58,46),(2,31,43,69),(36,31,77,69)]:
            d.ellipse(box,fill=color)
    else:
        d.polygon([(40,2),(73,42),(40,83),(7,42)],fill=color)
    if invert:
        im = im.transpose(Image.Transpose.ROTATE_180)
    return im.resize((size,size),Image.Resampling.LANCZOS)

def place(card, sprite, x, y):
    card.alpha_composite(sprite,(round(x-sprite.width/2),round(y-sprite.height/2)))

def stock():
    card = Image.new('RGBA',(152,200))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle((6,7,149,197),radius=12,fill=(17,23,18,120))
    d.rounded_rectangle((1,1,144,191),radius=11,fill='#b79869')
    d.rounded_rectangle((2,1,142,187),radius=10,fill=PAPER,outline='#fff9e7',width=2)
    d.rounded_rectangle((7,6,137,182),radius=7,outline='#d8c399',width=2)
    return card

def face(value, portraits, font):
    rank = RANKS[value%13]
    suit = value//13
    ink = INKS[suit]
    card = stock()
    d = ImageDraw.Draw(card)
    legend = Image.new('RGBA',(46,63))
    ld = ImageDraw.Draw(legend)
    ld.text((23,19),'10' if rank=='T' else rank,font=font,fill=ink,anchor='mm',stroke_width=0)
    place(legend,emblem(suit,ink,17),23,44)
    card.alpha_composite(legend,(-1,4))
    card.alpha_composite(legend.transpose(Image.Transpose.ROTATE_180),(99,121))
    if rank in 'JQK':
        # A clipped engraving with a gilt edge; the indices have their own space.
        i = 'JQK'.index(rank)
        art = portraits.crop((i*360,0,(i+1)*360,360)).resize((83,94),Image.Resampling.LANCZOS).convert('RGBA')
        d.rounded_rectangle((29,46,116,145),radius=6,outline=GOLD,width=2)
        card.alpha_composite(art,(32,49))
        for y in (41,152):
            d.line((56,y,89,y),fill=GOLD,width=1)
            d.polygon([(70,y),(73,y-3),(76,y),(73,y+3)],fill=GOLD)
    elif rank=='A':
        for w,h in [(53,65),(46,57)]:
            d.polygon([(73,94-h),(73+w,94),(73,94+h),(73-w,94)],outline=GOLD,width=1)
        place(card,emblem(suit,ink,61),73,94)
    else:
        for y in (23,164):
            d.line((53,y,66,y),fill=GOLD)
            d.line((80,y,93,y),fill=GOLD)
            d.polygon([(69,y),(73,y-3),(77,y),(73,y+3)],outline=GOLD)
        count = 10 if rank=='T' else int(rank)
        for x,y in PIPS[count]:
            place(card,emblem(suit,ink,26 if count<7 else 23,y>0),73+x*21,94+y*19)
    return card

def back():
    card=stock()
    d=ImageDraw.Draw(card)
    d.rounded_rectangle((8,7,136,181),radius=6,fill='#273f39',outline=GOLD,width=2)
    for x in range(14,132,14):
        for y in range(16,178,14):
            d.polygon([(x,y-5),(x+4,y),(x,y+5),(x-4,y)],outline='#527064')
    for rx,ry in [(49,73),(43,65)]:
        d.polygon([(72,94-ry),(72+rx,94),(72,94+ry),(72-rx,94)],fill='#2c463d',outline=GOLD,width=2)
    for i in range(8):
        a=i*pi/4
        x,y=72+18*cos(a),94+18*sin(a)
        d.ellipse((x-10,y-10,x+10,y+10),outline='#e6c789',width=2)
    d.ellipse((66,88,78,100),fill='#c19658')
    return card

def build():
    font = ImageFont.truetype('georgiab.ttf',32)
    with Image.open(ROOT/'design/raw/tavern-courts.jpg') as portraits:
        for value in range(52):
            face(value,portraits,font).save(OUT/f'face{value}.png')
    back().save(OUT/'back.png')

if __name__=='__main__':
    build()

