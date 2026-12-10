# Bakes the ground lab's texture library: CC0 ambientCG + Poly Haven (1K colour, 512 normal) and the
# old Birdies Unity ground set (colour only; a normal is derived from brightness).
import json, os, glob, numpy as np
from PIL import Image, ImageFilter
ACG='/tmp/gl/dl/acgx'; PH='/tmp/gl/dl/ph'; OLD='/mnt/user-data/uploads/birdies-unity/Assets/Resources/Birdies/Ground'; OUT='/tmp/gl/site/tex'
LIB={
 'Turf grass':{'Grass008':'Fine turf','Grass006':'Bright lawn','Grass005':'Bright lawn 2','Grass001':'Lawn, mixed','Grass002':'Dark lawn','Grass003':'Olive lawn','Grass007':'Patchy lawn','Grass004':'Coarse, seedy','leafy_grass':'Clover lawn'},
 'Wild grass':{'Ground037':'Grass and moss','rocky_terrain_02':'Alpine grass, stones','grass_ground':'Dry meadow','sparse_grass':'Sparse grass','withered_grass':'Dry fescue','forrest_ground_01':'Thin grass, twigs','Ground003':'Dirt and weeds'},
 'Sand':{'Ground093C':'White sand','Ground054':'Fine sand','Ground080':'Rippled sand','sand_01':'Pale sand','coast_sand_01':'Beach sand','dense_sand':'Dense sand','playground_sand':'Soft sand'},
 'Woods floor':{'forest_leaves_02':'Leaf litter','forest_leaves_04':'Pine needles, twigs','forest_ground_04':'Pine floor, stones','leaves_forest_ground':'Autumn leaves','forest_floor':'Scattered leaves','brown_mud_leaves_01':'Mud and clover','dry_decay_leaves':'Dry leaves'},
 'Desert and rock':{'dry_ground_rocks':'Desert pebbles','gravelly_sand':'Gravelly sand','rocky_trail':'Rocky trail','Ground085':'Rocky dirt','terrain_red_01':'Red gravel','red_laterite_soil_stones':'Red soil','dry_ground_01':'Cracked mud','Gravel022':'Gravel'},
 'Lake bed':{'coast_sand_05':'Dark silt','damp_beach_sand':'Damp sand'},
}
OLDSET={'fairway':'Fairway','green':'Green','collar_fringe':'Collar','tee_box':'Tee box','first_cut':'First cut','native_fescue':'Native fescue','plains_dry_links_fescue':'Links fescue','mountains_alpine_meadow':'Alpine meadow','florida_bermuda':'Bermuda','bunker_sand':'Bunker sand','florida_sandy_waste':'Sandy waste','forest_floor':'Forest floor','pine_needle_floor':'Pine needles'}
def save(c, n, id):
    c.convert('RGB').resize((1024,1024),Image.LANCZOS).save(f'{OUT}/{id}_c.jpg',quality=76,optimize=True)
    n.convert('RGB').resize((512,512),Image.LANCZOS).save(f'{OUT}/{id}_n.jpg',quality=82,optimize=True)
    av=c.convert('RGB').resize((1,1),Image.BOX).getpixel((0,0)); return '#%02x%02x%02x'%av
man=[]
for grp,items in LIB.items():
    for k,name in items.items():
        if os.path.isdir(f'{ACG}/{k}'):
            c=glob.glob(f'{ACG}/{k}/*_Color.jpg')[0]; n=glob.glob(f'{ACG}/{k}/*_NormalGL.jpg')[0]; by='ambientCG'
        else: c=f'{PH}/{k}_c.jpg'; n=f'{PH}/{k}_n.jpg'; by='Poly Haven'
        id=k.lower(); man.append({'id':id,'name':name,'group':grp,'src':by,'avg':save(Image.open(c),Image.open(n),id)})
for k,name in OLDSET.items():
    p=f'{OLD}/{k}.png'
    if not os.path.exists(p): continue
    im=Image.open(p).convert('RGB').resize((1024,1024),Image.LANCZOS)
    h=np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(1.2)),dtype=np.float32)/255
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))*3; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*3
    nz=np.ones_like(h); l=np.sqrt(gx*gx+gy*gy+1)
    nrm=np.stack([(-gx/l)*.5+.5,(gy/l)*.5+.5,(nz/l)*.5+.5],-1)
    id='old_'+k; man.append({'id':id,'name':name,'group':'Old Birdies set','src':'Birdies Unity (derived normal)','avg':save(im,Image.fromarray((nrm*255).astype(np.uint8)),id)})
json.dump(man,open('/tmp/gl/site/library.json','w'))
print(len(man))
