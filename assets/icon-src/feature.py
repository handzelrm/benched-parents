# Play Store feature graphic (1024x500): the icon's bench art on the left, name and tagline on the right.
# python3 assets/icon-src/feature.py <out.png>
import sys, subprocess, os
D = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(D, 'make.py')).read()
ns = {'__file__': os.path.join(D, 'make.py')}
exec(src.split('\ndef ')[0], ns)
FG = ns['FG']
html = f'''<!doctype html><html><body style="margin:0">
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
<stop offset="0" stop-color="#2F80FF"/><stop offset="1" stop-color="#1846B8"/></linearGradient></defs>
<rect width="1024" height="500" fill="url(#bg)"/>
<g transform="translate(10,-10) scale(0.5)">{FG}</g>
<text x="470" y="228" font-family="-apple-system, Helvetica Neue, Arial" font-weight="800" font-size="58" fill="#fff">Benched Parents</text>
<text x="472" y="288" font-family="-apple-system, Helvetica Neue, Arial" font-weight="500" font-size="30" fill="#DCE8FF">All your kids' games in one place</text>
</svg></body></html>'''
tmp = os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), 'feature.html')
open(tmp, 'w').write(html)
subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '--headless=new', '--hide-scrollbars',
  f'--screenshot={os.path.abspath(sys.argv[1])}', '--window-size=1024,500', 'file://' + tmp], check=True, capture_output=True)
os.remove(tmp)
