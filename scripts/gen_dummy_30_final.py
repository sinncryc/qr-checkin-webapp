"""Generate 30 dummy participants (10/Track) + QR PNGs, each code verified against
TWO independent decoders (OpenCV and zbar) before being accepted -- regenerating the
UniqueCode on failure so the shipped CSV and QR images are known-good.
"""
import csv
import ctypes
import os
import random
import re
import secrets
from datetime import datetime, timedelta

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from reportlab.graphics.barcode.qr import QrCodeWidget

random.seed(42)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV_OUT = f"{ROOT}/data/dummy_participants_30.csv"
QR_DIR = f"{ROOT}/data/qr_codes_30"
MODULE_PX = 16
QUIET_ZONE = 4

os.makedirs(QR_DIR, exist_ok=True)

# ---- zbar via ctypes (no pip package available; libzbar0 is present on the system) ----
_zbar = ctypes.CDLL("/usr/lib/x86_64-linux-gnu/libzbar.so.0")
_zbar.zbar_image_scanner_create.restype = ctypes.c_void_p
_zbar.zbar_image_scanner_set_config.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int]
_zbar.zbar_image_create.restype = ctypes.c_void_p
_zbar.zbar_image_set_format.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
_zbar.zbar_image_set_size.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_uint]
_zbar.zbar_image_set_data.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_ulong, ctypes.c_void_p]
_zbar.zbar_scan_image.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
_zbar.zbar_image_first_symbol.restype = ctypes.c_void_p
_zbar.zbar_image_first_symbol.argtypes = [ctypes.c_void_p]
_zbar.zbar_symbol_get_data.restype = ctypes.c_char_p
_zbar.zbar_symbol_get_data.argtypes = [ctypes.c_void_p]
_scanner = _zbar.zbar_image_scanner_create()
_zbar.zbar_image_scanner_set_config(_scanner, 0, 0, 1)
_FOURCC_Y800 = ord("Y") | (ord("8") << 8) | (ord("0") << 16) | (ord("0") << 24)


def zbar_decode(im: Image.Image):
    raw = im.convert("L").tobytes()
    buf = ctypes.create_string_buffer(raw, len(raw))
    zimg = _zbar.zbar_image_create()
    _zbar.zbar_image_set_format(zimg, _FOURCC_Y800)
    _zbar.zbar_image_set_size(zimg, im.width, im.height)
    _zbar.zbar_image_set_data(zimg, buf, len(raw), None)
    _zbar.zbar_scan_image(_scanner, zimg)
    sym = _zbar.zbar_image_first_symbol(zimg)
    return _zbar.zbar_symbol_get_data(sym).decode() if sym else None


def opencv_decode(im: Image.Image) -> str:
    data, _, _ = cv2.QRCodeDetector().detectAndDecode(np.array(im.convert("L")))
    return data


# ---- QR rendering (reportlab's pure-Python encoder; no network needed) ----
try:
    font_code = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 26)
    font_name = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 18)
except OSError:
    font_code = font_name = ImageFont.load_default()


def render_qr(value: str) -> Image.Image:
    w = QrCodeWidget(value)
    w.qr.make()
    n = w.qr.getModuleCount()
    size_px = (n + 2 * QUIET_ZONE) * MODULE_PX
    img = Image.new("L", (size_px, size_px), 255)
    px = img.load()
    for r in range(n):
        for c in range(n):
            if w.qr.isDark(r, c):
                x0, y0 = (c + QUIET_ZONE) * MODULE_PX, (r + QUIET_ZONE) * MODULE_PX
                for dy in range(MODULE_PX):
                    for dx in range(MODULE_PX):
                        px[x0 + dx, y0 + dy] = 0
    return img


def compose(qr_img: Image.Image, code: str, name: str) -> Image.Image:
    pad, label_h = 20, 70
    w, h = qr_img.width + pad * 2, qr_img.height + pad * 2 + label_h
    canvas = Image.new("RGB", (w, h), "white")
    canvas.paste(qr_img.convert("RGB"), (pad, pad))
    draw = ImageDraw.Draw(canvas)
    for text, font, dy in ((code, font_code, 8), (name, font_name, 40)):
        bbox = draw.textbbox((0, 0), text, font=font)
        draw.text(((w - (bbox[2] - bbox[0])) / 2, qr_img.height + pad + dy), text, fill="black", font=font)
    return canvas


def make_verified_code():
    """Keep drawing a fresh random code until BOTH decoders agree on it."""
    code = None
    for _ in range(20):
        code = f"KMF-{secrets.token_hex(4).upper()}"
        final = compose(render_qr(code), code, "TEST")  # verify pre-label render is decodable
        if opencv_decode(final) == code and zbar_decode(final) == code:
            return code
    raise RuntimeError(f"could not find a doubly-decodable code near {code}")


