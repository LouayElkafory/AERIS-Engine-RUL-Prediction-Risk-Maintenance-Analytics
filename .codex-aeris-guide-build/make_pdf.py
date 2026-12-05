from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
root=Path(r'D:\Faculty\ai2\Project\1.3 full Project demo')
slides=root/'.codex-aeris-guide-build'/'rendered'
out=root/'docs'/'user_guide.pdf'
c=canvas.Canvas(str(out), pagesize=(960,540), pageCompression=1)
c.setTitle('AERIS Website User Guide and Results Walkthrough')
c.setAuthor('AERIS project team')
for i in range(1,16):
    image=ImageReader(str(slides/f'slide-{i:02d}.png'))
    c.drawImage(image,0,0,width=960,height=540,preserveAspectRatio=False,mask='auto')
    c.showPage()
c.save()
print(f'created {out} ({out.stat().st_size} bytes)')
