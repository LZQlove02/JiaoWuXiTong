from PIL import Image,ImageDraw,ImageColor, ImageFilter
import numpy as np, math as m, random as R, base64
from pathlib import Path
p=Path(__file__).resolve().parent
R.seed(991); rnd=R.uniform; pick=R.choice
S=6; W=390; H=248; size=(S*W,S*H)
def rgb(col): return ImageColor.getrgb("#"+col) if isinstance(col,str) else col
def mix(c1,c2,t):return tuple(round(a+(b-a)*t) for a,b in zip(rgb(c1),rgb(c2)))
def pt(x,y):return round(x*S),round(y*S)
def box(x,y,r,b):return (*pt(x,y),*pt(r,b))
def oval(x,y,w,h,c):d.ellipse(box(x-w,y-h,x+w,y+h),fill=rgb(c))
def rec(x,y,r,b,c):d.rectangle(box(x,y,r,b),fill=rgb(c))
def poly(pts,c): d.polygon([pt(*v) for v in pts],fill=rgb(c))
def line(pts,c,w=.3):d.line([pt(*v) for v in pts],fill=rgb(c),width=max(1,round(w*S)),joint="curve")
def vertical(colors):
    a=np.array([np.interp(np.linspace(0,H,H*S),[x for x,c in colors],[rgb(c)[i] for x,c in colors]) for i in range(3)]).T
    return Image.fromarray(np.repeat(a[:,None,:],S*W,axis=1).astype("uint8"))
im=vertical([(0,"aedaff"),(62,"c5e8ff"),(132,"f6f8e9"),(177,"ffe5b4"),(248,"b9f3fe")]);d=ImageDraw.Draw(im)
def light(x,y,r,c,a):
    Y,X=np.ogrid[:H*S,:W*S];mask=Image.fromarray(np.uint8(255*a*np.clip(1-((X-x*S)**2+(Y-y*S)**2)/(r*S)**2,0,1)**2))
    im.paste(rgb(c),(0,0,*size),mask)
light(30,100,200,"f5fcff",.60); light(302,124,105,"ffedbe",.94)
def cloud(x,y,width,sz,c):
    for i in range(95):
        t=rnd(-1,1); hh=(1-abs(t))**1.1*(1+.4*m.cos(t*14)+.25*m.sin(t*29))
        r=sz*rnd(.06,.48)*hh; ax=x+t*width; ay=y-r-sz*hh*rnd(.03,.39);oval(ax,ay,r*rnd(1.2,2.4),r,c)
        if i%2:oval(ax,y-r*.62,r*1.9,r*.65,c)
    oval(x,y,width,.6,c)
cloud(404,94,100,35,"fffcf0");cloud(367,99,47,10,"fffcf0");cloud(226,125,46,8,"fffdf1");cloud(5,135,94,19,"fffff4");cloud(105,144,53,9,"fffff7");cloud(178,61,31,5,"eaf6ff")
for j in range(70):
    x=rnd(0,410); y=rnd(62,146);
    if x>205 or y>125:oval(x,y,rnd(.6,16),rnd(.04,.29),pick(["fffbee","ffffff"]))
oval(291,118,21,21,"fffdda");oval(291,118,20.3,20.3,"ffbf50")
for j in range(115):
    dy=j*.34-19.5; x=(20**2-dy**2)**.5; line([(291-x,118+dy),(291+x,118+dy)],mix("ffb338","ffdc77",j/115),.45)
for x,y,w in [(313,122,21),(275,129,24),(250,130,14),(320,111,16)]:oval(x,y,w,.53,"fffae5")
def bird(x,y,z,a,c):
    def arm(k,l):return (x+z*(k*m.cos(a)-l*m.sin(a)),y+z*(k*m.sin(a)+l*m.cos(a)))
    poly([arm(*t) for t in [(-6,-2),(-3,-1.8),(-1,-1.4),(0,-.4),(1.4,-2.1),(4,-3.2),(6,-3.4),(2.4,-1.65),(.2,1.1),(-2,-.6)]],c)
