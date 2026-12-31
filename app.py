"""Flask web application for Anku's personalized New Year 2027 surprise."""

from __future__ import annotations

import copy
import hmac
import io
import json
import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from flask import Flask, jsonify, redirect, render_template, request, send_file, session, url_for
from fpdf import FPDF
from PIL import Image, ImageOps

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
CONFIG_PATH = DATA_DIR / "config.json"
REPLIES_PATH = DATA_DIR / "replies.json"

DEFAULT_CONFIG: dict[str, Any] = {
    "recipient_name": "Anku",
    "sender_name": "Yours",
    "year_from": 2026,
    "year_to": 2027,
    "invite_subtitle": "A little party for 2027, and you are the only guest.",
    "midnight_quote": "Every year is my favourite year, as long as it is with you.",
    "moments": [
        {
            "image": "/static/images/moment_1.png",
            "caption": "the trip we almost cancelled",
        },
        {
            "image": "/static/images/moment_2.png",
            "caption": "sunset walks, finally",
        },
        {
            "image": "/static/images/moment_3.png",
            "caption": "sparklers and midnight wishes",
        },
        {
            "image": "/static/images/moment_4.png",
            "caption": "our favourite chai place by accident",
        },
        {
            "image": "/static/images/moment_5.png",
            "caption": "late-night drives with no destination",
        },
        {
            "image": "/static/images/moment_6.png",
            "caption": "you laughing at your own joke",
        },
    ],
    "wishes": [
        "The trip we keep talking about, finally",
        "More late-night drives, just us",
        "Your every dream, a little closer",
        "Me, annoying you for 365 more days",
    ],
    "letter_paragraphs": [
        "This year we lived a hundred little moments together and somehow every messy day felt fine because you were in it.",
        "I do not have big resolutions. I just want more of us: more drives, more bad movies, more of your laugh at 2 am.",
        "Whatever this year brings, we will figure it out together. Here is to us.",
    ],
    "finale_message": "May this year bring you good health, big laughs and everything you are hoping for.",
}


