#!/usr/bin/env python3
"""Genera el set low-poly Soldier sin depender de Blender.

Uso:
    python generar_armadura_soldier.py --output /ruta/temporal
    python generar_armadura_soldier.py --force

Las cajas y jerarquias de COP versión 1 se usan solo como referencia de
montaje. La geometria y los materiales de Soldier se generan desde cero.
"""

from __future__ import annotations

import argparse
import copy
import json
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
DEFAULT_TEMPLATE = ROOT / 'assets' / 'armor' / 'COP versión 1'
DEFAULT_OUTPUT = ROOT / 'assets' / 'armor' / 'Soldier'
PIECES = [
    'arma', 'auriculares', 'brasalete', 'casco', 'forearmL', 'forearmR',
    'holo', 'mochila', 'mochilaAntena', 'mochilaLuz', 'shinL', 'shinR',
    'shoeL', 'shoeR', 'thighL', 'thighR', 'torso', 'upperArmL', 'upperArmR',
]

PALETTE = [
    {
        'name': 'Soldier primary', 'doubleSided': True,
        'pbrMetallicRoughness': {
            'baseColorFactor': [0.105, 0.175, 0.235, 1.0],
            'metallicFactor': 0.65, 'roughnessFactor': 0.42,
        },
    },
    {
        'name': 'Soldier secondary', 'doubleSided': True,
        'pbrMetallicRoughness': {
            'baseColorFactor': [0.29, 0.38, 0.44, 1.0],
            'metallicFactor': 0.55, 'roughnessFactor': 0.48,
        },
    },
    {
        'name': 'Soldier dark joints', 'doubleSided': True,
        'pbrMetallicRoughness': {
            'baseColorFactor': [0.018, 0.027, 0.036, 1.0],
            'metallicFactor': 0.25, 'roughnessFactor': 0.72,
        },
    },
    {
        'name': 'Soldier light metal', 'doubleSided': True,
        'pbrMetallicRoughness': {
            'baseColorFactor': [0.52, 0.62, 0.68, 1.0],
            'metallicFactor': 0.45, 'roughnessFactor': 0.38,
        },
    },
    {
        'name': 'Soldier cyan', 'doubleSided': True,
        'emissiveFactor': [0.015, 0.32, 0.48],
        'pbrMetallicRoughness': {
            'baseColorFactor': [0.015, 0.62, 0.82, 1.0],
            'metallicFactor': 0.15, 'roughnessFactor': 0.25,
        },
    },
    {
        'name': 'Soldier holo', 'doubleSided': True, 'alphaMode': 'BLEND',
        'emissiveFactor': [0.01, 0.25, 0.42],
        'pbrMetallicRoughness': {
            'baseColorFactor': [0.015, 0.55, 0.85, 0.42],
            'metallicFactor': 0.05, 'roughnessFactor': 0.25,
        },
    },
]
PRIMARY, SECONDARY, DARK, LIGHT, CYAN, HOLO = range(6)


class GeometryBuilder:
    def __init__(self):
        self.binary = bytearray()
        self.buffer_views = []
        self.accessors = []

    def _align(self):
        while len(self.binary) % 4:
            self.binary.append(0)

    def add(self, points: np.ndarray, indices: np.ndarray, material: int) -> dict:
        points = np.asarray(points, dtype='<f4').reshape((-1, 3))
        indices = np.asarray(indices, dtype=np.int64).reshape(-1)
        if len(points) == 0 or len(indices) == 0:
            raise ValueError('Geometria vacia')
        self._align()
        position_offset = len(self.binary)
        position_bytes = points.tobytes()
        self.binary.extend(position_bytes)
        position_view = len(self.buffer_views)
        self.buffer_views.append({
            'buffer': 0, 'byteOffset': position_offset,
            'byteLength': len(position_bytes), 'target': 34962,
        })
        position_accessor = len(self.accessors)
        self.accessors.append({
            'bufferView': position_view, 'componentType': 5126,
            'count': len(points), 'type': 'VEC3',
            'min': points.min(axis=0).astype(float).tolist(),
            'max': points.max(axis=0).astype(float).tolist(),
        })

        if int(indices.max(initial=0)) < 65535 and len(points) < 65536:
            index_dtype = '<u2'
            component_type = 5123
        else:
            index_dtype = '<u4'
            component_type = 5125
        self._align()
        index_offset = len(self.binary)
        index_bytes = indices.astype(index_dtype).tobytes()
        self.binary.extend(index_bytes)
        index_view = len(self.buffer_views)
        self.buffer_views.append({
            'buffer': 0, 'byteOffset': index_offset,
            'byteLength': len(index_bytes), 'target': 34963,
        })
        index_accessor = len(self.accessors)
        self.accessors.append({
            'bufferView': index_view, 'componentType': component_type,
            'count': len(indices), 'type': 'SCALAR',
        })
        return {
            'attributes': {'POSITION': position_accessor},
            'indices': index_accessor, 'material': material,
        }


