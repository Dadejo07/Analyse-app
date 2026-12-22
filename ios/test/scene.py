# nagemaakte wedstrijdbeelden met een echte camera (pan/zoom), spelers met echte lengte, schaduw en ruis
import numpy as np, math, random, sys, json, subprocess
from PIL import Image, ImageDraw, ImageFilter
W,H=1920,1080
def cam(p):
    cx,cy,cz,tx,ty,lf,ro=p; f=math.exp(lf); C=np.array([cx,-cy,cz],float); T=np.array([tx,ty,0.])
    F=T-C; F/=np.linalg.norm(F); r=np.cross(F,[0,0,1]); r/=np.linalg.norm(r); u=np.cross(r,F); r,u=r*math.cos(ro)+u*math.sin(ro),u*math.cos(ro)-r*math.sin(ro)
    def pr(P):
        v=np.array(P,float)-C; z=v@F
        return None if z<.5 else ((.5+f*(v@r)/z)*W,(.5-f*(W/H)*(v@u)/z)*H,z)
    return pr
def polyl(d,pr,pts,col,w):
    q=[pr((x,y,0)) for x,y in pts]
    for a,b in zip(q,q[1:]):
        if a and b and max(abs(a[0]),abs(b[0]),abs(a[1]),abs(b[1]))<1e5:
            d.line([a[:2],b[:2]],fill=col,width=max(2,round(.12*W*w/((a[2]+b[2])/2))))
def seg(a,b,n=40): return [(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n) for i in range(n+1)]
def arc(x,y,r,a,b,n=50): return [(x+r*math.cos(a+(b-a)*i/n),y+r*math.sin(a+(b-a)*i/n)) for i in range(n+1)]
L=[seg((0,0),(105,0)),seg((0,68),(105,68)),seg((0,0),(0,68)),seg((105,0),(105,68)),seg((52.5,0),(52.5,68)),arc(52.5,34,9.15,0,6.2832,80)]
for e,s in((0,1),(105,-1)):
    for dd,w in((16.5,20.16),(5.5,9.16)): L+=[seg((e,34-w),(e+s*dd,34-w)),seg((e,34+w),(e+s*dd,34+w)),seg((e+s*dd,34-w),(e+s*dd,34+w))]
al=math.acos(5.5/9.15); L+=[arc(11,34,9.15,-al,al),arc(94,34,9.15,math.pi-al,math.pi+al)]
_g=np.random.default_rng(3); GRASS=np.kron(_g.integers(-13,14,(H//4,W//6),dtype=np.int16),np.ones((4,6),dtype=np.int16))[:,:,None]; GRASS[:H//2]=0 # structuur in het gras dichtbij
def frame(p,men,seed=1):
    pr=cam(p); f=math.exp(p[5]); i=Image.new('RGB',(W,H),(58,62,72)); d=ImageDraw.Draw(i); R=np.random.default_rng(7)
    for _ in range(900): x,y=R.integers(0,W),R.integers(0,H//2); d.rectangle([x,y,x+12,y+14],fill=tuple(int(v) for v in R.integers(40,170,3)))
    def quad(pts,c):
        q=[pr(P) for P in pts]
        if all(q): d.polygon([a[:2] for a in q],fill=c)
    for k in range(-2,23): quad([(k*5.25,-6,0),((k+1)*5.25,-6,0),((k+1)*5.25,72,0),(k*5.25,72,0)],(84,116,56) if k%2 else (96,130,64))
    quad([(-10,72,0),(115,72,0),(115,72,1),(-10,72,1)],(20,60,170))
    for l in L: polyl(d,pr,l,(222,228,216),f)
    for x,y,t in sorted(men,key=lambda m:-m[1]):
        a=pr((x,y,0)); 
        if not a: continue
        s=W*f/a[2]; X,Y=a[:2]; c=[(196,28,44),(236,238,240),(240,220,40)][t]
        sh=pr((x+1.5,y+.5,0)); d.line([(X,Y),sh[:2]],fill=(60,84,42),width=max(1,int(.3*s)))
        d.line([(X-.05*s,Y-.8*s),(X-.2*s,Y)],fill=c,width=max(2,int(.15*s))); d.line([(X+.05*s,Y-.8*s),(X+.22*s,Y)],fill=c,width=max(2,int(.15*s)))
        d.rectangle([X-.24*s,Y-1.5*s,X+.24*s,Y-.85*s],fill=c); d.rectangle([X-.23*s,Y-.95*s,X+.23*s,Y-.65*s],fill=(24,26,40)); d.ellipse([X-.12*s,Y-1.82*s,X+.12*s,Y-1.52*s],fill=(200,150,120))
    i=i.filter(ImageFilter.GaussianBlur(1.1)); a=np.asarray(i).astype(np.int16)+np.random.default_rng(seed).integers(-9,10,(H,W,1),dtype=np.int16)+GRASS; return np.clip(a,0,255).astype('uint8')
random.seed(5)
def team(x0,x1,k): 
    m=[]; 
    while len(m)<20:
        q=(random.uniform(x0,x1),random.uniform(4,64))
        if all(math.hypot(q[0]-a[0],q[1]-a[1])>4 for a in m): m.append((*q,len(m)%2))
    return m
CAMS={'midden':[52.5,32,16,50,30,math.log(1.0),0],'links':[50,40,20,14,34,math.log(1.35),.006],'rechts':[55,28,13,88,30,math.log(1.2),-.004],'totaal':[52.5,55,28,58,30,math.log(1.05),0],'dicht':[52.5,30,14,30,38,math.log(1.9),0]}
if sys.argv[1]=='stills':
    out={}
    for n,p in CAMS.items():
        men=team(max(2,p[3]-32),min(103,p[3]+32),0); a=frame(p,men); a.tofile(f'/tmp/f/{n}.rgb'); Image.fromarray(a).save(f'/tmp/f/{n}.png',compress_level=1); pr=cam(p); vis=[]
        for m in men:
            q=pr((m[0],m[1],0))
            if q and 8<q[0]<W-8 and 60<q[1]<H-4: vis.append(m)
        out[n]={'cam':p,'men':vis}
    json.dump(out,open('/tmp/f/truth.json','w'))
else:
    men=team(24,78,0); men[0]=(45,30,0); men[1]=(56,22,1); N=200
    ff=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','25','-i','-','-c:v','libvpx','-b:v','8M','-g','25','-deadline','realtime','-cpu-used','8',sys.argv[1]],stdin=subprocess.PIPE); T=[]
    for k in range(N):
        t=k/25; p=[52.5,32,16,46+9*math.sin(t*.5),29,math.log(1.0+.05*math.sin(t*.7)),0]; mv=[]
        for j,(x,y,c) in enumerate(men): mv.append((x+(4.6*t*.6 if j==0 else 2.2*math.sin(t*.6+j)),y+(1.2*math.sin(t) if j==0 else 1.8*math.sin(t*.8+2*j)),c))
        ff.stdin.write(frame(p,mv,k).tobytes()); pr=cam(p); T.append([[q[0]/W,q[1]/H] for q in (pr((m[0],m[1],0)) for m in mv)])
    ff.stdin.close(); ff.wait(); json.dump(T,open('/tmp/f/track.json','w'))
