#!/usr/bin/env python3
"""Build the DentistryUSA static site into dist/. Python 3 stdlib only."""
import csv, html, json, os, re, shutil
from collections import defaultdict
from urllib.parse import quote_plus

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = os.environ.get("SEED_CSV") or os.path.join(HERE, "data", "fl-dentists-seed.csv")
REMOVED = os.path.join(HERE, "data", "removed.txt")
STATIC = os.path.join(HERE, "static")
TEMPLATES = os.path.join(HERE, "templates")
DIST = os.path.join(HERE, "dist")
BASE = "https://dentistryusa.com"
SUPPORT = "support@dentistryusa.com"
PER_PAGE = 25
# The database (Supabase). This key is meant for browsers: row level security
# in supabase/migrations decides what it can read and write.
SUPABASE_URL = "https://dayctjcljbklonolzpyt.supabase.co"
SUPABASE_KEY = "sb_publishable_nlgVrnlD4fCKfEKtiB88Fg_9WsqplXQ"
# Search engines may index the site only when Netlify builds it for the real
# domain (Netlify sets URL to the site's primary address). The netlify.app
# preview and local builds are noindex.
INDEXABLE = (os.environ.get("URL") or "").rstrip("/") == BASE
FOOT = "Listings come from the public NPI registry. Dentists can claim and update their listing."
SPONSORED = ('Sponsored placement, when offered, is labeled "Sponsored" and is paid advertising, '
             "not a rating or recommendation.")
# The one web font. Everything else (icons, colours) lives in style.css.
FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
         '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?'
         'family=Inter:wght@400;500;600;700;800&amp;display=swap">')
# Our own tooth mark, used for the favicon.
TOOTH = ("M7.5 2.5C5 2.5 3.5 4.6 3.5 7.2c0 2.2.9 3.6 1.4 5.6.5 2.1.6 4.5 1.3 6.6.3 1 .9 2.1 1.9 2.1 "
         "1.3 0 1.5-1.7 1.8-3.2.3-1.5.7-3 2.1-3s1.8 1.5 2.1 3c.3 1.5.5 3.2 1.8 3.2 1 0 1.6-1.1 1.9-2.1"
         ".7-2.1.8-4.5 1.3-6.6.5-2 1.4-3.4 1.4-5.6 0-2.6-1.5-4.7-4-4.7-1.7 0-2.8.9-4.5.9s-2.8-.9-4.5-.9z")
FAVICON = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
           '<rect width="24" height="24" rx="6" fill="#082a5e"/>'
           '<path transform="translate(3.6 3.6) scale(.7)" fill="#fff" d="' + TOOTH + '"/></svg>')
# Search box in the header of the directory pages (the pages built from the designs have their own).
HSEARCH = ('<form class="hsearch" action="/patient/search/" method="get" role="search">'
           '<label class="sr" for="hq">Search dentists</label>'
           '<input id="hq" name="q" type="search" placeholder="Name, city, ZIP or specialty">'
           '<button type="submit">Search</button></form>\n')
SUPPORT_LINK = f'<a href="mailto:{SUPPORT}">{SUPPORT}</a>'
esc = html.escape

def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")

def tcase(s):
    s = re.sub(r"[A-Za-z']+", lambda m: m.group(0).capitalize(), s.strip())
    s = re.sub(r"\b(\d+)(St|Nd|Rd|Th)\b", lambda m: m.group(1) + m.group(2).lower(), s)
    return re.sub(r"\b(Po|Pob)\b", "PO", s)

def is_po(a):
    return bool(re.match(r"\s*(P\.?\s*O\.?\s*BOX|POST OFFICE BOX)\b", a, re.I))

def listings(n):
    return f"{n:,} listing" + ("" if n == 1 else "s")

def removed_npis():
    """NPIs listed in data/removed.txt (one per line, # starts a note)."""
    if not os.path.exists(REMOVED):
        return set()
    with open(REMOVED, encoding="utf-8") as f:
        return {line.split("#")[0].strip() for line in f if line.split("#")[0].strip()}

def write(path, text):
    p = os.path.join(DIST, path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)

# "Browse" in the header: kinds of care, grouped as in the design. Each one opens the
# search results for it (find.js matches a treatment to the specialties that offer it).
BROWSE = (
    ("General &amp; preventive", ("Dental exam &amp; consultation", "Dental cleaning", "Dental X-rays", "Fluoride treatment",
                                  "Dental sealants", "Oral cancer screening")),
    ("Cosmetic dentistry", ("Teeth whitening", "Porcelain veneers", "Dental bonding", "Smile makeover")),
    ("Restorative dentistry", ("Dental fillings", "Dental crowns", "Dental bridges", "Dentures", "Dental implants",
                               "Full-mouth restoration")),
    ("Orthodontics", ("Braces", "Clear aligners", "Retainers", "Orthodontic consultation")),
    ("Specialist care", ("Root canal treatment", "Periodontal treatment", "Deep cleaning / scaling", "Tooth extraction",
                         "Wisdom teeth removal", "Oral surgery", "TMJ / jaw pain", "Sedation dentistry")),
    ("Children &amp; urgent care", ("Pediatric dentistry", "First dental visit", "Emergency dental care", "Toothache",
                                    "Broken or chipped tooth", "Lost filling or crown", "Dental abscess")),
)
def care_href(name):
    """The search results for one kind of care. name is HTML text (it may hold &amp;)."""
    return "/patient/search/?care=" + quote_plus(html.unescape(name))