def read_glb(path: Path):
    data = path.read_bytes()
    if len(data) < 20 or data[:4] != b'glTF':
        raise ValueError(f'{path} no es un GLB valido')
    _, version, _ = struct.unpack_from('<III', data, 0)
    if version != 2:
        raise ValueError(f'{path}: se esperaba GLB 2.0')
    json_length, json_type = struct.unpack_from('<II', data, 12)
    if json_type != 0x4E4F534A:
        raise ValueError(f'{path}: falta el chunk JSON')
    document = json.loads(data[20:20 + json_length].decode('utf-8'))
    bin_start = 20 + json_length
    binary = b''
    if bin_start + 8 <= len(data):
        bin_length, bin_type = struct.unpack_from('<II', data, bin_start)
        if bin_type == 0x004E4942:
            binary = data[bin_start + 8:bin_start + 8 + bin_length]
    return document, binary


def write_glb(path: Path, document: dict, binary: bytes):
    document = copy.deepcopy(document)
    document['buffers'] = [{'byteLength': len(binary)}]
    json_bytes = json.dumps(document, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    json_bytes += b' ' * ((-len(json_bytes)) % 4)
    binary = bytes(binary) + b'\x00' * ((-len(binary)) % 4)
    total_length = 12 + 8 + len(json_bytes) + (8 + len(binary) if binary else 0)
    with path.open('wb') as stream:
        stream.write(struct.pack('<III', 0x46546C67, 2, total_length))
        stream.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        stream.write(json_bytes)
        if binary:
            stream.write(struct.pack('<II', len(binary), 0x004E4942))
            stream.write(binary)


def quaternion_matrix(quaternion) -> np.ndarray:
    x, y, z, w = np.asarray(quaternion, dtype=float)
    norm = np.sqrt(x * x + y * y + z * z + w * w) or 1.0
    x, y, z, w = x / norm, y / norm, z / norm, w / norm
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0],
        [0, 0, 0, 1],
    ], dtype=float)


def local_matrix(node: dict) -> np.ndarray:
    if 'matrix' in node:
        return np.asarray(node['matrix'], dtype=float).reshape((4, 4), order='F')
    translation = np.eye(4)
    translation[:3, 3] = node.get('translation', [0, 0, 0])
    scale = np.eye(4)
    scale[0, 0], scale[1, 1], scale[2, 2] = node.get('scale', [1, 1, 1])
    return translation @ quaternion_matrix(node.get('rotation', [0, 0, 0, 1])) @ scale


def node_world_matrices(document: dict) -> dict[int, np.ndarray]:
    worlds: dict[int, np.ndarray] = {}

    def visit(index: int, parent: np.ndarray):
        world = parent @ local_matrix(document['nodes'][index])
        worlds[index] = world
        for child in document['nodes'][index].get('children', []):
            visit(child, world)

    for scene in document.get('scenes', []):
        for root in scene.get('nodes', []):
            visit(root, np.eye(4))
    for index in range(len(document.get('nodes', []))):
        if index not in worlds:
            visit(index, np.eye(4))
    return worlds


