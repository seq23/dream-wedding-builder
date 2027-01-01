"""Builds the private Vendor Contract Red-Flag Pack PDF (DWB-CONTRACT-001).

Manual: needs reportlab. Writes $DW_PRODUCTS_DIR/product-builds/releases/DWB-CONTRACT-001_v1.0.0.pdf
(default ~/.boss-os/dream-wedding/products). The bytes are the same on every build, so the SHA-256 it
prints must match download_manifest.json and book_kits.json. Then `npm run release:package` makes
products/contract-red-flag-pack/current.zip the same way as every other product.
The PDF is a paid product: it is never committed. It is a checklist of questions to ask, framed as such
on every page; it does not interpret any contract or law and is not legal advice.
Usage: python scripts/products/build_contract_pack.py
"""
import hashlib, os, sys
from pathlib import Path
from reportlab.lib.pagesizes import letter
from reportlab.lib.colors import Color
from reportlab.pdfgen import canvas

VERSION = "1.0.0"
PDF_NAME = f"DWB-CONTRACT-001_v{VERSION}.pdf"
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
TOTAL = 12
FOOTER = "Vendor Contract Red-Flag Pack · Dream Wedding Builder · A checklist of questions, not legal advice"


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


def vendor_page(c, n, title, intro, ask, flags, notes_label="Notes and the vendor's answers"):
    y = header(c, n, "Vendor checklist", title, intro)
    y = section(c, y, "Ask and confirm in the contract")
    y = checks(c, y, ask)
    y -= 6
    y = section(c, y, "Red flags worth a question before you sign")
    y = checks(c, y, [("!", f) for f in flags])
    y -= 8
    y = section(c, y, notes_label)
    c.setStrokeColor(RULE)
    while y > 70:
        c.line(M, y, W - M, y)
        y -= 22


