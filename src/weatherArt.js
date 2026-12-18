// Rasterize small, reusable sprites once per scene. No per-frame filters or image downloads.
export function sprite(type, index) {
  const image = document.createElement("canvas");
  const size = type === "cloud" ? 256 : 64;
  image.width = size;
  image.height = size;
  const c = image.getContext("2d");
  if (!c) return image;
  c.translate(size / 2, size / 2);
  c.scale(size / 64, size / 64);
  const disk = (x, y, r, fill) => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  const halo = (center, edge) => {
    const g = c.createRadialGradient(0, 0, 1, 0, 0, 32);
    g.addColorStop(0, center);
    g.addColorStop(1, edge);
    disk(0, 0, 32, g);
  };
  if (type === "snow") {
    halo("#e8fbff", "#74b6e200");
    if (index === 2) {
      c.lineCap = "round";
      c.beginPath();
      for (let a = 0; a < 6; a++) {
        c.rotate(Math.PI / 3);
        c.moveTo(0, 0);
        c.lineTo(0, -25);
        c.moveTo(-7, -20);
        c.lineTo(0, -13);
        c.lineTo(7, -20);
      }
      c.strokeStyle = "#6195b880";
      c.lineWidth = 6;
      c.stroke();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 3.5;
      c.stroke();
    } else {
      disk(0, 1, 18, "#82b3cd85");
      disk(0, -1, 15, "#fff");
    }
  } else if (type === "spring" || type === "autumn") {
    const petal = type === "spring";
    const shades = petal
      ? ["#f6a0b2", "#eb739b", "#fdbac5"]
      : ["#c65220", "#e98627", "#a33a20"];
    c.fillStyle = shades[index];
    c.beginPath();
    c.moveTo(0, 20);
    if (petal) {
      c.bezierCurveTo(-24, -2, -14, -28, 0, -17);
      c.bezierCurveTo(14, -28, 24, -2, 0, 20);
    } else {
      c.bezierCurveTo(-21, 10, -18, -6, 2, -26);
      c.bezierCurveTo(16, -3, 21, 9, 0, 20);
    }
    c.fill();
    c.fillStyle = petal ? "#ffe5ec" : "#ffcf66";
    c.globalAlpha = 0.57;
    c.fill();
    c.globalAlpha = 1;
    c.strokeStyle = shades[index];
    c.lineWidth = 1.8;
    c.stroke();
    c.beginPath();
    c.moveTo(0, petal ? 18 : 27);
    c.quadraticCurveTo(4, 3, 0, -15);
    c.stroke();
    if (!petal) {
      for (const s of [-1, 1])
        for (let j = 0; j < 3; j++) {
          c.beginPath();
          c.moveTo(2, 14 - j * 7);
          c.lineTo(s * (11 - j * 2), 5 - j * 7);
          c.stroke();
        }
    }
  } else if (type === "cloud") {
    c.fillStyle = "#fff";
    c.beginPath();
    c.moveTo(-31, 7);
    c.bezierCurveTo(-31, -2, -23, -4, -17, -3);
    c.bezierCurveTo(-11, -22, 11, -17, 13, -6);
    c.bezierCurveTo(21, -9, 25, 0, 24, 1);
    c.quadraticCurveTo(31, 1, 31, 7);
    c.quadraticCurveTo(0, 11, -31, 7);
    c.fill();
  } else if (type === "mist") {
    halo("#ffffffed", "#ffffff00");
  } else if (type === "sun") {
    halo("#fffde0", "#ffb82d00");
    disk(0, 0, 8, "#ffc756");
  } else {
    halo("#ffffff", "#81bcff00");
    c.fillStyle = "#fff";
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 4 : 27;
      c.lineTo(
        Math.sin((i * Math.PI) / 4) * r,
        Math.cos((i * Math.PI) / 4) * r,
      );
    }
    c.fill();
  }
  return image;
}

// Build a shallow height profile for each single-line title, following its letter shapes.
export function contour(el, rect) {
  const style = getComputedStyle(el);
  const size = parseFloat(style.fontSize);
  if (!size || rect.height > size * 1.55 || !rect.width) return null;
  const pad = document.createElement("canvas");
  pad.width = Math.min(960, Math.ceil(rect.width));
  pad.height = Math.ceil(rect.height);
  const c = pad.getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  c.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
  if ("letterSpacing" in c) c.letterSpacing = style.letterSpacing;
  const text = el.textContent.trim();
  const metrics = c.measureText(text);
  const up = metrics.fontBoundingBoxAscent ?? size * 0.85;
  const down = metrics.fontBoundingBoxDescent ?? size * 0.2;
  c.fillText(text, 0, (rect.height + up - down) * 0.5);
  const { data } = c.getImageData(0, 0, pad.width, pad.height);
  const edge = new Int16Array(pad.width).fill(-1);
  for (let x = 0; x < pad.width; x++)
    for (let y = 0; y < pad.height * 0.6; y++) {
      if (data[(y * pad.width + x) * 4 + 3] > 90) {
        edge[x] = y;
        break;
      }
    }
  return edge;
}