def accessor_array(document: dict, binary: bytes, index: int) -> np.ndarray:
    accessor = document['accessors'][index]
    view = document['bufferViews'][accessor['bufferView']]
    component = accessor['componentType']
    formats = {
        5120: ('<i1', 1), 5121: ('<u1', 1), 5122: ('<i2', 2),
        5123: ('<u2', 2), 5125: ('<u4', 4), 5126: ('<f4', 4),
    }
    if component not in formats:
        raise ValueError(f'ComponentType no soportado: {component}')
    dtype, item_size = formats[component]
    components = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[accessor['type']]
    count = accessor['count']
    offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
    stride = view.get('byteStride', item_size * components)
    if stride == item_size * components:
        return np.frombuffer(binary, dtype=dtype, count=count * components, offset=offset).reshape(count, components).copy()
    return np.ndarray(
        (count, components), dtype=dtype, buffer=binary, offset=offset,
        strides=(stride, item_size),
    ).copy()


def transform_points(points: np.ndarray, matrix: np.ndarray) -> np.ndarray:
    homogeneous = np.concatenate([points, np.ones((len(points), 1))], axis=1)
    transformed = (matrix @ homogeneous.T).T
    return transformed[:, :3] / transformed[:, 3:4]


def box_geometry(center, size):
    center = np.asarray(center, dtype=float)
    size = np.maximum(np.asarray(size, dtype=float), 1e-7)
    vertices = np.array([
        [-1, -1, -1], [-1, -1, 1], [-1, 1, -1], [-1, 1, 1],
        [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1],
    ], dtype=float) * (size / 2) + center
    faces = np.array([
        [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5],
        [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3],
        [0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6],
    ], dtype=np.int64)
    return vertices, faces


def add_box(parts, center, size, material):
    vertices, faces = box_geometry(center, size)
    parts.append((vertices, faces, material))


def add_frustum_y(parts, center, size, material, top=1.0, bottom=1.0, sides=8):
    center = np.asarray(center, dtype=float)
    size = np.maximum(np.asarray(size, dtype=float), 1e-7)
    bottom_y = center[1] - size[1] / 2
    top_y = center[1] + size[1] / 2
    vertices = []
    for y, factor in ((bottom_y, bottom), (top_y, top)):
        for index in range(sides):
            angle = 2 * np.pi * index / sides + np.pi / sides
            vertices.append([
                center[0] + np.cos(angle) * size[0] * factor / 2,
                y,
                center[2] + np.sin(angle) * size[2] * factor / 2,
            ])
    bottom_center = len(vertices)
    vertices.append([center[0], bottom_y, center[2]])
    top_center = len(vertices)
    vertices.append([center[0], top_y, center[2]])
    faces = []
    for index in range(sides):
        following = (index + 1) % sides
        bottom = index
        bottom_next = following
        top = sides + index
        top_next = sides + following
        faces.extend([[bottom, bottom_next, top_next], [bottom, top_next, top]])
        faces.append([bottom_center, bottom_next, bottom])
        faces.append([top_center, top, top_next])
    parts.append((np.asarray(vertices, dtype=float), np.asarray(faces, dtype=np.int64), material))


def add_sphere(parts, center, size, material, segments=8, rings=4):
    center = np.asarray(center, dtype=float)
    size = np.maximum(np.asarray(size, dtype=float), 1e-7)
    vertices = [[center[0], center[1] + size[1] / 2, center[2]]]
    for ring in range(1, rings):
        phi = np.pi * ring / rings
        y = center[1] + np.cos(phi) * size[1] / 2
        radius = np.sin(phi)
        for index in range(segments):
            angle = 2 * np.pi * index / segments
            vertices.append([
                center[0] + np.cos(angle) * radius * size[0] / 2,
                y,
                center[2] + np.sin(angle) * radius * size[2] / 2,
            ])
    bottom = len(vertices)
    vertices.append([center[0], center[1] - size[1] / 2, center[2]])
    faces = []
    for index in range(segments):
        following = (index + 1) % segments
        faces.append([0, 1 + index, 1 + following])
    for ring in range(rings - 2):
        current = 1 + ring * segments
        following_ring = current + segments
        for index in range(segments):
            following = (index + 1) % segments
            faces.extend([
                [current + index, current + following, following_ring + following],
                [current + index, following_ring + following, following_ring + index],
            ])
    last_ring = 1 + (rings - 2) * segments
    for index in range(segments):
        following = (index + 1) % segments
        faces.append([bottom, last_ring + following, last_ring + index])
    parts.append((np.asarray(vertices, dtype=float), np.asarray(faces, dtype=np.int64), material))