def build(path):
    c = canvas.Canvas(str(path), pagesize=letter, invariant=1)  # same bytes on every build
    c.setTitle("The Vendor Contract Red-Flag Pack")
    c.setAuthor("Dream Wedding Builder")

    # 1 Cover
    c.setFillColor(MID)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setFillColor(Color(1, 1, 1))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(M, H - 90, "DREAM WEDDING BUILDER · PRINTABLE PACK")
    c.setFont("Helvetica-Bold", 40)
    c.drawString(M, H - 160, "The Vendor Contract")
    c.drawString(M, H - 205, "Red-Flag Pack")
    c.setFont("Helvetica", 15)
    c.drawString(M, H - 245, "What to ask, what to find in writing, and what each")
    c.drawString(M, H - 265, "quote really costs, before you sign anything.")
    c.setStrokeColor(Color(1, 1, 1))
    c.setFont("Helvetica-Bold", 11)
    y = H - 360
    for label in ("Couple", "Wedding date", "Contracts to sign", "Started on"):
        c.drawString(M, y, label)
        c.line(M + 150, y - 2, W - M, y - 2)
        y -= 36
    c.setFont("Helvetica", 9)
    c.drawString(M, 74, "A checklist of questions to ask. It does not interpret any contract or law and is not legal advice.")
    c.drawString(M, 60, "For a large contract, or anything you do not understand, ask a qualified lawyer. Personal-use license.")
    c.showPage()

    # 2 How to use
    y = header(c, 2, "Start here", "How to use this pack", [
        "Use one vendor page per contract. Tick each line only when you have found it in writing.",
        "Anything you cannot find goes in the email on page 10, so the vendor's answer is in writing too."])
    y = table(c, y, [("Page", .12), ("What it is", .5), ("Use it", .38)], filled=[
        ("3", "Every contract: the 20 checks", "On every contract, first"),
        ("4", "Venue", "Before the deposit"),
        ("5", "Catering and bar", "With the menu quote"),
        ("6", "Photographer and videographer", "Before you book"),
        ("7", "DJ, band and officiant", "Before you book"),
        ("8", "Florist, rentals and decor", "With the final order"),
        ("9", "Hair and makeup, cake, transport", "Before you book"),
        ("10", "How to ask: email wording that gets answers", "For anything unclear"),
        ("11", "Real total and payment tracker", "For every quote"),
        ("12", "Contract log and after you sign", "When each one is signed"),
    ])
    y -= 24
    y = para(c, y, ["Three habits that save the most money and stress:",
                    "1. Read the money first: the total, every added charge, and every payment date.",
                    "2. Read what happens if plans change, on both sides: yours and the vendor's.",
                    "3. Get every promise in writing. A friendly call is not part of the contract."], lead=17)
    y -= 12
    para(c, y, ["A red flag on these pages is a reason to ask, not a reason to walk away. Most have a fair answer."],
         size=9.5, color=SOFT)
    c.showPage()

    # 3 Every contract
    y = header(c, 3, "Every contract", "The 20 checks for every contract", [
        "Find each one in the contract itself. If it is missing, ask for it to be added before you sign."])
    half = (W - 2 * M - 20) / 2
    x2 = M + half + 20
    top = y
    y = section(c, top, "Who, when, what")
    y = checks(c, y, [
        "Both names and the wedding date are right",
        "Venue address and room or area",
        "Start and end time, and setup time",
        "Exactly what is included: hours, people, items",
        "Named lead person, if it matters to you",
    ], width=half + M)
    y -= 6
    y = section(c, y, "Money")
    y = checks(c, y, [
        "The total price, written as a number",
        "Every added charge, listed with its rate",
        "The deposit and whether it is refundable",
        "Every later payment date and amount",
        "Overtime rate per hour, written down",
    ], width=half + M)
    yy = section(c, top, "If plans change", x=x2)
    yy = checks(c, yy, [
        "What you get back if you cancel, by date",
        "What you get if the vendor cancels",
        "Moving the date: allowed, and the cost",
        "Who replaces them if they cannot come",
        "Bad weather or venue closure plan",
    ], x=x2)
    yy -= 6
    yy = section(c, yy, "Paperwork", x=x2)
    yy = checks(c, yy, [
        "Insurance or permits your venue asks for",
        "Guest count deadline, and change rules",
        "How changes to the contract are agreed",
        "Both signatures and the signing date",
        "A copy of the signed contract for you",
    ], x=x2)
    y = min(y, yy) - 14
    y = para(c, y, ["Tick a line only when you found it in writing. A line you cannot tick goes in the page 10 email."],
             size=9.5, color=SOFT) - 14
    y = section(c, y, "Missing from this contract, to ask about")
    c.setStrokeColor(RULE)
    while y > 70:
        c.line(M, y, W - M, y)
        y -= 22
    c.showPage()

    # 4 Venue
    vendor_page(c, 4, "Venue", [
        "Usually the biggest contract and the first one signed. Read it before paying anything."], [
        "Rooms and areas you have, and the hours you have them",
        "Guest limit for each room, seated and standing",
        "Rain plan: the indoor space, and the deadline to switch",
        "Required vendors, or a list you must choose from",
        "Fees for bringing your own vendors, alcohol or cake",
        "Service charge rate, and what it pays for",
        "Who sets up, cleans up, and by when",
        "Noise, candle, confetti and decor rules",
        "Parking, access for vendors, and load-in times",
        "What happens if the venue is sold or closes",
    ], [
        "The venue may move you to another room without your agreement",
        "No end time, or late fees with no rate written",
        "The contract says the rules can change after you sign",
        "A food and drink minimum with no list of what counts toward it",
    ])
    c.showPage()

    # 5 Catering and bar
    vendor_page(c, 5, "Catering and bar", [
        "Most surprise costs live here. Check the per-person price against what is added on top."], [
        "Price per person, and what that includes",
        "Service charge, tax, and whether tax is charged on the service charge",
        "Staff count: servers, bartenders, and their hours",
        "Final guest count deadline, and the cost of late changes",
        "Children's and vendor meals, and their price",
        "Bar: hours, what is poured, and how it is charged",
        "Tasting: included or extra",
        "Rentals included: plates, glasses, linens, tables",
        "Cake cutting or corkage fees, if you bring your own",
        "Who takes leftovers, and any food safety rules",
    ], [
        "\"Market price\" items with no limit",
        "A gratuity line on top of a service charge, with no explanation of either",
        "Bar charged per drink with no cap or running total",
        "Final count due so early that changes are likely",
    ])
    c.showPage()

    # 6 Photo and video
    vendor_page(c, 6, "Photographer and videographer", [
        "You are buying hours and a delivery. Check both are written down, with dates."], [
        "Hours of coverage, start time, and the overtime rate",
        "Named photographer, and a second shooter if included",
        "How many edited images or minutes of film",
        "Delivery date for the gallery or film",
        "How the files are delivered, and for how long they are kept",
        "What you may do with the photos: print, share, post",
        "What the photographer may do with them: portfolio, ads",
        "Travel fees, and meals during coverage",
        "Backup plan for equipment failure or illness",
        "Album or prints: included, or priced separately",
    ], [
        "No delivery date, or \"as soon as possible\"",
        "Any photographer may be sent in place of the one you met",
        "Files deleted soon after delivery with no notice",
        "The full price is due well before the wedding",
    ])
    c.showPage()

    # 7 DJ, band, officiant
    vendor_page(c, 7, "DJ, band and officiant", [
        "Short contracts, but the timing and setup details matter on the day."], [
        "Hours of play, start time, and the overtime rate",
        "Breaks: how many, how long, and music during them",
        "Equipment included: speakers, microphones, lighting",
        "Ceremony sound, if it is in a different place",
        "Power and space they need from the venue",
        "Who acts as MC, and how announcements are agreed",
        "Song requests and your do-not-play list",
        "Officiant: rehearsal, travel, and who files the license",
        "Officiant: script review, and how long the ceremony runs",
        "Who replaces them if they cannot come",
    ], [
        "Equipment or setup listed as \"standard\" with no detail",
        "No limit on breaks during the hours you pay for",
        "No named replacement or way to approve one",
        "Unclear who files the marriage license after the ceremony",
    ])
    c.showPage()

    # 8 Florist, rentals, decor
    vendor_page(c, 8, "Florist, rentals and decor", [
        "Check what is bought, what is rented, and what must come back, and by when."], [
        "Itemized list of every piece, with quantities and prices",
        "Substitutions: what happens if a flower is unavailable",
        "Delivery, setup and pickup times, and their fees",
        "Which items are rented and must be returned",
        "Damage or loss charges, and how they are worked out",
        "Security deposit: amount and when it comes back",
        "Final change deadline for the order",
        "Who moves pieces from the ceremony to the reception",
        "Venue rules for candles, hanging, and pickup times",
        "Tax and service fees on the total",
    ], [
        "Substitution allowed without telling you",
        "Late pickup fees that you cannot control",
        "Damage charged at replacement cost with no list of prices",
        "A security deposit with no return date",
    ])
    c.showPage()

    # 9 Hair, cake, transport
    y = header(c, 9, "Vendor checklist", "Hair and makeup, cake, transport", [
        "Smaller contracts, often signed quickly. Check these few things on each."])
    groups = [
        ("Hair and makeup", [
            "Number of people, and the price for each service",
            "Trial: included or extra, and when",
            "Start time, and travel or early-start fees",
            ("!", "Price \"from\" with no final number per person"),
        ]),
        ("Cake and dessert", [
            "Servings, flavors, design, and the delivery time",
            "Stand, setup, and pickup of any rented pieces",
            "Cake cutting fee charged by the venue",
            ("!", "Design may change without asking you first"),
        ]),
        ("Transport", [
            "Pickup times and places, and the hours booked",
            "Overtime rate, and gratuity: included or not",
            "Vehicle type, and what happens if it breaks down",
            ("!", "Minimum hours that are much longer than the trip"),
        ]),
    ]
    for label, items in groups:
        y = section(c, y, label)
        y = checks(c, y, items)
        y -= 8
    y = section(c, y, "Notes")
    c.setStrokeColor(RULE)
    while y > 70:
        c.line(M, y, W - M, y)
        y -= 22
    c.showPage()

    # 10 How to ask
    y = header(c, 10, "How to ask", "Email wording that gets clear answers", [
        "Ask in writing so the answer is in writing. Keep it short and number your questions."])
    y = section(c, y, "A sample email (copy and change it)")
    sample = [
        "Hi [name],",
        "",
        "Thank you for the contract for [date]. Before we sign, could you confirm a few things in writing?",
        "",
        "1. The service charge is [x]%. What does it cover, and is it paid to the staff?",
        "2. Is sales tax charged on the service charge as well as the price?",
        "3. What is the overtime rate per hour, and who decides if we go over?",
        "4. If you cannot attend on the day, who comes instead, and can we meet them?",
        "5. Could the end time of [time] be added to the contract?",
        "",
        "If any of these change the contract, could you send an updated copy to sign?",
        "",
        "Thank you,",
        "[your names]",
    ]
    c.setFillColor(Color(1, 1, 1))
    box_h = len(sample) * 14 + 20
    c.rect(M, y - box_h + 10, W - 2 * M, box_h, fill=1, stroke=0)
    y = para(c, y - 6, sample, size=9.8, lead=14, x=M + 12) - 16
    y = section(c, y, "Good habits")
    y = checks(c, y, [
        "Ask for changes to go into the contract, not just an email",
        "Keep every reply in one folder with the signed contract",
        "If an answer is vague, ask again with a yes or no question",
        "For a large contract or anything you do not understand, ask a lawyer",
    ])
    c.showPage()

    # 11 Real total and payment tracker
    y = header(c, 11, "For every quote", "Real total and payment tracker", [
        "Write each quote, then everything added on top. The fee check on weddingplannerfree.com does the math."])
    y = table(c, y, [("Vendor", .17), ("Quote", .11), ("Service", .11), ("Tax", .09), ("Gratuity", .11),
                     ("Other fees", .12), ("Real total", .13), ("Deposit", .16)], rows=9, filled=[
        ("Example caterer", "$10,000", "$2,200", "$976", "$0", "$0", "$13,176", "$3,000 by Mar 1"),
    ])
    y -= 16
    para(c, y, ["The example: 22% service charge ($2,200), then 8% tax on the price and the service charge ($976)."],
         size=9, color=SOFT)
    y -= 26
    table(c, y, [("Payment due", .18), ("Vendor", .26), ("Amount", .16), ("How paid", .2), ("Paid on", .2)], rows=9)
    c.showPage()

    # 12 Contract log and after you sign
    y = header(c, 12, "When each one is signed", "Contract log and after you sign")
    y = table(c, y, [("Vendor", .22), ("Signed on", .14), ("Copy saved where", .3), ("Cancel by", .14), ("Final count by", .2)],
              rows=10)
    y -= 26
    y = section(c, y, "After you sign each contract")
    checks(c, y, [
        "Save the signed copy and every email in one folder",
        "Put every payment date in your calendar with a reminder a week before",
        "Write the cancel-by and change-by dates in the log above",
        "Send the venue any insurance or permit the vendor must provide",
        "Add the vendor to your day-of contact sheet",
        "Note who receives the final payment or tip on the day",
        "Read the contract again one month out, before the final count",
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
