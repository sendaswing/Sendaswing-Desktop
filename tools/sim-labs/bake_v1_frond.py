import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
from scipy import ndimage
SRC='/tmp/tex'; OUT='/tmp/treegen/tex'
def leaves(name, minarea=1500):
    col=Image.open(f'{SRC}/{name}/{name}_1K-JPG_Color.jpg').convert('RGB')
    op=np.array(Image.open(f'{SRC}/{name}/{name}_1K-JPG_Opacity.jpg').convert('L'))
    lab,n=ndimage.label(op>100)
    out=[]
    for i,sl in enumerate(ndimage.find_objects(lab)):
        m=(lab[sl]==i+1)
        if m.sum()<minarea: continue
        a=np.where(m, op[sl],0).astype(np.uint8)
        c=col.crop((sl[1].start,sl[0].start,sl[1].stop,sl[0].stop)).convert('RGBA')
        c.putalpha(Image.fromarray(a))
        out.append(c)
    return out
def tint(im,f):
    r,g,b,a=im.split(); rgb=Image.merge('RGB',(r,g,b)); rgb=ImageEnhance.Brightness(rgb).enhance(f)
    o=rgb.convert('RGBA'); o.putalpha(a); return o
def paste_rot(canvas, leaf, x, y, ang_deg, size):
    # leaf: base (stem) at bottom centre, tip up. place base at (x,y), pointing ang (0=up, cw positive)
    s=size/max(leaf.size); lf=leaf.resize((max(1,int(leaf.width*s)),max(1,int(leaf.height*s))),Image.LANCZOS)
    w,h=lf.size; pad=Image.new('RGBA',(w,h*2),(0,0,0,0)); pad.paste(lf,(0,0))  # base at centre of pad
    r=pad.rotate(-ang_deg,resample=Image.BICUBIC,expand=True)
    canvas.alpha_composite(r,(int(x-r.width/2),int(y-r.height/2)))
def twig(draw,pts,w,col=(78,60,40,255)):
    for i in range(len(pts)-1):
        ww=max(2,int(w*(1-i/len(pts))))
        draw.line([pts[i],pts[i+1]],fill=col,width=ww)
def broadleaf_cluster(name, fname, seed=1, nleaf=34, lsize=(150,230), spread=1.0, bright=(0.7,1.1)):
    random.seed(seed); L=leaves(name)
    S=1024; cv=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(cv)
    # main twig from bottom centre upward with side twigs
    main=[(S/2+random.uniform(-10,10), S-4)]
    for i in range(1,9):
        x,y=main[-1]; main.append((x+random.uniform(-25,25), y-S*0.085))
    sides=[]
    for k in range(5):
        i=random.randint(2,7); x,y=main[i]; side=1 if k%2 else -1
        pts=[(x,y)]
        for j in range(4):
            px,py=pts[-1]; pts.append((px+side*S*0.07*spread, py-S*0.045+random.uniform(-15,15)))
        sides.append(pts)
    twig(d,main,14); [twig(d,s,8) for s in sides]
    anchors=main[2:]+[p for s in sides for p in s[1:]]
    order=[]
    for k in range(nleaf):
        x,y=random.choice(anchors); order.append((y,x))
    order.sort(key=lambda t:-t[0])
    for idx,(y,x) in enumerate(order):
        ang=math.degrees(math.atan2(x-S/2, S*0.9-y+1))*1.3+random.uniform(-45,45)
        b=random.uniform(*bright)*(0.8+0.25*idx/len(order))
        paste_rot(cv,tint(random.choice(L),b),x,y,ang,random.uniform(*lsize))
    cv.save(f'{OUT}/{fname}.png',optimize=True); return cv
def needle_cluster(fname, seed=3):
    random.seed(seed); L=leaves('LeafSet019',3000)
    # sprigs are horizontal in the atlas (base left). rotate to point up
    L=[l.rotate(90,expand=True) for l in L]
    S=1024; cv=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(cv)
    main=[(S/2,S-4),(S/2+8,S*0.55),(S/2-6,S*0.12)]
    twig(d,main,12)
    items=[]
    for k in range(22):
        t=random.uniform(0.0,0.95); y=S-4-t*(S*0.85); x=S/2+random.uniform(-10,10)
        side=1 if k%2 else -1; ang=side*random.uniform(35,75)*(1-t*0.5)
        items.append((y,x,ang,random.uniform(380,560)*(1-0.45*t)))
    items.append((S*0.25,S/2,0,520))
    items.sort(key=lambda t:-t[0])
    for i,(y,x,ang,sz) in enumerate(items):
        paste_rot(cv,tint(random.choice(L),random.uniform(0.75,1.15)),x,y,ang,sz)
    cv.save(f'{OUT}/{fname}.png',optimize=True)
