"""Writes src/looks/spektrafilm/looks.bin and looks.json from the film profiles of spektrafilm.

You need Python 3.13 and spektrafilm 0.3.4 (https://github.com/andreavolpato/spektrafilm):
    pip install git+https://github.com/andreavolpato/spektrafilm@3bb2c2d2801ff68b92019cf1dbcbb133d60832bc
    python scripts/make-spektrafilm-looks.py

Photos from cameras already have a tone curve, and the film would add a second one. So this measures how the film
shows greys, and changes the input until greys follow our own mild curve. The colours of the film stay.
"""
import json
from pathlib import Path

import numpy as np
from spektrafilm.runtime.params_builder import digest_params, init_params
from spektrafilm.runtime.pipeline import SimulationPipeline
from spektrafilm_lut_creator.bundles import BundleSpec

SIZE = 17
FOLDER = Path(__file__).parent.parent / 'src/looks/spektrafilm'
CINEMA, KODAK, FUJI = 'kodak_2383', 'kodak_portra_endura', 'fujifilm_crystal_archive_typeii'

# profile and print, colour of the light, contrast, black, white | id, name, brand, grain, halation
FILMS = [
    ('kodak_vision3_500t', CINEMA, (0.88, 1, 1.22), 1.10, 0.025, 0.96, 'vision3_500t', 'Vision3 500T', 'Kodak', 45, 10),
    ('kodak_vision3_250d', CINEMA, (1, 1, 1), 1.05, 0.025, 0.97, 'vision3_250d', 'Vision3 250D', 'Kodak', 30, 10),
    ('kodak_vision3_250d', KODAK, (1.12, 1, 0.88), 1.08, 0.035, 0.97, 'cinestill_400d', '400D', 'CineStill', 40, 55),
    ('kodak_vision3_50d', KODAK, (1.02, 1, 1), 1.00, 0.040, 0.97, 'cinestill_50d', '50D', 'CineStill', 10, 45),
    ('kodak_ektar_100', KODAK, (1, 1, 1), 1.18, 0.010, 0.98, 'kodak_ektar_100', 'Ektar 100', 'Kodak', 15, 25),
    ('fujifilm_pro_400h', FUJI, (0.97, 1, 1.03), 0.96, 0.045, 0.97, 'fuji_400h', '400H', 'Fuji', 40, 25),
    ('fujifilm_xtra_400', FUJI, (1, 1, 1), 1.12, 0.020, 0.97, 'fuji_superia_x-tra_400', 'Superia X-Tra 400', 'Fuji', 40, 25),
]
LUMA = np.array([0.2126, 0.7152, 0.0722])


def to_srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


def develop(film, paper, light, contrast, black, white):
    # The same settings as spektrafilm's own LUT creator.
    spec = BundleSpec(film_profile=film, print_profiles=(paper,), input_color_space='sRGB', output_color_space='sRGB')
    params = init_params(film_profile=film, print_profile=paper)
    params.debug.lut_mode = True
    params.io.input_color_space = params.io.output_color_space = 'sRGB'
    params.io.input_cctf_decoding = params.io.output_cctf_encoding = False
    params.io.input_gamut_compress = spec.input_gamut_compress
    params.io.output_gamut_compress = spec.output_gamut_compress
    pipeline = SimulationPipeline(digest_params(params))

    def run(linear):
        return np.asarray(pipeline.process(linear.astype(np.float32)), dtype=float)

    # How the film shows greys, from 9 stops below white to 4 above.
    stops = np.linspace(-9, 4, 512)
    greys = run(np.repeat(2.0 ** stops[:, None], 3, 1).reshape(16, 32, 3)).reshape(-1, 3) @ LUMA
    low, high = greys.min() * 0.9, greys.max()
    shown = np.maximum.accumulate(to_srgb((greys - low) / (high - low))) + np.arange(len(greys)) * 1e-9

    def expose(v):
        """The light that makes the film show our curve."""
        s = np.where(v < 0.5, 0.5 * (2 * v) ** contrast, 1 - 0.5 * (2 * (1 - v)) ** contrast)
        return 2.0 ** np.interp(black + (white - black) * s, shown, stops)

    steps = np.linspace(0, 1, SIZE)
    b, g, r = np.meshgrid(steps, steps, steps, indexing='ij')  # red changes fastest
    colours = np.stack([r, g, b], -1).reshape(SIZE, SIZE * SIZE, 3)
    out = run(expose(colours) * np.array(light) / (np.array(light) @ LUMA))
    return np.clip(to_srgb((out - low) / (high - low)), 0, 1).reshape(-1, 3)


tables = np.stack([develop(*film[:6]) for film in FILMS])
(FOLDER / 'looks.bin').write_bytes(np.round(tables * 65535).astype('<u2').tobytes())
films = [dict(zip(('id', 'name', 'brand', 'grain', 'halation'), film[6:])) for film in FILMS]
credit = 'Derived from spektrafilm by Andrea Volpato, https://github.com/andreavolpato/spektrafilm, CC BY-SA 4.0. Modified: see CHANGELOG.txt.'
(FOLDER / 'looks.json').write_text(json.dumps({'credit': credit, 'size': SIZE, 'films': films}, indent=2) + '\n')