def add_cylinder_between(parts, start, end, radius, material, sides=8):
    start = np.asarray(start, dtype=float)
    end = np.asarray(end, dtype=float)
    axis = end - start
    length = np.linalg.norm(axis)
    if length < 1e-8:
        return
    axis /= length
    reference = np.asarray([0.0, 1.0, 0.0]) if abs(axis[1]) < 0.9 else np.asarray([1.0, 0.0, 0.0])
    u = np.cross(axis, reference)
    u /= np.linalg.norm(u)
    v = np.cross(axis, u)
    v /= np.linalg.norm(v)
    vertices = []
    for point in (start, end):
        for index in range(sides):
            angle = 2 * np.pi * index / sides
            vertices.append(point + radius * (np.cos(angle) * u + np.sin(angle) * v))
    vertices.extend([start, end])
    faces = []
    for index in range(sides):
        following = (index + 1) % sides
        faces.extend([[index, following, sides + following], [index, sides + following, sides + index]])
        faces.append([2 * sides, following, index])
        faces.append([2 * sides + 1, sides + index, sides + following])
    parts.append((np.asarray(vertices, dtype=float), np.asarray(faces, dtype=np.int64), material))


def soldier_parts(piece: str, minimum: np.ndarray, maximum: np.ndarray):
    """Crea las piezas en coordenadas del personaje, dentro de la caja original."""
    center = (minimum + maximum) / 2
    size = np.maximum(maximum - minimum, 1e-5)
    parts = []

    def box(offset, dimensions, material):
        add_box(parts, center + np.asarray(offset) * size, np.asarray(dimensions) * size, material)

    def frustum(offset, dimensions, material, top=1.0, bottom=1.0, sides=8):
        add_frustum_y(parts, center + np.asarray(offset) * size, np.asarray(dimensions) * size,
                      material, top=top, bottom=bottom, sides=sides)

    def sphere(offset, dimensions, material, segments=8, rings=4):
        add_sphere(parts, center + np.asarray(offset) * size, np.asarray(dimensions) * size,
                   material, segments=segments, rings=rings)

    if piece == 'casco':
        sphere((0, -0.12, 0), (0.94, 1.25, 0.94), PRIMARY)
        box((0.16, -0.38, 0), (0.60, 0.42, 0.60), DARK)
        box((0.05, -0.55, 0), (0.50, 0.30, 0.50), DARK)
        box((0.05, -0.72, 0), (0.45, 0.45, 0.45), DARK)
        box((0.02, -0.05, 0.43), (0.45, 0.40, 0.10), SECONDARY)
        box((0.02, -0.05, -0.43), (0.45, 0.40, 0.10), SECONDARY)
        box((0.47, 0.02, 0), (0.08, 0.16, 0.58), CYAN)
        box((0, 0.43, 0), (0.35, 0.06, 0.25), LIGHT)
    elif piece == 'torso':
        frustum((-0.04, 0, 0), (0.76, 0.95, 0.76), DARK, top=0.85, bottom=0.72)
        frustum((0, -0.08, 0), (0.88, 0.78, 0.88), PRIMARY, top=1.10, bottom=0.75)
        box((0.43, 0.15, 0), (0.10, 0.42, 0.58), SECONDARY)
        box((0.50, 0.15, 0), (0.06, 0.18, 0.12), CYAN)
        box((0, 0.43, 0), (0.55, 0.10, 0.45), LIGHT)
    elif piece.startswith('upperArm'):
        frustum((0, -0.12, 0), (0.42, 0.70, 0.42), PRIMARY, top=1.15, bottom=0.75)
        frustum((0, -0.40, 0), (0.38, 0.18, 0.38), DARK, top=1.0, bottom=0.85)
        sphere((0, 0.25, 0), (0.90, 0.38, 0.90), SECONDARY, rings=3)
        sphere((0.08, 0.30, 0), (0.65, 0.25, 0.70), PRIMARY, rings=3)
        box((0.23, -0.10, 0), (0.06, 0.35, 0.12), CYAN)
    elif piece in ('forearmL', 'forearmR'):
        frustum((0, 0, 0), (0.85, 0.90, 0.85), PRIMARY, top=1.15, bottom=0.70)
        frustum((0, -0.43, 0), (0.75, 0.15, 0.75), DARK, top=1.0, bottom=0.85)
        sphere((0, 0.38, 0), (0.75, 0.25, 0.75), SECONDARY, rings=3)
        box((0.45, 0, 0), (0.08, 0.42, 0.18), CYAN)
    elif piece in ('thighL', 'thighR'):
        frustum((0, 0, 0), (0.85, 0.90, 0.85), PRIMARY, top=1.10, bottom=0.75)
        frustum((0, 0.40, 0), (0.75, 0.18, 0.75), DARK, top=1.0, bottom=0.90)
        sphere((0, -0.38, 0), (0.80, 0.22, 0.80), SECONDARY, rings=3)
        box((0.45, 0, 0), (0.08, 0.40, 0.18), CYAN)
    elif piece in ('shinL', 'shinR'):
        frustum((0, 0, 0), (0.85, 0.90, 0.85), PRIMARY, top=1.0, bottom=0.75)
        frustum((0, 0.40, 0), (0.75, 0.16, 0.75), DARK, top=1.0, bottom=0.90)
        frustum((0, -0.40, 0), (0.75, 0.16, 0.75), DARK, top=0.90, bottom=1.0)
        box((0.45, 0.05, 0), (0.08, 0.48, 0.28), SECONDARY)
        box((0.50, 0.05, 0), (0.05, 0.30, 0.12), CYAN)
    elif piece in ('shoeL', 'shoeR'):
        box((0, -0.38, 0), (0.95, 0.18, 0.90), DARK)
        box((0, 0.05, 0), (0.88, 0.65, 0.85), PRIMARY)
        box((0.32, 0, 0), (0.35, 0.45, 0.75), SECONDARY)
        box((0.15, 0.40, 0), (0.45, 0.08, 0.40), CYAN)
    elif piece == 'mochila':
        box((0, 0, 0), (0.85, 0.85, 0.85), PRIMARY)
        box((-0.43, 0, 0), (0.12, 0.70, 0.70), DARK)
        box((0, 0.40, 0), (0.70, 0.15, 0.70), SECONDARY)
        box((-0.52, 0.15, 0), (0.08, 0.18, 0.30), CYAN)
    elif piece == 'mochilaAntena':
        start = center + np.asarray([0, -0.5, 0]) * size
        end = center + np.asarray([0, 0.5, 0]) * size
        radius = max(0.002, min(size[0], size[2]) * 0.35)
        add_cylinder_between(parts, start, end, radius, LIGHT)
        add_sphere(parts, end, np.asarray([radius * 3, radius * 3, radius * 3]), CYAN, segments=6, rings=3)
    elif piece == 'mochilaLuz':
        sphere((0, 0, 0), (0.90, 0.90, 0.90), CYAN, segments=8, rings=3)
    elif piece == 'brasalete':
        frustum((0, 0, 0), (0.85, 0.85, 0.85), SECONDARY, top=1.0, bottom=0.85)
        box((0.45, 0, 0), (0.08, 0.35, 0.35), CYAN)
    elif piece == 'holo':
        box((0, 0, 0), (0.90, 0.90, 0.90), HOLO)
        box((0.10, 0, 0), (0.45, 0.55, 0.45), CYAN)
    elif piece == 'arma':
        box((0, 0.10, 0), (0.70, 0.65, 0.70), SECONDARY)
        frustum((0, -0.25, 0), (0.45, 0.55, 0.45), DARK, top=1.0, bottom=0.70)
        frustum((0, -0.48, 0), (0.55, 0.12, 0.55), DARK, top=1.0, bottom=0.85)
        box((0.38, 0, 0), (0.08, 0.65, 0.16), CYAN)
        box((0, 0.45, 0), (0.35, 0.15, 0.35), LIGHT)
    elif piece == 'auriculares':
        for side in (-1, 1):
            box((0, 0, side * 0.38), (0.70, 0.65, 0.25), DARK)
            box((0.35, 0, side * 0.38), (0.15, 0.35, 0.20), CYAN)
    else:
        raise ValueError(f'Diseno desconocido: {piece}')
    return parts


