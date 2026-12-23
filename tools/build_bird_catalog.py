# -*- coding: utf-8 -*-
"""
Erzeugt den erweiterten Vogel-Artenkatalog für die Birdy iPhone-PWA
aus dictionary.json und dem Ordner bird_icons/.

Ausgaben:
- data/birds_catalog.json  (strukturierter JSON-Katalog)
- data/birds_catalog.js    (sofort ladbares JS-Bundle für <1s App-Start)
"""

import json
import os
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DICT_PATH = os.path.join(ROOT, "dictionary.json")
ICONS_DIR = os.path.join(ROOT, "bird_icons")
OUT_DIR = os.path.join(ROOT, "data")

# Nicht-Vogel-Klassen aus Birds_AI_Sound_Classifier, die zwar im Icon-Cache bleiben,
# aber nicht als Vogelart gezählt werden sollen:
NON_BIRD_ICONS = {
    "Fledermaus",
    "Frosch",
    "Grashüpfer",
    "Hase",
    "Hund",
    "Igel",
    "Katze",
    "Marder",
    "Maus",
    "Nacht",
    "Ratte",
    "Waschbär",
}

# Spezifische Synonyme, Volksmund-Namen und typische iOS-Spracherkennungs-Varianten (FR-2.4)
MANUAL_ALIASES = {
    "Kleiber": ["Kleider", "Klaiber", "Klauber", "Bleiber", "Spechtmeise", "Spechtmeisen"],
    "Fitis": ["Fitisse", "Fitness", "Fittis", "Vitis", "Fitislaubsänger"],
    "Zilpzalp": ["Zilpzalpe", "Zilp Zalp", "Zilpzalb", "Silbsalp", "Weidenlaubsänger"],
    "Graugans": ["Graugänse", "graue Gans", "graue Gänse"],
    "Kanadagans": ["Kanadagänse", "Kanada Gans", "Kanada Gänse"],
    "Nilgans": ["Nilgänse", "Nil Gans", "Nil Gänse"],
    "Weißwangengans": ["Weißwangengänse", "Nonnengans", "Nonnengänse", "weiße Wangengans"],
    "Blässgans": ["Blässgänse", "Blessgans", "Blessgänse"],
    "Saatgans": ["Saatgänse"],
    "Waldsaatgans": ["Waldsaatgänse", "Saatgans", "Saatgänse"],
    "Tundrasaatgans": ["Tundrasaatgänse"],
    "Streifengans": ["Streifengänse", "Indische Streifengans"],
    "Brandgans": ["Brandgänse"],
    "Rostgans": ["Rostgänse"],
    "Ringelgans": ["Ringelgänse"],
    "Kurzschnabelgans": ["Kurzschnabelgänse"],
    "Rothalsgans": ["Rothalsgänse"],
    "Gans": ["Gänse", "Wildgans", "Wildgänse"],
    "Höckerschwan": ["Höckerschwäne", "Schwan", "Schwäne", "weißer Schwan", "weiße Schwäne"],
    "Schwarzschwan": ["Schwarzschwäne", "schwarzer Schwan", "schwarze Schwäne", "Trauerschwan"],
    "Singschwan": ["Singschwäne"],
    "Zwergschwan": ["Zwergschwäne"],
    "Trompeterschwan": ["Trompeterschwäne"],
    "Stockente": ["Stockenten", "Wildente", "Wildenten", "Ente", "Enten"],
    "Krickente": ["Krickenten", "Kriggente"],
    "Knäkente": ["Knäkenten", "Kneckente"],
    "Schnatterente": ["Schnatterenten"],
    "Pfeifente": ["Pfeifenten"],
    "Spießente": ["Spießenten", "Spiessente", "Spiessenten"],
    "Löffelente": ["Löffelenten"],
    "Tafelente": ["Tafelenten"],
    "Reiherente": ["Reiherenten", "Reierente", "Reierenten"],
    "Schellente": ["Schellenten"],
    "Mandarinente": ["Mandarinenten", "Mandarin Ente"],
    "Brautente": ["Brautenten"],
    "Kolbenente": ["Kolbenenten"],
    "Moorente": ["Moorenten"],
    "Bergente": ["Bergenten"],
    "Eiderente": ["Eiderenten"],
    "Eisente": ["Eisenten"],
    "Samtente": ["Samtenten"],
    "Trauerente": ["Trauerenten"],
    "Moschusente": ["Moschusenten"],
    "Gänsesäger": ["Gänseseger"],
    "Mittelsäger": ["Mittelseger"],
    "Zwergsäger": ["Zwergseger"],
    "Blässhuhn": ["Blässhühner", "Blesshuhn", "Blesshühner", "Blässralle", "Blässrallen", "Blessralle"],
    "Teichhuhn": ["Teichhühner", "Teichralle", "Teichrallen"],
    "Teichralle": ["Teichrallen"],
    "Wasserralle": ["Wasserrallen"],
    "Graureiher": ["Fischreiher", "Reiher", "grauer Reiher", "graue Reiher"],
    "Silberreiher": ["weißer Reiher", "weiße Reiher", "Großer Silberreiher"],
    "Seidenreiher": ["Kleiner Silberreiher"],
    "Haubentaucher": ["Haubentauchern"],
    "Zwergtaucher": ["Zwergtauchern"],
    "Kormoran": ["Kormorane", "Kormoranen", "Cormoran", "Cormorane"],
    "Weißstorch": ["Weißstörche", "Storch", "Störche", "Klapperstorch"],
    "Schwarzstorch": ["Schwarzstörche", "schwarzer Storch"],
    "Mäusebussard": ["Mäusebussarde", "Bussard", "Bussarde"],
    "Wespenbussard": ["Wespenbussarde"],
    "Raufußbussard": ["Raufußbussarde"],
    "Rotmilan": ["Rotmilane", "roter Milan", "rote Milane", "Gabelweihe", "Königsweihe"],
    "Schwarzmilan": ["Schwarzmilane", "schwarzer Milan"],
    "Turmfalke": ["Turmfalken", "Falke", "Falken"],
    "Wanderfalke": ["Wanderfalken"],
    "Baumfalke": ["Baumfalken"],
    "Rotfußfalke": ["Rotfußfalken"],
    "Zwergfalke": ["Zwergfalken"],
    "Merlin": ["Merline"],
    "Habicht": ["Habichte"],
    "Sperber": ["Sperbern"],
    "Seeadler": ["Seeadlern"],
    "Fischadler": ["Fischadlern"],
    "Schreiadler": ["Schreiadlern"],
    "Kranich": ["Kraniche", "Kranichen"],
    "Kiebitz": ["Kiebitze", "Kibitz", "Kibitze"],
    "Austernfischer": ["Austernfischern"],
    "Waldschnepfe": ["Waldschnepfen"],
    "Bekassine": ["Bekassinen"],
    "Brachvogel": ["Brachvögel", "Großer Brachvogel"],
    "Regenbrachvogel": ["Regenbrachvögel"],
    "Lachmöwe": ["Lachmöwen"],
    "Silbermöwe": ["Silbermöwen"],
    "Sturmmöwe": ["Sturmmöwen"],
    "Mittelmeermöwe": ["Mittelmeermöwen"],
    "Steppenmöwe": ["Steppenmöwen"],
    "Mantelmöwe": ["Mantelmöwen"],
    "Heringsmöwe": ["Heringsmöwen"],
    "Schwarzkopfmöwe": ["Schwarzkopfmöwen"],
    "Möwe": ["Möwen", "Moewe", "Moewen"],
    "Ringeltaube": ["Ringeltauben", "Wildtaube", "Wildtauben"],
    "Türkentaube": ["Türkentauben"],
    "Straßentaube": ["Straßentauben", "Stadttaube", "Stadttauben", "Haustaube", "Haustauben", "Taube", "Tauben"],
    "Hohltaube": ["Hohltauben"],
    "Turteltaube": ["Turteltauben"],
    "Felsentaube": ["Felsentauben"],
    "Halsbandsittich": ["Halsbandsittiche", "grüner Sittich", "grüne Sittiche", "Sittich", "Sittiche"],
    "Mönchssittich": ["Mönchssittiche"],
    "Kuckuck": ["Kuckucke"],
    "Uhu": ["Uhus"],
    "Waldkauz": ["Waldkäuze"],
    "Steinkauz": ["Steinkäuze"],
    "Raufußkauz": ["Raufußkäuze"],
    "Habichtskauz": ["Habichtskäuze"],
    "Sperlingskauz": ["Sperlingskäuze"],
    "Waldohreule": ["Waldohreulen", "Eule", "Eulen"],
    "Sumpfohreule": ["Sumpfohreulen"],
    "Schleiereule": ["Schleiereulen"],
    "Zwergohreule": ["Zwergohreulen"],
    "Mauersegler": ["Mauerseglern"],
    "Alpensegler": ["Alpenseglern"],
    "Eisvogel": ["Eisvögel", "Eisvoegel"],
    "Bienenfresser": ["Bienenfressern"],
    "Wiedehopf": ["Wiedehopfe"],
    "Wendehals": ["Wendehälse"],
    "Buntspecht": ["Buntspechte", "Großer Buntspecht", "Specht", "Spechte"],
    "Mittelspecht": ["Mittelspechte"],
    "Kleinspecht": ["Kleinspechte"],
    "Schwarzspecht": ["Schwarzspechte", "schwarzer Specht"],
    "Grünspecht": ["Grünspechte", "grüner Specht"],
    "Grauspecht": ["Grauspechte"],
    "Blutspecht": ["Blutspechte"],
    "Weißrückenspecht": ["Weißrückenspechte"],
    "Pirol": ["Pirole"],
    "Neuntöter": ["Neuntötern"],
    "Raubwürger": ["Raubwürgern"],
    "Elster": ["Elstern"],
    "Eichelhäher": ["Eichelhähern", "Häher"],
    "Tannenhäher": ["Tannenhähern"],
    "Dohle": ["Dohlen", "Dole", "Dolen"],
    "Saatkrähe": ["Saatkrähen"],
    "Rabenkrähe": ["Rabenkrähen", "Krähe", "Krähen", "schwarze Krähe"],
    "Nebelkrähe": ["Nebelkrähen"],
    "Kolkrabe": ["Kolkraben", "Rabe", "Raben"],
    "Kohlmeise": ["Kohlmeisen"],
    "Blaumeise": ["Blaumeisen", "blaue Meise", "blaue Meisen"],
    "Tannenmeise": ["Tannenmeisen"],
    "Haubenmeise": ["Haubenmeisen"],
    "Sumpfmeise": ["Sumpfmeisen"],
    "Weidenmeise": ["Weidenmeisen"],
    "Schwanzmeise": ["Schwanzmeisen"],
    "Bartmeise": ["Bartmeisen"],
    "Beutelmeise": ["Beutelmeisen"],
    "Feldlerche": ["Feldlerchen", "Lerche", "Lerchen"],
    "Heidelerche": ["Heidelerchen"],
    "Haubenlerche": ["Haubenlerchen"],
    "Rauchschwalbe": ["Rauchschwalben", "Schwalbe", "Schwalben"],
    "Mehlschwalbe": ["Mehlschwalben"],
    "Uferschwalbe": ["Uferschwalben"],
    "Wintergoldhähnchen": ["Goldhähnchen"],
    "Sommergoldhähnchen": ["Sommer Goldhähnchen"],
    "Zaunkönig": ["Zaunkönige"],
    "Star": ["Stare", "Staren"],
    "Wasseramsel": ["Wasseramseln"],
    "Amsel": ["Amseln", "Schwarzdrossel"],
    "Singdrossel": ["Singdrosseln", "Drossel", "Drosseln"],
    "Wacholderdrossel": ["Wacholderdrosseln"],
    "Rotdrossel": ["Rotdrosseln"],
    "Misteldrossel": ["Misteldrosseln"],
    "Ringdrossel": ["Ringdrosseln"],
    "Rotkehlchen": ["Rotkelchen", "Rotkehlchens"],
    "Blaukehlchen": ["Blaukelchen"],
    "Schwarzkehlchen": ["Schwarzkelchen"],
    "Braunkehlchen": ["Braunkelchen"],
    "Nachtigall": ["Nachtigallen"],
    "Hausrotschwanz": ["Hausrotschwänze", "Rotschwanz", "Rotschwänzchen"],
    "Gartenrotschwanz": ["Gartenrotschwänze"],
    "Steinschmätzer": ["Steinschmätzern"],
    "Heckenbraunelle": ["Heckenbraunellen", "Braunelle", "Braunellen"],
    "Haussperling": ["Haussperlinge", "Spatz", "Spatzen", "Hausspatz", "Hausspatzen", "Sperling", "Sperlinge"],
    "Feldsperling": ["Feldsperlinge", "Feldspatz", "Feldspatzen"],
    "Bachstelze": ["Bachstelzen"],
    "Gebirgsstelze": ["Gebirgsstelzen"],
    "Schafstelze": ["Schafstelzen", "Wiesenschafstelze"],
    "Buchfink": ["Buchfinken", "Fink", "Finken"],
    "Bergfink": ["Bergfinken"],
    "Grünfink": ["Grünfinken", "Grünling", "Grünlinge"],
    "Stieglitz": ["Stieglitze", "Distelfink", "Distelfinken"],
    "Erlenzeisig": ["Erlenzeisige", "Zeisig", "Zeisige"],
    "Birkenzeisig": ["Birkenzeisige"],
    "Bluthänfling": ["Bluthänflinge", "Hänfling"],
    "Girlitz": ["Girlitze"],
    "Gimpel": ["Gimpeln", "Dompfaff", "Dompfaffe", "Dompfaffen"],
    "Kernbeißer": ["Kernbeisser", "Kernbeißern"],
    "Fichtenkreuzschnabel": ["Fichtenkreuzschnäbel", "Kreuzschnabel", "Kreuzschnäbel"],
    "Goldammer": ["Goldammern"],
    "Rohrammer": ["Rohrammern"],
    "Grauammer": ["Grauammern"],
    "Mönchsgrasmücke": ["Mönchsgrasmücken", "Grasmücke", "Grasmücken"],
    "Gartengrasmücke": ["Gartengrasmücken"],
    "Dorngrasmücke": ["Dorngrasmücken"],
    "Klappergrasmücke": ["Klappergrasmücken"],
    "Jagdfasan": ["Jagdfasane", "Jagdfasanen", "Fasan", "Fasane", "Fasanen"],
    "Rebhuhn": ["Rebhühner"],
    "Wachtel": ["Wachteln"],
    "Seidenschwanz": ["Seidenschwänze"],
    "Unbekannter Vogel": ["Unbekannt", "unbekannter Vogel", "unbekannte Vögel", "unbestimmter Vogel"],
}

