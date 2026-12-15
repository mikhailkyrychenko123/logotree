"""Regenerate the original PNG artwork for the published Logo Tree brands."""
import argparse
import io
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

PALETTES = [
    ("#173e37", "#ddad4c", "#f5ecd3"), ("#56245c", "#e54d83", "#f9e0ed"),
    ("#183652", "#ef8354", "#d9eff5"), ("#9b322a", "#efad35", "#f6e7c7"),
    ("#294921", "#8dae45", "#eaf2d4"), ("#37326c", "#0e9c99", "#e9e4fb"),
    ("#133f5a", "#d54f53", "#e9edf6"), ("#4d3527", "#d6805f", "#f4e4d8"),
    ("#61293a", "#4a8c8c", "#f7e3ea"), ("#2b3437", "#ebbd42", "#f3edcf"),
    ("#2d365f", "#e782aa", "#efedf8"), ("#0c5d60", "#cb543c", "#d8eeeb"),
]
FAMILIES = ["DejaVuSans-Bold.ttf","DejaVuSerif-Bold.ttf","DejaVuSansMono-Bold.ttf",
            "DejaVuSerif.ttf","DejaVuSans.ttf","DejaVuSansMono-BoldOblique.ttf"]

def emblem(draw, cx, cy, radius, kind, ink, accent):
    def point(x, y):
        return cx+x*radius,cy+y*radius
    def poly(points, fill):
        draw.polygon([point(x,y) for x,y in points],fill=fill)
    def disk(x,y,r,fill):
        draw.ellipse([point(x-r,y-r),point(x+r,y+r)],fill=fill)
    def radial(count, inner, outer, rotation=0):
        return [(math.cos(i*math.pi/count+rotation)*(inner if i%2 else outer),
                 math.sin(i*math.pi/count+rotation)*(inner if i%2 else outer)) for i in range(count*2)]
    if kind == 0:
        poly(radial(4,.29,1,math.pi/4),ink)
        disk(.55,-.62,.18,accent)
    elif kind == 1:
        for x,y in ((0,-.45),(-.5,.28),(.5,.28)):
            disk(x,y,.43,ink)
        disk(0,0,.23,accent)
    elif kind == 2:
        poly([(-1,.72),(-.29,-.8),(.35,.72)],ink)
        poly([(.04,.72),(.63,-.42),(1,.72)],accent)
    elif kind == 3:
        draw.arc([point(-.92,-.92),point(.92,.92)],20,312,fill=ink,width=max(1,int(radius*.25)))
        disk(.4,-.05,.32,accent)
    elif kind == 4:
        poly([(-.92,.0),(-.43,-.84),(.56,-.73),(.93,.18),(.33,.88),(-.63,.70)],ink)
        poly([(-.42,-.11),(.06,-.6),(.59,-.15),(.18,.58)],accent)
    elif kind == 5:
        poly([(-.9,-.63),(.83,-.63),(.52,-.18),(-.15,-.18),(-.43,.2),(.64,.2),(.29,.72),(-1,.72)],ink)
        disk(.74,.43,.18,accent)
    elif kind == 6:
        for i in range(5):
            a=i*math.tau/5
            disk(.58*math.cos(a),.58*math.sin(a),.33,ink)
        disk(0,0,.22,accent)
    elif kind == 7:
        poly([(-.88,-.42),(0,-.91),(.88,-.42),(.69,.45),(0,.93),(-.69,.45)],ink)
        poly([(-.39,-.07),(-.08,.24),(.44,-.4),(.58,-.22),(-.08,.57),(-.54,.08)],accent)
    elif kind == 8:
        for y,color in ((-.52,ink),(0,accent),(.52,ink)):
            draw.line([point(-.94,y+.16),point(-.42,y-.18),point(.13,y+.16),point(.88,y-.18)],
                      fill=color,width=max(1,int(radius*.17)),joint="curve")
    elif kind == 9:
        poly(radial(8,.73,.96),ink)
        poly(radial(4,.19,.56,math.pi/4),accent)
    elif kind == 10:
        draw.arc([point(-1,-.6),point(.97,.6)],0,360,fill=ink,width=max(1,int(radius*.20)))
        disk(-.11,-.02,.36,ink)
        disk(.66,-.54,.18,accent)
    else:
        poly([(-.92,.56),(-.5,-.65),(.01,-.18),(.51,-.71),(.93,.56)],ink)
        poly([(-.31,.57),(.03,.1),(.42,.57)],accent)

