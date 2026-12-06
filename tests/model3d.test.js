// Тривимірна модель: сцена складається без браузера, тож її геометрію й камеру можна перевірити тут.
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../site/js/lib.js');
const m3d = require('../site/js/model3d.js');

const scene = (input) => m3d.buildScene(lib.aframeGeometry(input));
const S = m3d.STRIDE;

/** Межі вершин обраного набору матеріалів. */
function bounds(sc, materials) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < sc.count; i++) {
    if (!materials.includes(sc.data[i * S + 9])) continue;
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], sc.data[i * S + k]);
      max[k] = Math.max(max[k], sc.data[i * S + k]);
    }
  }
  return { min, max };
}

test('Сцена складається для будь-яких розмірів і не містить зіпсованих чисел', () => {
  for (const width of [3, 6, 9, 14, 20])
    for (const length of [3, 8, 40])
      for (const angle of [45, 60, 75])
        for (const loft of [0, 0.5, 1]) {
          const sc = scene({ width, length, angle, loft });
          assert.equal(sc.data.length, sc.count * S);
          assert.equal(sc.count % 3, 0, 'лише цілі трикутники');
          assert.ok(sc.count > 3000 && sc.count < 40000, 'розумна кількість вершин: ' + sc.count);
          assert.ok(sc.treeStart > 0 && sc.treeStart < sc.count && sc.treeStart % 3 === 0);
          for (let i = 0; i < sc.data.length; i++)
            if (!Number.isFinite(sc.data[i])) assert.fail('NaN у вершині ' + Math.floor(i / S) + ' для ' + [width, length, angle, loft]);
        }
});

test('Модель має саме ті розміри, що задано', () => {
  const g = lib.aframeGeometry({ width: 7, length: 11, angle: 62, loft: 0.5 });
  const sc = m3d.buildScene(g);
  // скляний фасад: від краю до краю основи й до коника
  const glass = bounds(sc, [m3d.MAT.glass]);
  assert.ok(Math.abs(glass.max[0] - 3.5) < 0.01 && Math.abs(glass.min[0] + 3.5) < 0.01);
  assert.ok(Math.abs(sc.height - 3.5 * Math.tan((62 * Math.PI) / 180)) < 1e-9);
  // покрівля накриває всю довжину зі звисами й піднімається трохи вище коника
  const roof = bounds(sc, [m3d.MAT.roof]);
  assert.ok(roof.max[2] >= 5.5 && roof.max[2] <= 6 && roof.min[2] <= -5.5 && roof.min[2] >= -6);
  assert.ok(roof.max[1] > sc.height && roof.max[1] < sc.height + 0.8);
  // розмірні лінії збігаються з розмірами будинку
  const lines = bounds(sc, [m3d.MAT.flat]);
  assert.ok(lines.max[1] >= sc.height && lines.max[1] < sc.height + 0.3, 'висотна лінія сягає коника');
  assert.ok(lines.min[2] <= -5.5 && lines.max[0] > 3.5, 'лінії довжини й ширини на місці');
});

test('Сосни стоять поза будинком, а в буфері йдуть останніми', () => {
  const sc = scene({ width: 9, length: 12, angle: 60, loft: 1 });
  for (let i = 0; i < sc.count; i++) {
    const isTree = sc.data[i * S + 9] === m3d.MAT.tree;
    assert.equal(isTree, i >= sc.treeStart, 'вершина ' + i);
    if (isTree) {
      const x = sc.data[i * S], z = sc.data[i * S + 2];
      // стовбури й хвоя не заходять на будинок із терасою
      assert.ok(Math.abs(x) > 4.5 || z > 8 || z < -6, 'сосна на будинку: ' + x + ', ' + z);
    }
  }
});

test('Більший будинок — більша сцена, і камера відходить далі', () => {
  const small = scene({ width: 5, length: 6, angle: 60, loft: 0 });
  const big = scene({ width: 15, length: 30, angle: 60, loft: 1 });
  assert.ok(big.radius > small.radius * 2);
  assert.ok(m3d.fitDistance(big.radius, 1.25) > m3d.fitDistance(small.radius, 1.25));
  // у вузькому кадрі камера далі, ніж у широкому
  assert.ok(m3d.fitDistance(small.radius, 0.5) > m3d.fitDistance(small.radius, 1.25));
});

test('Камера дивиться на будинок: центр сцени — у центрі кадру, увесь будинок у кадрі', () => {
  for (const input of [{ width: 6, length: 8, angle: 60, loft: 0.5 }, { width: 20, length: 40, angle: 75, loft: 1 }, { width: 3, length: 3, angle: 45, loft: 0 }]) {
    const sc = scene(input);
    for (const name of Object.keys(m3d.VIEWS))
      for (const aspect of [0.5, 1.25, 2]) {
        const view = Object.assign({ zoom: 1 }, m3d.VIEWS[name]);
        const camera = m3d.cameraFor(sc, view, aspect);
        const center = m3d.project(camera.matrix, sc.target);
        assert.ok(Math.abs(center[0] - 0.5) < 1e-4 && Math.abs(center[1] - 0.5) < 1e-4, name);
        // кути будинку й коник видно з будь-якого ракурсу
        const h = input.width / 2, l = input.length / 2;
        for (const corner of [[-h, 0, l], [h, 0, l], [-h, 0, -l], [h, 0, -l], [0, sc.height, l], [0, sc.height, -l]]) {
          const p = m3d.project(camera.matrix, corner);
          assert.ok(p && p[0] > -0.02 && p[0] < 1.02 && p[1] > -0.02 && p[1] < 1.02, name + ' ' + aspect + ' ' + corner + ' → ' + p);
        }
      }
  }
});

