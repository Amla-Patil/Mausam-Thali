"""Run after starting node tests/consumer-server.mjs."""
import os
import uuid
from datetime import date
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH","/usr/bin/chromium"),args=["--no-sandbox"])
    pages=[]
    for width,city,budget,level in [(390,"Delhi",500,14),(1366,"Mumbai",900,15)]:
        p=browser.new_page(viewport={"width":width,"height":850})
        pages.append(p)
        p.set_default_timeout(15000)
        p.on("pageerror",lambda e:print(str(e)[:150]))
        p.set_content(f"<p>Report date {date.today()}</p><p>Hemoglobin {level} g/dL</p>")
        pdf=p.pdf()
        p.goto("http://127.0.0.1:5196/?"+uuid.uuid4().hex)
        label=p.get_by_label
        click=lambda s:p.get_by_role("button",name=s).click()
        p.get_by_role("combobox",name="City").select_option(label=city)
        p.get_by_text("Seven-day forecast").wait_for()
        assert p.locator("html").get_attribute("data-scene")=="rain"
        p.get_by_role("combobox",name="Diet").select_option(label="Veg")
        label("Priority").select_option(label="Variety")
        label("Servings").fill("2")
        label("Weekly budget").fill(str(budget))
        label("Cooking time").fill("40")
        if city=="Mumbai":label("Disliked").fill("Oats")
        label("I consent to processing").check()
        label("Choose a report").set_input_files({"name":"test.pdf","mimeType":"application/pdf","buffer":pdf})
        p.get_by_text("Check every value",exact=False).wait_for()
        assert label("Hemoglobin ·").first.input_value()==str(level)
        label("Report date").fill(str(date.today()))
        click("I checked")
        label("Allow Nova").check()
        label("Save my preferences").check()
        label("I confirm these").check()
        click("Create my week")
        p.get_by_text("Your week is saved.",exact=True).wait_for()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        click("Reload saved week")
        p.get_by_text(city+" · Your week",exact=True).wait_for()
        assert label("Weekly budget").input_value()==str(budget)
        assert ("Oats" in p.locator("article h3").first.inner_text())==(city=="Delhi")
        print("PASS",width,city,"digital PDF, confirmation, generation, saved week")
    pages[0].on("dialog",lambda d:d.accept())
    pages[0].get_by_role("button",name="Delete saved data").click()
    pages[0].wait_for_function("document.querySelector('select')?.value===''")
    pages[1].get_by_role("button",name="Reload saved week").click()
    pages[1].get_by_text("Mumbai · Your week",exact=True).wait_for()
    print("PASS isolated deletion")
    browser.close()
