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
  // підписи розмірів — перед камерою і в кадрі
  for (const key of ['width', 'length', 'height']) assert.ok(m3d.project(camera.matrix, sc.labels[key]), key);
});
