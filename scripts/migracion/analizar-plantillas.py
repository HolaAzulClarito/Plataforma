# Analiza los diseños originales de constancias de Kirón (export 24/11/2026):
#  - cursos: caja del nombre del builder de Tutor (plantillas_certificado.json)
#  - webinars: detecta en cada fondo el espacio en blanco entre el encabezado y la línea
# Escribe imágenes optimizadas (JPEG) y manifiesto.json. No lee datos personales.
import json, os, sys, statistics
from PIL import Image
EXP = sys.argv[1]; OUT = sys.argv[2]
A = os.path.join(EXP, 'assets')
LARGO_MAX = 1650  # lado largo final (150 ppp en carta)
man = []

def guardar(src, clave):
    im = Image.open(src)
    im = im.convert('RGBA').convert('RGB') if im.mode in ('P', 'RGBA', 'LA') else im.convert('RGB')
    w, h = im.size
    f = min(1, LARGO_MAX / max(w, h))
    if f < 1: im = im.resize((round(w * f), round(h * f)), Image.LANCZOS)
    ruta = f'kiron/{clave}.jpg'
    os.makedirs(os.path.join(OUT, 'imagenes', 'kiron'), exist_ok=True)
    im.save(os.path.join(OUT, 'imagenes', ruta), 'JPEG', quality=84, optimize=True, progressive=True)
    return im, ruta

# ---------- Cursos ----------
P = json.load(open(os.path.join(EXP, 'plantillas_certificado.json'), encoding='utf8'))
for p in P:
    d = p.get('diseno') or {}
    els = list((d.get('data') or {}).values())
    foto = [e for e in els if e.get('name') == 'photo' and e['attributes'].get('src', '').split('/')[-1] == (p['imagenes'] or [''])[0].split('/')[-1]]
    est = [e for e in els if e.get('name') == 'student']
    if not foto or not est or p['estado'] != 'publish': continue
    archivo = [f for f in os.listdir(os.path.join(A, 'plantillas-cursos')) if f.startswith(str(p['wp_id']) + '-')][0]
    im, ruta = guardar(os.path.join(A, 'plantillas-cursos', archivo), p['clave'])
    fa = foto[0]['attributes']; fx, fy = fa['position']['left'], fa['position']['top']
    fw, fh = float(fa['size']['width'][:-2]), float(fa['size']['height'][:-2])
    ea = est[0]['attributes']; ex, ey = ea['position']['left'], ea['position']['top']
    ew, eh = float(ea['size']['width'][:-2]), float(ea['size']['height'][:-2])
    t = ea['style']['typography']
    # Posiciones relativas a la imagen (Tutor estira la foto a su caja). Tamaño en unidades de una hoja de 880 de ancho.
    man.append({
        'clave': p['clave'], 'tipo': 'curso', 'nombre': p['titulo'], 'ruta': ruta, 'ancho': im.size[0], 'alto': im.size[1],
        'x': round((ex + ew / 2 - fx) / fw * 100, 2), 'y': round((ey + eh / 2 - fy) / fh * 100, 2),
        'w': round(ew / fw * 100, 2), 'tam': round(t['size'] * 880 / fw, 1),
        'peso': int(t.get('weight') or 400), 'color': ea['style']['color']['textColor'], 'fuente': 'builder',
    })

# ---------- Webinars ----------
import csv
W = {r['wp_id']: r for r in csv.DictReader(open(os.path.join(EXP, 'webinars.csv'), encoding='utf8'))}

def tinta(px):
    r, g, b = px[:3]
    return (255 - min(r, g, b)) > 70

for f in sorted(os.listdir(os.path.join(A, 'constancias-webinar'))):
    wp = f.split('.')[0]
    im, ruta = guardar(os.path.join(A, 'constancias-webinar', f), f'webinar_{wp}')
    w, h = im.size
    sm = im.resize((400, round(400 * h / w))); sw, sh = sm.size; px = sm.load()
    c0, c1 = int(sw * .08), int(sw * .92)
    filas = [sum(tinta(px[x, y]) for x in range(c0, c1)) / (c1 - c0) for y in range(sh)]
    # Línea: fila larga y delgada entre 25 % y 62 % del alto.
    reglas = [y for y in range(int(sh * .25), int(sh * .62)) if filas[y] > .45 and filas[y - 3] < .3 and filas[y + 3] < .3]
    if not reglas:
        print('SIN LINEA', f); continue
    regla = reglas[0]
    # Ancho de la línea.
    xs = [x for x in range(sw) if tinta(px[x, regla]) or tinta(px[x, regla + 1])]
    # Encabezado: primera fila con tinta (central) arriba de la línea.
    y = regla - 2
    while y > 0 and max(filas[y], filas[y - 1]) < .012: y -= 1
    arriba = y + 1
    banda = regla - arriba
    # Color del encabezado: tinta más oscura y saturada de las filas justo arriba de la banda.
    cols = [px[x, yy][:3] for yy in range(max(0, arriba - int(sh * .03)), arriba) for x in range(c0, c1) if tinta(px[x, yy])]
    cols.sort(key=lambda c: sum(c))
    cols = cols[:max(1, len(cols) // 3)]
    color = '#%02x%02x%02x' % tuple(int(statistics.median(c[i] for c in cols)) for i in range(3))
    alto880 = 880 * h / w
    man.append({
        'clave': f'webinar_{wp}', 'tipo': 'webinar', 'nombre': W[wp]['titulo'].replace('&amp;', '&').strip(' "“”'), 'webinar_wp_id': int(wp),
        'ruta': ruta, 'ancho': w, 'alto': h,
        'x': round((min(xs) + max(xs)) / 2 / sw * 100, 2), 'y': round((arriba + banda * .52) / sh * 100, 2),
        'w': round(min(90, (max(xs) - min(xs)) / sw * 100), 2), 'tam': round(min(34, banda / sh * alto880 * .5), 1),
        'peso': 700, 'color': color, 'fuente': 'detectada',
    })

json.dump(man, open(os.path.join(OUT, 'manifiesto.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(man), 'plantillas;', sum(m['tipo'] == 'curso' for m in man), 'de curso')
