"""Render images/icon.svg to PNGs with Microsoft Edge in headless mode.

    py -3.12 tools/render_icon.py

Writes images/icon.png (128 px, the extension icon), images/icon-256.png
(shown in Windows notifications, sharp on high-DPI screens) and
images/icon-1024.png (the source of the macOS helper app's icon). Transparent
corners.
"""
import os
import pathlib
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


def render(size, out):
    svg = (ROOT / "images" / "icon.svg").read_text(encoding="utf-8")
    html = (
        "<!DOCTYPE html><html><head><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}"
        f"svg{{display:block;width:{size}px;height:{size}px}}</style></head><body>{svg}</body></html>"
    )
    with tempfile.TemporaryDirectory() as tmp:
        page = pathlib.Path(tmp) / "icon.html"
        page.write_text(html, encoding="utf-8")
        subprocess.run(
            [EDGE, "--headless", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
             f"--window-size={size},{size}", f"--user-data-dir={tmp}", f"--screenshot={out}", page.as_uri()],
            check=True, capture_output=True, timeout=60,
        )
    print(out, os.path.getsize(out), "bytes")


render(128, ROOT / "images" / "icon.png")
render(256, ROOT / "images" / "icon-256.png")
render(1024, ROOT / "images" / "icon-1024.png")
