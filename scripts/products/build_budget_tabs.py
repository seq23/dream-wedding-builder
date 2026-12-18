"""Adds the "Bar and drinks" and "Tips" tabs to the paid Budget Spreadsheet workbook (DWB-BUDGET-001).

Manual: needs openpyxl. Reads and rewrites $DW_PRODUCTS_DIR/product-builds/releases/DWB-BUDGET-001_v2.0.0.xlsx
(default ~/.boss-os/dream-wedding/products). The workbook is a paid product: it is never committed.
Safe to run twice: it rebuilds the two tabs and the two feed rows from scratch.

What it builds
- "Bar and drinks": guests, hours and champagne toast are the inputs; the bottle counts use the same rules as
  lib/alcohol-estimate.ts (drinks = guests x hours; wine = ceil(drinks x 25% / 5); beer = ceil(drinks x 25%);
  liquor = ceil(drinks x 50% / 14); champagne = ceil(guests / 6)). Prices are starter placeholders.
- "Tips": one row per vendor type, low and high tip from the ranges on /wedding-vendor-tipping-guide
  (data/planner-landings.ts, The Knot's guide updated 26 Jan 2026), plus who hands it over.
- "Categories": two new rows (Bar and drinks, Vendor tips) take their Estimated from those tabs, then a Total row.
Cached values are filled in afterwards by scripts/products/recalc_xlsx.py (LibreOffice) so a phone preview is not blank.
Usage: python scripts/products/build_budget_tabs.py
"""
import os
from copy import copy
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.properties import PageSetupProperties

OUT = Path(os.environ.get("DW_PRODUCTS_DIR") or Path.home() / ".boss-os/dream-wedding/products")
XLSX = OUT / "product-builds/releases/DWB-BUDGET-001_v2.0.0.xlsx"

MONEY = '"$"#,##0.00'
INPUT_FILL = PatternFill("solid", fgColor="FFFFF3C4")
INPUT_FONT_COLOR = "FF1F3FA8"

# (vendor, published range text, basis, how many / their fee, low, high, note)
# basis "person" = tip x people; basis "fee" = percent x the vendor's fee.
TIP_ROWS = [
    ("Photographer or videographer", "$50 to $200 per team member, or 5% to 15%", "person", 2, 50, 200, "Team members on the day"),
    ("DJ", "$50 to $150", "person", 1, 50, 150, ""),
    ("Band", "$15 to $50 per member", "person", 0, 15, 50, "Band members; leave 0 if you have a DJ"),
    ("Planner", "15% to 20%, or a gift", "fee", 0, 0.15, 0.20, "Enter the planner's fee; 0 if you have none"),
    ("Day-of coordinator", "$50 to $150", "person", 1, 50, 150, ""),
    ("Hair and makeup", "15% to 25%", "fee", 400, 0.15, 0.25, "Enter the hair and makeup bill"),
    ("Catering", "15% to 20%, unless gratuity is in the contract", "fee", 0, 0.15, 0.20, "Enter the food bill only if the contract has no gratuity or service charge"),
    ("Bartenders", "15% to 20% of the drinks fee", "fee", 0, 0.15, 0.20, "Enter the bar staffing or drinks fee if it has no service charge"),
    ("Officiant", "$50 to $100, or a $100 to $500 donation", "person", 1, 50, 100, "A donation to their place of worship is the other option"),
    ("Delivery and setup", "$10 to $50 per person", "person", 2, 10, 50, "People who deliver and set up"),
    ("Ceremony musicians", "$15 to $50 each", "person", 0, 15, 50, "Musicians"),
    ("Drivers and transport", "15% to 20%, or $50 per driver", "fee", 0, 0.15, 0.20, "Enter the transport bill"),
    ("Valet", "$1 to $5 per car", "person", 0, 1, 5, "Number of cars"),
    ("Photo booth attendant", "$50 to $100", "person", 0, 50, 100, "Attendants"),
    ("Florist or baker", "$50 to $200, or a gift", "person", 1, 50, 200, "One each if you tip both"),
    ("Alterations", "$20 to $30", "person", 1, 20, 30, ""),
]
HANDS_OVER = "Parent or the person running the day"


def clone_style(src, dst):
    dst.font = copy(src.font)
    dst.fill = copy(src.fill)
    dst.border = copy(src.border)
    dst.alignment = copy(src.alignment)
    dst.number_format = src.number_format


