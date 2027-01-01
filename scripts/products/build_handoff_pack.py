"""Builds the private Day-of Handoff and Cue Pack PDF (DWB-HANDOFF-001).

Manual: needs reportlab. Writes $DW_PRODUCTS_DIR/product-builds/releases/DWB-HANDOFF-001_v1.0.1.pdf
(default ~/.boss-os/dream-wedding/products). The bytes are the same on every build, so the SHA-256 it
prints must match download_manifest.json and book_kits.json. Then `npm run release:package` makes
products/day-of-handoff-pack/current.zip the same way as every other product.
The PDF is a paid product: it is never committed. Example names in it are invented.
Usage: python scripts/products/build_handoff_pack.py         the website's PDF
       python scripts/products/build_handoff_pack.py --app   the app's PDF, in product-builds/app
The app buyer has no order email and no share link, so the app's copy tells them to print and hand out pages.
The app's copy is also signed with the app's name; the website's copy keeps the website's name.
"""
import hashlib, os, sys
from pathlib import Path
from reportlab.lib.pagesizes import letter
from reportlab.lib.colors import Color
from reportlab.pdfgen import canvas

VERSION = "1.0.1"
PDF_NAME = f"DWB-HANDOFF-001_v{VERSION}.pdf"
OUT = Path(os.environ.get("DW_PRODUCTS_DIR") or Path.home() / ".boss-os/dream-wedding/products")
REL = OUT / "product-builds/releases"

W, H = letter
M = 54
MID = Color(27 / 255, 31 / 255, 59 / 255)
BLUE = Color(39 / 255, 71 / 255, 217 / 255)
IVORY = Color(250 / 255, 247 / 255, 242 / 255)
RULE = Color(0.78, 0.78, 0.82)
SOFT = Color(0.42, 0.43, 0.5)
TOTAL = 12
WEB_NAME = "Dream Wedding Builder"
APP_NAME = "Dream Wedding Planner & Builder Kits"
LAST_WEB = "The handoff link and final checks"
LAST_APP = "Copies and final checks"


def header(c, n, kicker, title, intro=None):
    c.setFillColor(IVORY)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setFillColor(BLUE)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(M, H - M, kicker.upper())
    c.setFillColor(MID)
    c.setFont("Helvetica-Bold", 24)
    c.drawString(M, H - M - 30, title)
    y = H - M - 50
    if intro:
        c.setFont("Helvetica", 10.5)
        c.setFillColor(SOFT)
        for line in intro:
            c.drawString(M, y, line)
            y -= 14
        y -= 6
    c.setFont("Helvetica", 8)
    c.setFillColor(SOFT)
    c.drawString(M, 30, f"Day-of Handoff and Cue Pack · {c.brand} · weddingplannerfree.com")
    c.drawRightString(W - M, 30, f"Page {n} of {TOTAL}")
    c.setFillColor(MID)
    return y


def table(c, y, cols, rows=0, filled=(), row_h=22, head_size=9):
    """cols: [(label, width_fraction)]; filled: rows of text drawn in grey italics first."""
    total = W - 2 * M
    xs = [M]
    for _, f in cols:
        xs.append(xs[-1] + total * f)
    c.setFillColor(MID)
    c.rect(M, y - row_h, total, row_h, fill=1, stroke=0)
    c.setFillColor(Color(1, 1, 1))
    c.setFont("Helvetica-Bold", head_size)
    for (label, _), x in zip(cols, xs):
        c.drawString(x + 5, y - row_h + 7, label)
    y -= row_h
    c.setStrokeColor(RULE)
    c.setLineWidth(0.6)
    for r in range(len(filled) + rows):
        if r < len(filled):
            c.setFont("Helvetica-Oblique", 8.5)
            c.setFillColor(SOFT)
            for text, x in zip(filled[r], xs):
                c.drawString(x + 5, y - row_h + 7, text)
        y -= row_h
        c.line(M, y, M + total, y)
    for x in xs:
        c.line(x, y, x, y + row_h * (len(filled) + rows))
    c.setFillColor(MID)
    return y


def lines(c, y, labels, gap=26, width=None):
    c.setStrokeColor(RULE)
    c.setFont("Helvetica-Bold", 9.5)
    c.setFillColor(MID)
    for label in labels:
        c.drawString(M, y, label)
        start = max(M + 150, M + c.stringWidth(label, "Helvetica-Bold", 9.5) + 10)
        c.line(start, y - 2, (width or W - M), y - 2)
        y -= gap
    return y