for xy in [(218,97,.94,-.17),(239,88,.67,.2),(239,103,.47,-.22),(187,129,.45,-.13),(205,120,.36,.42)]:bird(*xy,"265d90")
# Distant limestone peaks, with independent contour, fold and light layers.
def hills(peaks,top,foot,shade,b=185):
    xx=np.arange(-2,W+2,.25); base=np.zeros_like(xx)
    for x,w,h,sk in peaks:
        t=(xx-x)/w; t=t+sk*np.abs(t)
        base=np.maximum(base,h*np.exp(-abs(t)**2.45))
    noise=sum(k*np.sin(xx*a+rnd(0,6)) for a,k in [(.09,1.3),(.23,.78),(.44,.7),(.77,.35),(1.18,.32),(2.3,.21),(6,.22)])
    yy=b-base-noise+np.array([rnd(-.4,.39) for i in xx]); outline=list(zip(xx,yy));
    mask=Image.new("L",size);ImageDraw.Draw(mask).polygon([pt(*v) for v in outline]+[pt(W+2,b+10),pt(-2,b+10)],255)
    layer=vertical([(0,top),(min(yy),top),(b+3,foot)]);im.paste(layer,(0,0),mask)
    for i in range(2,len(xx)-2):
        x=xx[i];y=yy[i]; slope=(yy[min(i+14,len(xx)-1)]-yy[max(i-14,0)])/7
        if x>291:slope*=-1
        if slope<-.18 and R.random()<.77:
            co=mix(top,shade,rnd(.07,.43));l=(b-y)*rnd(.1,.8);dx=l*.25*(1 if x>291 else -1)
            poly([(x,y+.6),(x+.32,y+.6),(x+dx,y+l)],co)
        if i%3==0:oval(x,y,.37,rnd(.24,1),top)
hills([(7,30,42,-.28),(48,23,32,0),(101,44,25,0),(177,17,36,-.18),(202,20,45,0),(228,15,54,.09),(248,21,41,-.27),(266,11,36,.05),(330,27,46,-.15),(365,36,59,0),(390,35,72,-.11)],"a4cddc","f9eacc","7daac9")
hills([(-4,35,47,.05),(52,21,16,.25),(138,27,26,-.2),(199,22,25,-.06),(213,20,30,.2),(259,25,24,-.3),(319,19,38,.1),(343,22,61,.08),(381,26,69,-.23)],"659fce","c2e4e5","3688bd")
hills([(6,18,29,-.09),(20,20,28,0),(108,14,17,-.11),(143,21,12,0),(215,30,21,.09),(280,22,14,-.3),(346,21,33,-.11),(382,39,53,-.25)],"307eaf","90c9dc","1d5787")
def tower(x,y,w,h,f,s):
    rec(x,y-h,x+w,y,f);rec(x,y-h,x+w*.33,y,s);rec(x+.18*w,y-h-.8,x+.79*w,y-h,s)
    if R.random()<.26:line([(x+.55*w,y-h-2.4),(x+.55*w,y-h)],s,.24)
    for v in np.arange(y-h+1,y,1.73):
        if w<5:line([(x+w*.38,v),(x+w*.88,v)],s,.3)
        else:
            for k in np.arange(x+w*.4,x+w*.92,1.6):rec(k,v,k+.61,v+.68,s)
    if w>7:rec(x,y-h,x+w,y-h+.67,f)
for i in range(120):
    x=rnd(0,390);h=rnd(2,9)+14*m.exp(-((x-89)/37)**2);w=rnd(2,6.8)
    tower(x,181,w,h,pick(["ffeacb","cbe6ed","fff7db","b5d7dd"]),pick(["7ab3cd","6a9ec2"]))
for x,h,w in [(61,26,8),(111,29,7),(121,22,8),(83,32,8),(70,17,6),(139,19,9),(45,14,8),(250,16,7),(254,11,4),(268,13,5)]:tower(x,183,w,h,"fff3d8","5896be")
for j in range(650):
    x=rnd(-2,394);sz=rnd(.45,2.9); oval(x,rnd(179,183),sz*1.4,sz,pick(["307fab","409bb0","468ab4","82c8ac"]))
rec(0,183,390,186,"347cb0")
water=vertical([(0,"efffff"),(185,"90d9e7"),(209,"4ca8dc"),(239,"378ed7"),(248,"d0eff8")]);im.paste(water.crop((0,185*S,W*S,H*S)),(0,185*S))
light(291,214,64,"ffdf9d",.43)
for j in range(1000):
    x=rnd(-4,397);y=rnd(185,236); ww=rnd(.12,6.4); col=pick(["84d5ea","439fc6","bceae9","67bbdc","55b1d7"]);
    if abs(x-291)<rnd(6,28):col=pick(["ffedb4","fffae3","ffdc8c"])
    oval(x,y,ww,rnd(.09,.44),col)
for x in list(range(32,201,36))+[348,384]:
    y=187+abs(x-140)*.022;
    poly([(x-4,170),(x+5,170),(x+2,180),(x+2,y),(x-2,y),(x-2,180)],"276093");rec(x-1.1,172,x+2,y,"8daec5");rec(x+1,172,x+2,y,"ffe1a7");rec(x-3,y-1,x+3,y,"276093")
    for i in range(12):oval(x+rnd(-1.3,1.3),y+i*.43,2+i*.14,.19,"5097bc")
