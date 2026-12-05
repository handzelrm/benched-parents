# Source for the app icon (bench, hockey stick, soccer ball, coffee). Renders with headless Chrome:
# python3 assets/icon-src/make.py writes icon.png, foreground.png, background.png and splash.png into this folder;
# copy them into assets/ (icon.png as RGB, monochrome = white copy of foreground.png).
import sys, subprocess, os
D = os.path.dirname(os.path.abspath(__file__))
BG = '''<defs><linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
<stop offset="0" stop-color="#2F80FF"/><stop offset="1" stop-color="#1846B8"/></linearGradient></defs>
<rect width="1024" height="1024" fill="url(#bg)"/>'''
FG = '''
<!-- ground shadow -->
<ellipse cx="512" cy="752" rx="300" ry="22" fill="#0B2A75" opacity="0.35"/>
<!-- hockey stick, leaning behind the bench -->
<g transform="rotate(-16 360 740)">
  <rect x="346" y="300" width="28" height="440" rx="8" fill="#22252E"/>
  <rect x="346" y="300" width="28" height="44" rx="8" fill="#F5F5F0"/>
  <path d="M346 700 h28 v40 q0 22 -22 22 h-128 q-20 0 -20 -20 v-6 q0 -14 16 -16 z" fill="#22252E"/>
  <rect x="240" y="740" width="96" height="10" rx="5" fill="#F5F5F0" opacity="0.85"/>
</g>
<!-- bench back posts -->
<rect x="284" y="404" width="30" height="170" rx="8" fill="#8A5A2E"/>
<rect x="710" y="404" width="30" height="170" rx="8" fill="#8A5A2E"/>
<!-- backrest slats -->
<rect x="236" y="404" width="552" height="46" rx="14" fill="#D9934F"/>
<rect x="236" y="404" width="552" height="14" rx="7" fill="#ECAE6C"/>
<rect x="236" y="470" width="552" height="46" rx="14" fill="#D9934F"/>
<rect x="236" y="470" width="552" height="14" rx="7" fill="#ECAE6C"/>
<!-- legs -->
<rect x="278" y="590" width="36" height="160" rx="8" fill="#6E4522"/>
<rect x="710" y="590" width="36" height="160" rx="8" fill="#6E4522"/>
<rect x="258" y="738" width="76" height="16" rx="8" fill="#6E4522"/>
<rect x="690" y="738" width="76" height="16" rx="8" fill="#6E4522"/>
<!-- soccer ball under the seat -->
<g transform="translate(512 682)">
  <circle r="64" fill="#FFFFFF"/>
  <polygon points="0,-22 21,-7 13,18 -13,18 -21,-7" fill="#22252E"/>
  <path d="M0,-22 L0,-60 M21,-7 L56,-20 M13,18 L34,50 M-13,18 L-34,50 M-21,-7 L-56,-20" stroke="#22252E" stroke-width="7" stroke-linecap="round"/>
  <path d="M-18,-62 L0,-60 L18,-62 M56,-20 L62,2 M48,-36 L56,-20 M34,50 L14,61 M48,40 L34,50 M-34,50 L-14,61 M-48,40 L-34,50 M-56,-20 L-62,2 M-48,-36 L-56,-20" stroke="#22252E" stroke-width="7" stroke-linecap="round" fill="none"/>
  <circle r="64" fill="none" stroke="#D5DCE8" stroke-width="5"/>
</g>
<!-- seat -->
<rect x="212" y="548" width="600" height="54" rx="16" fill="#E8A35E"/>
<rect x="212" y="548" width="600" height="16" rx="8" fill="#F6C189"/>
<rect x="212" y="588" width="600" height="14" rx="7" fill="#B9773D"/>
<!-- coffee cup on the seat -->
<g transform="translate(618 0)">
  <path d="M-30 340 q-22 -30 0 -58 q22 -28 0 -56" stroke="#FFFFFF" stroke-width="16" stroke-linecap="round" fill="none" opacity="0.9"/>
  <path d="M24 352 q-22 -30 0 -58 q22 -28 0 -56" stroke="#FFFFFF" stroke-width="16" stroke-linecap="round" fill="none" opacity="0.75"/>
  <path d="M-62 420 L62 420 L50 552 Q49 560 41 560 L-41 560 Q-49 560 -50 552 Z" fill="#FFFFFF"/>
  <path d="M-58 462 L58 462 L54 510 L-54 510 Z" fill="#F26B1D"/>
  <rect x="-74" y="388" width="148" height="38" rx="14" fill="#F4F1EA"/>
  <rect x="-60" y="374" width="120" height="22" rx="10" fill="#E4DED2"/>
</g>
'''
def svg(bg, fg, scale=1.0):
    t = f'translate({512*(1-scale)} {512*(1-scale)}) scale({scale})'
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{BG if bg else ""}<g transform="{t}">{fg}</g></svg>'
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
def render(name, s):
    html = os.path.join(D, name + '.html')
    open(html, 'w').write(f'<html><body style="margin:0;background:transparent">{s}</body></html>')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
      '--default-background-color=00000000', '--window-size=1024,1024', f'--screenshot={os.path.join(D, name + ".png")}', 'file://' + html],
      check=True, capture_output=True, timeout=60)
render('icon', svg(True, FG, 1.12))          # iOS / store: full art, a bit larger
render('foreground', svg(False, FG, 0.78))   # Android adaptive foreground (safe zone)
render('background', svg(True, '', 1))       # Android adaptive background
render('splash', svg(False, FG, 1.0))
