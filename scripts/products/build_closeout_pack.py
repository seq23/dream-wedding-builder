"""Builds the private After-the-Wedding Closeout Kit PDF (DWB-CLOSEOUT-001).

Manual: needs reportlab. Writes $DW_PRODUCTS_DIR/product-builds/releases/DWB-CLOSEOUT-001_v1.0.0.pdf
(default ~/.boss-os/dream-wedding/products). The bytes are the same on every build, so the SHA-256 it
prints must match download_manifest.json and book_kits.json. Then `npm run release:package` makes
products/closeout-kit/current.zip the same way as every other product.
The PDF is a paid product: it is never committed. The name-change pages are a checklist of offices to
contact and questions to ask, framed as such; they do not interpret any law and are not legal advice.
Usage: python scripts/products/build_closeout_pack.py
"""
import hashlib, os, sys
from pathlib import Path
from reportlab.lib.pagesizes import letter
from reportlab.lib.colors import Color
from reportlab.pdfgen import canvas

VERSION = "1.0.0"
PDF_NAME = f"DWB-CLOSEOUT-001_v{VERSION}.pdf"
OUT = Path(os.environ.get("DW_PRODUCTS_DIR") or Path.home() / ".boss-os/dream-wedding/products")
REL = OUT / "product-builds/releases"

W, H = letter
M = 54
MID = Color(27 / 255, 31 / 255, 59 / 255)
BLUE = Color(39 / 255, 71 / 255, 217 / 255)
IVORY = Color(250 / 255, 247 / 255, 242 / 255)
RULE = Color(0.78, 0.78, 0.82)
SOFT = Color(0.42, 0.43, 0.5)
RED = Color(176 / 255, 42 / 255, 55 / 255)
TOTAL = 10
FOOTER = "After-the-Wedding Closeout Kit · Wedding Planner Free · A checklist, not legal or tax advice"


def fits(c, text, font, size, width):
    if c.stringWidth(text, font, size) > width + 0.5:
        raise SystemExit(f"line too wide ({font} {size}): {text!r}")


def header(c, n, kicker, title, intro=None):
    c.setFillColor(IVORY)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setFillColor(BLUE)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(M, H - M, kicker.upper())
    c.setFillColor(MID)
    c.setFont("Helvetica-Bold", 24)
    fits(c, title, "Helvetica-Bold", 24, W - 2 * M)
    c.drawString(M, H - M - 30, title)
    y = H - M - 50
    if intro:
        y = para(c, y, intro, size=10.5, lead=14, color=SOFT) - 6
    c.setFont("Helvetica", 8)
    c.setFillColor(SOFT)
    c.drawString(M, 30, FOOTER)
    c.drawRightString(W - M, 30, f"Page {n} of {TOTAL}")
    c.setFillColor(MID)
    return y


def para(c, y, text_lines, size=10.5, lead=15, font="Helvetica", color=None, x=M, width=None):
    c.setFont(font, size)
    c.setFillColor(color or MID)
    for t in text_lines:
        fits(c, t, font, size, width or (W - M - x))
        c.drawString(x, y, t)
        y -= lead
    return y


def checks(c, y, items, x=M, size=9.8, gap=18, width=None):
    """items: plain strings, or ('!', text) for a red-flag line drawn in red with a flag mark."""
    for it in items:
        flag = isinstance(it, tuple)
        text = it[1] if flag else it
        fits(c, text, "Helvetica", size, (width or (W - M - x)) - 16)
        c.setStrokeColor(RED if flag else MID)
        c.rect(x, y - 2, 9, 9, fill=0, stroke=1)
        c.setFont("Helvetica-Bold" if flag else "Helvetica", size)
        c.setFillColor(RED if flag else MID)
        c.drawString(x + 16, y, text)
        y -= gap
    c.setFillColor(MID)
    return y


def section(c, y, label, x=M):
    c.setFont("Helvetica-Bold", 11.5)
    c.setFillColor(BLUE)
    c.drawString(x, y, label)
    c.setFillColor(MID)
    return y - 19


