"""Run the handoff pack builder with a canvas that only writes its words down, so CI needs no reportlab.

    python3 tests/fixtures/handoff_words.py <web|app>   prints {"author": ..., "drawn": [...]}
"""
import json
import sys
import types
from pathlib import Path

sys.dont_write_bytecode = True
words = {"author": None, "drawn": []}


class Canvas:
    def __init__(self, *args, **kwargs):
        pass

    def drawString(self, x, y, text, *args, **kwargs):
        words["drawn"].append(text)

    drawRightString = drawString

    def setAuthor(self, name):
        words["author"] = name

    def stringWidth(self, text, *args):
        return 4.0 * len(text)

    def __getattr__(self, name):
        return lambda *args, **kwargs: None


def module(name, **things):
    made = types.ModuleType(name)
    made.__dict__.update(things)
    sys.modules[name] = made
    return made


canvas = module("reportlab.pdfgen.canvas", Canvas=Canvas)
module("reportlab")
module("reportlab.lib")
module("reportlab.lib.pagesizes", letter=(612.0, 792.0))
module("reportlab.lib.colors", Color=lambda *args, **kwargs: None)
module("reportlab.pdfgen", canvas=canvas)
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts/products"))
import build_handoff_pack  # noqa: E402

build_handoff_pack.build(Path("unused.pdf"), app=sys.argv[1] == "app")
print(json.dumps(words))
