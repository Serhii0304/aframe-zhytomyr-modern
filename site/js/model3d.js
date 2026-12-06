/*
 * Тривимірна модель А-фрейму для конструктора. WebGL без бібліотек.
 * Дві частини:
 *   buildScene(g)       — чисті обчислення: з розмірів будинку складає трикутники сцени
 *                         (будинок, тераса, палі, людина, сосни, розмірні лінії);
 *   createViewer(canvas) — малює сцену й дає крутити її мишею, пальцем і клавіатурою.
 * Перша частина не торкається браузера, тому перевіряється тестами в Node.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AFrame3D = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STRIDE = 12; // на вершину: позиція 3, нормаль 3, колір 3, матеріал 1, uv 2
  const BASE = 0.55; // підлога над землею, м: будинок стоїть на палях
  const DECK = 2; // глибина тераси перед фасадом, м
  const LOFT = 2.7; // рівень підлоги мансарди, м
  const MAT = { matte: 0, glass: 1, boards: 2, roof: 3, ground: 4, flat: 5, tree: 6 };
  const FOV = (30 * Math.PI) / 180;

  const hex = (value) => [
    parseInt(value.slice(1, 3), 16) / 255,
    parseInt(value.slice(3, 5), 16) / 255,
    parseInt(value.slice(5, 7), 16) / 255,
  ];
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /* ---------- Складання сцени ---------- */

  function meshBuilder() {
    const out = [];
    const NO_UV = [0, 1];
    function vertex(p, n, color, mat, uv) {
      out.push(p[0], p[1], p[2], n[0], n[1], n[2], color[0], color[1], color[2], mat, uv[0], uv[1]);
    }
    function faceNormal(a, b, c) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      return [n[0] / len, n[1] / len, n[2] / len];
    }
    /** Трикутник; uv — функція від точки або нічого. */
    function tri(a, b, c, color, mat, uv) {
      const n = faceNormal(a, b, c);
      const map = uv || (() => NO_UV);
      vertex(a, n, color, mat || 0, map(a));
      vertex(b, n, color, mat || 0, map(b));
      vertex(c, n, color, mat || 0, map(c));
    }
    function quad(a, b, c, d, color, mat, uv) {
      tri(a, b, c, color, mat, uv);
      tri(a, c, d, color, mat, uv);
    }
    /** Прямокутний брус, сторони вздовж осей. */
    function box(x0, y0, z0, x1, y1, z1, color, mat, uv) {
      const p = (x, y, z) => [x, y, z];
      quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), color, mat, uv); // верх
      quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), color, mat, uv); // низ
      quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), color, mat, uv); // перед
      quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), color, mat, uv); // зад
      quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), color, mat, uv); // право
      quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), color, mat, uv); // ліво
    }
    /** Труба (або конус) між двома центрами з еліптичними перерізами; нормалі згладжені. */
    function tube(c0, c1, r0x, r0z, r1x, r1z, sides, color, mat) {
      const ring = [];
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const cos = Math.cos(a), sin = Math.sin(a);
        const nx = cos / Math.max(r0x, r1x, 1e-4), nz = sin / Math.max(r0z, r1z, 1e-4);
        const len = Math.hypot(nx, nz) || 1;
        // нахил стінки конуса піднімає нормаль угору — так ялинка ловить світло згори
        const rise = (Math.max(r0x, r0z) - Math.max(r1x, r1z)) / Math.max(1e-4, Math.abs(c1[1] - c0[1]));
        const n = [nx / len, rise, nz / len];
        const nl = Math.hypot(n[0], n[1], n[2]);
        ring.push({
          lo: [c0[0] + cos * r0x, c0[1], c0[2] + sin * r0z],
          hi: [c1[0] + cos * r1x, c1[1], c1[2] + sin * r1z],
          n: [n[0] / nl, n[1] / nl, n[2] / nl],
        });
      }
      const m = mat || 0;
      for (let i = 0; i < sides; i++) {
        const a = ring[i], b = ring[i + 1];
        vertex(a.lo, a.n, color, m, NO_UV);
        vertex(b.lo, b.n, color, m, NO_UV);
        vertex(b.hi, b.n, color, m, NO_UV);
        vertex(a.lo, a.n, color, m, NO_UV);
        vertex(b.hi, b.n, color, m, NO_UV);
        vertex(a.hi, a.n, color, m, NO_UV);
        if (r1x > 0.002) tri(c1, a.hi, b.hi, color, m); // кришка зверху
      }
    }
    /** Еліпсоїд: голова, долоні. */
    function ball(c, rx, ry, rz, color, mat) {
      const LAT = 7, LON = 10;
      const at = (i, j) => {
        const v = (i / LAT) * Math.PI, u = (j / LON) * Math.PI * 2;
        const n = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
        return { p: [c[0] + n[0] * rx, c[1] + n[1] * ry, c[2] + n[2] * rz], n };
      };
      for (let i = 0; i < LAT; i++)
        for (let j = 0; j < LON; j++) {
          const a = at(i, j), b = at(i + 1, j), d = at(i + 1, j + 1), e = at(i, j + 1);
          [a, b, d, a, d, e].forEach((q) => vertex(q.p, q.n, color, mat || 0, NO_UV));
        }
    }
    return { tri, quad, box, tube, ball, data: () => new Float32Array(out), count: () => out.length / STRIDE };
  }

  /** Людина зростом 175 см, стоїть у точці (x, y, z) обличчям до глядача (+Z). */
  function addPerson(m, x, y, z) {
    const skin = hex('#d9a57c'), hair = hex('#2b1e15'), top = hex('#44665d');
    const sleeve = hex('#3a574f'), legs = hex('#22292e'), shoe = hex('#0e1011');
    for (const side of [-1, 1]) {
      const lx = x + side * 0.09;
      m.box(lx - 0.05, y, z - 0.07, lx + 0.05, y + 0.07, z + 0.17, shoe);
      m.tube([lx, y + 0.05, z], [x + side * 0.1, y + 0.9, z], 0.055, 0.065, 0.085, 0.095, 10, legs);
      // рука трохи відведена від тулуба, долоня біля стегна
      m.tube([x + side * 0.255, y + 0.86, z + 0.01], [x + side * 0.228, y + 1.45, z], 0.038, 0.042, 0.056, 0.062, 8, sleeve);
      m.ball([x + side * 0.257, y + 0.815, z + 0.012], 0.04, 0.055, 0.045, skin);
    }
    m.tube([x, y + 0.86, z], [x, y + 1.14, z], 0.165, 0.105, 0.15, 0.098, 12, top); // стегна → талія
    m.tube([x, y + 1.14, z], [x, y + 1.44, z], 0.15, 0.098, 0.2, 0.112, 12, top); // талія → плечі
    m.tube([x, y + 1.44, z], [x, y + 1.5, z], 0.2, 0.112, 0.085, 0.07, 12, top); // плечі
    m.tube([x, y + 1.48, z], [x, y + 1.57, z], 0.05, 0.052, 0.046, 0.05, 8, skin); // шия
    m.ball([x, y + 1.64, z + 0.006], 0.088, 0.108, 0.098, skin); // голова
    m.ball([x, y + 1.69, z - 0.03], 0.09, 0.07, 0.094, hair); // волосся: верх і потилиця
  }

  /** Сосна: стовбур і чотири яруси хвої. */
  function addPine(m, x, y, z, h, color) {
    m.tube([x, y, z], [x, y + h * 0.2, z], h * 0.028, h * 0.028, h * 0.02, h * 0.02, 6, hex('#2a1d14'), MAT.tree);
    for (let i = 0; i < 4; i++) {
      const y0 = y + h * (0.14 + i * 0.2);
      const r = h * (0.2 - i * 0.036);
      m.tube([x, y0, z], [x, y0 + h * 0.34, z], r, r, 0.001, 0.001, 8, color, MAT.tree);
    }
  }

  /**
   * Сцена для будинку з розмірами g (результат lib.aframeGeometry або {width, length, angle, loft}).
   * Осі: X — упоперек (ширина), Y — угору, Z — уздовж; фасад дивиться в +Z, центр будинку в нулі.
   */
  function buildScene(g) {
    const W = g.width, L = g.length, loft = g.loft || 0;
    const half = W / 2, zf = L / 2, zb = -L / 2;
    const rad = (g.angle * Math.PI) / 180;
    const tan = Math.tan(rad), sin = Math.sin(rad), cos = Math.cos(rad);
    const H = half * tan;
    const widthAt = (y) => Math.max(0, W - (2 * y) / tan);
    const m = meshBuilder();
    const wood = hex('#c98548'), woodDark = hex('#3d2716'), frame = hex('#171b19');
    const alongZ = (period) => (p) => [p[2], period];
    const alongX = (period) => (p) => [p[0], period];

    // земля: великий диск, що на краях розчиняється в тлі
    const R = 0.5 * Math.hypot(W + 2.4, H + BASE, L + DECK + 1.8);
    const far = R * 6;
    m.quad([-far, -BASE, far], [far, -BASE, far], [far, -BASE, -far], [-far, -BASE, -far], hex('#22352a'), MAT.ground);

    // палі під довгими сторонами й під краєм тераси
    const pile = hex('#c9552b');
    const rows = Math.max(2, Math.round(L / 2.5) + 1);
    for (let i = 0; i < rows; i++) {
      const z = zb + 0.3 + (i * (L - 0.6)) / (rows - 1);
      for (const side of [-1, 1])
        m.tube([side * (half - 0.2), -BASE, z], [side * (half - 0.2), -0.2, z], 0.11, 0.11, 0.11, 0.11, 8, pile);
    }
    const cols = Math.max(2, Math.round(W / 2.4) + 1);
    for (let i = 0; i < cols; i++) {
      const x = -half + (i * W) / (cols - 1);
      m.tube([x, -BASE, zf + DECK - 0.2], [x, -0.2, zf + DECK - 0.2], 0.11, 0.11, 0.11, 0.11, 8, pile);
    }

    // платформа будинку, тераса з дощок і сходи
    m.box(-half, -0.22, zb, half, 0, zf, woodDark);
    m.box(-half - 0.3, -0.2, zf, half + 0.3, 0, zf + DECK, hex('#9a683e'), MAT.boards, alongZ(0.14));
    const sw = Math.min(0.8, half - 0.4);
    for (let i = 1; i <= 2; i++)
      m.box(-sw, -BASE, zf + DECK + (i - 1) * 0.3, sw, -0.18 * i, zf + DECK + i * 0.3, hex('#84552f'));

    // дах: два схили завтовшки 0,22 м зі звисами спереду й ззаду; торці — дерев’яні вітрові дошки
    const t = 0.22, over = 0.3, drop = 0.25;
    const roofColor = hex('#59635d');
    const ridgeOut = [0, H + t / cos];
    for (const s of [-1, 1]) {
      const n = [s * sin, cos]; // назовні від схилу
      const down = [s * cos, -sin]; // уздовж схилу вниз
      const eaveIn = [s * half + down[0] * drop, down[1] * drop];
      const eaveOut = [eaveIn[0] + n[0] * t, eaveIn[1] + n[1] * t];
      const P = (xy, z) => [xy[0], xy[1], z];
      const z0 = zf + over, z1 = zb - over;
      m.quad(P(ridgeOut, z0), P(eaveOut, z0), P(eaveOut, z1), P(ridgeOut, z1), roofColor, MAT.roof, alongZ(0.55));
      m.quad(P([0, H], z1), P(eaveIn, z1), P(eaveIn, z0), P([0, H], z0), hex('#6b4526')); // підшивка знизу
      m.quad(P([0, H], z0), P(eaveIn, z0), P(eaveOut, z0), P(ridgeOut, z0), wood); // вітрова дошка спереду
      m.quad(P([0, H], z1), P(ridgeOut, z1), P(eaveOut, z1), P(eaveIn, z1), wood); // і ззаду
      m.quad(P(eaveIn, z0), P(eaveIn, z1), P(eaveOut, z1), P(eaveOut, z0), hex('#2c3230')); // торець звису
      // мансардні вікна — там, де під дахом є мансарда
      if (loft > 0) {
        const yb = LOFT + 0.85, yt = Math.min(LOFT + 2, H - 0.6);
        if (yt - yb >= 0.6) {
          const on = (y, z) => [s * half * (1 - y / H) + n[0] * (t + 0.03), y + n[1] * (t + 0.03), z];
          const hl = Math.min(0.55, L * 0.08);
          (loft === 1 ? [L * 0.22, -L * 0.22] : [-L * 0.25]).forEach((zc) => {
            m.quad(on(yt, zc + hl), on(yb, zc + hl), on(yb, zc - hl), on(yt, zc - hl), [1, 1, 1], MAT.glass, () => [0, 0.12]);
            const fr = 0.07;
            const onF = (y, z) => { const p = on(y, z); return [p[0] - n[0] * 0.012, p[1] - n[1] * 0.012, p[2]]; };
            m.quad(onF(yt + fr, zc + hl + fr), onF(yb - fr, zc + hl + fr), onF(yb - fr, zc - hl - fr), onF(yt + fr, zc - hl - fr), frame);
          });
        }
      }
    }
    m.box(-0.15, ridgeOut[1] - 0.06, zb - over, 0.15, ridgeOut[1] + 0.05, zf + over, hex('#5d6661')); // коник

    // фасад: скло з теплим світлом, глухі кути, імпости, двері
    const zg = zf - 0.02;
    m.tri([-half, 0, zg], [half, 0, zg], [0, H, zg], [1, 1, 1], MAT.glass, (p) => [p[0], p[1] / H]);
    const corner = half - 1.15 / tan; // далі від центру стеля нижча за 1,15 м
    const hasCorners = corner > 0.9;
    if (hasCorners)
      for (const s of [-1, 1])
        m.tri([s * half, 0, zf], [s * corner, 1.15, zf], [s * corner, 0, zf], hex('#8a5a33'), MAT.boards, alongX(0.16));
    const bar = 0.035;
    const post = (x, top) => m.box(x - bar, 0, zf - 0.01, x + bar, top, zf + 0.06, frame);
    const limit = hasCorners ? corner : half;
    for (let x = 0.55; x <= limit + 0.01; x += 1.3)
      for (const s of [-1, 1]) post(s * x, Math.max(0.2, (half - x) * tan - 0.05));
    post(0, Math.min(2.15, H - 0.6));
    if (hasCorners) for (const s of [-1, 1]) post(s * corner, 1.15);
    const rail = (y) => {
      const w = widthAt(y) / 2 - 0.03;
      if (w > 0.4) m.box(-w, y - bar, zf - 0.01, w, y + bar, zf + 0.06, frame);
    };
    if (H > 3.2) rail(2.15);
    if (H > 7.5 && loft === 0) rail(4.6);
    m.box(-half, -0.02, zf - 0.01, half, 0.07, zf + 0.07, woodDark); // поріг
    if (loft === 1 && LOFT < H - 0.5) {
      const w = widthAt(LOFT) / 2 - 0.02;
      m.box(-w, LOFT - 0.24, zf - 0.01, w, LOFT, zf + 0.05, hex('#4a2e19')); // край перекриття мансарди
    }

    // задня стіна: дерев’яна обшивка з вікнами — видно, коли обійти будинок
    m.tri([half, 0, zb], [-half, 0, zb], [0, H, zb], hex('#8a5a33'), MAT.boards, alongX(0.16));
    const lit = () => [0, 0.1];
    const pane = (x0, y0, x1, y1) => {
      m.box(x0 - 0.06, y0 - 0.06, zb - 0.04, x1 + 0.06, y1 + 0.06, zb + 0.01, frame);
      m.quad([x1, y0, zb - 0.05], [x0, y0, zb - 0.05], [x0, y1, zb - 0.05], [x1, y1, zb - 0.05], [1, 1, 1], MAT.glass, lit);
    };
    if (H > 2.9) pane(-Math.min(0.75, widthAt(2.1) / 2 - 0.3), 0.9, Math.min(0.75, widthAt(2.1) / 2 - 0.3), 2.0);
    if (loft > 0 && widthAt(LOFT + 1.55) > 1.4) pane(-0.5, LOFT + 0.7, 0.5, LOFT + 1.45);

    // людина на терасі — мірило
    const px = -Math.min(Math.max(half * 0.5, 1.2), Math.max(half - 0.5, 0.6));
    addPerson(m, px, 0, zf + DECK * 0.5);

    // Розмірні лінії. Кожен розмір має лінії з різних боків будинку, а показується лише та,
    // що з боку глядача (див. pickDims): лінію з її підписом ніколи не затуляє сам будинок.
    const ink = hex('#e9e5d8');
    const th = Math.max(0.03, R * 0.007);
    const gy = -BASE + 0.03;
    const tick = 0.22 + R * 0.01;
    const tag = (group, variant) => () => [group, variant];
    const dims = { width: {}, length: {}, height: {} };
    for (const side of [1, -1]) {
      // ширина: перед терасою (side = 1) або за задньою стіною (side = -1)
      const zw = side > 0 ? zf + DECK + 1.2 : zb - 1.5;
      m.box(-half, gy, zw - th, half, gy + th, zw + th, ink, MAT.flat, tag(1, side));
      for (const s of [-1, 1])
        m.box(s * half - th, gy, zw - tick, s * half + th, gy + th, zw + tick, ink, MAT.flat, tag(1, side));
      dims.width[side] = { mid: [0, gy, zw], a: [-half, gy, zw], b: [half, gy, zw] };
      // довжина: праворуч (side = 1) або ліворуч від будинку
      const xl = side * (half + 1.1);
      m.box(xl - th, gy, zb, xl + th, gy + th, zf, ink, MAT.flat, tag(2, side));
      for (const s of [-1, 1])
        m.box(xl - tick, gy, s * zf - th, xl + tick, gy + th, s * zf + th, ink, MAT.flat, tag(2, side));
      dims.length[side] = { mid: [xl, gy, 0], a: [xl, gy, zb], b: [xl, gy, zf] };
    }
    // висота: стійка біля одного з чотирьох кутів; код кута 0…3 = (праворуч ? 1 : 0) + (спереду ? 2 : 0)
    for (let code = 0; code < 4; code++) {
      const xh = (code & 1 ? 1 : -1) * (half + 0.9);
      const zh = code & 2 ? zf + over : zb - over;
      m.box(xh - th, 0, zh - th, xh + th, H, zh + th, ink, MAT.flat, tag(3, code));
      m.box(xh - tick, -th, zh - th, xh + tick, th, zh + th, ink, MAT.flat, tag(3, code));
      m.box(xh - tick, H - th, zh - th, xh + tick, H + th, zh + th, ink, MAT.flat, tag(3, code));
      dims.height[code] = { mid: [xh, H * 0.5, zh], a: [xh, 0, zh], b: [xh, H, zh] };
    }

    const treeStart = m.count();
    // сосни довкола: висота справжня, тож великий будинок «виростає» поруч із ними
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const greens = ['#1c3026', '#213a2c', '#182a21', '#25402f'];
    const TREES = 15;
    for (let i = 0; i < TREES; i++) {
      const a = ((i + rnd() * 0.7) / TREES) * Math.PI * 2;
      const r = Math.max(half, L / 2 + DECK) + 5.5 + rnd() * (5 + R * 0.7);
      addPine(m, Math.cos(a) * r, -BASE, Math.sin(a) * r, 9 + rnd() * 8, hex(greens[i % greens.length]));
    }

    return {
      data: m.data(),
      count: m.count(),
      treeStart,
      radius: R,
      height: H,
      target: [0, H * 0.4, DECK * 0.35],
      glow: [0, Math.min(H * 0.35, 2.4), zf + 0.7, 1.4 + W * 0.4],
      foot: [half + 0.4, (L + DECK) / 2 + 0.3, DECK / 2],
      dims,
    };
  }

  /**
   * Які розмірні лінії показувати з поточного ракурсу: завжди ті, що з боку глядача.
   * prev — попередній вибір: біля межі він не перемикається туди-сюди від найменшого руху.
   * Повертає { width: ±1 (спереду/ззаду), length: ±1 (праворуч/ліворуч), sideView, corner: 0…3 }.
   */
  function pickDims(prev, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = prev || { width: 1, length: 1, sideView: false };
    const width = c > 0.2 ? 1 : c < -0.2 ? -1 : p.width;
    const length = s > 0.2 ? 1 : s < -0.2 ? -1 : p.length;
    // стійка висоти: у ближнього торця; спереду й ззаду — з дальшого боку (поруч із фасадом,
    // не перед дахом), а коли дивимося збоку — з ближчого, інакше її сховав би будинок
    const sideView = Math.abs(c) < 0.3 ? true : Math.abs(c) > 0.5 ? false : p.sideView;
    const poleX = sideView ? length : -length;
    return { width, length, sideView, corner: (poleX > 0 ? 1 : 0) + (width > 0 ? 2 : 0) };
  }

  /* ---------- Камера ---------- */

  /** Відстань, з якої сцена радіуса radius вміщається в кадр із заданими пропорціями. */
  function fitDistance(radius, aspect) {
    const fovX = 2 * Math.atan(Math.tan(FOV / 2) * aspect);
    return radius / Math.sin(Math.min(FOV, fovX) / 2);
  }

  function multiply(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }

  /**
   * Матриця «проєкція × вид» і положення ока для стану камери {yaw, pitch, zoom}.
   * inset — частка висоти кадру внизу, зайнята кнопками: сцена зменшується й піднімається над ними.
   */
  function cameraFor(scene, view, aspect, inset) {
    const dist = fitDistance(scene.radius, aspect) / (view.zoom * (aspect < 0.9 ? 1.22 : 1.1)); // куля з запасом: підсуваємо камеру трохи ближче
    const cp = Math.cos(view.pitch);
    const t = scene.target;
    const eye = [t[0] + dist * Math.sin(view.yaw) * cp, t[1] + dist * Math.sin(view.pitch), t[2] + dist * Math.cos(view.yaw) * cp];
    // вид: lookAt(eye → target), вісь «угору» — Y
    let fx = t[0] - eye[0], fy = t[1] - eye[1], fz = t[2] - eye[2];
    const fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;
    let sx = -fz, sy = 0, sz = fx; // f × up
    const sl = Math.hypot(sx, sz) || 1;
    sx /= sl; sz /= sl;
    const ux = sy * fz - sz * fy, uy = sz * fx - sx * fz, uz = sx * fy - sy * fx;
    const viewM = new Float32Array([
      sx, ux, -fx, 0,
      sy, uy, -fy, 0,
      sz, uz, -fz, 0,
      -(sx * eye[0] + sy * eye[1] + sz * eye[2]),
      -(ux * eye[0] + uy * eye[1] + uz * eye[2]),
      fx * eye[0] + fy * eye[1] + fz * eye[2],
      1,
    ]);
    const near = Math.max(0.2, dist * 0.04), farPlane = dist + scene.radius * 14;
    const f = 1 / Math.tan(FOV / 2);
    const proj = new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (farPlane + near) / (near - farPlane), -1,
      0, 0, (2 * farPlane * near) / (near - farPlane), 0,
    ]);
    const matrix = multiply(proj, viewM);
    if (inset > 0) {
      const k = 1 - inset;
      for (let c = 0; c < 4; c++) {
        matrix[c * 4] *= k;
        matrix[c * 4 + 1] = matrix[c * 4 + 1] * k + matrix[c * 4 + 3] * inset;
      }
    }
    return { matrix, eye, dist };
  }

  /** Точка сцени → координати на екрані (частки 0…1 від лівого верхнього кута) або null, якщо позаду камери. */
  function project(matrix, p) {
    const x = matrix[0] * p[0] + matrix[4] * p[1] + matrix[8] * p[2] + matrix[12];
    const y = matrix[1] * p[0] + matrix[5] * p[1] + matrix[9] * p[2] + matrix[13];
    const w = matrix[3] * p[0] + matrix[7] * p[1] + matrix[11] * p[2] + matrix[15];
    if (w <= 0.001) return null;
    return [(x / w) * 0.5 + 0.5, 0.5 - (y / w) * 0.5];
  }

  const VIEWS = {
    default: { yaw: 0.66, pitch: 0.24 },
    front: { yaw: 0, pitch: 0.1 },
    side: { yaw: Math.PI / 2, pitch: 0.14 },
    back: { yaw: Math.PI, pitch: 0.16 },
    top: { yaw: 0.35, pitch: 1.25 },
  };

  /* ---------- Малювання ---------- */

  const VERTEX = [
    'attribute vec3 aPos; attribute vec3 aN; attribute vec3 aCol; attribute float aMat; attribute vec2 aUv;',
    'uniform mat4 uVP;',
    'varying vec3 vPos; varying vec3 vN; varying vec3 vCol; varying float vMat; varying vec2 vUv;',
    'void main(){ vPos=aPos; vN=aN; vCol=aCol; vMat=aMat; vUv=aUv; gl_Position=uVP*vec4(aPos,1.0); }',
  ].join('\n');

  const FRAGMENT = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'varying vec3 vPos; varying vec3 vN; varying vec3 vCol; varying float vMat; varying vec2 vUv;',
    'uniform vec3 uEye; uniform vec3 uBg; uniform vec4 uGlow; uniform vec3 uFoot; uniform float uR; uniform vec3 uCut; uniform vec2 uFog; uniform float uPx; uniform vec3 uDim;',
    'void main(){',
    '  vec3 V = normalize(uEye - vPos);',
    '  vec3 n = normalize(vN);',
    '  if (dot(n, V) < 0.0) n = -n;', // поверхня завжди освітлена з боку глядача
    '  float dist = length(uEye - vPos);',
    '  vec3 col = vCol;',
    '  if (vMat > 0.5 && vMat < 1.5) {', // скло: світиться зсередини, тепліше внизу
    '    float h = clamp(vUv.y, 0.0, 1.0);',
    '    vec3 warm = mix(vec3(1.0, 0.87, 0.60), vec3(0.96, 0.66, 0.30), smoothstep(0.0, 0.45, h));',
    '    warm = mix(warm, vec3(0.40, 0.25, 0.12), smoothstep(0.45, 1.0, h));',
    '    float band = fract(vUv.x * 0.5 / max(uFoot.x, 0.5) + h * 0.45 + 0.1);',
    '    warm += (smoothstep(0.20, 0.22, band) - smoothstep(0.28, 0.30, band)) * 0.09;',
    '    float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);',
    '    col = mix(warm, vec3(0.38, 0.47, 0.52), fres * 0.4);',
    '  } else if (vMat > 4.5 && vMat < 5.5) {', // розмірні лінії: без освітлення; лише ті, що з боку глядача
    '    float want = vUv.x < 1.5 ? uDim.x : (vUv.x < 2.5 ? uDim.y : uDim.z);',
    '    if (abs(vUv.y - want) > 0.25) discard;',
    '    col = vCol;',
    '  } else {',
    '    if (vMat > 1.5 && vMat < 3.5) {', // дошки й шви фальцю
    '      float f = fract(vUv.x / vUv.y);',
    '      float line = smoothstep(0.0, 0.07, f) * (1.0 - smoothstep(0.93, 1.0, f));',
    '      float seen = smoothstep(2.5, 7.0, vUv.y * uPx / dist);',
    '      col *= mix(1.0, mix(vMat > 2.5 ? 0.62 : 0.78, 1.0, line), seen);',
    '    }',
    '    float r = length(vPos.xz);',
    '    if (vMat > 3.5 && vMat < 4.5) {', // земля: м’яка тінь під будинком
    '      vec2 q = abs(vPos.xz - vec2(0.0, uFoot.z)) - uFoot.xy;',
    '      float d = length(max(q, 0.0));',
    '      col *= mix(0.42, 1.0, smoothstep(0.0, 2.2, d));',
    '    }',
    '    vec3 L = normalize(vec3(-0.5, 0.85, 0.45));',
    '    float diff = max(dot(n, L), 0.0);',
    '    vec3 amb = mix(vec3(0.34, 0.40, 0.38), vec3(0.56, 0.64, 0.68), n.y * 0.5 + 0.5);',
    '    vec3 lit = col * (amb + vec3(0.66, 0.72, 0.78) * diff);',
    '    vec3 gd = uGlow.xyz - vPos;', // тепле світло з вікон фасаду лягає на терасу, людину й землю
    '    float gl = length(gd);',
    '    float gatt = 1.25 / (1.0 + (gl * gl) / (uGlow.w * uGlow.w));',
    '    float gdiff = max(dot(n, gd / gl), 0.0) * 0.8 + 0.2;',
    '    float front = smoothstep(-0.9, 0.3, vPos.z - uGlow.z);',
    '    lit += col * vec3(1.0, 0.66, 0.30) * gatt * gdiff * front;',
    '    if (vMat > 2.5 && vMat < 3.5) {', // відблиск на металі
    '      vec3 Hh = normalize(L + V);',
    '      lit += vec3(0.20, 0.23, 0.25) * pow(max(dot(n, Hh), 0.0), 22.0);',
    '    }',
    '    col = lit;',
    '    if (vMat > 3.5 && vMat < 4.5) col = mix(col, uBg, smoothstep(uR * 1.25, uR * 3.0, r));',
    '  }',
    '  float alpha = 1.0;',
    '  if (vMat > 5.5) {', // сосни між камерою й будинком стають прозорими, щоб не затуляти його
    '    float v = dot(vPos.xz, uCut.xy);',
    '    alpha = 1.0 - smoothstep(-uR * 0.35, uR * 0.45, v) * uCut.z;',
    '    if (alpha < 0.02) discard;',
    '  }',
    '  col = mix(col, uBg, smoothstep(uFog.x, uFog.y, dist) * 0.8);',
    '  gl_FragColor = vec4(col, alpha);',
    '}',
  ].join('\n');

  /**
   * Створює переглядач на canvas. Повертає null, якщо WebGL недоступний.
   * options: background '#rrggbb', free() → чи дозволено масштаб коліщатком,
   *          inset() → скільки пікселів унизу полотна зайнято кнопками,
   *          onLabels(points) — куди поставити підписи розмірів, onInteract(), onLost().
   */
  function createViewer(canvas, options) {
    const opts = options || {};
    let gl = null;
    try {
      const attrs = { antialias: true, alpha: false, powerPreference: 'low-power' };
      gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
    } catch (error) {
      gl = null;
    }
    if (!gl) return null;

    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
      return shader;
    }
    let program, buffer;
    const uniform = {};
    function setup() {
      program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'link');
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const bytes = STRIDE * 4;
      [['aPos', 3, 0], ['aN', 3, 3], ['aCol', 3, 6], ['aMat', 1, 9], ['aUv', 2, 10]].forEach((spec) => {
        const location = gl.getAttribLocation(program, spec[0]);
        if (location < 0) return;
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, spec[1], gl.FLOAT, false, bytes, spec[2] * 4);
      });
      ['uVP', 'uEye', 'uBg', 'uGlow', 'uFoot', 'uR', 'uCut', 'uFog', 'uPx', 'uDim'].forEach((name) => {
        uniform[name] = gl.getUniformLocation(program, name);
      });
      gl.enable(gl.DEPTH_TEST);
    }
    try {
      setup();
    } catch (error) {
      return null;
    }

    const bg = hex(opts.background || '#131e19');
    const view = { yaw: VIEWS.default.yaw, pitch: VIEWS.default.pitch, zoom: 1 };
    let scene = null;
    let pick = null; // які розмірні лінії зараз показано
    let queued = 0;
    let alive = true;
    let animation = 0;
    const velocity = { yaw: 0, pitch: 0 };

    function upload() {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, scene.data, gl.DYNAMIC_DRAW);
    }
    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return canvas.clientWidth > 0 && canvas.clientHeight > 0;
    }
    function draw() {
      queued = 0;
      if (!alive || !scene || !resize()) return;
      const aspect = canvas.width / canvas.height;
      const inset = opts.inset ? clamp(opts.inset() / Math.max(1, canvas.clientHeight), 0, 0.4) : 0;
      const camera = cameraFor(scene, view, aspect, inset);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(uniform.uVP, false, camera.matrix);
      gl.uniform3fv(uniform.uEye, camera.eye);
      gl.uniform3fv(uniform.uBg, bg);
      gl.uniform4fv(uniform.uGlow, scene.glow);
      gl.uniform3fv(uniform.uFoot, scene.foot);
      gl.uniform1f(uniform.uR, scene.radius);
      gl.uniform1f(uniform.uPx, canvas.height / (2 * Math.tan(FOV / 2)));
      // дивимося згори — сосни нічого не затуляють, тож показуємо всі
      const cut = 1 - clamp((view.pitch - 0.85) / 0.3, 0, 1);
      gl.uniform3f(uniform.uCut, Math.sin(view.yaw), Math.cos(view.yaw), cut);
      gl.uniform2f(uniform.uFog, camera.dist + scene.radius * 0.8, camera.dist + scene.radius * 5.5);
      pick = pickDims(pick, view.yaw);
      gl.uniform3f(uniform.uDim, pick.width, pick.length, pick.corner);
      // спершу все непрозоре, потім сосни: ті, що опинилися перед будинком, тануть
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, scene.treeStart);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, scene.treeStart, scene.count - scene.treeStart);
      if (opts.onLabels) {
        // Підпис стоїть рівно посередині своєї лінії — тієї самої, яку щойно намальовано
        const shown = {
          width: scene.dims.width[pick.width],
          length: scene.dims.length[pick.length],
          height: scene.dims.height[pick.corner],
        };
        const cw = canvas.clientWidth, ch = canvas.clientHeight;
        const points = {};
        Object.keys(shown).forEach((key) => {
          const line = shown[key];
          const p = project(camera.matrix, line.mid);
          const a = project(camera.matrix, line.a), b = project(camera.matrix, line.b);
          // лінію видно майже з торця — число біля неї нічого не скаже, тож підпис ховаємо
          const readable = a && b && Math.hypot((a[0] - b[0]) * cw, (a[1] - b[1]) * ch) > 36;
          points[key] = p && readable && p[0] > 0.04 && p[0] < 0.96 && p[1] > 0.04 && p[1] < 0.97 - inset
            ? [p[0] * cw, p[1] * ch]
            : null;
        });
        opts.onLabels(points);
      }
    }
    function request() {
      if (!queued && alive) queued = requestAnimationFrame(draw);
    }
    function stopMotion() {
      cancelAnimationFrame(animation);
      animation = 0;
      velocity.yaw = velocity.pitch = 0;
    }
    function animateTo(target, ms) {
      stopMotion();
      const from = { yaw: view.yaw, pitch: view.pitch, zoom: view.zoom };
      // найкоротшим шляхом по колу
      let delta = (target.yaw - from.yaw) % (Math.PI * 2);
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      const start = performance.now();
      const step = (now) => {
        const k = clamp((now - start) / ms, 0, 1);
        const e = 1 - Math.pow(1 - k, 3);
        view.yaw = from.yaw + delta * e;
        view.pitch = from.pitch + (target.pitch - from.pitch) * e;
        view.zoom = from.zoom + ((target.zoom || 1) - from.zoom) * e;
        request();
        animation = k < 1 ? requestAnimationFrame(step) : 0;
      };
      animation = requestAnimationFrame(step);
    }
    function glide() {
      const step = () => {
        view.yaw += velocity.yaw;
        view.pitch = clamp(view.pitch + velocity.pitch, 0.02, 1.45);
        velocity.yaw *= 0.92;
        velocity.pitch *= 0.88;
        request();
        animation = Math.abs(velocity.yaw) + Math.abs(velocity.pitch) > 0.0006 ? requestAnimationFrame(step) : 0;
      };
      animation = requestAnimationFrame(step);
    }

    /* Жести: один палець або миша — обертання, два пальці — масштаб */
    const pointers = new Map();
    let pinch = 0;
    const spread = () => {
      const p = Array.from(pointers.values());
      return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    };
    const touched = () => {
      if (opts.onInteract) opts.onInteract();
    };
    function down(event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      stopMotion();
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        /* вказівник уже зник */
      }
      if (pointers.size === 2) pinch = spread();
      canvas.classList.add('is-grabbing');
    }
    function move(event) {
      const p = pointers.get(event.pointerId);
      if (!p) return;
      const dx = event.clientX - p.x, dy = event.clientY - p.y;
      p.x = event.clientX;
      p.y = event.clientY;
      if (pointers.size === 1) {
        velocity.yaw = -dx * 0.008;
        velocity.pitch = dy * 0.006;
        view.yaw += velocity.yaw;
        view.pitch = clamp(view.pitch + velocity.pitch, 0.02, 1.45);
        if (Math.abs(dx) + Math.abs(dy) > 1) touched();
      } else if (pointers.size === 2) {
        const now = spread();
        if (pinch > 0) view.zoom = clamp((view.zoom * now) / pinch, 0.6, 2.4);
        pinch = now;
        touched();
      }
      request();
    }
    function up(event) {
      if (!pointers.delete(event.pointerId)) return;
      try {
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      } catch (error) {
        /* вказівник уже зник */
      }
      if (pointers.size) {
        velocity.yaw = velocity.pitch = 0;
        return;
      }
      canvas.classList.remove('is-grabbing');
      const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (event.type === 'pointerup' && !calm && Math.abs(velocity.yaw) + Math.abs(velocity.pitch) > 0.004) glide();
      else velocity.yaw = velocity.pitch = 0;
    }
    function wheel(event) {
      // на сторінці коліщатко гортає сторінку; масштаб — лише на весь екран або з Ctrl
      if (!(opts.free && opts.free()) && !event.ctrlKey) return;
      event.preventDefault();
      stopMotion();
      view.zoom = clamp(view.zoom * Math.exp(-event.deltaY * 0.0015), 0.6, 2.4);
      touched();
      request();
    }
    function key(event) {
      const turn = { ArrowLeft: [0.14, 0], ArrowRight: [-0.14, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[event.key];
      if (turn) {
        event.preventDefault();
        stopMotion();
        view.yaw += turn[0];
        view.pitch = clamp(view.pitch + turn[1], 0.02, 1.45);
      } else if (event.key === '+' || event.key === '=') view.zoom = clamp(view.zoom * 1.15, 0.6, 2.4);
      else if (event.key === '-') view.zoom = clamp(view.zoom / 1.15, 0.6, 2.4);
      else if (event.key === '0') return api.setView('default', true);
      else return;
      touched();
      request();
    }
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('keydown', key);
    canvas.addEventListener('dblclick', () => api.setView('default', true));
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      alive = false;
      stopMotion();
      if (opts.onLost) opts.onLost();
    });
    const observer = 'ResizeObserver' in window ? new ResizeObserver(request) : null;
    if (observer) observer.observe(canvas);
    else window.addEventListener('resize', request);

    const api = {
      setScene(next) {
        scene = next;
        upload();
        request();
      },
      setView(name, animated) {
        const target = VIEWS[name] || VIEWS.default;
        if (animated) animateTo({ yaw: target.yaw, pitch: target.pitch, zoom: 1 }, 650);
        else {
          stopMotion();
          view.yaw = target.yaw;
          view.pitch = target.pitch;
          view.zoom = 1;
          request();
        }
      },
      /** Короткий поворот-запрошення: модель докручується до звичного ракурсу. */
      intro() {
        stopMotion();
        view.yaw = VIEWS.default.yaw + 1.1;
        view.pitch = 0.42;
        animateTo({ yaw: VIEWS.default.yaw, pitch: VIEWS.default.pitch, zoom: 1 }, 1700);
      },
      resetZoom() {
        view.zoom = 1;
        request();
      },
      render: request,
      getView: () => ({ yaw: view.yaw, pitch: view.pitch, zoom: view.zoom }),
      isAlive: () => alive,
    };
    return api;
  }

  return { buildScene, createViewer, cameraFor, fitDistance, project, pickDims, VIEWS, STRIDE, MAT };
});