test('Точка позаду камери не потрапляє на екран', () => {
  const sc = scene({ width: 6, length: 8, angle: 60, loft: 0 });
  const camera = m3d.cameraFor(sc, { yaw: 0, pitch: 0.2, zoom: 1 }, 1.25);
  const behind = [camera.eye[0], camera.eye[1], camera.eye[2] + 5];
  assert.equal(m3d.project(camera.matrix, behind), null);
});

test('Розмірні лінії є з кожного боку будинку, а підпис стоїть рівно посередині своєї лінії', () => {
  const g = lib.aframeGeometry({ width: 7, length: 11, angle: 62, loft: 0 });
  const sc = m3d.buildScene(g);
  const mid = (line) => line.a.map((v, i) => (v + line.b[i]) / 2);
  const close = (p, q) => p.every((v, i) => Math.abs(v - q[i]) < 1e-9);
  for (const side of [1, -1]) {
    const w = sc.dims.width[side], l = sc.dims.length[side];
    assert.ok(close(w.mid, mid(w)) && close(l.mid, mid(l)));
    assert.equal(w.b[0] - w.a[0], 7, 'лінія ширини має довжину саме в ширину будинку');
    assert.equal(l.b[2] - l.a[2], 11, 'лінія довжини — у довжину будинку');
    assert.ok(Math.sign(w.mid[2]) === side && Math.abs(w.mid[2]) > 5.5, 'ширина — поза будинком, спереду або ззаду');
    assert.ok(Math.sign(l.mid[0]) === side && Math.abs(l.mid[0]) > 3.5, 'довжина — поза будинком, праворуч або ліворуч');
  }
  for (let code = 0; code < 4; code++) {
    const h = sc.dims.height[code];
    assert.ok(close(h.mid, mid(h)));
    assert.ok(Math.abs(h.b[1] - h.a[1] - sc.height) < 1e-9, 'стійка — на всю висоту до коника');
    assert.equal(Math.sign(h.mid[0]), code & 1 ? 1 : -1);
    assert.equal(Math.sign(h.mid[2]), code & 2 ? 1 : -1);
  }
});

test('З будь-якого ракурсу показано лінії з боку глядача — будинок їх не затуляє', () => {
  const sc = scene({ width: 6, length: 8, angle: 60, loft: 0.5 });
  let pick = null;
  for (let step = 0; step <= 720; step++) {
    const yaw = (step / 360) * Math.PI * 2 - Math.PI * 2; // два повні оберти в обидва боки від нуля
    pick = m3d.pickDims(pick, yaw);
    const eye = [Math.sin(yaw), Math.cos(yaw)]; // напрямок від будинку до камери, у плані
    const w = sc.dims.width[pick.width].mid, l = sc.dims.length[pick.length].mid;
    // лінія або з боку камери, або майже збоку від неї (тоді її й так видно повз будинок)
    assert.ok(w[2] * eye[1] > -0.21 * Math.abs(w[2]), 'ширина за будинком при ' + step);
    assert.ok(l[0] * eye[0] > -0.21 * Math.abs(l[0]), 'довжина за будинком при ' + step);
    const h = sc.dims.height[pick.corner].mid;
    assert.equal(Math.sign(h[2]), pick.width, 'стійка висоти — біля того ж торця, що й лінія ширини');
    assert.ok([0, 1, 2, 3].includes(pick.corner));
  }
});

test('Біля межі вибір ліній не смикається туди-сюди', () => {
  // камера рівно збоку (cos ≈ 0): дрібні коливання кута не перемикають лінію ширини
  // підходимо збоку спереду й зупиняємося рівно збоку — далі лише дрібне тремтіння
  let pick = m3d.pickDims(m3d.pickDims(null, Math.PI / 2 - 0.5), Math.PI / 2);
  const first = pick.width;
  let switches = 0;
  for (let i = 0; i < 200; i++) {
    const next = m3d.pickDims(pick, Math.PI / 2 + Math.sin(i) * 0.15);
    if (next.width !== pick.width || next.corner !== pick.corner) switches++;
    pick = next;
  }
  assert.equal(pick.width, first);
  assert.equal(switches, 0);
  // а справжній поворот на інший бік — перемикає
  assert.equal(m3d.pickDims(pick, Math.PI).width, -1);
  assert.equal(m3d.pickDims(pick, 0).width, 1);
  assert.equal(m3d.pickDims(null, -Math.PI / 2).length, -1);
});

test('Відступ під кнопки зменшує й піднімає кадр, не спотворюючи його', () => {
  const sc = scene({ width: 6, length: 8, angle: 60, loft: 0 });
  const view = Object.assign({ zoom: 1 }, m3d.VIEWS.default);
  const plain = m3d.cameraFor(sc, view, 1.25);
  const inset = m3d.cameraFor(sc, view, 1.25, 0.2);
  const center = m3d.project(inset.matrix, sc.target);
  assert.ok(Math.abs(center[0] - 0.5) < 1e-4, 'по горизонталі центр на місці');
  assert.ok(Math.abs(center[1] - 0.4) < 1e-4, 'по вертикалі центр піднято на половину відступу');
  // будь-яка точка лишається вище за смугу кнопок, якщо була в кадрі
  for (const p of [[-3, 0, 4], [3, 0, -4], [0, sc.height, 0], [3, -0.5, 6]]) {
    const a = m3d.project(plain.matrix, p), b = m3d.project(inset.matrix, p);
    assert.ok(Math.abs((b[0] - 0.5) - (a[0] - 0.5) * 0.8) < 1e-4);
    assert.ok(Math.abs(b[1] - a[1] * 0.8) < 1e-4);
  }
});