BROWSE_HTML = "".join(
    f"<div><h3>{g}</h3>" + "".join(f'<a href="{care_href(c)}">{c}</a>' for c in items) + "</div>" for g, items in BROWSE)
# What the search boxes suggest for "what kind of care" (the specialties are added in build()).
CARE_WORDS = ("Dental cleaning", "Dental exam", "Cosmetic dentistry", "Teeth whitening", "Dental implants", "Braces",
              "Clear aligners", "Emergency dental care", "Root canal", "Dental filling", "Dental crown", "Tooth extraction",
              "Wisdom teeth removal", "Dentures", "Gum treatment")
MEDICAL = ("The content on DentistryUSA is for general information only. DentistryUSA does not provide medical advice, "
           "diagnosis or treatment. Contact your dental office with any questions about your dental health or care.")
FOOT_SPECS = []   # [name, slug] of the biggest specialties, for the footer; set in build()

def tpl(name, **values):
    """A page body from templates/<name>.html with its {{placeholders}} filled in (values are HTML)."""
    with open(os.path.join(TEMPLATES, name + ".html"), encoding="utf-8") as f:
        t = re.sub(r"<!--.*?-->\s*", "", f.read(), count=1, flags=re.S)   # the note at the top is for us
    for k, v in values.items():
        t = t.replace("{{" + k + "}}", v)
    left = re.findall(r"\{\{\w+\}\}", t)
    assert not left, (name, left)
    return t

