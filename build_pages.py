"""Build a static version of the Flask New Year app for GitHub Pages."""

from __future__ import annotations

import hashlib
import os
import shutil
from pathlib import Path

from app import BASE_DIR, create_app


def _rewrite_static_paths(html: str) -> str:
    """Convert root-relative Flask URLs so the app works under a GitHub Pages subpath."""
    html = html.replace('href="/static/', 'href="static/')
    html = html.replace('src="/static/', 'src="static/')
    html = html.replace('"/static/images/', '"static/images/')
    html = html.replace('href="/api/keepsake.pdf"', 'href="keepsake.pdf" download')
    return html


def build_static_site(output_dir: Path | None = None, password: str | None = None) -> Path:
    """Render Flask templates and assets into a self-contained static directory."""
    target_dir = output_dir or (BASE_DIR / "_site")
    if target_dir.exists():
        shutil.rmtree(target_dir)
    target_dir.mkdir(parents=True, exist_ok=True)

    app_overrides: dict[str, object] = {"TESTING": True}
    if password is not None:
        app_overrides["SURPRISE_PASSWORD"] = password

    app = create_app(app_overrides)
    effective_password = str(app.config.get("SURPRISE_PASSWORD") or "")

    with app.test_client() as client:
        if effective_password:
            unlock_res = client.get("/unlock")
            if unlock_res.status_code != 200:
                raise RuntimeError(f"Expected 200 from '/unlock', got {unlock_res.status_code}")
            unlock_html = unlock_res.get_data(as_text=True)

            auth_res = client.post("/unlock", json={"password": effective_password})
            if auth_res.status_code != 200:
                raise RuntimeError(f"Expected 200 from POST '/unlock', got {auth_res.status_code}")
        else:
            unlock_html = None

        html_res = client.get("/")
        if html_res.status_code != 200:
            raise RuntimeError(f"Expected 200 from '/', got {html_res.status_code}")
        surprise_html = _rewrite_static_paths(html_res.get_data(as_text=True))

        pdf_res = client.get("/api/keepsake.pdf")
        if pdf_res.status_code != 200:
            raise RuntimeError(f"Expected 200 from '/api/keepsake.pdf', got {pdf_res.status_code}")
        pdf_bytes = pdf_res.data

    if effective_password and unlock_html is not None:
        pw_hash = hashlib.sha256(effective_password.encode("utf-8")).hexdigest()
        unlock_html = unlock_html.replace(
            "<script>",
            f'<script>window.STATIC_UNLOCK_HASH = "{pw_hash}";</script>\n  <script>',
            1,
        )
        surprise_guard = (
            'if (!sessionStorage.getItem("new_year_unlock_ticket")) {\n'
            '      window.location.replace("./");\n'
            "    } else {\n"
            '      sessionStorage.removeItem("new_year_unlock_ticket");\n'
            "    }\n    "
        )
        surprise_html = surprise_html.replace(
            "window.NEW_YEAR_CONFIG =",
            f"{surprise_guard}window.NEW_YEAR_STATIC = true;\n    window.NEW_YEAR_CONFIG =",
        )
        (target_dir / "index.html").write_text(unlock_html, encoding="utf-8")
        (target_dir / "surprise.html").write_text(surprise_html, encoding="utf-8")
    else:
        surprise_html = surprise_html.replace(
            "window.NEW_YEAR_CONFIG =",
            "window.NEW_YEAR_STATIC = true;\n    window.NEW_YEAR_CONFIG =",
        )
        (target_dir / "index.html").write_text(surprise_html, encoding="utf-8")

    (target_dir / "keepsake.pdf").write_bytes(pdf_bytes)
    (target_dir / ".nojekyll").write_text("", encoding="utf-8")
    shutil.copytree(BASE_DIR / "static", target_dir / "static")

    return target_dir


if __name__ == "__main__":
    out = build_static_site()
    print(f"Static site built at {out}")
