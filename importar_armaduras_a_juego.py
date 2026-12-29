#!/usr/bin/env python3
"""Reemplaza las armaduras del juego desde assets/armor/catalogo-armaduras.json.

Uso:
    python importar_armaduras_a_juego.py                 # solo simula el cambio
    python importar_armaduras_a_juego.py --apply         # ejecuta el reemplazo

El script elimina solamente definitions y copias de armadura. Si una ejecución
anterior ya creó definitions con creatorId=importador_armaduras, las reutiliza
para poder reanudar sin duplicarlas. Conserva las demás definitions y copias.
Antes de escribir hace un respaldo JSON en la carpeta temporal armor-loader-check.
"""

import argparse
import json
import math
import sys
import tempfile
import urllib.error
import urllib.request
import uuid
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

FIREBASE_BASE_URL = 'https://reset-707ee-default-rtdb.firebaseio.com/'
PROJECT_DIR = Path(__file__).resolve().parent
DEFAULT_CATALOG = PROJECT_DIR / 'assets' / 'armor' / 'catalogo-armaduras.json'
STAT_FIELDS = [
    'health', 'damage', 'defense', 'moveSpeed', 'physicalDamage',
    'magicDamage', 'physicalDefense', 'magicDefense', 'critChance', 'critDamage'
]


class ImportFailure(Exception):
    pass


def log(message):
    print(message, flush=True)


def firebase_request(method, path, payload=None):
    url = FIREBASE_BASE_URL + path
    data = None
    headers = {'Accept': 'application/json'}
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        headers['Content-Type'] = 'application/json; charset=utf-8'
    request = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read()
            return json.loads(raw.decode('utf-8')) if raw else None
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode('utf-8', 'replace')
        raise ImportFailure(f'{method} {url} falló ({exc.code}): {detail}') from exc
    except urllib.error.URLError as exc:
        raise ImportFailure(f'{method} {url} falló: {exc.reason}') from exc


def get_collection(path):
    return firebase_request('GET', path) or {}


def is_armor_definition(definition):
    return bool(definition and definition.get('armorPart') and definition.get('armorDesign'))


def load_catalog(path):
    try:
        catalog = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError) as exc:
        raise ImportFailure(f'No se pudo leer el catálogo {path}: {exc}') from exc
    items = catalog.get('items')
    if not isinstance(items, list) or not items:
        raise ImportFailure('El catálogo no contiene una lista items válida.')

    seen_pairs = set()
    for index, item in enumerate(items, start=1):
        if not isinstance(item, dict):
            raise ImportFailure(f'El ítem {index} del catálogo no es un objeto.')
        for field in ('name', 'armorDesign', 'armorPart'):
            if not isinstance(item.get(field), str) or not item[field].strip():
                raise ImportFailure(f'El ítem {index} necesita {field} en texto.')
        if len(item['name']) > 50:
            raise ImportFailure(f"El nombre supera 50 caracteres: {item['name']}")
        if len(item['armorDesign']) > 32 or len(item['armorPart']) > 32:
            raise ImportFailure(f"Set o parte supera 32 caracteres: {item['armorDesign']} / {item['armorPart']}")
        pair = (item['armorDesign'], item['armorPart'])
        if pair in seen_pairs:
            raise ImportFailure(f'Hay dos ítems con el mismo set y parte: {pair}')
        seen_pairs.add(pair)
        for field in STAT_FIELDS:
            value = item.get(field, 0)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ImportFailure(f'La estadística {field} del ítem {item["name"]} no es un número válido.')
    return items


def new_definition(item, definition_id=None):
    # Un ID propio válido para Realtime Database evita depender de una llamada
    # push del SDK. El catálogo conserva el nombre legible del set y la pieza.
    definition_id = definition_id or ('armor-' + uuid.uuid4().hex)
    definition = {
        'id': definition_id,
        'defId': definition_id,
        'name': item['name'],
        'kind': 'item',
        'published': True,
        'armorPart': item['armorPart'],
        'armorDesign': item['armorDesign'],
        'model': '',
        'cooldown': 0,
        'speed': 1,
        'creatorId': 'importador_armaduras',
        'levelReq': 0,
        'stackable': False,
        'gridWidth': 1,
    }
    for field in STAT_FIELDS:
        definition[field] = item.get(field, 0)
    return definition


