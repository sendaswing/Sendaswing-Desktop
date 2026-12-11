import math, random, json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
SRC='/tmp/tex'; OUT='/tmp/treegen2/tex'; os.makedirs(OUT,exist_ok=True)
def sprites(col_path, a_path, minarea=1200, border=False, maxfrac=0.18):
    col=Image.open(col_path).convert('RGB'); op=np.array(Image.open(a_path).convert('L').resize(col.size))
    lab,n=ndimage.label(op>110); H,W=op.shape; out=[]
    for i,sl in enumerate(ndimage.find_objects(lab)):
        m=(lab[sl]==i+1); area=m.sum()
        if area<minarea or area>maxfrac*W*H: continue
        if border and (sl[0].start==0 or sl[1].start==0 or sl[0].stop>=H or sl[1].stop>=W): continue
        a=np.where(m,op[sl],0).astype(np.uint8)
        c=col.crop((sl[1].start,sl[0].start,sl[1].stop,sl[0].stop)).convert('RGBA'); c.putalpha(Image.fromarray(a)); out.append(c)
    return out
def acg(n): return sprites(f'{SRC}/{n}/{n}_1K-JPG_Color.jpg',f'{SRC}/{n}/{n}_1K-JPG_Opacity.jpg')
def ph(n): return sprites(f'{SRC}/ph/{n}_diff.png',f'{SRC}/ph/{n}_alpha.png',minarea=2500,border=True)
def bright(im,f):
    a=np.array(im).astype(float); a[...,:3]*=f; return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
def paste_rot(cv,leaf,x,y,ang,size):
    s=size/max(leaf.size); lf=leaf.resize((max(1,int(leaf.width*s)),max(1,int(leaf.height*s))),Image.LANCZOS)
    w,h=lf.size; pad=Image.new('RGBA',(w,h*2),(0,0,0,0)); pad.paste(lf,(0,0))
    r=pad.rotate(-ang,resample=Image.BICUBIC,expand=True); cv.alpha_composite(r,(int(x-r.width/2),int(y-r.height/2)))
def twig(d,pts,w,col=(78,60,40,255)):
    for i in range(len(pts)-1): d.line([pts[i],pts[i+1]],fill=col,width=max(2,int(w*(1-i/len(pts)))))
def normalize(cv,target):
    a=np.array(cv).astype(float); m=a[...,3]>128
    if m.sum()==0: return cv
    lum=(a[...,0]*.3+a[...,1]*.59+a[...,2]*.11)[m].mean(); a[...,:3]*=min(2.2,target/lum)
    return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
def coverage(cv): return (np.array(cv.split()[-1])>128).mean()
S=1024
def broad(L,seed,lsize,spread=1.0,cover=.42,maxn=220,rot=0):
    random.seed(seed); L=[l.rotate(rot,expand=True) for l in L] if rot else L
    cv=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(cv)
    main=[(S/2+random.uniform(-10,10),S-4)]
    for i in range(1,9): x,y=main[-1]; main.append((x+random.uniform(-25,25),y-S*.085))
    sides=[]
    for k in range(5):
        i=random.randint(2,7); x,y=main[i]; sd=1 if k%2 else -1; pts=[(x,y)]
        for j in range(4): px,py=pts[-1]; pts.append((px+sd*S*.07*spread,py-S*.045+random.uniform(-15,15)))
        sides.append(pts)
    twig(d,main,14); [twig(d,s,8) for s in sides]
    anchors=main[2:]+[p for s in sides for p in s[1:]]
    n=0
    while n<maxn and (n%10 or coverage(cv)<cover):
        x,y=random.choice(anchors); y2=y
        ang=math.degrees(math.atan2(x-S/2,S*.9-y+1))*1.3+random.uniform(-45,45)
        paste_rot(cv,bright(random.choice(L),random.uniform(.75,1.1)*(.8+.3*n/maxn)),x,y,ang,random.uniform(*lsize)); n+=1
    return cv
def needle(L,seed,rot=90,count=22,sz=(380,560)):
    random.seed(seed); L=[l.rotate(rot,expand=True) for l in L] if rot else L
    cv=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(cv); twig(d,[(S/2,S-4),(S/2+8,S*.55),(S/2-6,S*.12)],12)
    items=[]
    for k in range(count):
        t=random.uniform(0,.95); y=S-4-t*(S*.85); x=S/2+random.uniform(-10,10); sd=1 if k%2 else -1
        items.append((y,x,sd*random.uniform(35,75)*(1-t*.5),random.uniform(*sz)*(1-.45*t)))
    items.append((S*.25,S/2,0,sz[1]*.95)); items.sort(key=lambda t:-t[0])
    for y,x,a,s in items: paste_rot(cv,bright(random.choice(L),random.uniform(.75,1.15)),x,y,a,s)
    return cv
def strand(L,seed,lsize=(110,160)):
    random.seed(seed); cv=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(cv)
    for k in range(3):
        x0=S/2+(k-1)*S*.22; pts=[(x0,S-4)]
        for i in range(1,10): px,py=pts[-1]; pts.append((px+random.uniform(-14,14),py-S*.098))
        twig(d,pts,7)
        for i in range(1,len(pts)):
            for sd in (-1,1):
                x,y=pts[i]; paste_rot(cv,bright(random.choice(L),random.uniform(.8,1.1)),x,y+random.uniform(-20,20),sd*random.uniform(12,32),random.uniform(*lsize))
    return cv
