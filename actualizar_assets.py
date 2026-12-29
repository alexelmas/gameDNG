"""Actualiza los listings locales del juego desde assets/models.

Es un launcher para el modo creador local: reutiliza el generador Node existente
para mantener una sola implementacion y no necesita servidor.
"""

from pathlib import Path
import shutil
import subprocess
import sys


ROOT = Path(__file__).resolve().parent
GENERATOR = ROOT / "assets" / "models" / "build-world-models.mjs"


def main() -> int:
    if not GENERATOR.is_file():
        print(f"No se encontro el generador: {GENERATOR}", file=sys.stderr)
        return 1

    node = shutil.which("node")
    if node is None:
        print(
            "No se encontro Node.js en el PATH. Instala Node.js o usa el generador existente.",
            file=sys.stderr,
        )
        return 1

    print("Actualizando listings desde assets/models ...")
    try:
        result = subprocess.run(
            [node, str(GENERATOR)],
            cwd=str(ROOT),
            check=False,
        )
    except OSError as error:
        print(f"No se pudo ejecutar el generador: {error}", file=sys.stderr)
        return 1

    if result.returncode != 0:
        print("La actualizacion fallo; revisa el error anterior.", file=sys.stderr)
        return result.returncode

    print("Listas actualizadas. Recarga el juego con F5.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