# Häufige Arten in Mitteleuropa für Schnell-Vorschläge bei leerer Suche
COMMON_SPECIES_ORDER = [
    "Amsel", "Kohlmeise", "Blaumeise", "Rotkehlchen", "Buchfink",
    "Haussperling", "Ringeltaube", "Rabenkrähe", "Elster", "Star",
    "Stockente", "Graugans", "Kanadagans", "Nilgans", "Blässhuhn",
    "Graureiher", "Haubentaucher", "Kormoran", "Lachmöwe", "Höckerschwan",
    "Kleiber", "Buntspecht", "Grünspecht", "Zaunkönig", "Schwanzmeise",
    "Zilpzalp", "Mönchsgrasmücke", "Singdrossel", "Bachstelze", "Hausrotschwanz",
    "Grünfink", "Stieglitz", "Gimpel", "Eichelhäher", "Mäusebussard",
    "Turmfalke", "Rotmilan", "Eisvogel", "Mauersegler", "Rauchschwalbe",
]

# Offizielle englische eBird/Clements-Artnamen für die 42 zusätzlichen Arten aus bird_icons/
# sowie Aktualisierungen aktueller europäischer eBird-Taxonomie-Splits (2023–2025)
EBIRD_ENGLISH_NAMES = {
    # --- 42 zusätzliche Arten aus bird_icons/ ---
    "Abdimstorch": "Abdim's Stork",
    "Auerhuhn": "Western Capercaillie",
    "Bachpieper": "Water Pipit",
    "Bindenkreuzschnabel": "White-winged Crossbill",
    "Birkenzeisig": "Redpoll",
    "Blauelster": "Iberian Magpie",
    "Blaustirnamazone": "Turquoise-fronted Amazon",
    "Brautente": "Wood Duck",
    "Carolinakrickente": "Green-winged Teal (American)",
    "Doppelschnepfe": "Great Snipe",
    "Gans": "goose sp.",
    "Großtrappe": "Great Bustard",
    "Halsbandschnäpper": "Collared Flycatcher",
    "Moorente": "Ferruginous Duck",
    "Moschusente": "Muscovy Duck",
    "Mönchssittich": "Monk Parakeet",
    "Möwe": "gull sp.",
    "Odinshühnchen": "Red-necked Phalarope",
    "Papagei": "parrot sp.",
    "Pharaonenibis": "African Sacred Ibis",
    "Ringschnabelente": "Ring-necked Duck",
    "Rotfußfalke": "Red-footed Falcon",
    "Rothalsgans": "Red-breasted Goose",
    "Rotkopfwürger": "Woodchat Shrike",
    "Rotrückenwürger": "Red-backed Shrike",
    "Rotschulterente": "Ringed Teal",
    "Rötelschwalbe": "European Red-rumped Swallow",
    "Samtkopfgrasmücke": "Sardinian Warbler",
    "Schreiadler": "Lesser Spotted Eagle",
    "Sichelstrandläufer": "Curlew Sandpiper",
    "Sichler": "Glossy Ibis",
    "Steppenweihe": "Pallid Harrier",
    "Straßentaube": "Rock Pigeon (Feral Pigeon)",
    "Teichralle": "Eurasian Moorhen",
    "Trauermeise": "Sombre Tit",
    "Trompeterschwan": "Trumpeter Swan",
    "Unbekannter Vogel": "bird sp.",
    "Weißflügel-Seeschwalbe": "White-winged Tern",
    "Wüstensteinschmätzer": "Desert Wheatear",
    "Zitronenstelze": "Citrine Wagtail",
    "Zwergfalke": "Merlin",
    "Zwergscharbe": "Pygmy Cormorant",
    # --- Aktuelle eBird/Clements Taxonomie-Splits für Europa ---
    "Alpenbirkenzeisig": "Redpoll (Lesser)",
    "Habicht": "Eurasian Goshawk",
    "Kuhreiher": "Western Cattle-Egret",
    "Mehlschwalbe": "Western House-Martin",
    "Regenbrachvogel": "Eurasian Whimbrel",
    "Schleiereule": "Western Barn Owl",
    "Silbermöwe": "European Herring Gull",
    "Taigabirkenzeisig": "Redpoll (Common)",
}