def table(c, y, cols, rows=0, filled=(), row_h=22, head_size=9):
    total = W - 2 * M
    xs = [M]
    for _, f in cols:
        xs.append(xs[-1] + total * f)
    c.setFillColor(MID)
    c.rect(M, y - row_h, total, row_h, fill=1, stroke=0)
    c.setFillColor(Color(1, 1, 1))
    c.setFont("Helvetica-Bold", head_size)
    for (label, f), x in zip(cols, xs):
        fits(c, label, "Helvetica-Bold", head_size, total * f - 8)
        c.drawString(x + 5, y - row_h + 7, label)
    y -= row_h
    c.setStrokeColor(RULE)
    c.setLineWidth(0.6)
    for r in range(len(filled) + rows):
        if r < len(filled):
            c.setFont("Helvetica-Oblique", 8.5)
            c.setFillColor(SOFT)
            for text, x, (_, f) in zip(filled[r], xs, cols):
                fits(c, text, "Helvetica-Oblique", 8.5, total * f - 8)
                c.drawString(x + 5, y - row_h + 7, text)
        y -= row_h
        c.line(M, y, M + total, y)
    for x in xs:
        c.line(x, y, x, y + row_h * (len(filled) + rows))
    c.setFillColor(MID)
    return y



def lines_to_bottom(c, y, gap=22):
    c.setStrokeColor(RULE)
    while y > 70:
        c.line(M, y, W - M, y)
        y -= gap