def main():
    wb = openpyxl.load_workbook(XLSX)
    cat = wb["Categories"]
    title, note, head, body = cat["A1"], cat["A2"], cat["A4"], cat["A5"]

    for name in ("Bar and drinks", "Tips"):
        if name in wb.sheetnames:
            del wb[name]

    def put(ws, ref, value, style=body, fmt=None, inp=False, bold=False, wrap=True, align=None):
        c = ws[ref]
        c.value = value
        clone_style(style, c)
        if fmt:
            c.number_format = fmt
        if inp:
            c.fill = INPUT_FILL
            f = copy(c.font)
            f.color = INPUT_FONT_COLOR
            c.font = f
        if bold:
            f = copy(c.font)
            f.b = True
            c.font = f
        c.alignment = Alignment(wrap_text=wrap, vertical="center", horizontal=align or c.alignment.horizontal)
        return c

    def banner(ws, last_col, heading, sub):
        ws.merge_cells(f"A1:{last_col}1")
        ws.merge_cells(f"A2:{last_col}2")
        put(ws, "A1", heading, style=title)
        put(ws, "A2", sub, style=note)
        ws.row_dimensions[1].height = 34
        ws.row_dimensions[2].height = 48

    # ---------------- Bar and drinks ----------------
    bar = wb.create_sheet("Bar and drinks")
    banner(bar, "E", "Bar and drinks",
           "Planning estimate from a published rule of thumb (The Knot's bar guide, updated 30 Sep 2025), not a promise of what your "
           "guests will drink. Example numbers are filled in: type over the yellow cells with yours. If your caterer's package already "
           "includes the bar, set the prices to 0. Mixers, ice, glassware and bar staff are not counted here.")
    put(bar, "A4", "Your inputs", style=head)
    for col in "BCDE":
        put(bar, f"{col}4", None, style=head)
    put(bar, "A5", "Guests who will drink")
    put(bar, "B5", 100, inp=True, fmt="0")
    put(bar, "A6", "Hours of open bar")
    put(bar, "B6", 5, inp=True, fmt="0.##")
    put(bar, "A7", "Champagne toast? (Yes or No)")
    put(bar, "B7", "Yes", inp=True)
    dv_n = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=False,
                          errorTitle="Enter a number", error="Enter a number that is 0 or more.")
    dv_yn = DataValidation(type="list", formula1='"Yes,No"', allow_blank=False)
    bar.add_data_validation(dv_n)
    bar.add_data_validation(dv_yn)
    dv_n.add("B5:B6")
    dv_yn.add("B7")

    put(bar, "A9", "Rules of thumb (change them if your crowd drinks more or less)", style=head)
    for col in "BCDE":
        put(bar, f"{col}9", None, style=head)
    rules = [
        ("Drinks per guest per hour", 1, "0.##"),
        ("Share of drinks that are wine", 0.25, "0%"),
        ("Share of drinks that are beer", 0.25, "0%"),
        ("Share of drinks that are liquor", 0.5, "0%"),
        ("Glasses of wine in a 750 ml bottle", 5, "0"),
        ("Drinks in a 750 ml bottle of liquor", 14, "0"),
        ("Glasses in a 750 ml bottle of champagne", 6, "0"),
    ]
    for i, (label, val, fmt) in enumerate(rules):
        r = 10 + i
        put(bar, f"A{r}", label)
        put(bar, f"B{r}", val, inp=True, fmt=fmt)
    # B10 drinks/guest-hour, B11 wine share, B12 beer share, B13 liquor share, B14 wine glasses, B15 liquor drinks, B16 champagne glasses

    for col, text in zip("ABCDE", ["What to buy", "How many", "Price each", "Cost", "How it is counted"]):
        put(bar, f"{col}18", text, style=head)
    put(bar, "A19", "Drinks needed in total")
    put(bar, "B19", "=ROUNDUP(B5*B6*B10,0)", fmt="0")
    put(bar, "C19", None)
    put(bar, "D19", None)
    put(bar, "E19", "Guests x hours x drinks per guest per hour, rounded up")
    items = [
        (20, "Wine (750 ml bottles)", "=ROUNDUP(B19*B11/B14,0)", 14, "Drinks x wine share / glasses per bottle, rounded up"),
        (21, "Beer (bottles or cans)", "=ROUNDUP(B19*B12,0)", 2.25, "Drinks x beer share, rounded up"),
        (22, "Liquor (750 ml bottles)", "=ROUNDUP(B19*B13/B15,0)", 28, "Drinks x liquor share / drinks per bottle, rounded up"),
        (23, "Champagne (750 ml bottles)", '=IF(B7="Yes",ROUNDUP(B5/B16,0),0)', 22, "Guests / glasses per bottle, rounded up; 0 with no toast"),
    ]
    for r, label, qty, price, how in items:
        put(bar, f"A{r}", label)
        put(bar, f"B{r}", qty, fmt="0")
        put(bar, f"C{r}", price, inp=True, fmt=MONEY)
        put(bar, f"D{r}", f"=B{r}*C{r}", fmt=MONEY)
        put(bar, f"E{r}", how)
    put(bar, "A24", "Total bar and drinks", bold=True)
    put(bar, "B24", None)
    put(bar, "C24", None)
    put(bar, "D24", "=SUM(D20:D23)", fmt=MONEY, bold=True)
    put(bar, "E24", "Feeds the Bar and drinks row on the Categories sheet. Prices are starter placeholders, not quotes: replace them.")
    for col, w in zip("ABCDE", [40, 14, 14, 16, 58]):
        bar.column_dimensions[col].width = w
    for r in (7, 19, 20, 21, 22, 23, 24):
        bar.row_dimensions[r].height = 32
    bar.row_dimensions[24].height = 46

    # ---------------- Tips ----------------
    tips = wb.create_sheet("Tips")
    banner(tips, "J", "Vendor tips",
           "Published ranges from The Knot's tipping guide (updated 26 Jan 2026): a thank-you, not a rule. Check each contract first: "
           "if it already has a gratuity or service charge, an extra tip is not necessary. Example counts are filled in: type over the "
           "yellow cells, and set a count or fee to 0 for any vendor you do not have.")
    heads = ["Vendor", "Published range", "Counted as", "People, or the vendor's fee in $", "Low rate", "High rate",
             "Low tip", "High tip", "Who hands it over", "Notes"]
    for col, text in zip("ABCDEFGHIJ", heads):
        put(tips, f"{col}4", text, style=head)
    first = 5
    for i, (vendor, rng, basis, qty, lo, hi, nt) in enumerate(TIP_ROWS):
        r = first + i
        pct = basis == "fee"
        put(tips, f"A{r}", vendor)
        put(tips, f"B{r}", rng)
        put(tips, f"C{r}", "% of their fee" if pct else "per person")
        put(tips, f"D{r}", qty, inp=True, fmt=MONEY if pct else "0")
        put(tips, f"E{r}", lo, inp=True, fmt="0%" if pct else MONEY)
        put(tips, f"F{r}", hi, inp=True, fmt="0%" if pct else MONEY)
        put(tips, f"G{r}", f"=D{r}*E{r}", fmt=MONEY)
        put(tips, f"H{r}", f"=D{r}*F{r}", fmt=MONEY)
        put(tips, f"I{r}", HANDS_OVER, inp=True)
        put(tips, f"J{r}", nt)
    last = first + len(TIP_ROWS) - 1
    tot = last + 1
    for col in "ABCDEFIJ":
        put(tips, f"{col}{tot}", None)
    put(tips, f"A{tot}", "Total tips to set aside", bold=True)
    put(tips, f"G{tot}", f"=SUM(G{first}:G{last})", fmt=MONEY, bold=True)
    put(tips, f"H{tot}", f"=SUM(H{first}:H{last})", fmt=MONEY, bold=True)
    put(tips, f"J{tot}", "The high end feeds the Vendor tips row on the Categories sheet, so you are never short on the day.")
    for col, w in zip("ABCDEFGHIJ", [30, 38, 15, 18, 10, 10, 13, 13, 34, 44]):
        tips.column_dimensions[col].width = w
    tips.row_dimensions[4].height = 44
    tips.row_dimensions[tot].height = 34
    tips.freeze_panes = "B5"

    # ---------------- Categories: feed rows and a total ----------------
    for r in (25, 26, 27):
        for col in "ABCDEFGH":
            cat[f"{col}{r}"].value = None
    feed = [(25, "Bar and drinks (from the Bar and drinks tab)", "='Bar and drinks'!D24"),
            (26, "Vendor tips (from the Tips tab, high end)", f"=Tips!H{tot}")]
    for r, label, ref in feed:
        for col in "ABCDEFGH":
            clone_style(cat[f"{col}24"], cat[f"{col}{r}"])
        cat[f"A{r}"].value = label
        cat[f"C{r}"].value = ref
        cat[f"D{r}"].value = 0
        cat[f"E{r}"].value = 0
        cat[f"F{r}"].value = f"=D{r}-E{r}"
        cat[f"G{r}"].value = f"=C{r}-D{r}"
    for col in "ABCDEFGH":
        clone_style(cat[f"{col}24"], cat[f"{col}27"])
    cat["A27"].value = "Total"
    cat["A27"].font = Font(name=body.font.name, sz=body.font.sz, b=True)
    for col in "CDEFG":
        cat[f"{col}27"].value = f"=SUM({col}5:{col}26)"
        cat[f"{col}27"].font = Font(name=body.font.name, sz=body.font.sz, b=True)
    for r in range(5, 28):
        for col in "CDEFG":
            cat[f"{col}{r}"].number_format = MONEY

    # The original column widths made Paid and Owner unreadable (3.9 and 5.8 wide): widen all three existing sheets.
    for ws, widths in ((cat, [44, 14, 15, 15, 15, 15, 15, 30]),
                       (wb["Payments"], [26, 18, 14, 14, 14, 16, 14, 30]),
                       (wb["Hidden Costs"], [30, 14, 15, 15, 14, 14, 30])):
        for col, w in zip("ABCDEFGH", widths):
            ws.column_dimensions[col].width = w
    # Print each sheet landscape, one page wide, so a printed copy is not cut across pages.
    for ws in wb:
        ws.page_setup.orientation = "landscape"
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0
        ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)

    wb.save(XLSX)
    print(f"saved {XLSX}: sheets {wb.sheetnames}")


if __name__ == "__main__":
    main()
