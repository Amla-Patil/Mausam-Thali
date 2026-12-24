"""Run against Vite with VITE_API_BASE=http://127.0.0.1:8787 and the local API.
The weather responses here are synthetic. All other planner calls use the real local routes.
"""
import os
from datetime import date, timedelta
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright, expect

origin = os.getenv("DEMO_URL", "http://localhost:5181")
start = date(2026, 12, 20)

def forecast(route):
    city = parse_qs(urlsplit(route.request.url).query).get("city", ["pune"])[0].title()
    requests.append(city)
    hours = [dict(temp=25, code=61 if h == 14 else 0, aqi=177 if h==15 else 52)
             for h in range(24)]
    days = [dict(date=str(start+timedelta(days=i)), sunrise="06:25", sunset="18:25",
                 hours=hours, **hours[10]) for i in range(7)]
    route.fulfill(json=dict(city=city,scale="US AQI",days=days,fetchedAt=timestamp),
                  headers={"Access-Control-Allow-Origin": "*"})

def set_time(local):
    global timestamp
    timestamp = f"{start}T{local}:00+05:30"
    page.clock.set_fixed_time(timestamp)
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for suffix in ["", "#planner"]:
        errors, requests, plans = [], [], []
        page=browser.new_page(viewport={"width":390,"height":850},timezone_id="America/Los_Angeles")
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("response",lambda r:plans.append(r.status) if r.url.endswith("/planning/plan") else None)
        page.route("http://127.0.0.1:8787/weather*",forecast)
        timestamp=f"{start}T06:32:00+05:30"
        page.clock.set_fixed_time(timestamp)
        page.goto(origin+"/"+suffix)
        root=page.locator("html")
        expect(page.locator(".hero")).to_contain_text("Open-Meteo",timeout=15000)
        for local,phase,scene,dark in [
            ("06:32","dawn","sun",False),("12:10","day","sun",False),
            ("14:00","day","rain",False),("15:00","day","mist",False),
            ("18:00","dusk","sun",False),("19:00","night","night",True)]:
            set_time(local)
            expect(root).to_have_attribute("data-phase",phase)
            expect(root).to_have_attribute("data-scene",scene)
            assert root.evaluate("e=>e.classList.contains('dark')")==dark
            expect(page.locator(".hero")).to_contain_text(local)
            if local=="15:00":
                expect(page.locator(".hero")).to_contain_text("Stay indoors")
                if suffix:
                    page.get_by_role("button",name="Exercise",exact=True).click()
                    expect(page.get_by_text("AQI 177",exact=False).last).to_be_visible()
                    page.get_by_role("button",name="Dashboard",exact=True).click()
            assert page.locator("canvas.weatherFilm").count()==1
        if suffix:
            page.get_by_role("button",name="Mumbai").click()
            expect(page.locator(".hero")).to_contain_text("Mumbai")
            expect(page.locator(".hero")).to_contain_text("Open-Meteo")
            assert requests[-1]=="Mumbai" and 200 in plans, (requests,plans)
            page.get_by_text("Demo profile and report",exact=True).click()
            page.locator("select[name=household]").select_option("3")
            page.locator("select[name=prep]").select_option("15")
            page.get_by_role("button",name="Meals",exact=True).click()
            expect(page.get_by_text("Planned: API",exact=False)).to_be_visible()
            page.get_by_label("Breakfast leftover portions").select_option("2")
            page.get_by_role("button",name="Shopping",exact=True).click()
            expect(page.get_by_text("3 serving(s)",exact=False)).to_be_visible()
            page.get_by_label("Foods to avoid").fill("unknown-ingredient")
            expect(page.get_by_role("alert")).to_contain_text("Planning paused")
            assert page.locator(".pitem").count()==0
            assert all(code==200 for code in plans),plans
        else:
            assert not page.locator(".demoTools").evaluate("d=>d.open")
            page.locator(".demoTools summary").click()
            page.get_by_label("Weather scene").select_option("rain")
            expect(root).to_have_attribute("data-scene","rain")
            page.get_by_text("Return to automatic").click()
            expect(root).to_have_attribute("data-scene","night")
        for width in (320,390,1366):
            page.set_viewport_size({"width":width,"height":850})
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
        assert not errors,errors
        print("PASS",suffix or "main", "IST, weather, AQI, daylight, navigation, responsive layout",flush=True)
        page.close()
    browser.close()
