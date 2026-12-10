# Bakes CC0 rock + cover textures for the rock generator.
# Sources: ambientCG 1K-JPG zips (extracted to SRC_ACG/<id>/) and Poly Haven 1k Diffuse + nor_gl jpgs (SRC_PH/<id>_c.jpg/_n.jpg).
import json, os
from PIL import Image
SRC_ACG='/tmp/rg/dl/acgx'; SRC_PH='/tmp/rg/dl/ph'; OUT='/tmp/rockgen/tex'
ROCKS={
 'Grey stone':{'Rock001':'Flat grey, moss flecks','Rock002':'Flat grey','Rock005':'Rough grey','Rock010':'Grey cliff','Rock013':'Dark grey cliff','Rock014':'Grey cliff, moss','Rock016':'Slate grey','Rock022':'Layered grey','Rock023':'Cracked grey','Rock024':'Smooth grey','Rock030':'Granite cliff','Rock032':'Fine grey','Rock034':'Weathered grey','Rock043L':'Speckled granite','Rock045':'Jagged grey','Rock048':'Pitted grey','Rock050':'Slate','Rock058':'Blue slate','Rock060':'Veined grey','Rock062':'Eroded grey','rock_01':'Fine grey 2','rock_surface':'Grey surface','marble_rock_01':'Cracked marble'},
 'Pale limestone':{'Rock004':'Pale limestone','Rock017':'White cliff','Rock018':'White cliff 2','Rock019':'Chalk bands','Rock021':'Wet pale','Rock026':'Limestone crag','Rock027':'Limestone shards','Rock042L':'Beige smooth','Rock046L':'Lichen granite','marble_rock_02':'Pale marble','rock_boulder_dry':'Dry boulder'},
 'Dark and volcanic':{'Rock006':'Basalt rough','Rock007':'Basalt rough 2','Rock008':'Basalt rough 3','Rock012':'Black, moss','Rock020':'Dark wet','Rock031':'Black cliff','Rock033':'Black veined','Rock035':'Blue-black basalt','Rock037':'Black gneiss','Rock041':'Dark smooth','Rock047':'Dark rough','dark_rock':'Dark rock','dark_rock_02':'Dark rock 2','seaside_rock':'Seaside rock','lichen_rock':'Dark lichen','rock_face_04':'Dark rubble face'},
 'Warm and desert':{'Rock003':'Beige rough','Rock009':'Red desert','Rock029':'Red sandstone','Rock039':'Rust grey','Rock044':'Tan cliff','Rock049':'Brown cliff','Rock052':'Golden strata','Rock053':'Ochre','Rock055':'Ochre cliff','Rock056':'Golden ochre','Rock061':'Brown strata','cliff_side':'Banded sandstone','mossy_sandstone':'Sandstone','old_sandstone_02':'Old sandstone','quarry_wall':'Quarry wall','quarry_wall_02':'Quarry wall 2','rock_04':'Tan pitted','rock_05':'Pink granite','rock_06':'Orange desert','rock_08':'Dusty tan','rock_2':'Pale tan','rock_3':'Gritty brown','rock_boulder_cracked':'Cracked sandstone','rock_face':'Red-brown face','rock_face_03':'Brown face','rock_pitted_mossy':'Pitted salmon','sandstone_cracks':'Sandstone cracks','tiger_rock':'Tiger rock','worn_rock_natural_01':'Worn tan','rock_wall_02':'Mottled brown','rock_wall_03':'Pink weathered','rock_wall_05':'Brown weathered','marble_rock_03':'Fractured brown'},
 'Mossy':{'Rock011':'Grey-green','Rock015':'Teal moss','Rock028':'Green streaks','Rock036':'Moss streaks','Rock038':'Mossy grey','Rock040':'Yellow lichen','Rock051':'Green layered','Rock057':'Moss covered','Rock059':'Green film','Rock063':'Moss ledges','mossy_rock':'Lichen patches'},
}
COVERS={
 'Moss and grass':{'Moss001':'Moss, short','Moss002':'Moss, lush','Moss003':'Moss, fine','Moss004':'Moss, deep','Ground037':'Grass and moss','forest_ground_04':'Forest litter'},
 'Sand':{'Ground054':'Sand','Ground080':'Desert sand','Ground093C':'Pale sand','coast_sand_01':'Beach sand','sand_01':'Dune sand'},
 'Snow':{'Snow002':'Snow','Snow006':'Snow crust','Snow010A':'Fresh snow','snow_02':'Old snow'},
}
def src(k):
    if os.path.isdir(f'{SRC_ACG}/{k}'): return f'{SRC_ACG}/{k}/{k}_1K-JPG_Color.jpg',f'{SRC_ACG}/{k}/{k}_1K-JPG_NormalGL.jpg','ambientCG'
    return f'{SRC_PH}/{k}_c.jpg',f'{SRC_PH}/{k}_n.jpg','Poly Haven'
def bake(table,prefix):
    man=[]
    for grp,items in table.items():
        for k,name in items.items():
            c,n,by=src(k); id=k.lower()
            Image.open(c).convert('RGB').resize((1024,1024),Image.LANCZOS).save(f'{OUT}/{prefix}_{id}_c.jpg',quality=74,optimize=True)
            Image.open(n).convert('RGB').resize((512,512),Image.LANCZOS).save(f'{OUT}/{prefix}_{id}_n.jpg',quality=80,optimize=True)
            # average colour, used for the far LOD and the swatch
            av=Image.open(c).convert('RGB').resize((1,1),Image.BOX).getpixel((0,0))
            man.append({'id':id,'name':name,'group':grp,'src':by,'avg':'#%02x%02x%02x'%av})
    return man
m={'rocks':bake(ROCKS,'rock'),'covers':bake(COVERS,'cover')}
json.dump(m,open('/tmp/rockgen/manifest.json','w'));print(len(m['rocks']),len(m['covers']))