def build(path):
    c = canvas.Canvas(str(path), pagesize=letter, invariant=1)  # same bytes on every build
    c.setTitle("The After-the-Wedding Closeout Kit")
    c.setAuthor("Wedding Planner Free")

    # 1 Cover
    c.setFillColor(MID)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setFillColor(Color(1, 1, 1))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(M, H - 90, "WEDDING PLANNER FREE · PRINTABLE KIT")
    c.setFont("Helvetica-Bold", 40)
    c.drawString(M, H - 160, "The After-the-Wedding")
    c.drawString(M, H - 205, "Closeout Kit")
    c.setFont("Helvetica", 15)
    c.drawString(M, H - 245, "Thank-you notes, final payments, returns, photos and")
    c.drawString(M, H - 265, "the name-change steps, in one place, in the right order.")
    c.setStrokeColor(Color(1, 1, 1))
    c.setFont("Helvetica-Bold", 11)
    y = H - 360
    for label in ("Couple", "Wedding date", "Thank-yous to send", "Started on"):
        c.drawString(M, y, label)
        c.line(M + 150, y - 2, W - M, y - 2)
        y -= 36
    c.setFont("Helvetica", 9)
    c.drawString(M, 74, "A checklist. The name-change pages list offices to contact; they are not legal advice, and rules")
    c.drawString(M, 60, "differ by state and country. Check each office's own site. Personal-use license.")
    c.showPage()

    # 2 Start here
    y = header(c, 2, "Start here", "The first 90 days, in order", [
        "You do not have to do it all at once. Work down the weeks; each page has the detail."])
    y = table(c, y, [("When", .2), ("What", .52), ("Page", .28)], filled=[
        ("Week 1", "Return rentals, pay final balances, save every receipt", "4 and 5"),
        ("Week 1", "Back up every photo and video from guests and phones", "6"),
        ("Weeks 1 to 2", "Order certified copies of the marriage certificate", "7"),
        ("Weeks 1 to 8", "Write and send thank-you notes", "3"),
        ("Weeks 2 to 4", "Leave vendor reviews while it is fresh", "5"),
        ("Weeks 2 to 8", "Name change, if one of you is changing a name", "7 and 8"),
        ("Weeks 2 to 6", "Clean and store the attire and keepsakes", "9"),
        ("Month 2 to 3", "Close the budget and update shared paperwork", "10"),
    ])
    y -= 24
    y = para(c, y, ["Three habits that make this easy:",
                    "1. Keep one folder (paper or online) for every receipt, contract and certificate copy.",
                    "2. Split the list between you, and write whose each line is.",
                    "3. Do one small thing a day. Ten thank-you notes a night is plenty."], lead=17)
    y -= 12
    para(c, y, ["Tip: the free planner on weddingplannerfree.com still has your guest list for the note tracker."],
         size=9.5, color=SOFT)
    c.showPage()

    # 3 Thank-you notes
    y = header(c, 3, "Weeks 1 to 8", "Thank-you note tracker", [
        "One line per guest or household. Name the gift and one thing you will do with it or remember."])
    y = table(c, y, [("Name", .24), ("Gift or kindness", .3), ("Address", .2), ("Written", .13), ("Sent", .13)],
              rows=17, filled=[("Example: Aunt Rose", "Blue mixing bowls", "In list", "Jun 9", "Jun 10")])
    y -= 14
    para(c, y, ["A simple pattern: thank them by name, name the gift, say how you will use it, and thank them for coming."],
         size=9, color=SOFT)
    c.showPage()

    # 4 Returns and rentals
    y = header(c, 4, "Week 1", "Returns, rentals and leftovers", [
        "Rented pieces often have a return deadline and a late fee. Do these first."])
    y = table(c, y, [("Item", .28), ("Return to", .24), ("Due by", .14), ("Deposit back", .17), ("Done", .17)],
              rows=8, filled=[("Example: suit rental", "Formalwear shop", "Mon noon", "$50", "")])
    y -= 22
    y = section(c, y, "Check off")
    y = checks(c, y, [
        "Every rented item is counted and packed: linens, stands, signs, attire",
        "Photos taken of rented items before return, in case of a damage claim",
        "Security deposits listed above, with the date each one is due back",
        "Unused store-bought decor returned while receipts are still valid",
        "Duplicate gifts returned or exchanged, with a note of what was swapped",
        "Leftover drinks or favors shared out or stored",
    ])
    c.showPage()

    # 5 Final payments, tips, reviews
    y = header(c, 5, "Weeks 1 to 4", "Final payments, tips and vendor reviews", [
        "Close each vendor out. Check the final bill against the contract before you pay it."])
    y = table(c, y, [("Vendor", .22), ("Final bill", .14), ("Matches contract", .18), ("Paid on", .14),
                     ("Tip", .1), ("Review left", .22)], rows=10)
    y -= 22
    y = section(c, y, "Before you pay a final bill")
    y = checks(c, y, [
        "Every added charge on the bill is in the signed contract",
        "Overtime matches the hours the vendor actually stayed",
        "Deposits and earlier payments are taken off the total",
        "Ask in writing about any line you do not recognize",
    ])
    y -= 6
    y = section(c, y, "A short review that helps other couples")
    para(c, y, ["What they did, one thing that stood out, and whether you would book them again.",
                "Two or three honest sentences are enough. Name the person who helped you most."],
         size=9.8, lead=14)
    c.showPage()

    # 6 Photos and memories
    y = header(c, 6, "Week 1", "Photos, video and keepsake backup", [
        "Phones get lost and links expire. Save everything in two places within the first week."])
    y = section(c, y, "Collect")
    y = checks(c, y, [
        "Ask guests for their photos with one shared upload link or album",
        "Save photos from the wedding party's phones and any instant cameras",
        "Note the delivery date your photographer and videographer gave you",
        "Download the professional gallery the day it arrives, in full size",
    ])
    y -= 6
    y = section(c, y, "Keep two copies")
    y = checks(c, y, [
        "One copy on a computer or drive at home",
        "One copy in an online backup or with a family member",
        "Check the gallery link's expiry date, and download before it",
        "Save the ceremony words, vows and speeches as text files too",
    ])
    y -= 6
    y = section(c, y, "Where each copy lives")
    y = table(c, y, [("What", .3), ("Copy 1", .35), ("Copy 2", .35)], rows=5, filled=[
        ("Guest photos", "", ""), ("Professional gallery", "", ""), ("Video", "", "")])
    c.showPage()

    # 7 Name change, part 1
    y = header(c, 7, "Weeks 1 to 8", "Name change: the order that usually works", [
        "Only if one of you is changing a name. A checklist of offices to contact, not legal advice.",
        "Each office sets its own rules and fees, so check its own site before you go."])
    y = section(c, y, "First: the documents most offices ask for")
    y = checks(c, y, [
        "Certified copies of the marriage certificate (several: offices may keep one)",
        "Your current photo ID and proof of address",
        "A list of every account in your old name (page 8)",
    ])
    y -= 6
    y = section(c, y, "Then, usually in this order (US example; other countries differ)")
    y = checks(c, y, [
        "1. Social Security card, through the Social Security Administration",
        "2. Driver's license or state ID, at the state motor vehicle office",
        "3. Passport, if you have one or plan to travel (check the timing first)",
        "4. Bank, credit cards and payroll at work",
        "5. Everything else on page 8",
    ])
    y -= 6
    y = section(c, y, "Questions to ask each office")
    y = checks(c, y, [
        "Which documents do you need, and do you keep the originals?",
        "Is there a fee, and how can I pay it?",
        "Can I do this online or by mail, or must I come in?",
        ("!", "Booking a trip? Ask how long a new passport takes before changing it"),
    ])
    y -= 8
    para(c, y, ["The free guide at weddingplannerfree.com/name-change-after-marriage explains each step."],
         size=9.5, color=SOFT)
    c.showPage()

    # 8 Name change, part 2
    y = header(c, 8, "Weeks 2 to 8", "Name change: accounts and records", [
        "Tick each one when the new name shows on the account."])
    half = (W - 2 * M - 20) / 2
    x2 = M + half + 20
    top = y
    y = section(c, top, "Money and work")
    y = checks(c, y, [
        "Bank and savings accounts",
        "Credit and debit cards",
        "Payroll and work records",
        "Retirement and investment accounts",
        "Loans and mortgage",
        "Tax records, before the next return",
    ], width=half + M)
    y -= 6
    y = section(c, y, "Health and insurance")
    y = checks(c, y, [
        "Health insurance",
        "Doctor, dentist and pharmacy",
        "Car, home or renter's insurance",
        "Life insurance",
    ], width=half + M)
    yy = section(c, top, "Home and everyday", x=x2)
    yy = checks(c, yy, [
        "Lease or home title",
        "Utilities and phone",
        "Voter registration",
        "Vehicle title and registration",
        "Post office and delivery accounts",
        "Email address and online accounts",
    ], x=x2)
    yy -= 6
    yy = section(c, yy, "Memberships and travel", x=x2)
    yy = checks(c, yy, [
        "Frequent flyer and travel programs",
        "Professional licenses",
        "Gym, clubs and subscriptions",
        "School or alumni records",
    ], x=x2)
    y = min(y, yy) - 14
    y = section(c, y, "Other accounts to update")
    lines_to_bottom(c, y)
    c.showPage()

    # 9 Attire and keepsakes
    y = header(c, 9, "Weeks 2 to 6", "Attire and keepsakes", [
        "Stains set over time. Clean the attire within a few weeks, then store it away from light."])
    y = section(c, y, "Attire")
    y = checks(c, y, [
        "Take the dress or suit to a cleaner who handles wedding attire",
        "Ask what the cleaning includes, and get the price in writing",
        "Store it in a breathable bag or box, somewhere cool, dry and dark",
        "Shoes, veil and accessories cleaned and stored with it",
    ])
    y -= 6
    y = section(c, y, "Keepsakes to save")
    y = checks(c, y, [
        "Invitation, program and menu: one of each, kept flat",
        "Cards from guests, with a note of who sent each",
        "Flowers pressed or dried, if you want to keep some",
        "The guest book, signs and any handwritten vows",
        "Cake topper or a small piece of decor",
    ])
    y -= 6
    y = section(c, y, "Where each keepsake is stored")
    lines_to_bottom(c, y)
    c.showPage()

    # 10 Budget closeout and done log
    y = header(c, 10, "Month 2 to 3", "Budget closeout and done log", [
        "Compare what you planned with what you spent. It helps with the next big plan."])
    y = table(c, y, [("Area", .3), ("Planned", .17), ("Spent", .17), ("Difference", .17), ("Note", .19)], rows=8,
              filled=[("Example: flowers", "$2,000", "$2,350", "+$350", "Added arch")])
    y -= 22
    y = section(c, y, "Last things to close")
    checks(c, y, [
        "Every receipt and contract filed in one folder",
        "Any money gifts recorded, and thank-you sent",
        "Shared accounts and emergency contacts updated for both of you",
        "Wedding website and shared albums set to private or closed",
        "Subscriptions started for the wedding cancelled",
        "One evening set aside to look at the photos together",
    ], gap=20)
    c.showPage()
    c.save()


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


if __name__ == "__main__":
    REL.mkdir(parents=True, exist_ok=True)
    pdf = REL / PDF_NAME
    build(pdf)
    print(f"pdf {pdf} sha256={sha(pdf)}")
    sys.exit(0)
