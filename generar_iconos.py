#!/usr/bin/env python3
"""Genera los PNG locales de slots e íconos y su manifiesto icons.js."""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / 'assets' / 'íconos'
SIZE = 96
PART_LABELS = {
    'cabeza': 'Casco', 'hombros': 'Hombros', 'torso': 'Torso',
    'brazos': 'Brazos', 'mochila': 'Mochila', 'brasalete': 'Brasalete',
    'arma': 'Arma', 'piernas': 'Piernas', 'pies': 'Pies',
}
SKILL_LABELS = {
    'espada': 'Espada', 'fuego': 'Fuego', 'escudo': 'Escudo',
    'rayo': 'Rayo', 'curacion': 'Curación',
}


def canvas():
    return Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))


def polygon(draw, points, fill, outline=None, width=2):
    draw.polygon(points, fill=fill)
    if outline:
        draw.line(points + [points[0]], fill=outline, width=width, joint='curve')


def draw_part(kind, fill, line):
    image = canvas()
    draw = ImageDraw.Draw(image)
    if kind == 'cabeza':
        draw.ellipse((17, 8, 79, 70), fill=fill, outline=line, width=2)
        draw.rectangle((23, 43, 73, 61), fill=line)
        draw.rectangle((12, 35, 25, 67), fill=fill, outline=line, width=2)
        draw.rectangle((71, 35, 84, 67), fill=fill, outline=line, width=2)
        draw.rectangle((35, 67, 61, 84), fill=fill, outline=line, width=2)
    elif kind == 'hombros':
        polygon(draw, [(8, 25), (37, 12), (45, 30), (37, 55), (12, 62)], fill, line)
        polygon(draw, [(88, 25), (59, 12), (51, 30), (59, 55), (84, 62)], fill, line)
        draw.rectangle((42, 35, 54, 82), fill=line)
    elif kind == 'torso':
        polygon(draw, [(28, 10), (68, 10), (79, 39), (67, 85), (29, 85), (17, 39)], fill, line)
        draw.line((48, 15, 48, 80), fill=line, width=3)
        draw.line((25, 43, 71, 43), fill=line, width=3)
    elif kind == 'brazos':
        draw.rounded_rectangle((13, 12, 41, 83), radius=7, fill=fill, outline=line, width=2)
        draw.rounded_rectangle((55, 12, 83, 83), radius=7, fill=fill, outline=line, width=2)
        draw.line((17, 43, 37, 43), fill=line, width=3)
        draw.line((59, 43, 79, 43), fill=line, width=3)
    elif kind == 'piernas':
        polygon(draw, [(20, 8), (43, 8), (40, 43), (35, 86), (17, 86), (22, 43)], fill, line)
        polygon(draw, [(53, 8), (76, 8), (74, 43), (79, 86), (61, 86), (56, 43)], fill, line)
        draw.line((20, 43, 40, 43), fill=line, width=3)
        draw.line((56, 43, 76, 43), fill=line, width=3)
    elif kind == 'pies':
        polygon(draw, [(15, 35), (43, 35), (45, 62), (67, 72), (67, 85), (12, 85), (12, 62)], fill, line)
        polygon(draw, [(53, 35), (81, 35), (84, 62), (84, 85), (29, 85), (29, 72), (51, 62)], fill, line)
    elif kind == 'mochila':
        draw.rounded_rectangle((20, 20, 76, 84), radius=8, fill=fill, outline=line, width=2)
        draw.arc((31, 5, 65, 40), 180, 360, fill=line, width=3)
        draw.line((29, 34, 29, 75), fill=line, width=3)
        draw.line((67, 34, 67, 75), fill=line, width=3)
        draw.line((48, 8, 48, 28), fill=line, width=3)
    elif kind == 'brasalete':
        draw.rounded_rectangle((25, 18, 71, 78), radius=8, fill=fill, outline=line, width=2)
        draw.ellipse((39, 34, 57, 52), fill=line)
        draw.rectangle((31, 62, 65, 70), fill=line)
    elif kind == 'arma':
        polygon(draw, [(18, 76), (30, 61), (67, 15), (82, 20), (42, 70)], fill, line)
        draw.line((25, 60, 48, 82), fill=line, width=5)
        draw.line((59, 24, 73, 36), fill=line, width=3)
    elif kind == 'bag':
        draw.rounded_rectangle((17, 27, 79, 84), radius=8, fill=fill, outline=line, width=2)
        draw.arc((30, 10, 66, 45), 180, 360, fill=line, width=3)
        for y in (45, 57, 69):
            draw.line((27, y, 69, y), fill=line, width=2)
    elif kind == 'empty':
        for x, y, dx, dy in ((12, 12, 1, 1), (84, 12, -1, 1), (12, 84, 1, -1), (84, 84, -1, -1)):
            draw.line((x, y, x + 14 * dx, y), fill=line, width=2)
            draw.line((x, y, x, y + 14 * dy), fill=line, width=2)
        draw.ellipse((43, 43, 53, 53), fill=line)
    return image