def write_backup(definitions, instances, catalog_path):
    backup_dir = Path(tempfile.gettempdir()) / 'armor-loader-check'
    backup_dir.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    backup_path = backup_dir / f'backup-armor-import-{timestamp}.json'
    backup = {
        'createdAt': timestamp,
        'catalog': str(catalog_path),
        'defs/items': definitions,
        'instances/items': instances,
    }
    backup_path.write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding='utf-8')
    return backup_path


def build_plan(before_defs, before_instances, catalog_items):
    target_pairs = {(item['armorDesign'], item['armorPart']) for item in catalog_items}
    all_armor_def_ids = {key for key, value in before_defs.items() if is_armor_definition(value)}

    # Solo las definitions creadas por este importador pueden reutilizarse.
    # Las definitions originales de armadura siempre se reemplazan.
    imported_by_pair = {}
    for definition_id, definition in before_defs.items():
        if not is_armor_definition(definition) or definition.get('creatorId') != 'importador_armaduras':
            continue
        pair = (definition.get('armorDesign'), definition.get('armorPart'))
        if pair in target_pairs:
            imported_by_pair.setdefault(pair, []).append(definition_id)
    keep_by_pair = {
        pair: sorted(definition_ids)[0]
        for pair, definition_ids in imported_by_pair.items()
    }
    keep_ids = set(keep_by_pair.values())
    delete_def_ids = all_armor_def_ids - keep_ids

    final_definitions = []
    writes = []
    for item in catalog_items:
        pair = (item['armorDesign'], item['armorPart'])
        existing_id = keep_by_pair.get(pair)
        expected = new_definition(item, existing_id)
        final_definitions.append(expected)
        if existing_id:
            if before_defs[existing_id] != expected:
                writes.append((expected, False))
        else:
            writes.append((expected, True))

    final_ids = {definition['id'] for definition in final_definitions}
    if len(final_ids) != len(final_definitions):
        raise ImportFailure('El plan contiene IDs duplicados.')
    for definition_id in final_ids:
        if definition_id in before_defs and definition_id not in keep_ids:
            raise ImportFailure(f'El ID nuevo colisiona con una definition existente: {definition_id}')

    delete_instance_ids = set()
    for instance_id, instance in before_instances.items():
        if not instance:
            continue
        def_id = instance.get('defId')
        if def_id in delete_def_ids:
            delete_instance_ids.add(instance_id)
        elif def_id not in before_defs and is_armor_definition(instance) and def_id not in keep_ids:
            # Limpia copias huérfanas de una definición ya borrada, sin tocar
            # copias no armadura ni las de las definitions importadas conservadas.
            delete_instance_ids.add(instance_id)

    return {
        'all_armor_def_ids': all_armor_def_ids,
        'keep_ids': keep_ids,
        'delete_def_ids': delete_def_ids,
        'delete_instance_ids': delete_instance_ids,
        'final_definitions': final_definitions,
        'writes': writes,
    }


def verify_replacement(before_defs, before_instances, plan):
    after_defs = get_collection('defs/items.json')
    after_instances = get_collection('instances/items.json')
    errors = []
    final_definitions = plan['final_definitions']
    final_ids = {definition['id'] for definition in final_definitions}
    before_non_armor_defs = {
        key: value for key, value in before_defs.items() if not is_armor_definition(value)
    }
    expected_def_ids = set(before_non_armor_defs) | final_ids

    if set(after_defs) != expected_def_ids:
        missing = sorted(expected_def_ids - set(after_defs))
        extra = sorted(set(after_defs) - expected_def_ids)
        errors.append(f'IDs de definitions distintos de los esperados. Faltan: {missing}; sobran: {extra}.')
    for definition_id in plan['delete_def_ids']:
        if definition_id in after_defs:
            errors.append(f'La definition antigua sigue presente: {definition_id}')
    for expected in final_definitions:
        actual = after_defs.get(expected['id'])
        if actual is None:
            errors.append(f"No se creó la definition {expected['id']} ({expected['name']}).")
            continue
        for field in ('name', 'kind', 'published', 'armorPart', 'armorDesign', *STAT_FIELDS):
            if actual.get(field) != expected[field]:
                errors.append(f"La definition {expected['id']} difiere en {field}.")
    for definition_id, expected in before_non_armor_defs.items():
        if after_defs.get(definition_id) != expected:
            errors.append(f'La definition no armadura {definition_id} cambió.')

    expected_instances = {
        key: value for key, value in before_instances.items()
        if key not in plan['delete_instance_ids']
    }
    if after_instances != expected_instances:
        errors.append('Las copias conservadas no son idénticas a las esperadas.')

    if errors:
        raise ImportFailure('Verificación fallida:\n - ' + '\n - '.join(errors))
    return after_defs, after_instances


