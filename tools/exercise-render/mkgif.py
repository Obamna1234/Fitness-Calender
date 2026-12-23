import sys,subprocess,os
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0,'/home/claude/hum')
key=sys.argv[1]; N=28; PX=440
out=f'/home/claude/hum/fr_{key}'; os.makedirs(out,exist_ok=True)
subprocess.run(['python3','/home/claude/hum/rend.py',key,str(N),str(PX),out],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
NAMES={'squat':('Bodyweight squat','Chest up. Knees track over toes.'),'pushup':('Push-up','Body in one line. Elbows about 45 degrees.'),'hinge':('Dumbbell Romanian deadlift','Hips back, flat back, weights close to legs.'),'press':('Dumbbell overhead press','Ribs down. Press straight up.'),'lunge':('Reverse lunge','Step back. Front shin stays near vertical.'),'bridge':('Glute bridge','Push through heels. Squeeze at the top.')}
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',14); f2=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',13)
frames=[]
for i in range(N):
    im=Image.open(f'{out}/{key}_{i:03d}.png').convert('RGB'); d=ImageDraw.Draw(im)
    d.text((16,14),NAMES[key][0].upper(),fill=(94,234,212),font=f); d.text((16,H:=PX-30),NAMES[key][1],fill=(240,243,247),font=f2)
    frames.append(im)
big=Image.new('RGB',(PX,PX*7))
for j,im in enumerate(frames[::4]): big.paste(im,(0,j*PX))
pal=big.quantize(colors=160,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
q=[im.quantize(palette=pal,dither=Image.Dither.NONE) for im in frames]
q[0].save(f'/home/claude/hum/{key}.gif',save_all=True,append_images=q[1:],duration=65,loop=0,optimize=False,disposal=1)
frames[len(frames)//2].save(f'/home/claude/hum/{key}_still.png')
print(key,os.path.getsize(f'/home/claude/hum/{key}.gif'))