def page(path, title, desc, body, extra_head="", noindex=False, hero="", wide=False, search=True, design=None,
         topbar="A smarter way to find dental care."):
    """hero: full-width HTML above the page column. wide: body brings its own full-width sections.
    design: (wrapper class, stylesheet) the page is built from one of the designs; body goes inside
    <div class="..."> and the page loads /css/<stylesheet>.css in place of /style.css (see static/css/).
    A third item, True, loads /style.css as well, for pages that also use the directory's own parts."""
    url = BASE + "/" + path.replace("index.html", "")
    if design:
        css = ('<link rel="stylesheet" href="/style.css">' if len(design) > 2 else "") + \
              f'<link rel="stylesheet" href="/css/{design[1]}.css">'
        inner = f'<div class="{design[0]}">\n{body}\n</div>'
        search = False
    else:
        css = '<link rel="stylesheet" href="/style.css">'
        inner = body if wide else '<div class="wrap page">\n' + body + "\n</div>"
    specs = "".join(f'<a href="/fl/specialty/{sl}/">{esc(n)}</a>' for n, sl in FOOT_SPECS)
    write(path, f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{url}">
{'<meta name="robots" content="noindex">' if noindex or not INDEXABLE else ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
{FONTS}
<link rel="stylesheet" href="/css/site.css">{css}<script src="/nav.js" defer></script>{extra_head}
</head><body>
<a class="skip" href="#main">Skip to content</a>
<div class="topbar">{topbar}</div>
<header class="site"><div class="sh"><a class="sh-brand" href="/" aria-label="DentistryUSA home"><img src="/img/logo.webp" alt="DentistryUSA" width="230" height="66"></a>
{HSEARCH if search else ''}<nav class="sh-nav" id="siteNav" aria-label="Main"><details class="sh-dd sh-browse"><summary>Browse</summary><div class="sh-pop sh-browse-pop">
<div class="sh-intro"><strong>Find the dental care you need</strong><a href="/patient/search/">View all dentists &rarr;</a></div><div class="sh-groups">{BROWSE_HTML}</div></div></details>
<a class="sh-link" href="/for-dentists/">For dentists</a><span class="sh-div"></span>
<details class="sh-dd" id="navLogin"><summary>Log in</summary><div class="sh-pop sh-login-pop">
<div class="sh-opt"><strong>Patients</strong><a href="/login/">Log in <span>&rarr;</span></a></div>
<div class="sh-opt"><strong>Dentists</strong><a href="/account/">Log in <span>&rarr;</span></a></div></div></details>
<a class="sh-signup" id="navSignup" href="/login/?new=1">Sign up</a></nav></div></header>
<main id="main">
{hero}{inner}
</main>
<footer class="site"><div class="sf"><div class="sf-grid">
<nav aria-label="DentistryUSA"><h2>DentistryUSA</h2><a href="/">Home</a><a href="/patient/search/">Find a dentist</a><a href="/fl/">Florida dentists by city</a><a href="mailto:{SUPPORT}">Contact us</a></nav>
<nav aria-label="For patients"><h2>For patients</h2><a href="/login/">Log in or create account</a><a href="/patient/">My DentistryUSA</a><a href="/my/">My appointments</a><a href="/patient/search/?online=1">Book online</a></nav>
<nav aria-label="For practices"><h2>For practices</h2><a href="/claim/">List your practice</a><a href="/for-dentists/">Practice solutions</a><a href="/for-dentists/#pricing">Plans and pricing</a><a href="/account/">Dentist sign-in</a><a href="/remove/">Remove a listing</a></nav>
<nav aria-label="Top specialties"><h2>Top specialties</h2>{specs}</nav></div>
<div class="sf-note"><p>{FOOT}</p><p>{SPONSORED}</p><p>{MEDICAL}</p><p>Questions? Email {SUPPORT_LINK}.</p></div>
<div class="sf-bottom"><div>&copy; DentistryUSA</div><div>Florida only for now. Other states are coming soon.</div></div></div></footer>
</body></html>""")
    return url

def crumbs(*items):
    return '<nav class="crumbs" aria-label="Breadcrumb">' + " / ".join(
        f'<a href="{u}">{esc(t)}</a>' if u else esc(t) for t, u in items) + "</nav>"

def band(crumb_html, h1, lead=""):
    """The tinted strip at the top of an inner page. h1 and lead are HTML."""
    return ('<div class="band"><div class="wrap">' + crumb_html + f"<h1>{h1}</h1>"
            + (f"<p>{lead}</p>" if lead else "") + "</div></div>\n")

def chunks(lst):
    return [lst[i:i + PER_PAGE] for i in range(0, len(lst), PER_PAGE)] or [[]]

def page_path(base, n):
    """base is a folder such as fl/miami/; page 1 is the folder itself."""
    return base if n == 1 else f"{base}page/{n}/"

def pager(base, n, total):
    """Previous / numbers / Next for page n of total. base is the first page's path, e.g. fl/miami/."""
    if total <= 1:
        return ""
    href = lambda k: "/" + page_path(base, k)
    nums = sorted({1, 2, total - 1, total, n - 1, n, n + 1} & set(range(1, total + 1)))
    parts = [f'<a class="step" href="{href(n - 1)}" rel="prev">Previous</a>' if n > 1
             else '<span class="step off">Previous</span>']
    last = 0
    for k in nums:
        if k - last > 1:
            parts.append('<span class="gap" aria-hidden="true">&hellip;</span>')
        parts.append(f'<a href="{href(k)}" aria-current="page">{k}</a>' if k == n else f'<a href="{href(k)}">{k}</a>')
        last = k
    parts.append(f'<a class="step" href="{href(n + 1)}" rel="next">Next</a>' if n < total
                 else '<span class="step off">Next</span>')
    return f'<nav class="pager" aria-label="Pages, {n} of {total}">' + "".join(parts) + "</nav>"

def load():
    rows, seen_npi, skip = [], set(), removed_npis()
    with open(SEED, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            city = tcase(r["city"])
            if not city or r["npi"] in seen_npi or r["npi"] in skip:
                continue
            seen_npi.add(r["npi"])
            nm = " ".join(x for x in (r["first_name"], r["last_name"]) if x)
            r.update(city=city, cslug=slug(city), name="Dr. " + nm, nm=nm,
                     spec=r["specialty"] or "Dentist", sslug=slug(r["specialty"] or "Dentist"),
                     nslug=slug(nm), addr1=tcase(r["address1"]), addr2=tcase(r["address2"]))
            r["url"] = f"/dentist/{r['npi']}-{r['nslug']}/"
            # practice key per seed-schema: (address1 normalized, zip5, phone)
            r["pkey"] = (re.sub(r"[^a-z0-9]", "", r["address1"].lower()), r["zip5"], r["phone"])
            r["credtxt"] = ", " + r["credential"] if r["credential"] else ""
            r["ini"] = esc(((r["first_name"][:1] + r["last_name"][:1]) or "D").upper())
            r["po"] = is_po(r["address1"])
            r["street"] = ", ".join(x for x in (r["addr1"], r["addr2"]) if x)
            rows.append(r)
    return rows

def doc_li(r, spec=True, addr=True):
    """One dentist in a list: initials, name, then specialty and street and phone."""
    lines = [f"<p>{esc(r['spec'])}</p>"] if spec else []
    bits = [esc(r["street"])] if addr and r["street"] and not r["po"] else []
    if r["phone"]:
        bits.append('<span class="nb">' + esc(r["phone"]) + "</span>")
    if bits:
        lines.append('<p class="muted">' + " &middot; ".join(bits) + "</p>")
    return (f'<li class="doc" data-npi="{r["npi"]}"><span class="av" aria-hidden="true">{r["ini"]}</span><div>'
            f'<a href="{r["url"]}">{esc(r["name"])}{esc(r["credtxt"])}</a>' + "".join(lines) + "</div></li>")

def chips(c, specs, by_cs, sname, total, current=None):
    """The specialty filter on a city page. current is the specialty slug being shown, if any."""
    cur = "" if current else ' aria-current="page"'
    items = [f'<li><a href="/fl/{c}/"{cur}>All <small>{total:,}</small></a></li>']
    for s in specs:
        cur = ' aria-current="page"' if s == current else ""
        items.append(f'<li><a href="/fl/{c}/{s}/"{cur}>{esc(sname[s])} <small>{len(by_cs[(c, s)]):,}</small></a></li>')
    return '<nav aria-label="Specialties in this city"><ul class="chips">' + "".join(items) + "</ul></nav>"

# Browser scripts: the database address and key, the Supabase client (sign-in pages),
# "Book online" marks on lists, the booking box (profiles and /appointment/), and
# what a claimed listing's dentist added (photo, about, insurance, reviews) on profiles.
CONFIG_JS = '<script src="/config.js" defer></script>'
SUPABASE_JS = '<script src="/vendor/supabase-js-2.119.0.js" defer></script>' + CONFIG_JS
ONLINE_JS = CONFIG_JS + '<script src="/online.js" defer></script>'
BOOKING_JS = CONFIG_JS + '<script src="/booking.js" defer></script>'
PROFILE_JS = BOOKING_JS + '<script src="/profile.js" defer></script>'

def paged_list(base, lst, title, desc, crumb_items, h1, chip_html, show_spec):
    """Writes a list of dentists 25 per page: base/, base/page/2/, ... Returns the URLs."""
    parts, urls = chunks(lst), []
    total = len(parts)
    for n, part in enumerate(parts, 1):
        suffix = f" (page {n} of {total})" if total > 1 else ""
        lead = listings(len(lst)) + "." + (f" Page {n} of {total}." if total > 1 else "")
        urls.append(page(page_path(base, n) + "index.html", title.replace(" | ", suffix + " | ", 1),
            desc + (f" Page {n} of {total}." if total > 1 else ""),
            '<h2 class="sr">By specialty</h2>' + chip_html +
            '<h2 class="sr">Dentists</h2><ul class="docs">' + "".join(doc_li(r, spec=show_spec) for r in part) + "</ul>" +
            pager(base, n, total), ONLINE_JS,
            hero=band(crumbs(*crumb_items), h1, lead)))
    return urls

def build():
    if os.path.exists(DIST):
        shutil.rmtree(DIST)
    os.makedirs(DIST)
    shutil.copy(os.path.join(HERE, "style.css"), DIST)
    shutil.copytree(STATIC, DIST, dirs_exist_ok=True)
    write("favicon.svg", FAVICON)
    write("config.js", "window.DUSA=" + json.dumps({"url": SUPABASE_URL, "key": SUPABASE_KEY}) + ";\n")
    rows = load()
    rows.sort(key=lambda r: (r["last_name"].lower(), r["first_name"].lower()))
    by_city, by_cs, by_practice, by_spec = defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list)
    cname = {}
    for r in rows:
        by_city[r["cslug"]].append(r); by_cs[(r["cslug"], r["sslug"])].append(r)
        by_practice[r["pkey"]].append(r); by_spec[r["sslug"]].append(r); cname[r["cslug"]] = r["city"]
    sname = {r["sslug"]: r["spec"] for r in rows}
    assert "specialty" not in by_city, "a city slug collides with /fl/specialty/"
    assert "page" not in sname, "a specialty slug collides with /page/"
    specs_by_size = sorted(by_spec, key=lambda s: (-len(by_spec[s]), sname[s]))
    urls = []

    FOOT_SPECS[:] = [[sname[sl], sl] for sl in specs_by_size if sname[sl] != "Dentist"][:5]
    city_names = sorted(set(cname.values()))
    carelist = "".join(f'<option value="{esc(x)}">' for x in list(CARE_WORDS) + sorted(n for n in sname.values() if n != "Dentist"))
    citylist = "".join(f'<option value="{esc(c)}, FL">' for c in city_names)
    design_js = SUPABASE_JS

    # home (design: DentistryUSA-Homepage). Real cities, specialties and counts; home.js adds who books online.
    top = sorted(by_city, key=lambda c: -len(by_city[c]))[:24]
    arrow = '<span aria-hidden="true">&rarr;</span>'
    cities = "".join(f'<a class="city-link" href="/fl/{c}/"><span>{esc(cname[c])}</span>{arrow}</a>' for c in top)
    spec_links = "".join(f'<a class="city-link" href="/fl/specialty/{sl}/"><span>{esc(sname[sl])} '
                         f'<small>{len(by_spec[sl]):,}</small></span>{arrow}</a>' for sl in specs_by_size)
    urls.append(page("index.html", "Find a Dentist in Florida | DentistryUSA",
        f"Search {len(rows):,} Florida dentists by treatment, city or name, and book online where the practice offers it. "
        "Listings come from the public NPI registry.",
        tpl("home", count=f"{len(rows):,}", cities=cities, specs=spec_links, carelist=carelist, citylist=citylist),
        CONFIG_JS + '<script src="/home.js" defer></script>', design=("d-home", "home")))

    # search results (design: DentistryUSA-Patient-Search). find.js fills it from /search.json and the database.
    page("patient/search/index.html", "Find a Dentist: Search Results | DentistryUSA",
        "Search Florida dentists by treatment, specialty, city, ZIP code or name, and see who takes online bookings.",
        tpl("patient-search", carelist=carelist, citylist=citylist),
        design_js + '<script src="/find.js" defer></script>', noindex=True, design=("d-ps", "patient-search"))

    # the patient's home, where they land after logging in (design: DentistryUSA-Patient-Home)
    dircities = "".join(f'<a href="/fl/{c}/">{esc(cname[c])} <small>{len(by_city[c]):,}</small></a>' for c in top)
    dirspecs = "".join(f'<a href="/fl/specialty/{sl}/">{esc(sname[sl])} <small>{len(by_spec[sl]):,}</small></a>' for sl in specs_by_size)
    page("patient/index.html", "My DentistryUSA | DentistryUSA",
        "Your DentistryUSA home: your next visit, appointment history, saved dentists and dentist search.",
        tpl("patient-home", carelist=carelist, citylist=citylist, dircities=dircities, dirspecs=dirspecs, support=SUPPORT),
        design_js + '<script src="/patient-home.js" defer></script>', noindex=True, design=("d-ph", "patient-home"))

    # for practices: what DentistryUSA offers and what it costs (design: DentistryUSA-Dentist-Business)
    urls.append(page("for-dentists/index.html", "For Dental Practices: Plans and Pricing | DentistryUSA",
        "DentistryUSA for dental practices: a patient marketplace, AI front-office help and practice growth tools. "
        "Plans from $99 a month. Claiming your listing is free.",
        tpl("for-dentists", support=SUPPORT), '<script src="/business.js" defer></script>', design=("d-biz", "business"),
        topbar="DentistryUSA for dental professionals &middot; Powered by MosAIQ"))

    # /fl/
    al = "".join(f'<li><a href="/fl/{c}/">{esc(cname[c])}</a> <span class="muted">{len(by_city[c]):,}</span></li>'
                 for c in sorted(by_city, key=lambda c: cname[c]))
    urls.append(page("fl/index.html", "Florida Dentists by City | DentistryUSA",
        "Every Florida city with listed dentists.", f'<ul class="list cols">{al}</ul>',
        hero=band(crumbs(("Home", "/"), ("Florida", None)), "Florida dentists by city",
                  f"{len(rows):,} dentists in {len(by_city):,} cities.")))

    # /fl/specialty/<specialty>/: the cities that have it
    for s in specs_by_size:
        cities = sorted({r["cslug"] for r in by_spec[s]}, key=lambda c: cname[c])
        li = "".join(f'<li><a href="/fl/{c}/{s}/">{esc(cname[c])}</a> <span class="muted">{len(by_cs[(c, s)]):,}</span></li>'
                     for c in cities)
        where = f"{len(cities):,} cities" if len(cities) != 1 else "1 city"
        urls.append(page(f"fl/specialty/{s}/index.html", f"{sname[s]} in Florida by City | DentistryUSA",
            f"{len(by_spec[s]):,} {sname[s].lower()} listings in Florida, by city, from the public NPI registry.",
            f'<ul class="list cols">{li}</ul>',
            hero=band(crumbs(("Home", "/"), ("Florida", "/fl/"), (sname[s], None)), f"{esc(sname[s])} in Florida",
                      f"{listings(len(by_spec[s]))} in {where}. Pick a city.")))

    # city + city/specialty, 25 dentists per page
    for c, lst in by_city.items():
        city = cname[c]
        specs = sorted({r["sslug"] for r in lst}, key=lambda s: sname[s])
        urls += paged_list(f"fl/{c}/", lst, f"Dentists in {city}, FL | DentistryUSA",
            f"{len(lst):,} dentists in {city}, Florida, listed from the public NPI registry.",
            [("Home", "/"), ("Florida", "/fl/"), (city, None)], f"Dentists in {esc(city)}, FL",
            chips(c, specs, by_cs, sname, len(lst)), True)
        for s in specs:
            sl_ = by_cs[(c, s)]
            urls += paged_list(f"fl/{c}/{s}/", sl_, f"{sname[s]} in {city}, FL | DentistryUSA",
                f"{len(sl_):,} {sname[s].lower()} listings in {city}, Florida from the public NPI registry.",
                [("Home", "/"), ("Florida", "/fl/"), (city, f"/fl/{c}/"), (sname[s], None)],
                f"{esc(sname[s])} in {esc(city)}, FL", chips(c, specs, by_cs, sname, len(lst), s), False)

    # profiles
    for r in rows:
        po = r["po"]
        place = f"{r['city']}, FL {r['zip5']}"
        addr = "Address on file" if po else ", ".join(x for x in (r["street"], place) if x)
        cred = r["credtxt"]
        title = f"{r['name']}{cred}, {r['spec']} in {r['city']}, FL | DentistryUSA"
        ld = {"@context": "https://schema.org", "@type": "Dentist", "name": r["name"],
              "medicalSpecialty": "Dentistry", "url": BASE + r["url"]}
        if r["phone"]: ld["telephone"] = r["phone"]
        if not po:
            ld["address"] = {"@type": "PostalAddress", "streetAddress": r["street"],
                             "addressLocality": r["city"], "addressRegion": "FL", "postalCode": r["zip5"], "addressCountry": "US"}
        mates = [m for m in by_practice[r["pkey"]] if m["npi"] != r["npi"]] if not po else []
        tel = re.sub(r"\D", "", r["phone"])
        name, spec, city, npi = esc(r["name"] + cred), esc(r["spec"]), esc(r["city"]), r["npi"]
        phone_a = f'<a href="tel:+1{tel}">{esc(r["phone"])}</a>' if r["phone"] else ""
        maps = "https://www.google.com/maps/search/?api=1&amp;query=" + quote_plus(f"{r['street']}, {place}")
        spec_url = f"/fl/{r['cslug']}/{r['sslug']}/"
        mates_html = ('<div class="mates"><h2>Other dentists at this address</h2><ul class="docs">' +
                      "".join(doc_li(m, addr=False) for m in mates[:8]) + "</ul></div>") if mates else ""
        # The panel beside the name: booking.js turns it into the booking calendar when the practice
        # takes online bookings; until then it offers the office phone and the claim link.
        panel = (f'<aside id="book" class="bookpanel" aria-labelledby="bookH" data-npi="{npi}" data-dentist="{name}" '
                 f'data-address="{esc("" if po else addr)}" data-phone="{esc(r["phone"])}">'
                 '<h2 id="bookH">Contact the office</h2>'
                 '<p class="intro">This office does not take online bookings on DentistryUSA yet.</p>'
                 + (f'<a class="primary" href="tel:+1{tel}">Call {esc(r["phone"])}</a>' if r["phone"] else "") +
                 f'<p class="note" id="claimBox"><strong>Is this you?</strong> <a href="/claim/?npi={npi}">Claim your free listing</a> '
                 'to fix details, add your own and take bookings online.</p></aside>')
        where = (f"The practice address on file is {esc(addr)}." if not po else
                 f"The office is in {city}, FL. Call the office for the street address.")
        how = (f"Call the office at {phone_a}. " if r["phone"] else "") + \
              "If the office takes online bookings on DentistryUSA, its open times show at the top of this page."
        urls.append(page(f"dentist/{npi}-{r['nslug']}/index.html", title,
            f"{r['name']}{cred}, {r['spec'].lower()} in {r['city']}, FL. Practice address, phone and NPI from the public NPI registry.",
            f"""<div class="crumb"><a href="/fl/{r['cslug']}/">&lsaquo; Dentists in {city}, FL</a><span>/</span><span>{esc(r['name'])}</span></div>
<div class="layout"><div class="content">
<div class="identity"><span class="portrait" id="portrait" aria-hidden="true">{r['ini']}</span><div class="identity-content">
<h1>{name}</h1><p>{spec}</p><div class="muted small">{city}, FL</div><div class="rating" id="rating" hidden></div></div>
<div class="identity-actions"><button id="save" class="circle" type="button" aria-label="Save this dentist" aria-pressed="false">&#9825;</button>
<button id="share" class="circle" type="button" aria-label="Share this profile">&#8599;</button></div></div>
<nav class="navtabs" id="tabs" aria-label="On this page"><a class="active" href="#highlights">Highlights</a><a href="#location">Location</a><a href="#credentials">Background</a><a href="#faqs">FAQs</a></nav>
<section id="highlights" aria-label="Highlights"><div class="highlights" id="hl">
<div class="highlight"><div class="hi-icon" aria-hidden="true">&#10022;</div><div><b>{spec}</b><span>Listed in {city}, FL</span></div></div>
{f'<div class="highlight"><div class="hi-icon" aria-hidden="true">&#9743;</div><div><b>Call the office</b><span>{phone_a}</span></div></div>' if r["phone"] else ''}
</div></section></div>
<div class="booking-dock">{panel}</div></div>
<div class="profile-details">
<div id="pinfo" data-npi="{npi}" hidden></div>
<section id="location"><h2>Office location</h2><div class="office-map"><span class="mapmark" aria-hidden="true">&#9679;</span><div><b>{esc(place)}</b>
<p class="small muted">{esc(addr)}</p>{'' if po else f'<a class="link small" href="{maps}" target="_blank" rel="noopener">View on map &#8599;</a>'}</div></div></section>
<section id="credentials"><h2>Education and background</h2><dl id="facts"><dt>Specialty</dt><dd>{spec}</dd>
<dt>Practice address</dt><dd>{esc(addr)}</dd>{f'<dt>Phone</dt><dd>{phone_a}</dd>' if r["phone"] else ''}<dt>Provider NPI</dt><dd>{npi}</dd></dl></section>
<div id="previews" hidden></div>
<section id="faqs"><h2>Frequently asked questions</h2>
<details><summary>Where is the office?</summary><p>{where}</p></details>
<details><summary>How do I make an appointment?</summary><p>{how}</p></details>
<details><summary>Where does this information come from?</summary><p>The name, specialty, address and phone come from the public NPI registry and may be out of date. Dentists can claim their listing to correct it and add their own details.</p></details></section>
{mates_html}
<p class="fine">This information comes from the public NPI registry and may be out of date. Is something wrong, or should this listing come down? <a href="/remove/?npi={npi}">Ask us to remove it</a>.</p>
<div class="morecare"><a class="link" href="{spec_url}">Find more {spec} listings in {city} &rarr;</a><a class="link" href="#main">Back to top &uarr;</a></div>
</div>""",
            PROFILE_JS + '<script type="application/ld+json">' + json.dumps(ld).replace("</", "<\\/") + '</script>',
            design=("dp", "dentist-profile", True)))

    # search index: shared city and specialty names, one short row per dentist
    cities = sorted(set(cname.values()))
    specs = sorted(set(sname.values()))
    ci, si = {c: i for i, c in enumerate(cities)}, {s: i for i, s in enumerate(specs)}
    write("search.json", json.dumps({"cities": cities, "specs": specs,
        # cname: one spelling per city page (the data has variants such as "St Johns" / "St. Johns")
        "rows": [[r["npi"], r["nm"], r["credential"], ci[cname[r["cslug"]]], si[r["spec"]], r["zip5"]] for r in rows]},
        separators=(",", ":"), ensure_ascii=False))

    # /pricing/ moved into the practices page; old links land there
    page("pricing/index.html", "Pricing | DentistryUSA", "DentistryUSA plans and pricing for dental practices.",
        '<p>Plans and pricing are now on the page for dental practices.</p>'
        '<p class="actions"><a class="btn" href="/for-dentists/#pricing">See plans and pricing</a></p>',
        '<meta http-equiv="refresh" content="0;url=/for-dentists/#pricing">', noindex=True,
        hero=band("", "Plans and pricing", "For dental practices."))

    form_js = '<script src="/config.js" defer></script><script src="/forms.js" defer></script>'

    # claim (anyone can send one; it waits in the admin inbox)
    page("claim/index.html", "Claim Your Free Listing | DentistryUSA",
        "Claim and update your free DentistryUSA dentist listing.",
        f"""<form id="claim" class="card formcard" novalidate>
<p><label for="npi">NPI number</label><input id="npi" name="npi" inputmode="numeric" autocomplete="off" maxlength="10" required aria-describedby="npiHelp npiInfo">
<span id="npiHelp" class="hint">10 digits. You can find it on your DentistryUSA profile.</span><span id="npiInfo" class="hint" aria-live="polite"></span></p>
<p><label for="name">Your name</label><input id="name" name="name" autocomplete="name" required></p>
<p><label for="email">Work email</label><input id="email" name="email" type="email" autocomplete="email" required></p>
<p><label for="phone">Phone <span class="opt-label">(optional)</span></label><input id="phone" name="phone" type="tel" autocomplete="tel"></p>
<p><label for="role">Your role</label><select id="role" name="role"><option>Dentist</option><option>Office manager</option><option>Other</option></select></p>
<p class="err" role="alert" tabindex="-1" hidden></p>
<button class="btn" type="submit">Submit claim</button>
<noscript><p class="err">This form needs JavaScript. You can also email {SUPPORT_LINK}.</p></noscript>
</form>
<div id="claimDone" class="card formcard done" tabindex="-1" hidden></div>
<p class="muted">Already approved? <a href="/account/">Sign in</a> to turn on online booking and set your hours.</p>""", form_js, noindex=True,
        hero=band("", "Claim your free listing",
                  "Tell us who you are. We will check that you work at this practice and get back to you. Claiming is free."))

    # remove (linked from our emails and from every profile)
    page("remove/index.html", "Remove a Listing or Stop Emails | DentistryUSA",
        "Ask DentistryUSA to remove a dentist listing or to stop sending emails.",
        f"""<form id="remove" class="card formcard" novalidate>
<fieldset><legend>What would you like us to do?</legend>
<label class="opt"><input type="radio" name="request" value="remove_listing" checked> Remove my listing from DentistryUSA</label>
<label class="opt"><input type="radio" name="request" value="stop_emails"> Stop sending me emails</label></fieldset>
<p><label for="npi">NPI number <span id="npiOpt" class="opt-label" hidden>(optional)</span></label><input id="npi" name="npi" inputmode="numeric" autocomplete="off" maxlength="10" aria-describedby="npiInfo">
<span id="npiInfo" class="hint" aria-live="polite"></span></p>
<p><label for="name">Your name</label><input id="name" name="name" autocomplete="name" required></p>
<p><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required></p>
<p><label for="note">Anything else we should know? <span class="opt-label">(optional)</span></label><textarea id="note" name="note" rows="3" maxlength="500"></textarea></p>
<p class="err" role="alert" tabindex="-1" hidden></p>
<button class="btn" type="submit">Send request</button>
<noscript><p class="err">This form needs JavaScript. You can also email {SUPPORT_LINK}.</p></noscript>
</form>
<div id="removeDone" class="card formcard done" tabindex="-1" hidden></div>
<p class="muted">You can also email {SUPPORT_LINK}.</p>""", form_js, noindex=True,
        hero=band("", "Remove a listing or stop emails",
                  "Listings come from the public NPI registry. If you are the dentist, or you work at the practice, "
                  "we will remove the listing or stop emailing you."))

    # admin inbox (sign-in required; the database decides who is an admin)
    page("admin/index.html", "Admin | DentistryUSA", "DentistryUSA admin inbox.",
        '<div id="admin" class="admin"><p class="muted">Loading&hellip;</p></div>'
        '<noscript><p class="err">The admin page needs JavaScript.</p></noscript>',
        SUPABASE_JS + '<script src="/admin.js" defer></script>', noindex=True,
        hero=band("", "Admin inbox", "Claims and removal requests."))

    # the dentist portal (sign-in required; the database decides which listings they manage)
    # (design: DentistryUSA-Dentist-Portal-v01; once signed in, account.js draws the portal over the whole window)
    page("account/index.html", "Dentist Portal | DentistryUSA",
        "Sign in to the DentistryUSA dentist portal: your calendar, appointments, online booking, profile, reviews and insights.",
        '<div id="account" class="account"><div class="wrap xwide page"><p class="muted">Loading&hellip;</p></div></div>'
        '<noscript><div class="wrap page"><p class="err">The dentist portal needs JavaScript.</p></div></noscript>',
        SUPABASE_JS + '<script src="/account.js" defer></script>', noindex=True, design=("dpt", "dentist-portal", True))

    # log in or create an account (patient or dentist); sends each kind to its own page
    # (design: the sign-in screen of DentistryUSA-Patient-Journey; login.js draws the form)
    page("login/index.html", "Log In or Create an Account | DentistryUSA",
        "Log in to DentistryUSA, or create a free patient or dentist account.",
        '<div class="authgrid"><div class="authart"><img src="/img/auth-care.webp" alt="" width="900" height="1125">'
        '<div><span class="ey">Your smile. Your care.</span><h2>Dental care, made simpler.</h2>'
        '<p>Find the right dentist, book online and keep your appointments in one place.</p></div></div>'
        '<section class="authform"><div id="login" class="loginpage"><p class="muted">Loading&hellip;</p></div>'
        '<noscript><p class="err">Logging in needs JavaScript.</p></noscript></section></div>',
        SUPABASE_JS + '<script src="/login.js" defer></script>', noindex=True, design=("j", "journey", True))

    # The logged-in patient's pages (designs: Patient-Appointments, Patient-My-Profile, Patient-Settings).
    # patient.js fills #mine from their account; style.css still styles the calendar and favorites on /my/.
    portal = ("ptl", "portal", True)
    patient_js = SUPABASE_JS + '<script src="/patient.js" defer></script>'
    loading = '<p class="muted">Loading&hellip;</p></div><noscript><p class="err">Your account pages need JavaScript.</p></noscript>'

    # "Appointments" in their menu: the next visit, the history, then favorite dentists and a calendar
    page("my/index.html", "My Appointments | DentistryUSA",
        "Your DentistryUSA appointments: your next visit, your appointment history and your favorite dentists.",
        '<div class="ah"><section class="ah-hero"><div class="ah-wrap"><div class="ah-bread"><a href="/patient/">My DentistryUSA</a> <span>/ Appointments</span></div>'
        '<div class="ah-heading"><div><div class="ah-eyebrow">YOUR DENTAL CARE</div><h1>My appointments</h1>'
        '<p>Manage upcoming visits and keep your dental history in one place.</p></div>'
        '<a class="p-primary ah-new" href="/patient/search/?online=1">+ Book an appointment</a></div></div></section>'
        '<div class="ah-wrap ah-content"><div id="mine" class="mine">' + loading + '</div></div>',
        patient_js, noindex=True, design=portal)

    # "My profile": next visit, care journey, care team and insurance
    page("patient/profile/index.html", "My Profile | DentistryUSA",
        "Your DentistryUSA profile: your next visit, care journey, care team and dental insurance.",
        '<section class="mp-hero"><div class="mp-wrap"><div class="mp-welcome"><div><div class="mp-kicker">My DentistryUSA &middot; Personal care profile</div>'
        '<h1>Welcome back, <span id="welcomeName"></span></h1><p>Your dental health journey, all in one place.</p></div></div>'
        '<form class="mp-search" action="/patient/search/" method="get" role="search">'
        '<div><label for="care">What are you looking for?</label><input id="care" name="care" list="careOptions" placeholder="Dentist, treatment or visit reason" autocomplete="off">'
        f'<datalist id="careOptions">{carelist}</datalist></div>'
        '<div><label for="loc">Location</label><input id="loc" name="location" list="cityOptions" placeholder="City or ZIP code" autocomplete="off">'
        f'<datalist id="cityOptions">{citylist}</datalist></div>'
        '<button class="p-primary" type="submit">Find care</button></form></div></section>'
        '<div class="mp-wrap"><nav class="mp-tabs" aria-label="On this page"><a class="on" href="#nextVisit">Overview</a><a href="#journey">Care journey</a>'
        '<a href="#team">Care team</a><a href="#insurance">Insurance</a></nav></div>'
        '<div class="mp-wrap mp-main"><div id="mine" class="mine" data-view="profile">' + loading + '</div>',
        patient_js, noindex=True, design=portal)

    # "My account" in the menu under their name: details, insurance, password, saved dentists
    page("my/account/index.html", "Account Settings | DentistryUSA",
        "Your DentistryUSA account settings: your details, dental insurance, password and saved dentists.",
        '<div class="ps"><section class="ps-hero"><div class="ps-wrap ps-hero-row"><div><div class="ps-kicker">My DentistryUSA / Account</div>'
        '<h1>Account settings</h1><p>Manage your information, sign-in and saved dentists.</p></div>'
        '<div class="ps-account"><div class="ps-avatar" id="heroInitial" aria-hidden="true"></div><div><strong id="heroName"></strong>'
        '<div class="ps-small">Patient account</div></div></div></div></section>'
        '<div class="ps-wrap"><div id="mine" class="mine" data-view="account">' + loading + '</div></div>',
        patient_js, noindex=True, design=portal)

    # the booking steps, opened from "Continue booking" on a profile (design: DentistryUSA-Patient-Journey)
    page("book/index.html", "Book Your Appointment | DentistryUSA",
        "Book a dentist appointment: choose your visit, say who is attending and review before booking.",
        '<div id="bookpage"><p class="muted">Loading&hellip;</p></div>'
        '<noscript><p class="error">Booking online needs JavaScript. You can also call the dental office.</p></noscript>',
        BOOKING_JS, noindex=True, design=("j", "journey"))

    # a patient's appointment, opened after booking and from their private link (/appointment/#token):
    # the confirmation, the details, moving or cancelling it, and the review after the visit
    page("appointment/index.html", "Your Appointment | DentistryUSA",
        "View, change or cancel your dentist appointment.",
        '<div id="appt"><p class="muted">Loading&hellip;</p></div>'
        '<noscript><p class="error">This page needs JavaScript. To change your appointment, call the dental office.</p></noscript>',
        BOOKING_JS, noindex=True, design=("j", "journey"))

    if INDEXABLE:
        write("robots.txt", f"User-agent: *\nAllow: /\nDisallow: /preview/\nDisallow: /account/\nDisallow: /admin/\nDisallow: /login/\nDisallow: /my/\nDisallow: /patient/\n"
              f"Disallow: /appointment/\nDisallow: /book/\nDisallow: /claim/\nDisallow: /remove/\n\nSitemap: {BASE}/sitemap.xml\n")
    else:
        write("robots.txt", "# Preview build: not for search engines.\nUser-agent: *\nDisallow: /\n")
    # sitemap limit is 50k URLs per file; this site is well under
    write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          "".join(f"<url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>\n")
    return len(rows), len(by_city), len(by_cs), len(by_spec), len(urls)

if __name__ == "__main__":
    n, c, cs, sp, u = build()
    print(f"dentists={n} cities={c} city+specialty={cs} specialties={sp} sitemap_urls={u} indexable={INDEXABLE}")
