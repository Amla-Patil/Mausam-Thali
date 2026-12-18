import { sprite, contour } from "./weatherArt";
const random = Math.random,
  tau = Math.PI * 2;
const limit = (v, min, max) => Math.max(min, Math.min(max, v));

// One animation loop per mounted canvas. Layout reads are confined to invalidations.
export function startWeather(canvas, theme) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const snow = theme === "snow",
    rain = theme === "rain",
    leaf = theme === "autumn" || theme === "spring";
  const sky = ["cloud", "mist", "frost"].includes(theme);
  const sun = theme === "sun",
    night = theme === "night";
  const pictures = [0, 1, 2].map((i) =>
    sprite(theme === "frost" ? "mist" : theme, i),
  );
  const breeze = sky ? sprite("mist", 0) : null;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const abort = new AbortController();
  const listen = (target, name, fn) =>
    target.addEventListener(name, fn, { passive: true, signal: abort.signal });
  let width = 0,
    height = 0,
    dpr = 1,
    count = 0,
    scroll = 0,
    left = 0,
    hero = null,
    ledges = [],
    boxes = [];
  let dirty = true,
    disposed = false,
    paused = false,
    frame = 0,
    previous = 0,
    seconds = 0,
    slow = 0,
    quality = 1;
  let pointer = null,
    heroGlow = null;
  const particles = [],
    debris = [];
  let falling = rain || snow || leaf;
  const tiny = (navigator.hardwareConcurrency || 8) <= 4;
  function reset(p, initial = false) {
    const z = random();
    p.z = z;
    p.variant = Math.floor(random() * 3);
    p.seed = random() * tau;
    p.x = random() * width;
    p.y = initial ? random() * height : -10 - random() * 40;
    p.speed = rain ? 320 + z * 340 : leaf ? 35 + z * 54 : 24 + z * 55;
    p.size = leaf
      ? (theme === "spring" ? 12 : 18) + z * 13
      : snow
        ? (p.variant === 2 ? 10 : 4) + z * 7
        : 4 + z * 8;
    // Separate depth planes allow distant flakes to continue behind upper ledges.
    p.layer = random();
    p.vx = 0;
    p.vy = 0;
    p.spin = (random() - 0.5) * 4;
    return p;
  }
  function geometry() {
    dirty = false;
    const w = innerWidth,
      h = innerHeight;
    if (!w || !h) return;
    const next = Math.max(
      0.45,
      Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2200000 / (w * h))),
    );
    if (width !== w || height !== h || next !== dpr) {
      width = w;
      height = h;
      dpr = next;
      canvas.width = Math.ceil(w * dpr);
      canvas.height = Math.ceil(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles.length = 0;
      debris.length = 0;
    }
    scroll = window.scrollY;
    const shell = document.querySelector("#shell");
    left = shell?.getBoundingClientRect().left || 0;
    const activeArea = (w - left) * h;
    const cap = sky ? 6 : rain ? 155 : snow ? 164 : leaf ? 33 : sun ? 44 : 90;
    count = Math.ceil(
      cap * limit(activeArea / 1000000, 0.42, 1) * (tiny ? 0.77 : 1),
    );
    while (particles.length < count) particles.push(reset({}, true));
    const rect = document.querySelector(".hero")?.getBoundingClientRect();
    hero = rect
      ? { x: rect.left, y: rect.top + scroll, w: rect.width, h: rect.height }
      : null;
    boxes = [];
    const old = ledges;
    ledges = [];
    for (const el of document.querySelectorAll(
      "main .hero,main .card,main h1,main h2,main .danger,main .note,main .timebar,main .seasonPicker,main header .tools,main .hero .line,main .hero .window,main .switches",
    )) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const title = el.matches("h1,h2");
      const top = r.top + scroll;
      if (!title && !el.matches(".hero"))
        boxes.push({ l: r.left, r: r.right, y: top, b: top + r.height });
      if (!falling || !el.matches(".hero,.card,h1,h2")) continue;
      const inset = title ? 0 : Math.min(23, r.width / 6);
      const x = r.left + inset;
      const reuse = old.find(
        (item) =>
          item.el === el &&
          item.width === r.width &&
          item.text === (title ? el.textContent : ""),
      );
      if (reuse) {
        reuse.y = top;
        reuse.x = x;
        ledges.push(reuse);
        continue;
      }
      const map = title ? contour(el, r) : null;
      if (title && !map) continue;
      const len = title ? map.length : Math.floor(r.width - 2 * inset);
      if (len <= 0) continue;
      const step = title ? 2 : 4;
      const pile = new Float32Array(Math.ceil(len / step));
      // A light dusting means the effect is visible as soon as Snow is selected.
      if (snow)
        for (let j = 0; j < pile.length; j++) {
          pile[j] = (title ? 1 : 2) + random() * 1.7 + Math.sin(j * 0.24) * 0.7;
        }
      ledges.push({
        x,
        y: top,
        len,
        step,
        map,
        pile,
        el,
        width: r.width,
        text: title ? el.textContent : "",
        rest: [],
      });
    }
    ledges.sort((a, b) => a.y - b.y);
    heroGlow = null;
  }
  function stamp(p, x, y, alpha, angle) {
    ctx.globalAlpha = alpha;
    const n = p.size;
    if (leaf || (snow && p.variant === 2)) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      if (leaf) ctx.scale(0.5 + 0.5 * Math.abs(Math.cos(angle * 1.4)), 1);
      ctx.drawImage(pictures[p.variant], -n / 2, -n / 2, n, n);
      ctx.restore();
    } else ctx.drawImage(pictures[p.variant], x - n / 2, y - n / 2, n, n);
  }
  function toss(x, y, p) {
    if (debris.length >= 54) return;
    debris.push({
      x,
      y,
      vx: (random() - 0.5) * (rain ? 95 : 185),
      vy: -35 - random() * (rain ? 45 : 105),
      age: 0,
      life: rain ? 0.28 : 0.72,
      variant: p?.variant || 0,
      size: p?.size || 4 + random() * 6,
    });
  }
  function surfaces() {
    for (const l of ledges) {
      const y = l.y - scroll;
      if (y < -40 || y > height + 18) continue;
      const touch = pointer && Math.abs(pointer.y - y) < 46;
      if (snow) {
        // Small bins store depth, so individual flakes never accumulate in memory.
        ctx.globalAlpha = 0.97;
        for (let j = 0; j < l.pile.length; j++) {
          const offset = j * l.step,
            x = l.x + offset,
            top = l.map ? l.map[offset] : 0;
          if (top < 0) continue;
          let d = l.pile[j];
          if (
            touch &&
            Math.hypot(pointer.x - x, pointer.y - y - top) < 28 &&
            d > 0.2
          ) {
            if (j % 2 === 0) toss(x, y + top - d);
            l.pile[j] = d = 0;
          }
          if (d < 0.2) continue;
          ctx.fillStyle = "#92bad6";
          ctx.fillRect(x, y + top - d, l.step, d + 1.2);
          ctx.fillStyle = "#fff";
          ctx.fillRect(x, y + top - d, l.step, d + 0.2);
        }
      } else if (leaf) {
        for (let j = l.rest.length - 1; j >= 0; j--) {
          const p = l.rest[j],
            x = l.x + p.x,
            py = y + p.y;
          if (touch && Math.hypot(pointer.x - x, pointer.y - py) < 42) {
            toss(x, py, p);
            l.rest.splice(j, 1);
          } else stamp(p, x, py, 0.9, p.angle);
        }
      }
    }
  }
  function collide(p, from) {
    const end = p.y + scroll;
    for (const l of ledges) {
      if (l.y > end + 13) break;
      if (!l.map && p.layer < 0.48) continue;
      if (l.y + 36 < from) continue;
      const dx = Math.floor(p.x - l.x);
      if (dx < 0 || dx >= l.len) continue;
      const top = l.map ? l.map[dx] : 0;
      if (top < 0) continue;
      const j = Math.floor(dx / l.step);
      const floor = l.y + top - l.pile[j];
      if (from > floor || end < floor) continue;
      if (rain) {
        toss(p.x, floor - scroll);
        toss(p.x, floor - scroll);
      }
      if (snow) {
        for (
          let k = Math.max(0, j - 2);
          k <= Math.min(l.pile.length - 1, j + 2);
          k++
        ) {
          l.pile[k] = Math.min(
            l.map ? 4 : 9,
            l.pile[k] + (3 - Math.abs(j - k)) * 0.48,
          );
        }
      } else if (leaf) {
        if (l.rest.length >= Math.min(12, Math.ceil(l.len / 55)))
          l.rest.shift();
        l.rest.push({
          x: dx,
          y: top - 3,
          angle: random() * 0.8 + 1,
          variant: p.variant,
          size: l.map ? 11 : p.size,
        });
      }
      return true;
    }
    return false;
  }
  function overCard(x, y) {
    for (const b of boxes)
      if (x > b.l && x < b.r && y + scroll > b.y && y + scroll < b.b)
        return true;
    return false;
  }
  function precipitate(p, dt) {
    const phase = seconds * (0.7 + p.z) + p.seed;
    const prev = p.y + scroll;
    if (pointer && !rain) {
      const dx = p.x - pointer.x,
        dy = p.y - pointer.y,
        r = dx * dx + dy * dy;
      if (r < 4900) {
        const f = (1 - r / 4900) * dt * 30;
        p.vx += dx * f;
        p.vy += dy * f;
      }
    }
    p.vx *= 1 - dt * 4;
    p.vy *= 1 - dt * 4;
    p.x +=
      dt *
      (p.vx +
        (rain ? -p.speed * 0.18 : Math.sin(phase) * (leaf ? 48 : 19) + 9));
    p.y += dt * (p.speed + p.vy);
    if (p.x < -12) p.x = width + 10;
    if (p.x > width + 12) p.x = -10;
    if (p.y > height + 20 || (dt > 0 && collide(p, prev))) {
      reset(p);
      return;
    }
    const card = overCard(p.x, p.y);
    if (rain) {
      ctx.strokeStyle = card ? "#488bb7" : "#417da7";
      ctx.globalAlpha = card ? 0.13 : 0.27 + p.z * 0.25;
      ctx.lineWidth = 0.7 + p.z * 0.7;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 1.5 + p.z * 2, p.y - 9 - p.z * 11);
      ctx.stroke();
    } else {
      const opacity = card ? (snow ? 0.33 : 0.2) : 0.55 + p.z * 0.43;
      stamp(p, p.x, p.y, opacity, phase + p.spin * seconds);
    }
  }
  function splashes(dt) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const p = debris[i];
      p.age += dt;
      if (p.age >= p.life) {
        debris[i] = debris[debris.length - 1];
        debris.pop();
        continue;
      }
      p.vy += 480 * dt;
      p.y += p.vy * dt;
      p.x += p.vx * dt;
      const alpha = 1 - p.age / p.life;
      if (rain) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#4b98cf";
        ctx.fillRect(p.x, p.y, 2, 2);
      } else stamp(p, p.x, p.y, alpha, seconds * 6);
    }
  }
  function skyFrame(dt, n) {
    const hx = hero
      ? hero.x + hero.w * (width <= 650 ? 0.6 : 0.716)
      : width * 0.75;
    const hy = hero
      ? hero.y - scroll + (width <= 650 ? hero.h - 91 : hero.h * 0.37)
      : 140;
    if (hero && (sun || night) && hy > -150 && hy < height + 150) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(hero.x, hero.y - scroll, hero.w, hero.h);
      ctx.clip();
      ctx.translate(hx, hy);
      if (sun) {
        if (!heroGlow) {
          heroGlow = ctx.createRadialGradient(0, 0, 5, 0, 0, 180);
          heroGlow.addColorStop(0, "#fffadd");
          heroGlow.addColorStop(1, "#ffe18c00");
        }
        ctx.rotate(seconds * 0.048);
        ctx.fillStyle = heroGlow;
        ctx.globalAlpha = 0.53 + Math.sin(seconds) * 0.12;
        for (let j = 0; j < 12; j++) {
          ctx.rotate(tau / 12);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(178, -11);
          ctx.lineTo(178, 11);
          ctx.fill();
        }
      } else {
        const t = seconds % 10;
        if (t < 1.45) {
          ctx.globalAlpha = Math.sin((Math.PI * t) / 1.45);
          ctx.translate(hero.w * 0.25 - t * 150, -61 + t * 55);
          const tail = ctx.createLinearGradient(0, 0, 84, -30);
          tail.addColorStop(0, "white");
          tail.addColorStop(1, "#fff0");
          ctx.strokeStyle = tail;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(84, -30);
          ctx.stroke();
          ctx.drawImage(pictures[0], -8, -8, 16, 16);
        }
      }
      ctx.restore();
    }
    for (let i = 0; i < n; i++) {
      const p = particles[i],
        wave = Math.sin(seconds * (0.5 + p.z) + p.seed);
      if (sky) {
        const size = width * (0.2 + 0.28 * p.z);
        p.x += dt * (9 + 12 * p.z);
        if (p.x > width + size) p.x = -size;
        const py = i < 3 && hero ? hy - 40 + 18 * i : p.y;
        ctx.globalAlpha = theme === "cloud" ? 0.34 : 0.51;
        ctx.drawImage(
          theme === "cloud" ? pictures[0] : breeze,
          p.x - size * 0.5,
          py - size * 0.2 + wave * 7,
          size,
          size * 0.4,
        );
      } else {
        if (sun) {
          p.x = (p.x + dt * (16 + wave * 8)) % width;
          p.y = (p.y + height - dt * (4 + p.z * 12)) % height;
        }
        const inHero = hero && i % 2 === 0;
        const x = inHero ? hero.x + hero.w * (0.48 + (0.5 * p.x) / width) : p.x;
        const y = inHero ? hy - 60 + (110 * p.y) / height : p.y;
        stamp(
          p,
          x,
          y,
          (inHero ? 0.9 : overCard(x, y) ? 0.14 : 0.58) * (0.62 + wave * 0.36),
          0,
        );
      }
    }
  }
  function draw(dt) {
    ctx.clearRect(0, 0, width, height);
    const n = Math.floor(count * quality);
    if (falling) {
      surfaces();
      for (let i = 0; i < n; i++) precipitate(particles[i], dt);
      splashes(dt);
    } else skyFrame(dt, n);
    pointer = null;
  }
  // Never try to replay skipped frames after a stall or hidden tab.
  function schedule() {
    if (!disposed && !document.hidden && !frame)
      frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (disposed || document.hidden) return;
    const still = paused || reduce.matches;
    const elapsed = now - previous;
    if (!dirty && !still && elapsed < (tiny ? 31 : 15)) {
      schedule();
      return;
    }
    if (dirty) geometry();
    if (width && height) {
      const dt = still || !previous ? 0 : Math.min(0.045, elapsed / 1000);
      previous = now;
      seconds += dt;
      if (dt > 0 && elapsed > 43) slow++;
      else slow = Math.max(0, slow - 1);
      if (slow > 8) {
        quality = Math.max(0.4, quality * 0.75);
        slow = 0;
      }
      draw(dt);
    }
    if (!still) schedule();
  }
  function invalidate() {
    dirty = true;
    schedule();
  }
  function visibility() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    pointer = null;
    schedule();
  }
  listen(window, "resize", invalidate);
  listen(window, "scroll", () => {
    scroll = window.scrollY;
    pointer = null;
    schedule();
  });
  listen(window, "pointermove", (event) => {
    if (!paused && !reduce.matches)
      pointer = { x: event.clientX, y: event.clientY };
  });
  listen(document, "visibilitychange", visibility);
  listen(reduce, "change", visibility);
  const observer = window.ResizeObserver
    ? new ResizeObserver(invalidate)
    : null;
  const main = document.querySelector("main");
  if (main) {
    observer?.observe(main);
    main
      .querySelectorAll(".card,.hero,h1,h2")
      .forEach((el) => observer?.observe(el));
  }
  const mutation = new MutationObserver(invalidate);
  if (main)
    mutation.observe(main, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  document.fonts?.ready.then(() => {
    if (!disposed) invalidate();
  });
  schedule();
  return {
    pause(value) {
      paused = value;
      visibility();
    },
    dispose() {
      disposed = true;
      abort.abort();
      observer?.disconnect();
      mutation.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