def generate_german_plurals(name: str) -> list[str]:
    """Erzeugt reguläre deutsche Mehrzahlformen für zusammengesetzte Vogelnamen."""
    plurals = []
    if " " in name:
        return plurals
    lower = name.lower()

    suffix_rules = [
        ("gans", "gänse"),
        ("schwan", "schwäne"),
        ("huhn", "hühner"),
        ("kauz", "käuze"),
        ("storch", "störche"),
        ("vogel", "vögel"),
        ("schwanz", "schwänze"),
        ("schnabel", "schnäbel"),
        ("hals", "hälse"),
        ("ente", "enten"),
        ("meise", "meisen"),
        ("möwe", "möwen"),
        ("schwalbe", "schwalben"),
        ("taube", "tauben"),
        ("krähe", "krähen"),
        ("ralle", "rallen"),
        ("weihe", "weihen"),
        ("eule", "eulen"),
        ("stelze", "stelzen"),
        ("lerche", "lerchen"),
        ("grasmücke", "grasmücken"),
        ("schnepfe", "schnepfen"),
        ("falke", "falken"),
        ("dohle", "dohlen"),
        ("rabe", "raben"),
        ("lumme", "lummen"),
        ("bekassine", "bekassinen"),
        ("scharbe", "scharben"),
        ("trappe", "trappen"),
        ("amazone", "amazonen"),
        ("drossel", "drosseln"),
        ("amsel", "amseln"),
        ("ammer", "ammern"),
        ("wachtel", "wachteln"),
        ("braunelle", "braunellen"),
        ("elster", "elstern"),
        ("specht", "spechte"),
        ("bussard", "bussarde"),
        ("milan", "milane"),
        ("zeisig", "zeisige"),
        ("hänfling", "hänflinge"),
        ("sperling", "sperlinge"),
        ("könig", "könige"),
        ("stieglitz", "stieglitze"),
        ("girlitz", "girlitze"),
        ("kiebitz", "kiebitze"),
        ("kranich", "kraniche"),
        ("kormoran", "kormorane"),
        ("habicht", "habichte"),
        ("sittich", "sittiche"),
        ("ibis", "ibisse"),
        ("fasan", "fasane"),
        ("alk", "alke"),
        ("pirol", "pirole"),
        ("kuckuck", "kuckucke"),
        ("wiedehopf", "wiedehopfe"),
        ("fink", "finken"),
        ("finken", "finken"),
        ("star", "stare"),
        ("nachtigall", "nachtigallen"),
        ("uhu", "uhus"),
        ("papagei", "papageien"),
    ]

    for suf, repl in suffix_rules:
        if lower.endswith(suf):
            candidate = name[: len(name) - len(suf)] + (
                repl.capitalize() if len(name) == len(suf) else repl
            )
            if candidate != name:
                plurals.append(candidate)
            break

    # Bindestrich-Namen zusätzlich ohne Bindestrich als Alias bereitstellen
    if "-" in name:
        no_hyphen = name.replace("-", " ")
        plurals.append(no_hyphen)
        plurals.append(name.replace("-", "").lower().capitalize())

    return plurals


