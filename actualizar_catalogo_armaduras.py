#!/usr/bin/env python3
"""Genera el catalogo local de items de armadura.

Uso:
    python actualizar_catalogo_armaduras.py

El script lee las definitions de armadura de Firebase (solo lectura) y escanea
assets/armor. Después de editar una armadura dentro del juego, hay que ejecutar
este script nuevamente para refrescar el JSON.

Para ediciones externas, editá la seccion "overrides" del JSON existente.
Cada item tiene las claves "key" y "overrideKey"; los overrides admiten
"name", "catalogName" y los campos de estadisticas. El script no crea sets ni
escribe en Firebase.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
ARMOR_DIR = ROOT / "assets" / "armor"
DEFAULT_OUTPUT = ARMOR_DIR / "catalogo-armaduras.json"
FIREBASE_ITEMS_URL = "https://reset-707ee-default-rtdb.firebaseio.com/defs/items.json"

STAT_FIELDS = (
    "health",
    "damage",
    "defense",
    "moveSpeed",
    "physicalDamage",
    "magicDamage",
    "physicalDefense",
    "magicDefense",
    "critChance",
    "critDamage",
)

# Mismo agrupamiento que ARMOR_PARTS en build-armor-assets.mjs.
PART_DEFINITIONS = {
    "cabeza": {"label": "Casco", "nodes": ("casco", "auriculares")},
    "torso": {"label": "Torso", "nodes": ("torso",)},
    "hombros": {"label": "Hombros", "nodes": ("upperArmL", "upperArmR")},
    "brazos": {"label": "Brazos", "nodes": ("forearmL", "forearmR")},
    "arma": {"label": "Arma", "nodes": ("arma",)},
    "brasalete": {"label": "Brasalete", "nodes": ("brasalete", "holo")},
    "piernas": {
        "label": "Piernas",
        "nodes": ("thighL", "thighR", "shinL", "shinR"),
    },
    "pies": {"label": "Pies", "nodes": ("shoeL", "shoeR")},
    "mochila": {
        "label": "Mochila",
        "nodes": ("mochila", "mochilaLuz", "mochilaAntena"),
    },
}


def fetch_definitions() -> dict[str, Any]:
    request = urllib.request.Request(
        FIREBASE_ITEMS_URL, headers={"Accept": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        data = json.load(response)
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise ValueError("Firebase defs/items no devolvio un objeto JSON")
    return data


def number_or_zero(value: Any) -> int | float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return 0
    return value


def stats_from_definition(definition: dict[str, Any]) -> dict[str, int | float]:
    return {field: number_or_zero(definition.get(field, 0)) for field in STAT_FIELDS}


def part_label(part: str) -> str:
    return PART_DEFINITIONS.get(part, {}).get("label", part)


def model_files(
    design: str, part: str, available_designs: set[str]
) -> list[str]:
    if design not in available_designs or part not in PART_DEFINITIONS:
        return []
    folder = ARMOR_DIR / design
    return [
        f"{design}/{node}.glb"
        for node in PART_DEFINITIONS[part]["nodes"]
        if (folder / f"{node}.glb").is_file()
    ]


def new_item(
    key: str,
    item_id: str,
    name: str,
    design: str,
    part: str,
    models: list[str],
    source: str,
) -> dict[str, Any]:
    item: dict[str, Any] = {
        "key": key,
        "overrideKey": f"{design}:{part}",
        "id": item_id,
        "name": name,
        "catalogName": f"{part_label(part)} - {design}",
        "armorPart": part,
        "armorDesign": design,
        "models": models,
        "source": source,
    }
    item.update({field: 0 for field in STAT_FIELDS})
    return item


def build_items(definitions: dict[str, Any]) -> list[dict[str, Any]]:
    available_designs = {
        folder.name
        for folder in ARMOR_DIR.iterdir()
        if folder.is_dir() and not folder.name.startswith("_")
    } if ARMOR_DIR.exists() else set()
    items: list[dict[str, Any]] = []
    covered: set[tuple[str, str]] = set()

    # Solo se incluyen diseños presentes en el catálogo local.
    for definition_id, definition in definitions.items():
        if not isinstance(definition, dict):
            continue
        if definition.get("kind") == "skill":
            continue
        design = definition.get("armorDesign") or ""
        part = definition.get("armorPart") or ""
        if design not in available_designs or not part:
            continue
        generated_name = f"{part_label(part)} - {design}"
        item = new_item(
            key=f"firebase:{definition_id}",
            item_id=definition_id,
            name=str(definition.get("name") or generated_name),
            design=design,
            part=part,
            models=model_files(design, part, available_designs),
            source="firebase",
        )
        item.update(stats_from_definition(definition))
        items.append(item)
        covered.add((design, part))

    # Agrega las piezas de las carpetas que todavía no tienen un item en Firebase.
    for folder in sorted(ARMOR_DIR.iterdir(), key=lambda path: path.name) if ARMOR_DIR.exists() else []:
        if not folder.is_dir() or folder.name.startswith("_"):
            continue
        design = folder.name
        for part in PART_DEFINITIONS:
            models = model_files(design, part, available_designs)
            if not models or (design, part) in covered:
                continue
            key = f"local:{design}:{part}"
            items.append(
                new_item(
                    key=key,
                    item_id=key,
                    name=f"{part_label(part)} - {design}",
                    design=design,
                    part=part,
                    models=models,
                    source="local",
                )
            )
            covered.add((design, part))

    return items


def load_overrides(output: Path) -> dict[str, Any]:
    if not output.exists():
        return {}
    data = json.loads(output.read_text(encoding="utf-8"))
    overrides = data.get("overrides", {}) if isinstance(data, dict) else {}
    if not isinstance(overrides, dict):
        raise ValueError("La seccion overrides del catalogo debe ser un objeto JSON")
    return overrides


def apply_overrides(items: list[dict[str, Any]], overrides: dict[str, Any]) -> None:
    pair_counts: dict[tuple[str, str], int] = {}
    for item in items:
        pair = (item["armorDesign"], item["armorPart"])
        pair_counts[pair] = pair_counts.get(pair, 0) + 1

    for item in items:
        pair = (item["armorDesign"], item["armorPart"])
        override = overrides.get(item["key"])
        if not isinstance(override, dict) and pair_counts[pair] == 1:
            override = overrides.get(item["overrideKey"])
        if not isinstance(override, dict) and pair_counts[pair] == 1:
            # Compatibilidad cuando un item local pasa a crearse desde el juego.
            override = overrides.get(f"local:{pair[0]}:{pair[1]}")
        if not isinstance(override, dict):
            continue
        if "name" in override:
            item["name"] = str(override["name"])
        if "catalogName" in override:
            item["catalogName"] = str(override["catalogName"])
        for field in STAT_FIELDS:
            if field in override:
                item[field] = number_or_zero(override[field])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help="Ruta del JSON de salida (por defecto: assets/armor/catalogo-armaduras.json)",
    )
    args = parser.parse_args()
    output = args.output.resolve()

    try:
        definitions = fetch_definitions()
        overrides = load_overrides(output)
        items = build_items(definitions)
        apply_overrides(items, overrides)
        items.sort(
            key=lambda item: (
                item["armorDesign"],
                item["armorPart"],
                item["name"],
                item["key"],
            )
        )
        payload = {"items": items, "overrides": overrides}
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    except Exception as error:
        print(f"No se pudo actualizar el catalogo: {error}", file=sys.stderr)
        return 1

    print(
        f"Catalogo actualizado: {len(items)} items de armadura -> {output}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
