"""Build a static version of the Flask New Year app for GitHub Pages."""

from __future__ import annotations

import shutil
from pathlib import Path

from app import BASE_DIR, create_app


def build_static_site(output_dir: Path | None = None) -> Path:
    """Render Flask templates and assets into a self-contained static directory."""
    target_dir = output_dir or (BASE_DIR / "_site")
    if target_dir.exists():
        shutil.rmtree(target_dir)
    target_dir.mkdir(parents=True, exist_ok=True)

    app = create_app({"TESTING": True, "SURPRISE_PASSWORD": ""})
    with app.test_client() as client:
        html_res = client.get("/")
        if html_res.status_code != 200:
            raise RuntimeError(f"Expected 200 from '/', got {html_res.status_code}")
        html = html_res.get_data(as_text=True)

        pdf_res = client.get("/api/keepsake.pdf")
        if pdf_res.status_code != 200:
            raise RuntimeError(f"Expected 200 from '/api/keepsake.pdf', got {pdf_res.status_code}")
        pdf_bytes = pdf_res.data

    # Rewrite root-relative URLs so the app works under a GitHub Pages subpath (e.g. /New-Year/)
    html = html.replace('href="/static/', 'href="static/')
    html = html.replace('src="/static/', 'src="static/')
    html = html.replace('"/static/images/', '"static/images/')
    html = html.replace('href="/api/keepsake.pdf"', 'href="keepsake.pdf" download')
    html = html.replace(
        "window.NEW_YEAR_CONFIG =",
        "window.NEW_YEAR_STATIC = true;\n    window.NEW_YEAR_CONFIG =",
    )

    (target_dir / "index.html").write_text(html, encoding="utf-8")
    (target_dir / "keepsake.pdf").write_bytes(pdf_bytes)
    (target_dir / ".nojekyll").write_text("", encoding="utf-8")
    shutil.copytree(BASE_DIR / "static", target_dir / "static")

    return target_dir


if __name__ == "__main__":
    out = build_static_site()
    print(f"Static site built at {out}")