CARDS=[
 # id, name, group, builder, target lum
 ('oak','Oak','Green broadleaf',lambda:broad(acg('LeafSet016'),1,(150,220)),95),
 ('maple','Maple','Green broadleaf',lambda:broad(acg('LeafSet010'),2,(190,260)),100),
 ('round','Cottonwood','Green broadleaf',lambda:broad(acg('LeafSet024'),5,(140,200)),95),
 ('poplar','Poplar','Green broadleaf',lambda:broad(acg('LeafSet014'),3,(130,190)),92),
 ('acacia','Acacia','Green broadleaf',lambda:broad(acg('LeafSet022'),4,(80,120),1.4,.36),88),
 ('birch','Birch','Green broadleaf',lambda:broad(acg('LeafSet001'),6,(100,150)),95),
 ('linden','Linden','Green broadleaf',lambda:broad(acg('LeafSet004'),7,(140,200)),85),
 ('hornbeam','Hornbeam','Green broadleaf',lambda:broad(acg('LeafSet003'),8,(130,190)),95),
 ('elm','Elm','Green broadleaf',lambda:broad(acg('LeafSet005'),9,(150,230)),90),
 ('aspen','Aspen','Green broadleaf',lambda:broad(acg('LeafSet009'),10,(110,160)),105),
 ('magnolia','Magnolia','Green broadleaf',lambda:broad(acg('LeafSet018'),11,(220,300)),110),
 ('lilac','Lilac','Green broadleaf',lambda:broad(acg('LeafSet023'),12,(140,200)),100),
 ('sweetgum','Sweetgum','Green broadleaf',lambda:broad(acg('LeafSet029'),13,(140,200)),100),
 ('olive','Olive','Green broadleaf',lambda:broad(acg('LeafSet002'),14,(140,210),1.2),95),
 ('willow','Willow strands','Green broadleaf',lambda:strand(acg('LeafSet013'),15),95),
 ('ivy','Ivy','Green broadleaf',lambda:broad(acg('LeafSet017'),16,(130,190)),85),
 ('maple_fall','Maple, autumn','Autumn',lambda:broad(acg('LeafSet027'),20,(160,220)),125),
 ('maple_mix','Maple, autumn mix','Autumn',lambda:broad(acg('LeafSet028'),21,(140,200)),115),
 ('maple_yellow','Maple, yellow','Autumn',lambda:broad(acg('LeafSet021'),22,(160,220)),135),
 ('oak_fall','Oak, autumn','Autumn',lambda:broad(acg('LeafSet012'),23,(150,220),1,.42,220,90),115),
 ('redoak_fall','Red oak, autumn','Autumn',lambda:broad(acg('LeafSet030'),24,(140,200),1,.42,220,90),105),
 ('beech_yellow','Beech, yellow','Autumn',lambda:broad(acg('LeafSet007'),25,(140,200),1,.42,220,90),140),
 ('beech_orange','Beech, orange','Autumn',lambda:broad(acg('LeafSet008'),26,(140,200),1,.42,220,90),115),
 ('beech_brown','Beech, brown','Autumn',lambda:broad(acg('LeafSet011'),27,(150,210)),95),
 ('copper_beech','Copper beech','Autumn',lambda:broad(acg('LeafSet015'),28,(150,210)),90),
 ('elm_fall','Elm, autumn','Autumn',lambda:broad(acg('LeafSet006'),29,(140,200),1,.42,220,90),110),
 ('needle','Spruce needles','Needles',lambda:needle(acg('LeafSet019'),3),85),
 ('fir','Fir twigs','Needles',lambda:needle(ph('fir_tree_01__twig'),31,0,22,(320,480)),85),
 ('longpine','Long-needle pine','Needles',lambda:needle(ph('pine_tree_01__twig'),32,0,24,(330,500)),90),
 ('tropical','Tropical (pachira)','Tropical and desert',lambda:broad(ph('pachira_aquatica_01__leaves'),40,(220,300)),85),
 ('island','Island tree','Tropical and desert',lambda:broad(ph('island_tree_01__leaves'),41,(170,240),1,.42,220,0),90),
 ('mesquite','Mesquite (fern-leaf)','Tropical and desert',lambda:broad(ph('jacaranda_tree__leaves'),42,(260,360)),95),
]
man=[]
import sys
only=sys.argv[1:] 
for cid,name,grp,fn,tgt in CARDS:
    if only and cid not in only: man.append({'id':cid,'name':name,'group':grp}); continue
    cv=normalize(fn(),tgt); cv.save(f'{OUT}/leaf_{cid}.webp',quality=88,method=5)
    man.append({'id':cid,'name':name,'group':grp}); print(cid, os.path.getsize(f'{OUT}/leaf_{cid}.webp')//1000,'KB')
man.append({'id':'frond','name':'Palm frond (drawn)','group':'Tropical and desert'})
json.dump(man,open('/tmp/build/leaves.json','w'))
