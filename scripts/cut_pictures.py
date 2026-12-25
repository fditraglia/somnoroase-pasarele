# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow", "numpy", "scipy"]
# ///
"""Cut the painted word pictures in art-src/pictures/ into src/assets/pictures/.

content/picture-sheets.tsv lists, for each sheet, its grid and the word each cell shows, in reading order; "-" skips a cell that is not used. The painter does not keep strictly to the grid, so a picture is found by its outline and assigned to the cell that holds its middle, rather than cut along the grid lines.

A picture is named after its word without diacritics (casă -> casa.webp). Only words that are in content/words.tsv are written, so a sheet can hold pictures for topics that are not in the game yet.

Run:  uv run scripts/cut_pictures.py      (then scripts/build_content.py)
"""
import io
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_content import PICTURES, picture_name, read_tsv  # noqa: E402
from process_art import key_magenta  # noqa: E402

SIZE = 256   # side of the finished square picture
MARGIN = 6   # clear pixels around the picture


def cut(sheet: Image.Image, cols: int, rows: int) -> dict[int, Image.Image]:
    """Cell number -> the picture whose middle lies in that cell."""
    px = np.asarray(sheet)
    solid = px[..., 3] > 24
    labels, n = ndimage.label(ndimage.binary_dilation(solid, iterations=2))
    height, width = solid.shape
    boxes = ndimage.find_objects(labels)
    cells: dict[int, list[int]] = {}
    for k, box in enumerate(boxes, start=1):
        if solid[box][labels[box] == k].sum() < 150:
            continue  # a stray speck of the background
        cy = (box[0].start + box[0].stop) / 2
        cx = (box[1].start + box[1].stop) / 2
        cells.setdefault(int(cy * rows / height) * cols + int(cx * cols / width), []).append(k)
    out = {}
    for cell, parts in cells.items():
        area = tuple(slice(min(boxes[k - 1][d].start for k in parts), max(boxes[k - 1][d].stop for k in parts))
                     for d in (0, 1))
        own = px[area].copy()
        own[..., 3] = np.where(np.isin(labels[area], parts), own[..., 3], 0)
        img = Image.fromarray(own, "RGBA")
        img = img.crop(img.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox())
        scale = (SIZE - 2 * MARGIN) / max(img.size)
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
        canvas = Image.new("RGBA", (SIZE, SIZE))
        canvas.alpha_composite(img, ((SIZE - img.width) // 2, (SIZE - img.height) // 2))
        out[cell] = canvas
    return out


def cut_sheet(row: dict) -> dict[int, bytes]:
    """Cell number -> the finished file. Runs in a worker process."""
    source = next((ROOT / "art-src" / "pictures").glob(f"{row['sheet']}.*"))  # .png or lossless .webp
    out = {}
    for cell, img in cut(key_magenta(Image.open(source)), int(row["cols"]), int(row["rows"])).items():
        buffer = io.BytesIO()
        img.save(buffer, "WEBP", quality=86)
        out[cell] = buffer.getvalue()
    return out


def main() -> None:
    known = {r["ro"].strip() for r in read_tsv(ROOT / "content" / "words.tsv")}
    PICTURES.mkdir(parents=True, exist_ok=True)
    written: dict[str, str] = {}
    problems = []
    sheets = read_tsv(ROOT / "content" / "picture-sheets.tsv")
    with ProcessPoolExecutor(4) as pool:
        cuts = list(pool.map(cut_sheet, sheets))
    for row, found in zip(sheets, cuts):
        cols, rows = int(row["cols"]), int(row["rows"])
        words = [w.strip() for w in row["words"].split(",")]
        if len(words) != cols * rows:
            problems.append(f"{row['sheet']}: {len(words)} words for {cols * rows} cells")
            continue
        for cell, word in enumerate(words):
            if word == "-" or word not in known:
                continue
            name = picture_name(word)
            if cell not in found:
                problems.append(f"{row['sheet']}: nothing found for {word}")
            elif name in written:
                problems.append(f"{word} and {written[name]} would share the file {name}.webp")
            else:
                written[name] = word
                (PICTURES / f"{name}.webp").write_bytes(found[cell])
    for old in PICTURES.glob("*.webp"):  # pictures of words that have left the game
        if old.stem not in written:
            old.unlink()
    size = sum((PICTURES / f"{n}.webp").stat().st_size for n in written)
    print(f"{len(written)} pictures, {size / 1024:.0f} KB")
    for p in problems:
        print("PROBLEM:", p)
    if problems:
        sys.exit(1)


if __name__ == "__main__":
    main()
