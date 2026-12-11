"""Render TapCheck's Expo icon assets with Pillow; run only for brand updates."""

from pathlib import Path

from PIL import Image, ImageColor, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "images"
BACKGROUND = "#0B0E14"
SHIELD = [(32, 12), (49, 19), (49, 32), (48, 37), (45, 42), (40, 47),
          (32, 52), (24, 47), (19, 42), (16, 37), (15, 32), (15, 19), (32, 12)]
CHECK = [(23, 32), (29, 38), (41, 26)]


def render(name, size, mark_fraction, *, opaque=False, tile=False, mono=False):
    scale = 3
    side = size * scale
    unit = side * mark_fraction / 64
    offset = (side - unit * 64) / 2
    image = Image.new("RGBA", (side, side), BACKGROUND if opaque else (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    def xy(x, y):
        return round(offset + x * unit), round(offset + y * unit)

    def stroke(points, width, color):
        pixels = [xy(x, y) for x, y in points]
        draw.line(pixels, fill=color, width=round(width * unit), joint="curve")
        radius = width * unit / 2
        for x, y in pixels:
            draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)

    if tile:
        draw.rounded_rectangle((*xy(1, 1), *xy(63, 63)), radius=round(17 * unit),
                               fill="#152738", outline="#35546B", width=round(2 * unit))
    stroke(SHIELD, 3.5, "white" if mono else "#56F5CF")
    stroke(CHECK, 4, "white" if mono else "#8FFFE0")
    image = image.resize((size, size), Image.Resampling.LANCZOS)
    if mono:
        alpha = image.getchannel("A")
        image.paste(ImageColor.getrgb("white"), (0, 0, size, size))
        image.putalpha(alpha)
    if opaque:
        image = image.convert("RGB")
    image.save(ASSETS / f"tapcheck-{name}.png", optimize=True)


def main():
    render("icon", 1024, 0.84, opaque=True, tile=True)
    render("adaptive", 1024, 0.79)
    render("monochrome", 1024, 0.79, mono=True)
    render("splash", 512, 0.72)
    render("favicon", 64, 0.95, tile=True)


if __name__ == "__main__":
    main()
