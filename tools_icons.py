# Gera os ícones da app (desenho original: dois chevrons de "avanço" sobre laranja).
from PIL import Image, ImageDraw
BG=(13,15,20); ACC=(255,107,53); W=(244,245,247)
def icon(size, maskable=False, path=None):
    S=size*4
    im=Image.new('RGBA',(S,S),BG+(255,))
    d=ImageDraw.Draw(im)
    pad = int(S*0.20) if maskable else int(S*0.10)
    r = int((S-2*pad)*0.26)
    d.rounded_rectangle([pad,pad,S-pad,S-pad], radius=r, fill=ACC)
    inner=S-2*pad; cx=S/2; cy=S/2
    lw=int(inner*0.11); h=inner*0.20
    for dx in (-inner*0.12, inner*0.10):
        x0=cx+dx-h*0.55; x1=cx+dx+h*0.55
        d.line([(x0,cy-h),(x1,cy),(x0,cy+h)], fill=BG, width=lw, joint='curve')
        for (x,y) in [(x0,cy-h),(x1,cy),(x0,cy+h)]:
            d.ellipse([x-lw/2,y-lw/2,x+lw/2,y+lw/2], fill=BG)
    im=im.resize((size,size), Image.LANCZOS)
    im.save(path)
icon(192, path='assets/icon-192.png')
icon(512, path='assets/icon-512.png')
icon(512, maskable=True, path='assets/icon-maskable-512.png')
icon(180, path='assets/apple-touch-icon.png')
icon(48, path='assets/favicon.png')
