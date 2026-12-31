"""Automated tests for Anku's New Year 2027 surprise Flask application."""

import json
from pathlib import Path

import pytest

from app import create_app


@pytest.fixture()
def client(tmp_path: Path):
    app = create_app(
        {
            "TESTING": True,
            "SECRET_KEY": "test-secret-key",
            "SURPRISE_PASSWORD": "secret-anku",
            "DATA_DIR": tmp_path / "data",
            "CONFIG_PATH": tmp_path / "data" / "config.json",
            "REPLIES_PATH": tmp_path / "data" / "replies.json",
        }
    )
    with app.test_client() as test_client:
        yield test_client, tmp_path


def unlock_client(test_client, password: str = "secret-anku"):
    return test_client.post("/unlock", json={"password": password})


def test_locked_redirects_to_unlock_and_blocks_apis(client):
    test_client, _ = client
    res = test_client.get("/")
    assert res.status_code == 302
    assert "/unlock" in res.headers["Location"]

    unlock_page = test_client.get("/unlock")
    assert unlock_page.status_code == 200
    assert "Before midnight begins" in unlock_page.get_data(as_text=True)

    api_res = test_client.post("/api/reply", json={"message": "hi"})
    assert api_res.status_code == 401

    img_res = test_client.get("/static/images/moment_1.jpg")
    assert img_res.status_code == 401


def test_wrong_and_correct_password_unlock(client):
    test_client, _ = client
    bad = unlock_client(test_client, "wrong-password")
    assert bad.status_code == 401

    good = unlock_client(test_client, "secret-anku")
    assert good.status_code == 200
    assert good.get_json()["ok"] is True

    res = test_client.get("/")
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert "for Anku" in html
    assert "/customize" not in html

    # Reloading "/" immediately requires the password screen again
    reload_res = test_client.get("/")
    assert reload_res.status_code == 302
    assert "/unlock" in reload_res.headers["Location"]


def test_customize_route_is_removed(client):
    test_client, _ = client
    unlock_client(test_client)
    res = test_client.get("/customize")
    assert res.status_code == 404


def test_submit_reply_and_view_replies(client):
    test_client, tmp_path = client
    unlock_client(test_client)

    empty_res = test_client.post("/api/reply", json={"message": "   "})
    assert empty_res.status_code == 400

    res = test_client.post("/api/reply", json={"message": "Happy 2027 to us!"})
    assert res.status_code == 200
    assert res.get_json()["reply"]["from"] == "Anku"
    assert res.get_json()["reply"]["message"] == "Happy 2027 to us!"

    saved = json.loads((tmp_path / "data" / "replies.json").read_text(encoding="utf-8"))
    assert len(saved) == 1

    replies_page = test_client.get("/replies")
    assert replies_page.status_code == 200
    assert "Happy 2027 to us!" in replies_page.get_data(as_text=True)


def test_keepsake_pdf_download(client):
    test_client, _ = client
    unlock_client(test_client)
    res = test_client.get("/api/keepsake.pdf")
    assert res.status_code == 200
    assert res.mimetype == "application/pdf"
    assert res.data.startswith(b"%PDF")
    assert len(res.data) > 2000


def test_build_static_site_for_github_pages(tmp_path: Path):
    import hashlib
    from build_pages import build_static_site

    out_dir = build_static_site(tmp_path / "_site_open", password="")
    index_html = (out_dir / "index.html").read_text(encoding="utf-8")

    assert 'href="static/css/style.css"' in index_html
    assert 'src="static/js/experience.js"' in index_html
    assert 'href="keepsake.pdf" download' in index_html
    assert "window.NEW_YEAR_STATIC = true;" in index_html
    assert 'href="/static/' not in index_html
    assert 'src="/static/' not in index_html
    assert (out_dir / ".nojekyll").is_file()
    assert (out_dir / "keepsake.pdf").read_bytes().startswith(b"%PDF")
    assert (out_dir / "static" / "js" / "experience.js").is_file()

    locked_dir = build_static_site(tmp_path / "_site_locked", password="secret-anku")
    locked_index = (locked_dir / "index.html").read_text(encoding="utf-8")
    surprise_html = (locked_dir / "surprise.html").read_text(encoding="utf-8")
    expected_hash = hashlib.sha256(b"secret-anku").hexdigest()

    assert "Before midnight begins" in locked_index
    assert expected_hash in locked_index
    assert "secret-anku" not in locked_index
    assert "new_year_unlock_ticket" in surprise_html
    assert 'href="static/css/style.css"' in surprise_html
