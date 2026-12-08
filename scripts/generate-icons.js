/**
 * Собирает брендовые PNG-ассеты CraftBuddy без внешних зависимостей.
 *
 * Иконка — бокал на янтарном фоне. Скрипт рисует векторные фигуры в
 * увеличенном буфере и уменьшает его, поэтому края остаются гладкими.
 *
 * Запуск: node scripts/generate-icons.js
 */
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const ROOT = path.resolve(__dirname, "..");
const IMAGES = path.join(ROOT, "assets", "images");
const SUPERSAMPLE = 3;

const AMBER = "#F59E0B";
const AMBER_DARK = "#B45309";
const AMBER_DEEP = "#92400E";
const CREAM = "#FFFBEB";
const FOAM = "#FFFFFF";

function parseColor(value) {
  const hex = value.replace("#", "");
  if (hex.length !== 6) throw new Error(`unsupported color: ${value}`);
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

class Canvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }

  /** Накладывает цвет с alpha по формуле source-over. */
  setRgb(x, y, r, g, b, alpha = 1) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    if (alpha <= 0) return;

    const i = (y * this.width + x) * 4;
    const srcA = Math.min(1, alpha);
    const dstA = this.data[i + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;

    this.data[i] = (r * srcA + this.data[i] * dstA * (1 - srcA)) / outA;
    this.data[i + 1] =
      (g * srcA + this.data[i + 1] * dstA * (1 - srcA)) / outA;
    this.data[i + 2] =
      (b * srcA + this.data[i + 2] * dstA * (1 - srcA)) / outA;
    this.data[i + 3] = outA * 255;
  }

  set(x, y, color, alpha = 1) {
    const [r, g, b] = parseColor(color);
    this.setRgb(x, y, r, g, b, alpha);
  }

  fill(color, alpha = 1) {
    const [r, g, b] = parseColor(color);
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        this.setRgb(x, y, r, g, b, alpha);
      }
    }
  }

  polygon(points, color, alpha = 1, clip = null) {
    const [r, g, b] = parseColor(color);
    const xs = points.map(([x, y]) => x * this.width);
    const ys = points.map(([x, y]) => y * this.height);
    const minX = Math.max(0, Math.floor(Math.min(...xs)));
    const maxX = Math.min(this.width - 1, Math.ceil(Math.max(...xs)));
    const minY = Math.max(0, Math.floor(Math.min(...ys)));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(...ys)));

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const nx = x / this.width;
        const ny = y / this.height;
        if (!inside(points, nx, ny)) continue;
        if (clip && !inside(clip, nx, ny)) continue;
        this.setRgb(x, y, r, g, b, alpha);
      }
    }
  }

  circle(cx, cy, radius, color, alpha = 1, clip = null) {
    const [r, g, b] = parseColor(color);
    const px = cx * this.width;
    const py = cy * this.height;
    const rx = radius * this.width;
    const ry = radius * this.height;
    const minX = Math.max(0, Math.floor(px - rx));
    const maxX = Math.min(this.width - 1, Math.ceil(px + rx));
    const minY = Math.max(0, Math.floor(py - ry));
    const maxY = Math.min(this.height - 1, Math.ceil(py + ry));

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = (x - px) / rx;
        const dy = (y - py) / ry;
        if (dx * dx + dy * dy > 1) continue;
        if (clip && !inside(clip, x / this.width, y / this.height)) continue;
        this.setRgb(x, y, r, g, b, alpha);
      }
    }
  }
}

/** Точка внутри многоугольника: даже-нечётное правило. */
function inside(points, x, y) {
  let result = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      result = !result;
    }
  }
  return result;
}

/** Уменьшает буфер усреднением: сглаживает края фигур. */
function downsample(source, factor) {
  const width = source.width / factor;
  const height = source.height / factor;
  const out = new Uint8ClampedArray(width * height * 4);
  const samples = factor * factor;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      for (let sy = 0; sy < factor; sy += 1) {
        for (let sx = 0; sx < factor; sx += 1) {
          const i =
            ((y * factor + sy) * source.width + (x * factor + sx)) * 4;
          const sa = source.data[i + 3] / 255;
          r += source.data[i] * sa;
          g += source.data[i + 1] * sa;
          b += source.data[i + 2] * sa;
          a += sa;
        }
      }

      const i = (y * width + x) * 4;
      if (a > 0) {
        out[i] = r / a;
        out[i + 1] = g / a;
        out[i + 2] = b / a;
      }
      out[i + 3] = (a / samples) * 255;
    }
  }

  return { width, height, data: out };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