def logo(name, index, font_directory):
    rng = random.Random(name)
    ink, accent, pale = rng.choice(PALETTES)
    family = font_directory / rng.choice(FAMILIES)
    layout = (index*7 + index//12) % 12
    mark = rng.randrange(12)
    display = (name,name.upper(),name.lower())[rng.randrange(3)]
    image = Image.new("RGB",(760,540),"white")
    draw = ImageDraw.Draw(image)

    def words(text,x,y,limit,color,initial=102,font_path=None):
        for size in range(initial,15,-2):
            font = ImageFont.truetype(str(font_path or family),size)
            if draw.textlength(text,font=font)<=limit:
                draw.text((x,y),text,font=font,fill=color,anchor="mm")
                return

    if layout == 0:  # Circular stamp
        draw.ellipse((170,60,590,480),fill=ink)
        draw.ellipse((187,77,573,463),outline=accent,width=5)
        emblem(draw,380,212,85,mark,"white",accent)
        words(display,380,352,325,"white",74)
    elif layout == 1:  # Wide typographic signature
        words(display,380,268,670,ink,130)
        emblem(draw,380,149,32,mark,accent,ink)
    elif layout == 2:  # Horizontal icon lockup
        emblem(draw,164,268,99,mark,ink,accent)
        words(display,466,268,450,ink)
    elif layout == 3:  # Scalloped seal
        points=[]
        for i in range(256):
            angle=math.tau*i/256
            radius=212+10*math.cos(angle*16)
            points.append((380+math.cos(angle)*radius,270+math.sin(angle)*radius))
        draw.polygon(points,fill=pale)
        emblem(draw,380,204,78,mark,ink,accent)
        words(display,380,342,328,ink,78)
    elif layout == 4:  # Diamond crest
        draw.polygon([(380,48),(713,270),(380,492),(47,270)],fill=ink)
        draw.polygon([(380,76),(670,270),(380,464),(90,270)],outline=accent,width=5)
        emblem(draw,380,205,58,mark,"white",accent)
        words(display,380,302,430,"white",81)
    elif layout == 5:  # Split-color wordmark
        mid=len(display)//2
        text=display[:mid]+" "+display[mid:]
        for size in range(126,21,-2):
            font=ImageFont.truetype(str(family),size)
            width=draw.textlength(text,font=font)
            if width<=650:
                break
        left=(760-width)/2
        draw.text((left,273),display[:mid],font=font,fill=ink,anchor="lm")
        draw.text((left+draw.textlength(display[:mid]+" ",font=font),273),display[mid:],font=font,fill=accent,anchor="lm")
    elif layout == 6:  # Shield
        draw.polygon([(158,66),(602,66),(602,315),(547,406),(380,488),(213,406),(158,315)],fill=ink)
        emblem(draw,380,179,81,mark,"white",accent)
        words(display,380,325,365,"white",86)
    elif layout == 7:  # Open stack
        emblem(draw,380,195,107,mark,ink,accent)
        words(display,380,368,580,ink,100)
    elif layout == 8:  # Slanted label
        draw.polygon([(156,155),(709,155),(606,386),(51,386)],fill=ink)
        draw.polygon([(118,202),(151,202),(96,335),(63,335)],fill=accent)
        words(display,396,272,468,"white",98)
    elif layout == 9:  # Monogram corner
        draw.rounded_rectangle((110,82,650,458),radius=38,outline=ink,width=13)
        emblem(draw,200,182,54,mark,ink,accent)
        words(name[0].upper(),446,225,220,accent,184)
        words(display,380,367,460,ink,80)
    elif layout == 10:  # Soft capsule
        draw.rounded_rectangle((48,155,712,385),radius=115,fill=pale)
        words(display,342,271,450,ink,98)
        emblem(draw,618,270,58,mark,ink,accent)
    else:  # Angled symbol and condensed type
        draw.polygon([(380,55),(466,111),(438,207),(322,207),(294,111)],fill=pale)
        emblem(draw,380,134,52,mark,ink,accent)
        words(display,380,334,680,ink,143,font_directory / "DejaVuSansMono-Bold.ttf")
    output=io.BytesIO()
    image.save(output,"PNG",optimize=True)
    return output.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--fonts", type=Path, default=Path("/usr/share/fonts/truetype/dejavu"))
    args = parser.parse_args()
    brands = json.loads(Path(__file__).with_name("brand_catalog.json").read_text(encoding="utf-8"))
    args.output.mkdir(parents=True, exist_ok=True)
    for index, brand in enumerate(brands):
        (args.output / (brand["id"] + ".png")).write_bytes(logo(brand["name"], index, args.fonts))


if __name__ == "__main__":
    main()
