#!/usr/bin/env python3
"""Agrega las definitions de Soldier sin borrar ni modificar otros ítems.

Uso:
    python agregar_soldier_a_juego.py          # dry-run, no escribe
    python agregar_soldier_a_juego.py --apply  # crea las definitions faltantes
"""

from __future__ import annotations

import argparse
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import importar_armaduras_a_juego as base

ROOT = Path(__file__).resolve().parent
DEFAULT_CATALOG = ROOT / 'assets' / 'armor' / 'catalogo-armaduras.json'
DESIGN = 'Soldier'


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog', type=Path, default=DEFAULT_CATALOG)
    parser.add_argument('--apply', action='store_true', help='Ejecuta la adición; sin este flag solo simula.')
    args = parser.parse_args()

    try:
        catalog_items = base.load_catalog(args.catalog)
        soldier_items = [item for item in catalog_items if item['armorDesign'] == DESIGN]
        if len(soldier_items) != 9:
            raise base.ImportFailure(f'El catálogo debe tener 9 ítems de {DESIGN}; tiene {len(soldier_items)}.')
        before_defs = base.get_collection('defs/items.json')
        before_instances = base.get_collection('instances/items.json')
        existing_by_pair = {}
        for definition_id, definition in before_defs.items():
            if not base.is_armor_definition(definition) or definition.get('armorDesign') != DESIGN:
                continue
            pair = (definition.get('armorDesign'), definition.get('armorPart'))
            if pair in existing_by_pair:
                raise base.ImportFailure(f'Ya existen definitions duplicadas para {pair}.')
            existing_by_pair[pair] = definition_id

        missing = [
            item for item in soldier_items
            if (item['armorDesign'], item['armorPart']) not in existing_by_pair
        ]
        new_definitions = [base.new_definition(item) for item in missing]
        base.log(f'{DESIGN}: {len(soldier_items)} ítems en catálogo; '
                 f'{len(existing_by_pair)} definitions existentes; {len(new_definitions)} por crear.')
        base.log(f'Estado actual: {len(before_defs)} definitions y {len(before_instances)} copias.')
        base.log('Operación aditiva: no se borra ni modifica ninguna copia o definition previa.')
        if not args.apply:
            base.log('DRY RUN: no se escribió nada. Ejecuta con --apply para agregar Soldier.')
            return 0

        backup_path = base.write_backup(before_defs, before_instances, args.catalog)
        base.log(f'Respaldo: {backup_path}')
        created_ids = []
        errors = []
        with ThreadPoolExecutor(max_workers=6) as executor:
            futures = {}
            for definition in new_definitions:
                future = executor.submit(
                    base.firebase_request, 'PUT', f"defs/items/{definition['id']}.json", definition
                )
                futures[future] = definition
            for future in as_completed(futures):
                definition = futures[future]
                try:
                    future.result()
                    created_ids.append(definition['id'])
                    base.log(f"Creada definition: {definition['name']}")
                except Exception as error:
                    errors.append(f"{definition['name']}: {error}")
        if errors:
            if created_ids:
                cleanup = {f'defs/items/{definition_id}': None for definition_id in created_ids}
                try:
                    base.firebase_request('PATCH', '.json', cleanup)
                except Exception as cleanup_error:
                    base.log(f'No se pudo limpiar la creación parcial: {cleanup_error}')
            raise base.ImportFailure('Fallaron escrituras: ' + ' | '.join(errors))

        after_defs = base.get_collection('defs/items.json')
        after_instances = base.get_collection('instances/items.json')
        errors = []
        expected_ids = set(before_defs) | {definition['id'] for definition in new_definitions}
        if set(after_defs) != expected_ids:
            errors.append('Los IDs finales de definitions no coinciden con el plan aditivo.')
        for definition_id, definition in before_defs.items():
            if after_defs.get(definition_id) != definition:
                errors.append(f'La definition previa {definition_id} cambió.')
        if after_instances != before_instances:
            errors.append('Las copias cambiaron durante una operación que solo debía agregar definitions.')

        for item in soldier_items:
            pair = (item['armorDesign'], item['armorPart'])
            matches = [
                definition for definition in after_defs.values()
                if base.is_armor_definition(definition)
                and (definition.get('armorDesign'), definition.get('armorPart')) == pair
            ]
            if len(matches) != 1:
                errors.append(f'Debería haber una definition para {pair}; hay {len(matches)}.')
                continue
            actual = matches[0]
            for field in ('name', 'kind', 'published', 'armorPart', 'armorDesign', *base.STAT_FIELDS):
                expected = item.get(field, 0) if field in base.STAT_FIELDS else item.get(field)
                if field == 'kind':
                    expected = 'item'
                elif field == 'published':
                    expected = True
                if actual.get(field) != expected:
                    errors.append(f"La definition de {pair} difiere en {field}.")
        if errors:
            raise base.ImportFailure('Verificación fallida:\n - ' + '\n - '.join(errors))

        armor_count = sum(1 for definition in after_defs.values() if base.is_armor_definition(definition))
        base.log(f'OK: {len(after_defs)} definitions totales; {armor_count} de armadura; '
                 f'{len(after_instances)} copias intactas.')
        return 0
    except base.ImportFailure as error:
        base.log(f'ERROR: {error}')
        return 1
    except Exception as error:
        base.log(f'ERROR inesperado: {error}')
        return 1


if __name__ == '__main__':
    sys.exit(main())