# ---- dummy participant data ----
COMPANIES = [
    "PT Astra Honda Motor", "PT Astra Otoparts", "PT United Tractors",
    "PT Astra Agro Lestari", "PT Astra Daihatsu Motor", "PT Federal International Finance",
    "PT Astra International Tbk", "PT Astra Graphia", "PT Toyota Astra Motor",
    "PT Asuransi Astra Buana", "PT Bank Permata", "PT Astra Multi Finance",
    "PT Isuzu Astra Motor", "PT Serasi Autoraya", "PT Astra Property",
]
FIRST_NAMES = [
    "Andi", "Siti", "Budi", "Dewi", "Rizky", "Maya", "Fajar", "Intan", "Hendra", "Nadia",
    "Bagus", "Ratna", "Yoga", "Putri", "Agus", "Wulan", "Dimas", "Ayu", "Bayu", "Sinta",
    "Eko", "Tania", "Reza", "Kirana", "Wahyu", "Larasati", "Adi", "Salsabila", "Rian", "Melati",
]
LAST_NAMES = [
    "Pratama", "Rahmawati", "Santoso", "Lestari", "Hidayat", "Putri", "Nugroho", "Permata",
    "Wijaya", "Kusuma", "Saputra", "Anggraini", "Firmansyah", "Wardani", "Setiawan",
    "Handayani", "Kurniawan", "Safitri", "Gunawan", "Puspita", "Iskandar", "Maharani",
    "Susanto", "Amelia", "Prasetyo", "Cahyani", "Wibowo", "Fitriani", "Hakim", "Oktaviani",
]
JOB_LEVELS = ["Staff", "Supervisor", "Section Head", "Department Head", "Division Head"]
DEPARTMENTS = [
    "Human Capital", "Finance", "Operations", "Corporate Communication", "IT & Digital",
    "Marketing", "Knowledge Management", "Legal", "Supply Chain", "Strategy",
]
DIETARY = ["", "", "", "Vegetarian", "Vegan", "Halal", "No Seafood"]
TRACKS = ["Track 1", "Track 2", "Track 3"]
PER_TRACK = 10

rows, used_names = [], set()
base_time = datetime(2026, 9, 20, 9, 0, 0)

for track_idx, track in enumerate(TRACKS):
    for i in range(PER_TRACK):
        while True:
            name = f"{random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}"
            if name not in used_names:
                used_names.add(name)
                break
        n = track_idx * PER_TRACK + i
        choices = [track] + [t for t in TRACKS if t != track]
        random.shuffle(choices[1:])
        sent = base_time + timedelta(hours=5 * n)
        code = make_verified_code()
        slug = re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_")
        compose(render_qr(code), code, name).save(os.path.join(QR_DIR, f"{code}_{slug}.png"))
        rows.append({
            "UniqueCode": code,
            "FullName": name,
            "Company/BusinessUnit": random.choice(COMPANIES),
            "JobLevel": random.choice(JOB_LEVELS),
            "Function/Department": random.choice(DEPARTMENTS),
            "Email": f"{name.replace(' ', '.').lower()}@example.com",
            "WhatsApp": f"+62812{n:08d}",
            "Dietary": random.choice(DIETARY),
            "FirstChoice": choices[0],
            "SecondChoice": choices[1],
            "ThirdChoice": choices[2],
            "AssignedTrack": track,
            "Status": "Confirmed",
            "ParticipantDecision": "Accepted",
            "WaitingListSince": "",
            "DecisionDeadline": "",
            "LastEmailSent": sent.strftime("%Y-%m-%dT%H:%M:%S"),
            "LastUpdated": (sent + timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M:%S"),
            "CheckInStatus": "Not Checked In",
            "CheckInTime": "",
            "CheckInDevice": "",
        })

random.shuffle(rows)

with open(CSV_OUT, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)

# Final full-batch re-verify (belt and suspenders, checks the actual shipped PNGs).
final_fail_cv, final_fail_zbar = [], []
for r in rows:
    slug = re.sub(r"[^A-Za-z0-9]+", "_", r["FullName"]).strip("_")
    path = os.path.join(QR_DIR, f"{r['UniqueCode']}_{slug}.png")
    im = Image.open(path)
    if opencv_decode(im) != r["UniqueCode"]:
        final_fail_cv.append(r["UniqueCode"])
    if zbar_decode(im) != r["UniqueCode"]:
        final_fail_zbar.append(r["UniqueCode"])

codes = [r["UniqueCode"] for r in rows]
assert len(set(codes)) == len(codes), "duplicate codes!"

print(f"wrote {len(rows)} rows -> {CSV_OUT}")
for t in TRACKS:
    print(t, sum(1 for r in rows if r["AssignedTrack"] == t))
print("all codes unique: OK")
print(f"opencv failures: {final_fail_cv or 'none'}")
print(f"zbar failures: {final_fail_zbar or 'none'}")