def para(c, y, text_lines, size=10.5, lead=15, font="Helvetica", color=None, x=M):
    c.setFont(font, size)
    c.setFillColor(color or MID)
    for t in text_lines:
        c.drawString(x, y, t)
        y -= lead
    return y


def checks(c, y, items, x=M, size=10, gap=19):
    c.setStrokeColor(MID)
    c.setFont("Helvetica", size)
    c.setFillColor(MID)
    for it in items:
        c.rect(x, y - 2, 9, 9, fill=0, stroke=1)
        c.drawString(x + 16, y, it)
        y -= gap
    return y


def build(path, app=False):
    c = canvas.Canvas(str(path), pagesize=letter, invariant=1)  # same bytes on every build
    c.brand = APP_NAME if app else WEB_NAME
    c.setTitle("The Day-of Handoff and Cue Pack")
    c.setAuthor(c.brand)

    # 1 Cover
    c.setFillColor(MID)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setFillColor(Color(1, 1, 1))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(M, H - 90, f"{c.brand.upper()} · PRINTABLE PACK")
    c.setFont("Helvetica-Bold", 40)
    c.drawString(M, H - 160, "The Day-of Handoff")
    c.drawString(M, H - 205, "and Cue Pack")
    c.setFont("Helvetica", 15)
    c.drawString(M, H - 245, "Everything your coordinator, MC and DJ need,")
    c.drawString(M, H - 265, "on paper." if app else "on paper and in one read-only link.")
    c.setStrokeColor(Color(1, 1, 1))
    c.setFont("Helvetica-Bold", 11)
    y = H - 360
    for label in ("Couple", "Wedding date", "Venue", "Final copy printed on"):
        c.drawString(M, y, label)
        c.line(M + 150, y - 2, W - M, y - 2)
        y -= 36
    c.setFont("Helvetica", 9)
    c.drawString(M, 60, "An organizing aid, not professional planning advice. Personal-use license. Example names are invented.")
    c.showPage()

    # 2 How to use
    y = header(c, 2, "Start here", "How to use this pack", [
        "Fill it in at your final planning meeting, two to three weeks out. Print the final copy one week out.",
        "Give each person only the pages they need." + ("" if app else " The handoff link (page 12) carries the same lists online.")])
    y = table(c, y, [("Page", .12), ("What it is", .44), ("Give it to", .44)], filled=[
        ("3", "Run of show", "Coordinator, MC, DJ, photographer"),
        ("4", "Contact sheet", "Coordinator, MC"),
        ("5", "Vendor arrivals and setup", "Coordinator, venue contact"),
        ("6-7", "MC script: sample, then yours", "MC"),
        ("8", "Cue sheet", "DJ or band, MC, coordinator"),
        ("9", "Music: must play and do not play", "DJ or band"),
        ("10", "Say each name right", "MC, DJ, officiant"),
        ("11", "Emergency kit and backup plans", "Coordinator, one family point person"),
        ("12", LAST_APP if app else LAST_WEB, "You"),
    ])
    y -= 26
    para(c, y, ["Three rules that keep the day calm:",
                "1. One person runs the clock. Everyone else asks that person, not you.",
                "2. Every cue has a name beside it: who gives the signal and who acts on it.",
                "3. Hand this over before the day. On the day, your only job is to be there."], lead=17)
    c.showPage()

    # 3 Run of show
    y = header(c, 3, "For the coordinator, MC and DJ", "Run of show", [
        "List every moment in order with a time. Put the person who leads it and the cue that starts it."])
    table(c, y, [("Time", .12), ("What happens", .38), ("Who leads", .2), ("Cue / note", .3)], rows=21, filled=[
        ("3:30 PM", "Guests seated, prelude music", "DJ", "Coordinator gives the nod"),
    ])
    c.showPage()

    # 4 Contacts
    y = header(c, 4, "For the coordinator and MC", "Contact sheet", [
        "One number per role. On the day, these people call the coordinator, never the couple."])
    roles = ["Coordinator", "Venue contact", "Officiant", "Photographer", "Videographer", "DJ or band", "Caterer",
             "Florist", "Cake or dessert", "Hair and makeup", "Transport", "Rentals", "Best person",
             "Maid or man of honor", "Family point person (side 1)", "Family point person (side 2)", "Emergency contact"]
    table(c, y, [("Role", .3), ("Name", .28), ("Phone", .24), ("Arrives", .18)], filled=[(r, "", "", "") for r in roles], rows=3)
    c.showPage()

    # 5 Vendor arrivals
    y = header(c, 5, "For the coordinator and venue", "Vendor arrivals and setup", [
        "When each vendor arrives, where they set up and when they leave. Agree these times with each vendor."])
    y = table(c, y, [("Vendor", .22), ("Arrives", .12), ("Sets up where", .26), ("Leaves", .12), ("Envelope handed by", .28)],
              rows=13)
    y -= 22
    para(c, y, ["Final payments and tip envelopes: write the amount on each envelope yourself and seal it. This sheet",
                "records only who hands it over, so the amounts stay private."], size=9.5, color=SOFT, lead=13)
    c.showPage()

    # 6 MC sample
    y = header(c, 6, "For the MC · sample", "MC script: a worked example", [
        "A short sample for an invented couple, Ana and Sam. Keep each announcement under 30 seconds."])
    sample = [
        ("Welcome", "Good evening, everyone. Welcome to Ana and Sam's wedding reception. I'm Jordan, Sam's cousin."),
        ("Housekeeping", "Restrooms are past the bar. Please find your seat; your name card is on the table by the door."),
        ("Grand entrance", "Please stand and welcome, for the first time as a married couple, Ana and Sam!"),
        ("Dinner", "Dinner is served table by table. The team will come to you, starting with table one."),
        ("Toasts", "Please welcome Ana's sister, Lucia, followed by Sam's friend, Devon."),
        ("First dance", "Ana and Sam invite you to gather round the dance floor for their first dance."),
        ("Parent dances", "Ana and her father, then Sam and his mother. Feel free to join in halfway through."),
        ("Cake", "The cake is about to be cut. Grab your phones; dessert follows at the coffee table."),
        ("Open dancing", "The floor is open. The DJ takes requests at the booth."),
        ("Last call", "Last call is in fifteen minutes. The send-off starts outside the front doors at 10:45."),
    ]
    c.setStrokeColor(RULE)
    for label, text in sample:
        c.setFont("Helvetica-Bold", 10)
        c.setFillColor(BLUE)
        c.drawString(M, y, label)
        c.setFont("Helvetica", 9.5)
        c.setFillColor(MID)
        c.drawString(M + 105, y, text[:95])
        if len(text) > 95:
            y -= 13
            c.drawString(M + 105, y, text[95:])
        y -= 24
        c.line(M, y + 12, W - M, y + 12)
    para(c, y - 8, ["Tip: read each line once out loud at home. If you run out of breath, cut words."], size=9.5, color=SOFT)
    c.showPage()

    # 7 MC fill-in
    y = header(c, 7, "For the MC · yours", "MC script: fill it in", [
        "Write each line the way you will say it. Check every name against page 10."])
    lines(c, y, ["Welcome", "", "Housekeeping", "", "Grand entrance", "Dinner", "Toasts (in order)", "", "First dance",
                 "Parent dances", "Cake", "Open dancing", "Bouquet or other moment", "Last call", "Send-off", ""], gap=34)
    c.showPage()

    # 8 Cue sheet
    y = header(c, 8, "For the DJ, MC and coordinator", "Cue sheet", [
        "Each music moment with the exact song, where it starts and who gives the signal."])
    moments = ["Prelude", "Processional", "Partner entrance", "Signing", "Recessional", "Cocktail hour",
               "Grand entrance", "First dance", "Parent dance 1", "Parent dance 2", "Cake cutting", "Bouquet",
               "Last dance", "Send-off"]
    table(c, y, [("#", .05), ("Moment", .19), ("Song (title, artist)", .34), ("Start at", .12), ("Signal from", .15), ("Notes", .15)],
          filled=[(str(i + 1), m, "", "", "", "") for i, m in enumerate(moments)], rows=4)
    c.showPage()

    # 9 Music lists
    y = header(c, 9, "For the DJ or band", "Music: must play and do not play", [
        "Song title and artist on each line. Keep each list to what truly matters to you."])
    half = (W - 2 * M - 20) / 2
    c.setFont("Helvetica-Bold", 11)
    c.setFillColor(BLUE)
    c.drawString(M, y, "Must play")
    c.drawString(M + half + 20, y, "Do not play")
    c.setStrokeColor(RULE)
    yy = y - 22
    for _ in range(18):
        c.line(M, yy, M + half, yy)
        c.line(M + half + 20, yy, W - M, yy)
        yy -= 22
    yy -= 10
    c.setFillColor(MID)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(M, yy, "Guest requests:")
    for i, label in enumerate(["Take them", "Ask our point person", "Decline politely"]):
        x = M + 110 + i * 130
        c.rect(x, yy - 2, 9, 9, fill=0, stroke=1)
        c.setFont("Helvetica", 10)
        c.drawString(x + 15, yy, label)
    yy -= 26
    lines(c, yy, ["Volume during dinner", "Announcements the DJ may make"], gap=26)
    c.showPage()

    # 10 Names
    y = header(c, 10, "For the MC, DJ and officiant", "Say each name right", [
        "Every name that will be said into a microphone, spelled the way it sounds."])
    table(c, y, [("Name", .26), ("Say it like", .26), ("Role", .22), ("Introduced as", .26)], rows=19, filled=[
        ("Siobhan Okafor", "shi-VAWN oh-KAH-for", "Maid of honor", "Ana's best friend, Siobhan"),
    ])
    c.showPage()

    # 11 Emergency
    y = header(c, 11, "For the coordinator and one family point person", "Emergency kit and backup plans")
    half_y = y
    para(c, y, ["The kit"], font="Helvetica-Bold", size=12, color=BLUE)
    checks(c, y - 20, ["Sewing kit and safety pins", "Stain wipes", "Pain relief and plasters", "Phone chargers",
                       "Tissues", "Spare copy of the vows", "Rings box (who holds it)", "Snacks and water",
                       "Umbrellas", "Lighter for candles", "Tape and scissors", "Printed copies of this pack"], gap=18)
    x2 = M + (W - 2 * M) / 2 + 10
    para(c, half_y, ["Who decides"], font="Helvetica-Bold", size=12, color=BLUE, x=x2)
    c.setStrokeColor(RULE)
    yy = half_y - 24
    for label in ("If timing slips", "If it rains", "If a vendor is late", "If someone is unwell"):
        c.setFont("Helvetica-Bold", 9.5)
        c.setFillColor(MID)
        c.drawString(x2, yy, label)
        c.line(x2, yy - 16, W - M, yy - 16)
        yy -= 40
    y = min(y - 20 - 12 * 18, yy) - 20
    table(c, y, [("If this happens", .34), ("Who handles it", .26), ("The plan", .4)], rows=6)
    c.showPage()

    # 12 Copies (app) or the share link (web), then final checks
    y = header(c, 12, "For you", LAST_APP if app else LAST_WEB)
    if app:
        y = para(c, y, ["Print this pack from your phone and fill it in by hand.",
                        "Print three copies: coordinator, MC and DJ. Page 2 lists who gets which pages,",
                        "and page 11 also goes to one family point person."], lead=16)
        y -= 8
    else:
        y = para(c, y, ["Your purchase includes the day-of handoff builder. Open it from the button in your order email.",
                        "Fill in the run of show, contacts, names and music lists once, then press Make my share link.",
                        "Send that link to your coordinator, MC and DJ. They open it on a phone with no account,",
                        "and it reads exactly like these pages. To change something, edit and send a new link."], lead=16)
        y -= 8
        y = para(c, y, ["Anyone who has the link can read everything on it, including phone numbers.",
                        "Send it only to the people who need it, by text or email, not on social media."],
                 font="Helvetica-Bold", size=10, color=BLUE, lead=15)
    y -= 18
    para(c, y, ["One week out"], font="Helvetica-Bold", size=12, color=BLUE)
    y = checks(c, y - 22, [
        "Every row in the run of show has a time and a person",
        "Each vendor has confirmed their arrival time with you",
        "The MC has read every name out loud to you once",
        "The DJ has the cue sheet and both music lists",
        "Tip and payment envelopes are filled, sealed and labelled",
        "Printed copies for the coordinator, MC and DJ, and page 11 for your family point person" if app else "Three printed copies: coordinator, MC, family point person",
        "Each person has their pages and has read them" if app else "The handoff link is sent and each person has opened it",
        "Your phone goes to someone else for the day"], gap=21)
    c.showPage()
    c.save()


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


if __name__ == "__main__":
    app = "--app" in sys.argv[1:]
    dest = OUT / "product-builds/app" if app else REL  # never over the website's file
    dest.mkdir(parents=True, exist_ok=True)
    pdf = dest / PDF_NAME
    build(pdf, app)
    print(f"pdf {pdf} sha256={sha(pdf)}")
    sys.exit(0)