def palm_frond(fname, seed=5):
    random.seed(seed); W,H=512,1024
    cv=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(cv)
    n=64
    for side in (-1,1):
        for i in range(n):
            t=(i+0.5)/n; y=H-30-t*(H-50)
            L=(W*0.48)*math.sin(math.pi*min(1,(t*1.05)))**0.6*(1-0.25*t)
            if L<8: continue
            ang=math.radians(55+random.uniform(-6,6)+t*15)
            x2=W/2+side*L*math.sin(ang); y2=y-L*math.cos(ang)
            g=random.uniform(0.78,1.08)
            c=(int(88*g),int(128*g),int(52*g),255)
            # leaflet as tapered polygon
            wd=22*(1-0.4*t)
            nx,ny=math.cos(ang)*wd/2, side*math.sin(ang)*wd/2
            mx,my=(W/2+x2)/2,(y+y2)/2
            d.polygon([(W/2,y),(mx-ny*0+nx*0, my),(x2,y2)],fill=c)
            d.polygon([(W/2,y+wd*0.9),(mx+side*0, my+wd),(x2,y2)],fill=c)
            d.line([(W/2,y),(x2,y2)],fill=(int(70*g),int(102*g),int(40*g),255),width=2)
    d.line([(W/2,H),(W/2,20)],fill=(150,140,80,255),width=12)
    cv=cv.filter(ImageFilter.SMOOTH)
    cv.save(f'{OUT}/{fname}.png',optimize=True)
def bark(name,fname,q=80):
    Image.open(f'{SRC}/{name}/{name}_1K-JPG_Color.jpg').convert('RGB').save(f'{OUT}/{fname}_c.jpg',quality=q)
    Image.open(f'{SRC}/{name}/{name}_1K-JPG_NormalGL.jpg').convert('RGB').resize((512,512),Image.LANCZOS).save(f'{OUT}/{fname}_n.jpg',quality=85)
def palm_bark():
    im=np.array(Image.open(f'{SRC}/Bark007/Bark007_1K-JPG_Color.jpg').convert('RGB')).astype(float)
    h=im.shape[0]; y=np.arange(h)[:,None]
    band=0.62+0.38*np.clip(np.abs(np.sin(y/h*math.pi*6)),0,1)**0.35
    im=im*band[...,None]*np.array([1.05,0.95,0.8])
    Image.fromarray(np.clip(im,0,255).astype(np.uint8)).save(f'{OUT}/palm_c.jpg',quality=80)
    nm=np.array(Image.open(f'{SRC}/Bark007/Bark007_1K-JPG_NormalGL.jpg').convert('RGB')).astype(float)
    g=np.cos(y/h*math.pi*12)*60
    nm[...,1]=np.clip(nm[...,1]+g,0,255)
    Image.fromarray(nm.astype(np.uint8)).resize((512,512)).save(f'{OUT}/palm_n.jpg',quality=85)
broadleaf_cluster('LeafSet016','oak',1,nleaf=58,lsize=(150,220))
broadleaf_cluster('LeafSet010','maple',2,nleaf=44,lsize=(190,260),bright=(0.8,1.02))
broadleaf_cluster('LeafSet014','poplar',3,nleaf=64,lsize=(130,190),bright=(0.6,0.9))
broadleaf_cluster('LeafSet022','acacia',4,nleaf=150,lsize=(80,120),spread=1.4,bright=(0.75,1.0))
broadleaf_cluster('LeafSet024','round',5,nleaf=58,lsize=(140,200),bright=(0.65,0.95))
needle_cluster('needle')
palm_frond('frond')
bark('Bark014','pine'); bark('Bark012','oak'); bark('Bark001','maple'); bark('Bark007','acacia'); bark('Bark004','smooth')
palm_bark()