def source_bounds(source: dict, binary: bytes, worlds: dict):
    points = []
    for node_index, node in enumerate(source.get('nodes', [])):
        if 'mesh' not in node:
            continue
        world = worlds[node_index]
        for primitive in source['meshes'][node['mesh']].get('primitives', []):
            position = accessor_array(source, binary, primitive['attributes']['POSITION']).astype(float)
            points.append(transform_points(position, world))
    if not points:
        raise ValueError('La plantilla no tiene mallas')
    all_points = np.concatenate(points, axis=0)
    return all_points.min(axis=0), all_points.max(axis=0)


def generate_piece(template_path: Path, piece: str, output_path: Path):
    source, binary = read_glb(template_path)
    worlds = node_world_matrices(source)
    minimum, maximum = source_bounds(source, binary, worlds)
    parts = soldier_parts(piece, minimum, maximum)
    mesh_nodes = [index for index, node in enumerate(source.get('nodes', [])) if 'mesh' in node]
    if not mesh_nodes:
        raise ValueError(f'{piece}: la plantilla no tiene nodos de malla')
    anchor = mesh_nodes[0]
    inverse = np.linalg.inv(worlds[anchor])

    new_document = {
        'asset': {'generator': 'Soldier procedural low-poly generator', 'version': '2.0'},
        'scenes': copy.deepcopy(source.get('scenes', [{'nodes': list(range(len(source.get('nodes', []))))}])),
        'nodes': copy.deepcopy(source.get('nodes', [])),
        'meshes': [], 'materials': copy.deepcopy(PALETTE),
        'accessors': [], 'bufferViews': [],
    }
    for node in new_document['nodes']:
        node.pop('mesh', None)
    builder = GeometryBuilder()
    mesh = {'name': piece, 'primitives': []}
    all_scene_points = []
    for points, faces, material in parts:
        all_scene_points.append(points)
        local_points = transform_points(points, inverse)
        mesh['primitives'].append(builder.add(local_points, faces, material))
    new_document['meshes'].append(mesh)
    new_document['nodes'][anchor]['mesh'] = 0
    new_document['accessors'] = builder.accessors
    new_document['bufferViews'] = builder.buffer_views
    new_document['buffers'] = [{'byteLength': len(builder.binary)}]
    write_glb(output_path, new_document, bytes(builder.binary))
    scene_points = np.concatenate(all_scene_points, axis=0)
    return {
        'piece': piece,
        'vertices': int(sum(len(points) for points, _, _ in parts)),
        'triangles': int(sum(len(faces) for _, faces, _ in parts)),
        'bytes': output_path.stat().st_size,
        'sceneMin': scene_points.min(axis=0).tolist(),
        'sceneMax': scene_points.max(axis=0).tolist(),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--template', type=Path, default=DEFAULT_TEMPLATE)
    parser.add_argument('--output', type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument('--force', action='store_true', help='Sobrescribe solo los GLB de Soldier')
    parser.add_argument('--only', help='Genera una sola pieza, por ejemplo casco')
    args = parser.parse_args()
    pieces = [args.only] if args.only else PIECES
    if any(piece not in PIECES for piece in pieces):
        parser.error('Pieza desconocida: ' + ', '.join(pieces))
    args.output.mkdir(parents=True, exist_ok=True)
    targets = [args.output / f'{piece}.glb' for piece in pieces]
    if not args.force:
        existing = [str(path) for path in targets if path.exists()]
        if existing:
            print('Ya existen archivos; usa --force para reemplazarlos: ' + ', '.join(existing), file=sys.stderr)
            return 1
    try:
        for piece, target in zip(pieces, targets):
            result = generate_piece(args.template / f'{piece}.glb', piece, target)
            print(json.dumps(result, ensure_ascii=False))
    except Exception as error:
        print(f'ERROR: {error}', file=sys.stderr)
        return 1
    print(f'OK: {len(targets)} GLB de Soldier en {args.output}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