def cologne_phonetics(text: str) -> str:
    """
    Kölner Phonetik für deutsche Sprachähnlichkeit (z. B. Kleiber <-> Klaiber/Kleider).
    """
    s = text.lower()
    for src, dst in [
        ("ä", "a"), ("ö", "o"), ("ü", "u"), ("ß", "ss"),
        ("ph", "f"), ("-", ""), (" ", ""),
    ]:
        s = s.replace(src, dst)
    s = "".join(ch for ch in s if "a" <= ch <= "z")
    if not s:
        return ""

    codes = []
    n = len(s)
    for i, ch in enumerate(s):
        prev_ch = s[i - 1] if i > 0 else ""
        next_ch = s[i + 1] if i + 1 < n else ""

        if ch in "aeioujy":
            code = "0"
        elif ch == "h":
            code = ""
        elif ch == "b":
            code = "1"
        elif ch == "p":
            code = "3" if next_ch == "h" else "1"
        elif ch in "dt":
            code = "8" if next_ch in "csz" else "2"
        elif ch in "fvw":
            code = "3"
        elif ch in "gkq":
            code = "4"
        elif ch == "c":
            if i == 0:
                code = "4" if next_ch in "ahkloqrux" else "8"
            else:
                if prev_ch in "sz":
                    code = "8"
                elif next_ch in "ahkoqux":
                    code = "4"
                else:
                    code = "8"
        elif ch == "x":
            code = "8" if prev_ch in "ckq" else "48"
        elif ch == "l":
            code = "5"
        elif ch in "mn":
            code = "6"
        elif ch == "r":
            code = "7"
        elif ch in "sz":
            code = "8"
        else:
            code = ""

        for c in code:
            if not codes or codes[-1] != c:
                codes.append(c)

    if not codes:
        return ""
    first = codes[0]
    rest = [c for c in codes[1:] if c != "0"]
    # Nach Entfernen der Vokale evtl. entstandene Nachbarduplikate zusammenfassen
    compact = [first]
    for c in rest:
        if c != compact[-1]:
            compact.append(c)
    return "".join(compact)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    with open(DICT_PATH, "r", encoding="utf-8") as f:
        raw_dict = json.load(f)

    icon_files = sorted(
        unicodedata.normalize("NFC", fn)
        for fn in os.listdir(ICONS_DIR)
        if fn.lower().endswith(".png")
    )
    icon_set = set(icon_files)

    species_map = {}

    # 1. Alle 286 Arten aus dictionary.json übernehmen
    for en_name, meta in raw_dict.items():
        de_name = unicodedata.normalize("NFC", meta["translation"].strip())
        icon_file = f"{de_name}.png"
        if icon_file not in icon_set:
            icon_file = "Unbekannt.png"
        species_map[de_name] = {
            "species_de": de_name,
            "species_en": EBIRD_ENGLISH_NAMES.get(de_name, en_name),
            "icon": icon_file,
            "status": meta.get("status") or "",
            "season": meta.get("aufenthalt") or "",
        }

    # 2. Zusätzliche Vogel-Icons aus bird_icons/ ergänzen
    for icon_file in icon_files:
        stem = os.path.splitext(icon_file)[0]
        if stem in NON_BIRD_ICONS:
            continue
        if stem == "Unbekannt":
            de_name = "Unbekannter Vogel"
        else:
            de_name = stem
        if de_name not in species_map:
            species_map[de_name] = {
                "species_de": de_name,
                "species_en": EBIRD_ENGLISH_NAMES.get(de_name, ""),
                "icon": icon_file,
                "status": "",
                "season": "",
            }

    common_rank = {name: idx for idx, name in enumerate(COMMON_SPECIES_ORDER)}

    catalog = []
    for de_name in sorted(species_map.keys(), key=lambda s: s.lower()):
        entry = species_map[de_name]
        aliases = []
        seen = {de_name.lower()}

        for cand in generate_german_plurals(de_name) + MANUAL_ALIASES.get(de_name, []):
            c_norm = unicodedata.normalize("NFC", cand.strip())
            if c_norm and c_norm.lower() not in seen:
                seen.add(c_norm.lower())
                aliases.append(c_norm)

        all_terms = [de_name] + aliases
        phonetics = sorted({cologne_phonetics(t) for t in all_terms if cologne_phonetics(t)})

        catalog.append({
            "species_de": de_name,
            "species_en": entry["species_en"],
            "icon": entry["icon"],
            "status": entry["status"],
            "season": entry["season"],
            "aliases": aliases,
            "phonetics": phonetics,
            "common_rank": common_rank.get(de_name, 999),
        })

    json_out_path = os.path.join(OUT_DIR, "birds_catalog.json")
    with open(json_out_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "version": 1,
                "count": len(catalog),
                "species": catalog,
            },
            f,
            ensure_ascii=False,
            indent=2,
        )

    js_out_path = os.path.join(OUT_DIR, "birds_catalog.js")
    with open(js_out_path, "w", encoding="utf-8") as f:
        f.write("// Automatisch erzeugt durch tools/build_bird_catalog.py\n")
        f.write("window.BIRDY_CATALOG = ")
        json.dump(catalog, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
        f.write("window.BIRDY_ICON_FILES = ")
        json.dump(icon_files, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    print(f"Erfolgreich erzeugt: {len(catalog)} Vogelarten, {len(icon_files)} Icons.")


if __name__ == "__main__":
    main()