function encodePng(image) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(image.width, 0);
  header.writeUInt32BE(image.height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = image.width * 4;
  const raw = Buffer.alloc((stride + 1) * image.height);
  for (let y = 0; y < image.height; y += 1) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(image.data.buffer, image.data.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1,
    );
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Рисует бокал. Координаты заданы в долях кадра и масштабируются вокруг
 * центра, чтобы один рисунок подходил и для иконки, и для foreground-слоя.
 */
function drawGlass(canvas, { scale = 1, monochrome = false } = {}) {
  const p = (x, y) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale];

  const outer = [p(0.28, 0.13), p(0.72, 0.13), p(0.63, 0.87), p(0.37, 0.87)];
  const inner = [p(0.328, 0.19), p(0.672, 0.19), p(0.598, 0.815), p(0.402, 0.815)];

  // Стекло: кремовый контур и пиво внутри.
  canvas.polygon(outer, CREAM);
  if (!monochrome) canvas.polygon(inner, AMBER_DARK);

  if (!monochrome) {
    // Тёмная нижняя часть: объём без градиента.
    canvas.polygon(
      [p(0.35, 0.68), p(0.65, 0.68), p(0.63, 0.87), p(0.37, 0.87)],
      AMBER_DEEP,
      1,
      inner,
    );

    // Блик на левой стенке: начинается под пеной, чтобы не просвечивать
    // сквозь её волны.
    canvas.polygon(
      [p(0.36, 0.37), p(0.395, 0.37), p(0.455, 0.76), p(0.42, 0.76)],
      CREAM,
      0.34,
      inner,
    );
  }

  // Пена: волны сверху и капли снизу.
  const foam = monochrome ? FOAM : FOAM;
  for (const [x, y, r] of [
    [0.38, 0.30, 0.042],
    [0.45, 0.275, 0.052],
    [0.53, 0.268, 0.056],
    [0.61, 0.282, 0.05],
    [0.66, 0.305, 0.038],
  ]) {
    canvas.circle(...p(x, y), r * scale, foam, 1, inner);
  }
  canvas.polygon(
    [p(0.33, 0.29), p(0.67, 0.29), p(0.67, 0.355), p(0.33, 0.355)],
    foam,
    1,
    inner,
  );
  for (const [x, y, r] of [
    [0.39, 0.36, 0.018],
    [0.47, 0.365, 0.014],
    [0.57, 0.36, 0.02],
    [0.63, 0.35, 0.015],
  ]) {
    canvas.circle(...p(x, y), r * scale, foam, 1, inner);
  }

  if (!monochrome) {
    // Пузырьки в пиве.
    for (const [x, y, r] of [
      [0.45, 0.5, 0.012],
      [0.55, 0.58, 0.014],
      [0.49, 0.66, 0.009],
      [0.6, 0.72, 0.011],
      [0.43, 0.75, 0.008],
    ]) {
      canvas.circle(...p(x, y), r * scale, CREAM, 0.7, inner);
    }
  }
}

function render(size, draw) {
  const canvas = new Canvas(size * SUPERSAMPLE, size * SUPERSAMPLE);
  draw(canvas);
  return downsample(canvas, SUPERSAMPLE);
}

/** Вырезает прямоугольник из готового изображения. */
function crop(source, offsetX, offsetY, width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = ((offsetY + y) * source.width + offsetX + x) * 4;
      const to = (y * width + x) * 4;
      data[to] = source.data[from];
      data[to + 1] = source.data[from + 1];
      data[to + 2] = source.data[from + 2];
      data[to + 3] = source.data[from + 3];
    }
  }
  return { width, height, data };
}

function write(name, image) {
  const target = path.join(IMAGES, name);
  fs.writeFileSync(target, encodePng(image));
  console.log(
    `${name}: ${image.width}x${image.height}, ${fs.statSync(target).size} bytes`,
  );
}

fs.mkdirSync(IMAGES, { recursive: true });

// Основная иконка: янтарный фон, бокал по центру.
write(
  "icon.png",
  render(1024, (canvas) => {
    canvas.fill(AMBER);
    drawGlass(canvas, { scale: 1.16 });
  }),
);

// Adaptive icon: фон отдельно, логотип в безопасной зоне.
write(
  "android-icon-background.png",
  render(1024, (canvas) => canvas.fill(AMBER)),
);
// 0.68 удерживает бокал внутри safe zone адаптивной иконки (круг 66/108),
// иначе нижние углы обрезаются круглой маской на Pixel и similar.
write(
  "android-icon-foreground.png",
  render(1024, (canvas) => drawGlass(canvas, { scale: 0.68 })),
);
write(
  "android-icon-monochrome.png",
  render(1024, (canvas) => drawGlass(canvas, { scale: 0.68, monochrome: true })),
);

// Сплэш: прозрачный бокал поверх янтарного фона из app.json.
write(
  "splash-icon.png",
  render(512, (canvas) => drawGlass(canvas, { scale: 1 })),
);

write(
  "favicon.png",
  render(64, (canvas) => {
    canvas.fill(AMBER);
    drawGlass(canvas, { scale: 1.16 });
  }),
);

// Иконка карточки Google Play: 512×512 без прозрачности.
write(
  "play-icon.png",
  render(512, (canvas) => {
    canvas.fill(AMBER);
    drawGlass(canvas, { scale: 1.16 });
  }),
);

// Feature graphic для Google Play: 1024×500. Рисуем квадрат и вырезаем
// центральную полосу, чтобы бокал не растягивался по горизонтали.
const featureSquare = render(1024, (canvas) => {
  canvas.fill(AMBER);
  // Мягкое пятно за бокалом добавляет глубину без градиента.
  canvas.circle(0.36, 0.5, 0.44, AMBER_DARK, 0.18);
  drawGlass(canvas, { scale: 0.64 });
  // Пузырьки справа уравновешивают композицию.
  for (const [x, y, r, alpha] of [
    [0.63, 0.34, 0.035, 0.5],
    [0.71, 0.58, 0.022, 0.42],
    [0.79, 0.4, 0.028, 0.36],
    [0.86, 0.62, 0.016, 0.3],
    [0.68, 0.76, 0.018, 0.34],
  ]) {
    canvas.circle(x, y, r, CREAM, alpha);
  }
});
write(
  "feature-graphic.png",
  crop(featureSquare, 0, (1024 - 500) / 2, 1024, 500),
);
