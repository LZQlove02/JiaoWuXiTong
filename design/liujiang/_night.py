"""Generate the night colour plate from the original river painting and embed it offline."""
from pathlib import Path
from base64 import b64encode
from io import BytesIO
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

base = Path(__file__).resolve().parent
src = Image.open(base / "river.webp").convert("RGB").resize((1170,744), Image.Resampling.LANCZOS)
scale = 3
width,height = src.size
Y,X = np.mgrid[:height,:width].astype("float32") / scale
rng = np.random.default_rng(213)
R,G,B = np.asarray(src).astype("float32").transpose(2,0,1)
lum = R*.25 + G*.62 + B*.13
clamp = lambda a: np.clip(a,0,1)
def palette(values, stops):
    pts, colors = zip(*stops)
    channels = zip(*(bytes.fromhex(color) for color in colors))
    return np.stack([np.interp(values,pts,c) for c in channels], axis=-1).astype("float32")

# Indigo ink on the near bank, cobalt and periwinkle over successive karst ridges.
ink = palette(lum, [(28,"051732"),(84,"0a2544"),(131,"193a69"),(166,"29538b"),
                    (188,"4069a6"),(220,"6685be"),(245,"929acf"),(256,"f2eac1")])
def glaze(layer,amount):
    ink[:] += (layer-ink)*clamp(amount)[...,None]
sky = palette(Y, [(0,"091d3c"),(62,"133367"),(108,"264b87"),(134,"5969ab"),(160,"ac89ae")])
distance = np.hypot(X-291,Y-118)
sky += np.exp(-distance[...,None]**2/3500)*[34,35,28]
sky += np.maximum(0,lum[...,None]-243)*[.64,.86,.90]
glaze(sky,clamp((lum-193)/29)*clamp((157-Y)/11))
glaze(sky,clamp((23-distance)/1.2))
glaze(np.array([9,42,74]),clamp((G-R-26)/50)*clamp((Y-165)/30)*clamp((175-X)/50)*.52)
water = palette(lum,[(50,"061c3d"),(116,"0c315f"),(155,"154b80"),(188,"25619e"),(220,"518cbd"),(248,"b2cef9")])
glaze(water,clamp((Y-183)/2)*clamp((B-G+38)/28))
glaze(np.array([255,217,146]),(Y>185)*clamp((R-B-5)/50)*clamp((38-np.abs(X-291))/10))
glaze(np.array([249,144,74]),(Y>129)*(Y<183)*clamp((R-B-26)/65))
glaze(np.array([255,223,143]),(Y>146)*(Y<181)*clamp((lum-218)/26)*clamp((R-B+2)/23)*.93)
ink += rng.normal(0,1.4,(height,width,1))
canvas = Image.fromarray(np.uint8(np.clip(ink,0,255)))
bulbs = Image.new("RGB",canvas.size,"black")
brush = ImageDraw.Draw(bulbs)
def dot(x,y,r,color,ratio=1):
    brush.ellipse(tuple(round(v*scale) for v in (x-r*ratio,y-r,x+r*ratio,y+r)),fill=color)
for _ in range(195):
    x,y = rng.uniform([0,0],[390,127])
    if (x < 202 and y>47) or (x>336 and y>97) or (x-291)**2+(y-118)**2<800: continue
    tone = int(rng.uniform(50,182))
    dot(x,y,rng.uniform(.1,.48),(tone,tone,min(220,tone+22)))
for x,y in [(226,51),(272,76),(110,28),(340,42),(187,95),(80,19)]:
    dot(x,y,.8,"#c6efff");dot(x,y,.18,"#98ccff",10);dot(x,y,1.9,"#91bded",.09)
dot(291,118,19.9,"#d6c3a0")
for _ in range(650):
    x,y = rng.uniform([20,151],[365,182])
    if lum[int(y*scale),int(x*scale)]>196 and y>178-min(27,9+22*np.exp(-((x-90)/42)**2)):
        dot(x,y,rng.uniform(.13,.39),"#ffb84c",1.65)
for x in np.arange(12,387,4.5):
    deck = 177-(x-25)*.024
    dot(x,deck-1,.42,"#ffdc86",1.5)
    if 192<=x<=348: dot(x,deck-39*(1-((x-270)/78)**2)-.75,.49,"#ffe8a9")
    if 125<x<339:
        for _ in range(4):
            dot(x+rng.uniform(-2,2),rng.uniform(186,207),.16,(100,73,35),rng.uniform(2,11))
for _ in range(94):
    y=rng.uniform(185,227); x=rng.normal(291,6+(y-185)/7)
    dot(x,y,.19,(117,105,65),rng.uniform(2,17))
glow = np.asarray(bulbs.filter(ImageFilter.GaussianBlur(2.9)))
plate = np.asarray(canvas).astype("float32") + np.asarray(bulbs) + glow*.23
plate[distance<19.5]=[255,244,207]
night = Image.fromarray(np.uint8(np.clip(plate,0,255)))
buf=BytesIO();night.save(buf,format="WEBP",quality=90,method=6)
encoded=b64encode(buf.getvalue()).decode("ascii")
file=base/"index.html"
source=file.read_text(encoding="utf-8")
marker="<!-- night-plate -->"
block=marker+"<style>:root[data-theme=dark]{--river:url(\"data:image/webp;base64,"+encoded+"\")}</style>"+marker
if marker in source:
    before,_,after=source.split(marker)
    source=before+block+after
else:
    assert source.count("</head>")==1
    source=source.replace("</head>",block+chr(10)+"</head>")
file.write_text(source,encoding="utf-8",newline="\n")
print("Night plate:",night.size,len(buf.getvalue()),"bytes")
