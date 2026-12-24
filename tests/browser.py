"""Optional integration check. Install Playwright for Python and its Chromium browser first."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as runner:
    browser = runner.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None,
                                     args=["--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.set_default_timeout(6000)
    page.add_init_script("""
      window.stats = {frames:0,ms:[],long:0}
      const clear = CanvasRenderingContext2D.prototype.clearRect
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if(this.canvas.classList.contains('weatherFilm')) stats.frames++
        return clear.apply(this,args)
      }
      if(PerformanceObserver.supportedEntryTypes.includes("longtask")){
        new PerformanceObserver(list=>{stats.long+=list.getEntries().length}).observe({type:"longtask"})
      }
    """)
    page.goto("about:blank")
    if os.getenv('OFFLINE_URL'): page.goto(os.getenv('OFFLINE_URL'))
    else: page.set_content((Path(__file__).resolve().parents[1] / "Mausam-Thali-Offline.html").read_text(encoding="utf-8"))
    page.locator(".demoTools summary").click()
    picker = page.get_by_label("Weather scene")
    picker.select_option("snow")
    page.wait_for_function("stats.frames>6")
    # Check snow on the hero and a gap after brushing the center.
    coverage="""()=>{const c=document.querySelector('canvas.weatherFilm'),r=document.querySelector('.hero').getBoundingClientRect(),
      d=c.width/innerWidth, pixels=c.getContext('2d').getImageData((r.left+r.width/2-15)*d,(r.top-9)*d,30*d,10*d).data
      let n=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>100)n++;return n}"""
    rect = page.locator(".hero").bounding_box()
    before = page.evaluate(coverage)
    page.mouse.move(rect["x"]+rect["width"]/2,rect["y"])
    page.wait_for_timeout(100)
    after = page.evaluate(coverage)
    assert before>0 and after<before, (before,after)
    for width,height in [(1280,800),(375,760),(320,660)]:
        page.set_viewport_size(dict(width=width,height=height))
        for theme in ("snow","rain","sun","autumn","spring","mist","cloud","frost","night"):
            picker.select_option(theme)
            page.wait_for_function("t=>document.documentElement.dataset.scene===t",arg=theme)
            assert page.locator("canvas.weatherFilm").count()==1
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (theme,width)
            page.mouse.wheel(0,300)
            page.mouse.wheel(0,-300)
        print("PASS · Scenes and scroll at",width,flush=True)
    page.set_viewport_size({"width":1280,"height":800})
    picker.select_option("snow")
    page.wait_for_timeout(600)
    page.evaluate("stats.long=0;stats.frames=0")
    page.wait_for_timeout(2500)
    print("Draws and long tasks in 2.5 seconds",page.evaluate("stats"),flush=True)
    page.locator(".pause").click()
    def stopped():
        page.wait_for_timeout(200)
        n=page.evaluate("stats.frames")
        page.wait_for_timeout(350)
        assert page.evaluate("stats.frames")==n
    stopped()
    page.locator(".pause").click()
    page.emulate_media(reduced_motion="reduce")
    stopped()
    page.emulate_media(reduced_motion="no-preference")
    for screen in ("Week plan","Report","Doctors","Profile","Today","Move"):
        page.get_by_role("navigation").get_by_text(screen,exact=True).click()
        assert page.locator("canvas.weatherFilm").count()==1
    assert not errors, errors
    print("PASS · Snow brushing, pause, reduced motion, navigation and no browser errors")
    browser.close()
