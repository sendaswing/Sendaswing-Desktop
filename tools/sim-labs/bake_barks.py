import os, json, math, glob
import numpy as np
from PIL import Image, ImageFilter
SRC='/tmp/tex'; OUT='/tmp/treegen2/tex'
ACG={'Bark001':'Forest brown','Bark002':'Dark smooth','Bark003':'Dark smooth 2','Bark004':'Light smooth','Bark005':'Pale smooth','Bark006':'Dark brown','Bark007':'Light rough','Bark008':'Mossy brown','Bark009':'Smooth grey','Bark010':'Rough green','Bark011':'Grey moss','Bark012':'Oak','Bark013':'Green moss','Bark014':'Fir','Bark015':'Layered old','Bark016':'Mossy'}
man=[]
def save(id,name,grp,c,n):
    c.convert('RGB').resize((1024,1024),Image.LANCZOS).save(f'{OUT}/bark_{id}_c.jpg',quality=76)
    n.convert('RGB').resize((512,512),Image.LANCZOS).save(f'{OUT}/bark_{id}_n.jpg',quality=80)
    man.append({'id':id,'name':name,'group':grp})
for k,v in ACG.items():
    save(k.lower(),v,'ambientCG',Image.open(f'{SRC}/{k}/{k}_1K-JPG_Color.jpg'),Image.open(f'{SRC}/{k}/{k}_1K-JPG_NormalGL.jpg'))
for f in sorted(glob.glob(f'{SRC}/ph/bark__*_c.jpg')):
    t=os.path.basename(f)[6:-6]; name=t.replace('_',' ').capitalize()
    save(t,name,'Poly Haven',Image.open(f),Image.open(f.replace('_c.jpg','_n.jpg')))
# birch: from pale smooth, desaturate, brighten, lenticels
rng=np.random.default_rng(7)
b=np.array(Image.open(f'{SRC}/Bark005/Bark005_1K-JPG_Color.jpg').convert('L')).astype(float)
b=(b-b.mean())*0.5+215
img=np.stack([b,b,b*0.97],-1)
from PIL import ImageDraw
im=Image.fromarray(np.clip(img,0,255).astype(np.uint8)); d=ImageDraw.Draw(im)
for i in range(220):
    x=rng.uniform(0,1024); y=rng.uniform(0,1024); w=rng.uniform(15,80); h=rng.uniform(1.5,4); g=int(rng.uniform(30,80))
    d.ellipse([x,y,x+w,y+h],fill=(g,g,g))
for i in range(12):
    x=rng.uniform(0,1024); y=rng.uniform(0,1024); w=rng.uniform(30,120); h=rng.uniform(5,14); g=int(rng.uniform(40,90))
    d.ellipse([x,y,x+w,y+h],fill=(g,g-5,g-10))
for dx in (-1024,0,1024):  # crude wrap by tiling blend is skipped; accept seams
    pass
im=im.filter(ImageFilter.GaussianBlur(0.8))
save('birch','Birch (white)','Generated',im,Image.open(f'{SRC}/Bark005/Bark005_1K-JPG_NormalGL.jpg'))
# cactus: vertical ribs
x=np.arange(1024)[None,:]; y=np.arange(1024)[:,None]
rib=np.cos(x/1024*math.pi*2*4)  # 4 ribs per tile
base=np.stack([70+30*rib,120+35*rib,60+20*rib],-1)+rng.normal(0,6,(1024,1024,1))
sp=np.zeros((1024,1024)); 
for k in range(4):
    cx=int((k+0.5)/4*1024)
    for yy in range(8,1024,40): sp[yy:yy+5,cx-3:cx+3]=1
base=base*(1-sp[...,None])+sp[...,None]*np.array([225,215,170])
Image.fromarray(np.clip(base,0,255).astype(np.uint8)).save(f'{OUT}/bark_cactus_c.jpg',quality=80)
nx=-np.sin(x/1024*math.pi*2*4)*0.6+np.zeros((1024,1)); nz=np.sqrt(1-nx**2)
nm=np.stack([(nx*0.5+0.5)*255,np.full_like(nx,128),nz*255],-1)
Image.fromarray(nm.astype(np.uint8)).resize((512,512)).save(f'{OUT}/bark_cactus_n.jpg',quality=85)
man.append({'id':'cactus','name':'Cactus skin','group':'Generated'})
json.dump(man,open('/tmp/build/barks.json','w')); print(len(man))
