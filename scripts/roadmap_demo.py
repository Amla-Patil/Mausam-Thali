"""Capture the local Vite demo with synthetic weather. No external data or real reports."""
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
images = root / 'Docs' / 'screens'
images.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page(viewport=dict(width=1366, height=900), reduced_motion="reduce")
    page.set_default_timeout(7000)
    page.route("https://**/*", lambda route: route.abort())
    base = os.getenv('DEMO_URL', 'http://localhost:5180')
    frames = []
    def shot(title, subtitle, selector, filename=None):
        page.locator(selector).first.evaluate("e => window.scrollBy(0,e.getBoundingClientRect().top-36)")
        page.wait_for_timeout(450)
        if filename:
            page.screenshot(path=str(images/(filename+'.jpg')), quality=85)
        page.evaluate("""([title, subtitle])=>{
          const e=document.createElement('div');e.id='demoCaption';
          e.style.cssText='position:fixed;inset:auto 0 0;z-index:99999;background:#092e2d;color:white;padding:22px 44px;font:600 28px Arial;border-top:4px solid #ffba4d';
          e.innerHTML='<span style="color:#ffba4d;font-size:18px">LOCAL DEMO · FICTIONAL DATA</span><div style="margin:7px 0"></div><small style="font:21px Arial;color:#dcefe7"></small>';
          e.children[1].textContent=title;e.children[2].textContent=subtitle;document.body.append(e)
        }""",[title,subtitle])
        page.screenshot(path=str(Path(tmp)/f'{len(frames):02}.png'))
        page.locator('#demoCaption').evaluate("e=>e.remove()")
        frames.append(title)
    def click(label):
        page.get_by_role('button',name=label,exact=True).first.click()
    page.goto(base)
    page.locator('.meal').first.wait_for()
    page.clock.set_fixed_time("2026-12-20T07:10:00+05:30")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.locator(".hero").get_by_text("07:10",exact=False).first.wait_for()
    shot("What should we cook, and when can we go outside?", "Mausam Thali uses the city's local time, forecast and air quality to plan a week.", "header","morning")
    page.locator(".demoTools summary").click()
    page.clock.set_fixed_time("2026-12-20T12:00:00+05:30")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    click("Rainy day")
    shot("Simulate rain over Pune", "A weather change can affect meal choices and the exercise routine.", ".hero","rain")
    click("Forecast")
    page.get_by_role("switch").first.check()
    shot("High AQI moves activity indoors", "This is a simulation. Air quality alone does not require a change in diet.", ".hero")
    click("Return to automatic")
    page.locator(".demoTools summary").click()
    page.clock.set_fixed_time("2026-12-20T21:00:00+05:30")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.locator("html.dark").wait_for()
    shot("The interface follows local sunset", "The clock is accelerated for this demonstration. Sample weather is labeled.", "header","night")
    page.goto(base+"/#planner")
    page.get_by_text("Pune now",exact=True).wait_for()
    shot("Plan for Pune, Mumbai or Delhi", "Each city uses its own forecast and sunrise and sunset times when connected.", "header","cities")
    click("Meals")
    click("Delhi")
    page.get_by_text("What changed and why",exact=True).wait_for()
    shot("Compare the change of city", "The planner checks the food catalogue, diet and exclusions before displaying a change.", "#pdiff","comparison")
    page.locator(".pmeal button").first.click()
    page.locator('input[name=budget]').fill("600")
    shot("Keep a favourite meal", "The optimizer works around the lock and reports if the budget cannot be reached.", ".pmeal")
    click("Shopping")
    shot("Check estimated spending", "Adjust household quantities and deduct ingredients already in the pantry.", "[data-total]","shopping")
    click("Dashboard")
    page.locator("summary").filter(has_text="Safety checks").click()
    shot("Check the recorded safety evaluation", "These are local fixture results with simulated services. Live AWS verification is pending.", "#pevidence")
    page.locator("summary").filter(has_text="Demo profile").click()
    page.locator("input[name=restricted]").check()
    click("Meals")
    shot("A health restriction pauses the plan", "This prototype offers food and movement ideas. Seek qualified clinical advice for medical concerns.", "[role=alert]")
    browser.close()
    subprocess.run(["ffmpeg","-loglevel","error","-y","-framerate","1/6","-i",tmp+"/%02d.png","-vf","fps=15,format=yuv420p","-c:v","libx264","-threads","3","-preset","veryfast","-movflags","+faststart",str(root.parent/"Mausam-Roadmap.mp4")],check=True)