# Double arch over the river, cream suspension wires beside vermilion steel.
def deck(x):return 177-(x-25)*.024
def arch(x,k):return deck(x)-39*(1-((x-270-k)/78)**2)
for k in [-8,0]:
    for x in np.arange(192+k,349+k,6):line([(x,arch(x,k)),(x,deck(x))],"b36c57" if k else "fff5cb",.43)
    curve=[(x,arch(x,k)) for x in np.arange(192+k,348.2+k,.6)]
    line(curve,"a75444" if k else "c5493b",2.7); line([(x,y-.8) for x,y in curve],"ffb24e" if k else "ff8742",1.55);line([(x,y-1.36) for x,y in curve],"fff3ad",.43)
    if k:
        for x in np.arange(201,345,8):line([(x+k,arch(x+k,k)),(x,arch(x,0))],"e47844",.88)
for off,w,c in [(3.7,.9,"fbecc6"),(2,3.2,"164b7c"),(1,1,"fc9542"),(-.31,.64,"fff5cf"),(-1.05,.38,"255486")]:line([(10,deck(10)+off),(400,deck(400)+off)],c,w)
for x in range(15,400,6):line([(x,deck(x)-.3),(x,deck(x)-1.07)],"224c76",.3)
for x in range(24,390,18):line([(x,deck(x)-.3),(x,deck(x)-3.2),(x+1.3,deck(x)-3.6)],"124577",.24)
for x in [116,147,179,240,302,316]:rec(x,deck(x)-2.22,x+rnd(2.1,5.4),deck(x)-1,"fffcdd")
for x in range(5,405,36):
    if 201<x<332: continue
    for j in range(7):oval(x+14+rnd(-9,12),rnd(192,195),rnd(1,6),.18,"cceeed")
def boat(x,y,s):
    oval(x-s*.9,y+1.2,s*1.95,.5,"fffbe1");poly([(x-s,y-2),(x+s,y-2.5),(x+s*.7,y),(x-.87*s,y)],"1e5280");rec(x-.7*s,y-4,x+.56*s,y-1.66,"fff2cb");rec(x-.8*s,y-5,x+.6*s,y-4,"fb8432")
    for u in np.arange(x-s*.65,x+s*.65,1.9):rec(u,y-3.6,u+1.15,y-2.51,"40729a")
boat(169,198,9);boat(256,189,5)
for k in range(1800):
    x=rnd(-3,145);y=181+.0023*(x-48)**2; r=rnd(.4,4); y0=y-rnd(0,12*(1-x/145));oval(x,y0,r,r,pick(["3ba18e","2d8790","2b789d","167288","52b494"]))
    if k%3==0:oval(x,y0-r*.84,r*.7,r*.42,"83c780")
line([(0,188),(100,190),(145,198),(67,194),(0,193)],"156993",2)
def foliage(left):
    for i in range(1200):
        t=rnd(-.07,1);x=96*t if left else 393-60*t;y=(183 if left else 141)+t*46+rnd(-6,25)+m.sin(t*14)*5; r=rnd(1,6);
        oval(x,y,r,r*1.1,pick(["0b4e85","145e8c","095277","0d7581"]))
        if i%3==0:oval(x+1,y-r*.87,r*.95,r*.62,pick(["2c9c8c","11838c","2c89a0"]))
        if i%7==0:oval(x+1,y-r*.9,r*.5,r*.34,"78bd76")
foliage(True); foliage(False)
for xx,yy,s in [(0,156,1.1),(34,191,.63),(370,154,1.1),(386,120,1),(398,105,1.4),(351,184,.49)]:
    line([(xx+8,216),(xx+2,yy+12),(xx+1,yy-10)],"154e66",s*1.6)
    for i in range(170):
        a=rnd(0,6.29);l=rnd(.1,1)**.45; x=xx+l*m.sin(a)*s*12;y=yy+l*m.cos(a)*s*20
        color=pick(["0d6083","166b83","0b4e6e"]) if (x-xx)*(-1 if xx>200 else 1)<1 else pick(["2c9d86","178683","349c74","73bc73"])
        oval(x,y,rnd(.82,3.2)*s,rnd(1,4)*s,color)
        if i%5==0:oval(x+1,y-2,s*1.5,s*.55,"9dc45b")
# High resolution fine screenprint grain, not a CSS overlay.
im=im.resize((1560,992),Image.Resampling.LANCZOS)
a=np.asarray(im).astype(float);grain=np.random.default_rng(308).normal(0,1.72,(992,1560,1));im=Image.fromarray(np.clip(a+grain,0,255).astype("uint8"))
import io, textwrap
buf=io.BytesIO(); im.resize((1170,744),Image.Resampling.LANCZOS).save(buf,format="WEBP",quality=92,method=6)
(p/"art.txt").write_text(textwrap.fill(base64.b64encode(buf.getvalue()).decode(),width=120))