def rollback_writes(created_ids, updated_kept, before_defs):
    updates = {f'defs/items/{definition_id}': None for definition_id in created_ids}
    for definition_id, _ in updated_kept:
        updates[f'defs/items/{definition_id}'] = before_defs[definition_id]
    if updates:
        firebase_request('PATCH', '.json', updates)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog', type=Path, default=DEFAULT_CATALOG)
    parser.add_argument('--apply', action='store_true',
                        help='Ejecuta el reemplazo; sin este flag solo muestra el plan.')
    args = parser.parse_args()

    try:
        catalog_items = load_catalog(args.catalog)
        before_defs = get_collection('defs/items.json')
        before_instances = get_collection('instances/items.json')
        plan = build_plan(before_defs, before_instances, catalog_items)
        set_counts = Counter(item['armorDesign'] for item in catalog_items)
        new_count = sum(1 for _, is_new in plan['writes'] if is_new)
        update_count = len(plan['writes']) - new_count
        preserved_def_count = sum(1 for value in before_defs.values() if not is_armor_definition(value))
        preserved_instance_count = len(before_instances) - len(plan['delete_instance_ids'])

        log(f'Catálogo: {len(catalog_items)} ítems; sets: {dict(set_counts)}')
        log(f'Actual: {len(before_defs)} definitions y {len(before_instances)} copias.')
        log(f"Armaduras detectadas: {len(plan['all_armor_def_ids'])}; "
            f"ya importadas y reutilizables: {len(plan['keep_ids'])}.")
        log(f"Se eliminarán {len(plan['delete_def_ids'])} definitions y "
            f"{len(plan['delete_instance_ids'])} copias de armadura.")
        log(f'Se crearán {new_count} definitions y se actualizarán {update_count}.')
        log(f'Conservación: {preserved_def_count} definitions y '
            f'{preserved_instance_count} copias que no son armadura.')

        if not args.apply:
            log('DRY RUN: no se escribió nada. Ejecuta con --apply para confirmar el reemplazo.')
            return 0

        backup_path = write_backup(before_defs, before_instances, args.catalog)
        log(f'Respaldo: {backup_path}')
        created_ids = []
        updated_kept = []
        write_errors = []
        try:
            with ThreadPoolExecutor(max_workers=8) as executor:
                futures = {}
                for definition, is_new in plan['writes']:
                    future = executor.submit(
                        firebase_request, 'PUT', f"defs/items/{definition['id']}.json", definition
                    )
                    futures[future] = (definition, is_new)
                for future in as_completed(futures):
                    definition, is_new = futures[future]
                    try:
                        future.result()
                        if is_new:
                            created_ids.append(definition['id'])
                        else:
                            updated_kept.append((definition['id'], before_defs[definition['id']]))
                        log(f"Escrita definition: {definition['name']}")
                    except Exception as exc:
                        write_errors.append(f"{definition['name']}: {exc}")
            if write_errors:
                raise ImportFailure('Fallaron escrituras: ' + ' | '.join(write_errors))
        except Exception:
            # Todavía no se borró nada: deshacemos las escrituras parciales.
            try:
                rollback_writes(created_ids, updated_kept, before_defs)
            except Exception as rollback_error:
                log(f'No se pudo revertir la escritura parcial: {rollback_error}')
            raise

        updates = {}
        for definition_id in plan['delete_def_ids']:
            updates[f'defs/items/{definition_id}'] = None
        for instance_id in plan['delete_instance_ids']:
            updates[f'instances/items/{instance_id}'] = None
        if updates:
            log(f"Aplicando borrado de {len(plan['delete_def_ids'])} definitions y "
                f"{len(plan['delete_instance_ids'])} copias...")
            firebase_request('PATCH', '.json', updates)

        after_defs, after_instances = verify_replacement(before_defs, before_instances, plan)
        armor_after = sum(1 for value in after_defs.values() if is_armor_definition(value))
        log(f'OK: {armor_after} definitions de armadura; '
            f'{len(after_instances)} copias conservadas.')
        log(f'Total final: {len(after_defs)} definitions y {len(after_instances)} copias.')
        return 0
    except ImportFailure as exc:
        log(f'ERROR: {exc}')
        return 1
    except Exception as exc:
        log(f'ERROR inesperado: {exc}')
        return 1


if __name__ == '__main__':
    sys.exit(main())
