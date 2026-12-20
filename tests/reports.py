"""Offline browser regression for PDF.js and Tesseract workers. Fictional fixtures only."""
import base64
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


with sync_playwright() as runner:
    browser = runner.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    page = browser.new_page(viewport={"width": 1000, "height": 600}, offline=True)
    errors = []
    page.on("pageerror", lambda exc: errors.append(type(exc).__name__))
    page.on("console", lambda m: errors.append(m.type) if m.type == "error" else None)
    page.set_content(
        '<body style="font:32px/2 Arial;padding:28px">'
        'Hemoglobin 13.7 g/dL<br>Vitamin D (25-OH) 24.2 ng/mL<br>'
        'Vitamin B12 345 pg/mL<br>LDL Cholesterol 98 mg/dL<br>'
        'Fasting Blood Glucose 94 mg/dL<br>TSH 2.35 mIU/L</body>'
    )
    digital = page.pdf()
    png = page.screenshot()
    jpeg = page.screenshot(type="jpeg", quality=97)
    image = base64.b64encode(png).decode("ascii")
    page.set_content(f'<img style="width:100%" src="data:image/png;base64,{image}">')
    scanned = page.pdf()
    page.goto((Path(__file__).resolve().parents[1] / "Mausam-Thali-Offline.html").as_uri())

    def nav(name):
        page.locator("nav").get_by_text(name, exact=True).click()

    nav("Report")
    upload = page.locator("input[type=file]")
    fields = page.locator("main table input[type=number]")
    for name, mime, data, mode, width in [
        ("digital.pdf", "application/pdf", digital, "text", 375),
        ("photo.png", "image/png", png, "ocr", 375),
        ("photo.jpeg", "image/jpeg", jpeg, "ocr", 1280),
        ("scan.pdf", "application/pdf", scanned, "ocr", 1280),
    ]:
        page.set_viewport_size({"width": width, "height": 820})
        page.locator(".reportInput select").select_option(mode)
        upload.set_input_files({"name": name, "mimeType": mime, "buffer": data})
        page.locator("#evidence-0").wait_for(timeout=60000)
        assert fields.evaluate_all("xs => xs.map(x => x.value)") == [
            "13.7", "24.2", "345", "98", "94", "2.35"
        ], name
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_text("Awaiting confirmation", exact=False).first.wait_for()
        nav("Today")
        assert not page.locator(".meal,.move,.shop").count()
        nav("Report")
        page.get_by_text("Clear report & enter manually", exact=True).click()
        assert fields.count() == 0
        page.get_by_label("Add measurement").select_option("0")
        assert fields.count() == 1 and not fields.evaluate_all("xs => xs.some(x => x.value)")
        print("PASS offline extraction and review", name, flush=True)

    upload.set_input_files({"name": "bad.pdf", "mimeType": "application/pdf",
                            "buffer": b"fictional invalid file"})
    page.locator(".reportInput [role=alert]").wait_for()
    assert not fields.evaluate_all("xs => xs.some(x => x.value)")
    assert not errors, errors
    print("PASS invalid document, no sample fallback or console errors")
    browser.close()
