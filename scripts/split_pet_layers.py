from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

SCALE = 4
ROOT = Path(__file__).resolve().parents[1] / "public" / "assets" / "pet"
OUTFITS = ["default", "casual", "sport", "pajamas", "bikini"]
MOODS = ["idle", "happy", "sleepy", "work", "feed"]
LAYERS = ["body", "head", "eyes", "mouth", "left-arm", "right-arm", "accessory"]
COMPOSE_ORDER = ["body", "left-arm", "right-arm", "head", "eyes", "mouth", "accessory"]
TOP_LAYERS = ["left-arm", "right-arm", "head", "eyes", "mouth", "accessory"]


def scaled_points(points: list[tuple[int, int]]) -> list[tuple[int, int]]:
    return [(int(x * SCALE), int(y * SCALE)) for x, y in points]


def new_mask(size: tuple[int, int]) -> Image.Image:
    return Image.new("L", (size[0] * SCALE, size[1] * SCALE), 0)


def down(mask: Image.Image) -> Image.Image:
    return mask.resize((mask.size[0] // SCALE, mask.size[1] // SCALE), Image.Resampling.LANCZOS)


def draw_ellipse(mask: Image.Image, box: tuple[int, int, int, int]) -> None:
    ImageDraw.Draw(mask).ellipse(tuple(int(v * SCALE) for v in box), fill=255)


def draw_polygon(mask: Image.Image, points: list[tuple[int, int]]) -> None:
    ImageDraw.Draw(mask).polygon(scaled_points(points), fill=255)


def draw_rect(mask: Image.Image, box: tuple[int, int, int, int]) -> None:
    ImageDraw.Draw(mask).rounded_rectangle(
        tuple(int(v * SCALE) for v in box),
        radius=18 * SCALE,
        fill=255,
    )


def is_accessory_pixel(mood: str, rgba: tuple[int, int, int, int]) -> bool:
    r, g, b, a = rgba
    if a <= 8:
        return False

    yellow = r > 185 and g > 135 and b < 145
    blue = b > 140 and g > 110 and r < 180
    pink = r > 190 and g < 155 and b < 190

    if mood == "happy":
        return yellow
    if mood == "sleepy":
        return blue
    if mood == "work":
        return yellow or blue
    if mood == "feed":
        return yellow or pink

    return False


def filter_accessory_mask(src: Image.Image, mood: str, region_mask: Image.Image) -> Image.Image:
    accessory = Image.new("L", src.size, 0)
    accessory_data = []

    for rgba, region_alpha in zip(src.getdata(), region_mask.getdata()):
        accessory_data.append(region_alpha if region_alpha > 0 and is_accessory_pixel(mood, rgba) else 0)

    accessory.putdata(accessory_data)
    return accessory


def build_masks(src: Image.Image, mood: str) -> dict[str, Image.Image]:
    size = src.size
    masks = {name: new_mask(size) for name in LAYERS if name != "body"}

    if mood == "idle":
        draw_ellipse(masks["head"], (315, 65, 705, 590))
        draw_polygon(masks["head"], [(315, 245), (425, 55), (620, 75), (720, 285), (690, 585), (445, 590), (315, 440)])
        draw_rect(masks["eyes"], (390, 248, 625, 360))
        draw_rect(masks["mouth"], (468, 342, 562, 428))
        draw_polygon(masks["left-arm"], [(255, 505), (395, 505), (395, 825), (300, 835), (260, 700)])
        draw_polygon(masks["right-arm"], [(625, 505), (760, 510), (760, 1010), (645, 1005), (625, 705)])
    elif mood == "happy":
        draw_ellipse(masks["head"], (305, 50, 730, 600))
        draw_polygon(masks["head"], [(305, 245), (430, 40), (650, 60), (745, 280), (710, 605), (450, 600), (305, 445)])
        draw_rect(masks["eyes"], (385, 220, 650, 355))
        draw_rect(masks["mouth"], (462, 340, 565, 465))
        draw_polygon(masks["left-arm"], [(145, 165), (340, 170), (350, 550), (190, 555), (135, 330)])
        draw_polygon(masks["right-arm"], [(675, 165), (925, 165), (930, 550), (690, 555), (665, 330)])
        draw_ellipse(masks["accessory"], (250, 180, 360, 330))
        draw_ellipse(masks["accessory"], (660, 175, 780, 340))
    elif mood == "sleepy":
        draw_ellipse(masks["head"], (320, 115, 650, 585))
        draw_polygon(masks["head"], [(330, 240), (415, 95), (595, 120), (675, 320), (610, 590), (425, 570), (325, 440)])
        draw_rect(masks["eyes"], (390, 320, 555, 386))
        draw_rect(masks["mouth"], (480, 400, 555, 448))
        draw_polygon(masks["left-arm"], [(300, 810), (410, 800), (438, 904), (340, 948), (286, 900)])
        draw_polygon(masks["right-arm"], [(515, 730), (655, 740), (650, 884), (530, 905), (485, 820)])
        draw_polygon(masks["accessory"], [(600, 155), (770, 125), (800, 340), (620, 365), (560, 245)])
    elif mood == "work":
        draw_ellipse(masks["head"], (330, 85, 720, 610))
        draw_polygon(masks["head"], [(335, 245), (455, 70), (650, 88), (745, 300), (700, 610), (470, 600), (335, 450)])
        draw_rect(masks["eyes"], (390, 290, 645, 390))
        draw_rect(masks["mouth"], (485, 395, 560, 440))
        draw_polygon(masks["left-arm"], [(255, 690), (465, 710), (470, 865), (285, 875), (205, 805)])
        draw_polygon(masks["right-arm"], [(490, 705), (715, 690), (760, 805), (650, 880), (485, 840)])
        draw_ellipse(masks["accessory"], (285, 230, 380, 330))
        draw_ellipse(masks["accessory"], (260, 610, 380, 735))
    elif mood == "feed":
        draw_ellipse(masks["head"], (320, 75, 735, 620))
        draw_polygon(masks["head"], [(320, 250), (450, 70), (665, 80), (760, 295), (705, 620), (465, 610), (320, 450)])
        draw_rect(masks["eyes"], (385, 320, 665, 405))
        draw_rect(masks["mouth"], (480, 390, 590, 505))
        draw_polygon(masks["left-arm"], [(310, 415), (560, 395), (585, 565), (410, 675), (290, 575)])
        draw_polygon(masks["right-arm"], [(470, 590), (750, 610), (775, 790), (560, 845), (450, 735)])
        draw_ellipse(masks["accessory"], (270, 205, 370, 440))
        draw_ellipse(masks["accessory"], (520, 470, 635, 600))
    else:
        raise ValueError(f"Unknown mood: {mood}")

    result = {name: down(mask) for name, mask in masks.items()}
    result["accessory"] = filter_accessory_mask(src, mood, result["accessory"])

    feature_union = ImageChops.lighter(result["eyes"], result["mouth"])
    result["head"] = ImageChops.subtract(result["head"], feature_union)

    moving_union = Image.new("L", size, 0)
    for name in ["head", "eyes", "mouth", "left-arm", "right-arm", "accessory"]:
        moving_union = ImageChops.lighter(moving_union, result[name])
    result["body"] = ImageChops.invert(moving_union)
    return result


def extract(src: Image.Image, mask: Image.Image) -> Image.Image:
    alpha = ImageChops.multiply(src.split()[-1], mask)
    out = Image.new("RGBA", src.size, (0, 0, 0, 0))
    out.paste(src, (0, 0), alpha)
    return out


def compose_layers(out_dir: Path, size: tuple[int, int], layers: list[str] | None = None) -> Image.Image:
    comp = Image.new("RGBA", size, (0, 0, 0, 0))
    for layer in (layers if layers is not None else COMPOSE_ORDER):
        comp.alpha_composite(Image.open(out_dir / f"{layer}.png").convert("RGBA"))
    return comp


def fill_body_seams(src: Image.Image, out_dir: Path) -> None:
    body_path = out_dir / "body.png"
    body = Image.open(body_path).convert("RGBA")
    top = compose_layers(out_dir, src.size, TOP_LAYERS)

    src_alpha = src.split()[-1]
    top_alpha = top.split()[-1]
    body_alpha = body.split()[-1]

    next_alpha = []
    changed = False

    for src_a, top_a, body_a in zip(src_alpha.getdata(), top_alpha.getdata(), body_alpha.getdata()):
        required = 0
        if src_a > top_a and top_a < 255:
            required = min(255, round((src_a - top_a) * 255 / (255 - top_a)))

        next_a = max(body_a, required)
        changed = changed or next_a != body_a
        next_alpha.append(next_a)

    if not changed:
        return

    corrected = Image.new("RGBA", src.size, (0, 0, 0, 0))
    corrected.paste(src, (0, 0), Image.new("L", src.size, 255))
    alpha = Image.new("L", src.size)
    alpha.putdata(next_alpha)
    corrected.putalpha(alpha)
    corrected.save(body_path)


def split_one(outfit: str, mood: str) -> tuple[float, int]:
    src_path = ROOT / outfit / f"janet-{mood}.png"
    src = Image.open(src_path).convert("RGBA")
    masks = build_masks(src, mood)
    out_dir = ROOT / outfit / "layers" / mood
    out_dir.mkdir(parents=True, exist_ok=True)

    for layer in LAYERS:
        extract(src, masks[layer]).save(out_dir / f"{layer}.png")

    fill_body_seams(src, out_dir)
    comp = compose_layers(out_dir, src.size)

    src_alpha = src.split()[-1]
    comp_alpha = comp.split()[-1]
    missing = ImageChops.subtract(src_alpha, comp_alpha)
    extra = ImageChops.subtract(comp_alpha, src_alpha)
    src_pixels = sum(1 for v in src_alpha.getdata() if v > 8)
    missing_pixels = sum(1 for v in missing.getdata() if v > 8)
    extra_pixels = sum(1 for v in extra.getdata() if v > 8)
    return round(missing_pixels / src_pixels * 100, 3), extra_pixels


def main() -> None:
    for outfit in OUTFITS:
        print(f"OUTFIT {outfit}")
        for mood in MOODS:
            missing_pct, extra_pixels = split_one(outfit, mood)
            print(f"  {mood:<6} missing_pct={missing_pct:<6} extra_pixels={extra_pixels}")


if __name__ == "__main__":
    main()
