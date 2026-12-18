"""Recalculates an .xlsx with LibreOffice and writes the results back as cached values.

Manual: needs openpyxl and LibreOffice (`soffice` on PATH). A workbook saved by openpyxl has formulas but no
results, so a phone or mail preview shows blanks until a spreadsheet app recalculates. This reads the results
LibreOffice computes and stores them next to each formula; the formulas themselves are not changed, and the
workbook is flagged to recalculate again when opened.
Usage: python scripts/products/recalc_xlsx.py FILE.xlsx
Exit 1 when LibreOffice is missing, a formula comes back as an error, or no formula got a value.
"""
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import openpyxl
from xml.sax.saxutils import escape


def recalc(path: Path) -> int:
    soffice = shutil.which("soffice")
    if not soffice:
        print("[SOFFICE_MISSING] LibreOffice is not installed (brew install --cask libreoffice). Nothing changed.")
        sys.exit(1)
    work = Path(tempfile.mkdtemp(prefix="recalc_"))
    subprocess.run([soffice, "--headless", "--calc", "--convert-to", "xlsx", "--outdir", str(work), str(path)],
                   check=True, capture_output=True, timeout=180)
    computed = openpyxl.load_workbook(work / path.name, data_only=True)
    formulas = openpyxl.load_workbook(path)
    values = {}
    for ws in formulas:
        for row in ws.iter_rows():
            for c in row:
                if c.data_type == "f":
                    v = computed[ws.title][c.coordinate].value
                    if v is None or (isinstance(v, str) and v.startswith("#")):
                        print(f"[FORMULA_ERROR] {ws.title}!{c.coordinate} {c.value} -> {v!r}. Nothing changed.")
                        sys.exit(1)
                    values[(ws.title, c.coordinate)] = v
    if not values:
        print("[NO_FORMULAS] the workbook has no formulas. Nothing changed.")
        sys.exit(1)

    sheet_part = {}
    with zipfile.ZipFile(path) as z:
        wbxml = z.read("xl/workbook.xml").decode()
        rels = z.read("xl/_rels/workbook.xml.rels").decode()
        rid_target = {m.group(1): m.group(2) for m in re.finditer(r'<Relationship [^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"', rels)}
        rid_target.update({m.group(2): m.group(1) for m in re.finditer(r'<Relationship [^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"', rels)})
        for m in re.finditer(r'<sheet [^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"', wbxml):
            t = rid_target[m.group(2)]
            sheet_part[m.group(1).replace("&amp;", "&")] = "xl/" + t.lstrip("/").replace("xl/", "")
        entries = {n: z.read(n) for n in z.namelist()}
        infos = {i.filename: i for i in z.infolist()}

    done = 0
    for (title, coord), v in values.items():
        part = sheet_part[title]
        xml = entries[part].decode()
        m = re.search(r'<c r="%s"([^>]*)>(<f>.*?</f>)<v\s*/></c>' % coord, xml, re.S)
        if not m:
            print(f"[PATCH_MISSED] {title}!{coord}: formula cell not in the expected shape. Nothing changed.")
            sys.exit(1)
        attrs = re.sub(r'\st="[^"]*"', "", m.group(1))
        if isinstance(v, bool):
            attrs += ' t="b"'
            val = "1" if v else "0"
        elif isinstance(v, (int, float)):
            val = repr(v)
        else:
            attrs += ' t="str"'
            val = escape(str(v))
        xml = xml[:m.start()] + f'<c r="{coord}"{attrs}>{m.group(2)}<v>{val}</v></c>' + xml[m.end():]
        entries[part] = xml.encode()
        done += 1

    wbxml2 = wbxml
    if "<calcPr" in wbxml2:
        wbxml2 = re.sub(r"<calcPr[^>]*/>", '<calcPr calcId="191029" fullCalcOnLoad="1"/>', wbxml2)
    else:
        wbxml2 = wbxml2.replace("</workbook>", '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>')
    entries["xl/workbook.xml"] = wbxml2.encode()

    tmp = path.with_suffix(".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as out:
        for name, data in entries.items():
            out.writestr(name, data)
    tmp.replace(path)
    shutil.rmtree(work, ignore_errors=True)
    return done


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    n = recalc(Path(sys.argv[1]))
    print(f"cached {n} formula results in {sys.argv[1]}")