def draw_skill(kind, fill, line):
    image = canvas()
    draw = ImageDraw.Draw(image)
    if kind == 'espada':
        polygon(draw, [(19, 78), (29, 62), (67, 14), (82, 19), (42, 70)], fill, line)
        draw.line((24, 59, 48, 83), fill=line, width=5)
        draw.line((58, 25, 74, 39), fill=line, width=3)
    elif kind == 'fuego':
        polygon(draw, [(48, 7), (59, 30), (75, 22), (72, 49), (84, 62), (68, 86), (28, 86), (12, 62), (25, 39), (37, 51), (35, 27)], fill, line)
        polygon(draw, [(48, 43), (59, 59), (53, 79), (38, 79), (32, 63)], line, None)
    elif kind == 'escudo':
        polygon(draw, [(48, 7), (82, 20), (76, 59), (48, 88), (20, 59), (14, 20)], fill, line)
        draw.line((48, 18, 48, 72), fill=line, width=4)
        draw.line((27, 37, 69, 37), fill=line, width=4)
    elif kind == 'rayo':
        polygon(draw, [(54, 5), (20, 52), (43, 52), (32, 91), (78, 38), (53, 38)], fill, line)
    elif kind == 'curacion':
        draw.ellipse((10, 10, 86, 86), fill=fill, outline=line, width=3)
        draw.rectangle((40, 23, 56, 73), fill=line)
        draw.rectangle((23, 40, 73, 56), fill=line)
    return image


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    background_fill = (70, 70, 70, 95)
    background_line = (115, 115, 115, 115)
    armor_fill = (180, 180, 180, 255)
    armor_line = (40, 40, 40, 255)
    skill_fill = (215, 215, 215, 255)
    skill_line = (30, 30, 30, 255)

    for part in PART_LABELS:
        draw_part(part, background_fill, background_line).save(OUTPUT / f'slot-{part}.png', optimize=True)
        draw_part(part, armor_fill, armor_line).save(OUTPUT / f'armor-{part}.png', optimize=True)
    draw_part('bag', background_fill, background_line).save(OUTPUT / 'slot-bag.png', optimize=True)
    draw_part('empty', background_fill, background_line).save(OUTPUT / 'slot-empty.png', optimize=True)
    for skill in SKILL_LABELS:
        draw_skill(skill, skill_fill, skill_line).save(OUTPUT / f'skill-{skill}.png', optimize=True)

    catalog = [
        {'id': f'skill-{key}', 'name': label, 'file': f'skill-{key}.png', 'category': 'skill'}
        for key, label in SKILL_LABELS.items()
    ] + [
        {'id': f'armor-{key}', 'name': label, 'file': f'armor-{key}.png', 'category': 'armor'}
        for key, label in PART_LABELS.items()
    ]
    backgrounds = {part: f'slot-{part}.png' for part in PART_LABELS}
    backgrounds.update({'bag': 'slot-bag.png', 'empty': 'slot-empty.png'})
    manifest = (
        '// GENERADO por generar_iconos.py - no editar a mano.\n'
        'const ICON_CATALOG = ' + json.dumps(catalog, ensure_ascii=False, indent=2) + ';\n\n'
        'const SLOT_BACKGROUNDS = ' + json.dumps(backgrounds, ensure_ascii=False, indent=2) + ';\n'
    )
    (OUTPUT / 'icons.js').write_text(manifest, encoding='utf-8')
    print(f'OK: {len(catalog)} íconos, {len(backgrounds)} fondos y manifiesto en {OUTPUT}')


if __name__ == '__main__':
    main()
