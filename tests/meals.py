from playwright.sync_api import sync_playwright
from pathlib import Path
import os
import tempfile
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
 errors=[]
 for width in [1280,375,320]:
  t=b.new_page(viewport={'width':width,'height':820})
  t.set_default_timeout(3500)
  t.on('pageerror',lambda e:errors.append(str(e)))
  if os.getenv('OFFLINE_URL'): t.goto(os.getenv('OFFLINE_URL'))
  else: t.set_content((Path(__file__).resolve().parents[1] / "Mausam-Thali-Offline.html").read_text(encoding="utf-8"))
  def action(name):
   t.get_by_role('button',name=name,exact=True).click()
  def dishes():return t.locator('.meal h3').all_inner_texts()
  t.locator(".demoTools summary").click()
  action('Cold morning')
  assert 'ginger' in dishes()[0]
  action('Hot day')
  assert 'curd' in dishes()[0]
  action('Rainy day')
  rainy=dishes()
  assert 'dhokla' in rainy[0]
  action('Swap Breakfast')
  assert dishes()[0]!=rainy[0] and dishes()[1:]==rainy[1:]
  name=dishes()[0]
  t.locator('.ingredients summary').first.click()
  assert 'Flax' in t.locator('.ingredients p').first.inner_text()
  assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
  t.locator('.mealSummary').scroll_into_view_if_needed()
  t.mouse.wheel(0,260)
  t.wait_for_timeout(350)
  t.screenshot(path=Path(tempfile.gettempdir()) / f'food{width}.png')
  action('Week plan')
  assert dishes()[0]==name
  assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
  cart=t.locator('.shop').all_text_contents()
  action('Swap Dinner')
  assert t.locator('.shop').all_text_contents()!=cart
  t.close()
  print('PASS meals',width)
 assert not errors, errors
 b.close()