def create_app(test_config: dict[str, Any] | None = None) -> Flask:
    """Create and configure the Flask application instance."""
    load_dotenv(BASE_DIR / ".env", override=False)

    app = Flask(__name__)
    app.config["DATA_DIR"] = DATA_DIR
    app.config["CONFIG_PATH"] = CONFIG_PATH
    app.config["REPLIES_PATH"] = REPLIES_PATH
    app.config["SURPRISE_PASSWORD"] = os.environ.get("SURPRISE_PASSWORD", "")

    if test_config:
        app.config.update(test_config)

    app.secret_key = (
        app.config.get("SECRET_KEY")
        or os.environ.get("FLASK_SECRET_KEY")
        or os.urandom(32)
    )

    Path(app.config["DATA_DIR"]).mkdir(parents=True, exist_ok=True)

    def resolve_moment_image(image_url: str) -> str:
        """Resolve an image URL to a matching file with exact on-disk casing."""
        clean_rel = image_url.lstrip("/")
        candidate = BASE_DIR / clean_rel
        if candidate.parent.is_dir():
            entries = [e for e in candidate.parent.iterdir() if e.is_file()]
            for entry in entries:
                if entry.name == candidate.name:
                    return "/" + entry.relative_to(BASE_DIR).as_posix()
            stem = candidate.stem.lower()
            for entry in entries:
                if entry.stem.lower() == stem and entry.suffix.lower() in {
                    ".jpg",
                    ".jpeg",
                    ".png",
                    ".webp",
                    ".gif",
                }:
                    return "/" + entry.relative_to(BASE_DIR).as_posix()
        return image_url

    def load_config() -> dict[str, Any]:
        cfg_path = Path(app.config["CONFIG_PATH"])
        if not cfg_path.exists():
            save_config(copy.deepcopy(DEFAULT_CONFIG))
            return copy.deepcopy(DEFAULT_CONFIG)
        with cfg_path.open("r", encoding="utf-8") as fh:
            stored = json.load(fh)
        merged = copy.deepcopy(DEFAULT_CONFIG)
        merged.update(stored)
        for m in merged.get("moments", []):
            if "image" in m:
                m["image"] = resolve_moment_image(m["image"])
        return merged

    def save_config(data: dict[str, Any]) -> None:
        cfg_path = Path(app.config["CONFIG_PATH"])
        cfg_path.parent.mkdir(parents=True, exist_ok=True)
        with cfg_path.open("w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2, ensure_ascii=False)

    def load_replies() -> list[dict[str, str]]:
        rep_path = Path(app.config["REPLIES_PATH"])
        if not rep_path.exists():
            return []
        with rep_path.open("r", encoding="utf-8") as fh:
            return json.load(fh)

    def save_replies(replies: list[dict[str, str]]) -> None:
        rep_path = Path(app.config["REPLIES_PATH"])
        rep_path.parent.mkdir(parents=True, exist_ok=True)
        with rep_path.open("w", encoding="utf-8") as fh:
            json.dump(replies, fh, indent=2, ensure_ascii=False)

    def get_expected_password() -> str:
        return str(app.config.get("SURPRISE_PASSWORD") or "")

    @app.before_request
    def require_password_unlock():
        expected = get_expected_password()
        if not expected:
            return None
        if request.endpoint in {"unlock", "lock"}:
            return None
        if request.endpoint == "static" and not request.path.startswith("/static/images/"):
            return None
        if request.endpoint == "index":
            if session.pop("unlock_ticket", False):
                return None
            session.pop("asset_access", None)
            return redirect(url_for("unlock"))
        if session.get("asset_access"):
            return None
        if request.path.startswith("/api/"):
            return jsonify({"error": "Unlock required."}), 401
        if request.path.startswith("/static/images/"):
            return ("Unauthorized", 401)
        return redirect(url_for("unlock"))

    @app.after_request
    def add_no_cache_headers(response):
        if response.mimetype == "text/html":
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
            response.headers["Pragma"] = "no-cache"
        return response

    @app.route("/unlock", methods=["GET", "POST"])
    def unlock():
        expected = get_expected_password()
        config = load_config()

        if request.method == "GET":
            if not expected:
                return redirect(url_for("index"))
            session.pop("unlock_ticket", None)
            session.pop("asset_access", None)
            return render_template(
                "unlock.html",
                recipient_name=config["recipient_name"],
                sender_name=config["sender_name"],
                year_to=config["year_to"],
            )

        payload = request.get_json(silent=True) or {}
        submitted = str(payload.get("password") or request.form.get("password") or "")
        if not expected or hmac.compare_digest(submitted.encode("utf-8"), expected.encode("utf-8")):
            session["unlock_ticket"] = True
            session["asset_access"] = True
            return jsonify({"ok": True, "redirect": url_for("index")})
        return jsonify({"error": "That isn't the secret word, try again ♥"}), 401

    @app.route("/lock", methods=["GET"])
    def lock():
        session.pop("unlock_ticket", None)
        session.pop("asset_access", None)
        return redirect(url_for("unlock"))

    @app.route("/")
    def index():
        config = load_config()
        return render_template("index.html", config=config)

    @app.route("/replies")
    def view_replies():
        config = load_config()
        replies = load_replies()
        return render_template("replies.html", config=config, replies=replies)

    @app.route("/api/reply", methods=["POST"])
    def submit_reply():
        payload = request.get_json(silent=True) or {}
        message = str(payload.get("message", "")).strip()
        if not message:
            return jsonify({"error": "Please write a little wish first."}), 400
        if len(message) > 1000:
            return jsonify({"error": "Message is a little too long (max 1000 chars)."}), 400

        config = load_config()
        replies = load_replies()
        entry = {
            "id": uuid.uuid4().hex[:8],
            "from": config["recipient_name"],
            "message": message,
            "created_at": datetime.now().strftime("%b %d, %Y at %I:%M %p"),
        }
        replies.insert(0, entry)
        save_replies(replies)
        return jsonify({"status": "ok", "reply": entry})

    @app.route("/api/keepsake.pdf", methods=["GET"])
    def download_keepsake_pdf():
        config = load_config()
        pdf_bytes = build_keepsake_pdf(config, BASE_DIR)
        safe_name = "".join(c for c in config["recipient_name"] if c.isalnum() or c in "-_") or "Keepsake"
        filename = f"New-Year-{config['year_to']}-{safe_name}.pdf"
        return send_file(
            io.BytesIO(pdf_bytes),
            mimetype="application/pdf",
            as_attachment=True,
            download_name=filename,
        )

    return app


def _pdf_safe(text: str) -> str:
    """Normalize punctuation so core PDF fonts render cleanly without encoding errors."""
    replacements = {
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2013": "-",
        "\u2014": "--",
        "\u2026": "...",
        "\u2728": "*",
        "\u2726": "*",
        "\u2764": "<3",
    }
    for src, dst in replacements.items():
        text = text.replace(src, dst)
    return text.encode("latin-1", errors="replace").decode("latin-1")


def build_keepsake_pdf(config: dict[str, Any], base_dir: Path) -> bytes:
    """Render a multi-section romantic New Year keepsake PDF using fpdf2."""
    pdf = FPDF(orientation="P", unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=18)

    # Page 1: Midnight cover, wishes, and letter
    pdf.add_page()
    pdf.set_fill_color(28, 28, 76)
    pdf.rect(0, 0, 210, 297, style="F")

    pdf.set_draw_color(242, 206, 92)
    pdf.set_line_width(0.6)
    pdf.rect(12, 12, 186, 273)

    pdf.set_y(24)
    pdf.set_font("Times", "I", 13)
    pdf.set_text_color(230, 224, 255)
    pdf.cell(0, 8, _pdf_safe(f"for {config['recipient_name']}"), align="C", new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("Times", "B", 26)
    pdf.set_text_color(248, 216, 102)
    pdf.cell(
        0,
        14,
        _pdf_safe(f"Happy New Year {config['year_to']}, {config['recipient_name']}!"),
        align="C",
        new_x="LMARGIN",
        new_y="NEXT",
    )

    pdf.set_font("Times", "I", 12)
    pdf.set_text_color(220, 220, 248)
    pdf.multi_cell(0, 7, _pdf_safe(config["midnight_quote"]), align="C")

    pdf.ln(6)
    pdf.set_fill_color(42, 42, 104)
    pdf.set_draw_color(120, 124, 205)
    box_y = pdf.get_y()
    pdf.rect(22, box_y, 166, 52, style="DF")
    pdf.set_xy(26, box_y + 5)
    pdf.set_font("Times", "B", 14)
    pdf.set_text_color(248, 216, 102)
    pdf.cell(0, 8, _pdf_safe(f"Four Wishes for Your {config['year_to']}"), align="C", new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("Helvetica", "", 10.5)
    pdf.set_text_color(238, 240, 255)
    for idx, wish in enumerate(config.get("wishes", [])[:4], start=1):
        pdf.set_x(30)
        pdf.cell(0, 8.5, _pdf_safe(f"  {idx}.  {wish}"), new_x="LMARGIN", new_y="NEXT")

    pdf.set_y(box_y + 60)

    letter_y = pdf.get_y()
    pdf.set_fill_color(252, 249, 243)
    pdf.set_draw_color(242, 206, 92)
    pdf.rect(22, letter_y, 166, 118, style="DF")

    pdf.set_xy(32, letter_y + 10)
    pdf.set_font("Times", "B", 15)
    pdf.set_text_color(38, 38, 86)
    pdf.cell(0, 9, _pdf_safe(f"The First Letter of {config['year_to']}"), new_x="LMARGIN", new_y="NEXT")

    pdf.set_x(32)
    pdf.set_font("Times", "", 11.5)
    pdf.set_text_color(60, 62, 78)
    pdf.cell(0, 8, _pdf_safe(f"Dear {config['recipient_name']},"), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)

    for para in config.get("letter_paragraphs", []):
        pdf.set_x(32)
        pdf.multi_cell(146, 6.2, _pdf_safe(para))
        pdf.ln(3)

    pdf.set_xy(32, letter_y + 98)
    pdf.set_font("Times", "I", 12)
    pdf.set_text_color(44, 44, 92)
    pdf.cell(146, 7, _pdf_safe(f"Happy New Year, with love, {config['sender_name']}"), align="R")

    # Page 2+: Moments in 2026 (6 per page)
    moments = config.get("moments", [])
    positions = [
        (22, 42),
        (110, 42),
        (22, 120),
        (110, 120),
        (22, 198),
        (110, 198),
    ]
    col_w = 78
    card_h = 72
    for page_start in range(0, len(moments), 6):
        chunk = moments[page_start : page_start + 6]
        pdf.add_page()
        pdf.set_fill_color(28, 28, 76)
        pdf.rect(0, 0, 210, 297, style="F")
        pdf.set_draw_color(242, 206, 92)
        pdf.rect(12, 12, 186, 273)

        pdf.set_y(20)
        pdf.set_font("Times", "B", 20)
        pdf.set_text_color(248, 216, 102)
        pdf.cell(
            0,
            12,
            _pdf_safe(f"Our {config['year_from']}, in Moments"),
            align="C",
            new_x="LMARGIN",
            new_y="NEXT",
        )

        for idx, moment in enumerate(chunk):
            x, y = positions[idx]
            pdf.set_fill_color(255, 255, 255)
            pdf.rect(x, y, col_w, card_h, style="F")

            rel_img = moment.get("image", "").lstrip("/")
            img_path = base_dir / rel_img
            if img_path.exists():
                try:
                    with Image.open(img_path) as im:
                        im = ImageOps.exif_transpose(im)
                        im.thumbnail((900, 900))
                        rgb = im.convert("RGB")
                        tmp_buf = io.BytesIO()
                        rgb.save(tmp_buf, format="JPEG", quality=85)
                        tmp_buf.seek(0)
                        pdf.image(tmp_buf, x=x + 4, y=y + 4, w=col_w - 8, h=50)
                except Exception:
                    pass

            pdf.set_xy(x + 4, y + 57)
            pdf.set_font("Times", "I", 9.5)
            pdf.set_text_color(55, 55, 75)
            pdf.multi_cell(col_w - 8, 5, _pdf_safe(moment.get("caption", "")), align="C")

    return bytes(pdf.output())


app = create_app()

if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5000)
