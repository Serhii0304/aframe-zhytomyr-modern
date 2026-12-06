// Логіка без браузера: телефони й посилання, геометрія А-фрейму, математика перегляду фото.
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../site/js/lib.js');

test('Українські номери зводяться до одного запису, зіпсовані — відхиляються', () => {
  for (const phone of [
    '0970864989',
    '+380970864989',
    '380970864989',
    '+380 (97) 086-49-89',
    '097 086 49 89',
    '  097-086-49-89 ',
  ])
    assert.equal(lib.normalizePhone(phone), '+380970864989', phone);
  for (const phone of [
    '',
    null,
    undefined,
    '097',
    '+0970864989',
    '++380970864989',
    '38+0970864989',
    '+380970864989123',
    'call 0970864989',
    '0970864989 ext 4',
    '1234567890',
  ])
    assert.equal(lib.normalizePhone(phone), null, String(phone));
});

test('Номер показується звично для українського читача', () => {
  assert.equal(lib.formatPhone('+380970864989'), '097 086 49 89');
  assert.equal(lib.formatPhone('0970864989'), '097 086 49 89');
});

test('Viber на Android відкривається через intent із поверненням на сайт', () => {
  const fallback = 'https://example.test/aframe/#contact';
  const link = lib.viberLink('+380970864989', 'Mozilla/5.0 (Linux; Android 15)', fallback);
  assert.ok(link.startsWith('intent://chat?number=%2B380970864989#Intent;'));
  assert.ok(link.includes('package=com.viber.voip;'));
  assert.ok(link.includes('S.browser_fallback_url=' + encodeURIComponent(fallback) + ';end'));
});

test('На iPhone та комп’ютері лишається пряма схема Viber', () => {
  for (const agent of ['iPhone OS 18', 'Macintosh', 'Windows NT 10.0', '', undefined])
    assert.equal(
      lib.viberLink('+380970864989', agent, 'https://example.test'),
      'viber://chat?number=%2B380970864989',
    );
});

test('Чернетка повідомлення кодується і не ламає посилання', () => {
  const text = 'Добрий день!\nПлоща: 60 м² & тераса #1';
  const viber = lib.viberLink('+380970864989', 'iPhone', '', text);
  assert.ok(viber.startsWith('viber://chat?number=%2B380970864989&draft='));
  assert.equal(decodeURIComponent(viber.split('&draft=')[1]), text);
  const android = lib.viberLink('+380970864989', 'Android', 'https://x.test/#contact', text);
  assert.ok(android.includes('&draft=' + encodeURIComponent(text) + '#Intent;'));
  const telegram = lib.telegramLink('+380970864989', text);
  assert.ok(telegram.startsWith('https://t.me/+380970864989?text='));
  assert.equal(decodeURIComponent(telegram.split('?text=')[1]), text);
  assert.equal(lib.telegramLink('+380970864989'), 'https://t.me/+380970864989');
});

test('Текст заявки містить лише заповнені поля', () => {
  const text = lib.composeLead({
    name: 'Олена',
    phone: '+380971234567',
    type: 'Будинок А-фрейм',
    area: '60',
    location: '',
    note: '  ',
  });
  assert.deepEqual(text.split('\n'), [
    'Добрий день! Хочу обговорити будівництво.',
    'Що будуємо: Будинок А-фрейм',
    'Орієнтовна площа: 60 м²',
    'Ім’я: Олена',
    'Телефон: +380971234567',
  ]);
  assert.equal(lib.composeLead({}).split('\n').length, 1);
});

test('Геометрія А-фрейму: рівносторонній переріз 6 × 8 м', () => {
  const g = lib.aframeGeometry({ width: 6, length: 8, angle: 60, loft: 0.5 });
  assert.equal(g.ridge, 5.2); // 3 · tan 60°
  assert.equal(g.rafter, 6); // сторона рівностороннього трикутника
  assert.equal(g.roofArea, 96); // два схили 6 × 8
  assert.equal(g.groundFloor, 48);
  assert.equal(g.standingWidth, 3.8); // 6 − 2·1,9 / tan 60°
  assert.equal(g.loftWidth, 2.9);
  assert.equal(g.loftFloor, 11.5); // 2,88 м × половина довжини
  assert.equal(g.totalFloor, 60);
  assert.equal(g.loftUsable, true);
});

test('Геометрія: мансарда вимикається, а значення поза межами обрізаються', () => {
  const none = lib.aframeGeometry({ width: 6, length: 8, angle: 60, loft: 0 });
  assert.equal(none.loftFloor, 0);
  assert.equal(none.totalFloor, 48);
  assert.equal(none.loftUsable, false);
  const clamped = lib.aframeGeometry({ width: 99, length: -3, angle: 10, loft: 7 });
  assert.equal(clamped.width, lib.LIMITS.width.max);
  assert.equal(clamped.length, lib.LIMITS.length.min);
  assert.equal(clamped.angle, lib.LIMITS.angle.min);
  assert.equal(clamped.loft, 0.5);
  const junk = lib.aframeGeometry({ width: 'abc', length: undefined, angle: null });
  assert.ok(Number.isFinite(junk.ridge) && junk.ridge > 0);
});

test('Геометрія: ширший і крутіший дах дає більше простору, ніколи не від’ємного', () => {
  let previous = 0;
  for (let width = 5; width <= 9; width += 0.5) {
    const g = lib.aframeGeometry({ width, length: 8, angle: 60, loft: 1 });
    assert.ok(g.totalFloor > previous, 'площа зростає з шириною');
    previous = g.totalFloor;
  }
  for (let width = 5; width <= 9; width += 0.5)
    for (let angle = 55; angle <= 65; angle++)
      for (const loft of [0, 0.5, 1]) {
        const g = lib.aframeGeometry({ width, length: 6, angle, loft });
        for (const key of ['groundStanding', 'loftFloor', 'loftStanding', 'standingWidth', 'loftWidth', 'loftStandingWidth'])
          assert.ok(g[key] >= 0, key);
        assert.ok(g.loftFloor <= g.groundFloor);
        assert.ok(g.loftStandingWidth <= g.loftWidth && g.loftWidth <= g.standingWidth);
      }
  const narrow = lib.aframeGeometry({ width: 5, length: 6, angle: 55, loft: 1 });
  assert.equal(narrow.loftUsable, false); // на вузькій основі мансарда затісна
});

test('Розміри, вписані цифрами: кома чи крапка, з одиницею чи без', () => {
  assert.equal(lib.parseDecimal('6,5'), 6.5);
  assert.equal(lib.parseDecimal('6.5'), 6.5);
  assert.equal(lib.parseDecimal(' 12 '), 12);
  assert.equal(lib.parseDecimal('7,25 м'), 7.25);
  assert.equal(lib.parseDecimal('60°'), 60);
  assert.equal(lib.parseDecimal('6.'), 6, 'число ще набирають');
  for (const junk of ['', 'abc', '-5', '6,5,2', '1e3', '6x8', null, undefined])
    assert.ok(Number.isNaN(lib.parseDecimal(junk)), String(junk));
});

test('Цифрами можна задати більший будинок, ніж повзунком', () => {
  for (const key of ['width', 'length', 'angle']) {
    const limits = lib.LIMITS[key];
    assert.ok(limits.min < limits.slider.min && limits.slider.max < limits.max, key);
  }
  const big = lib.aframeGeometry({ width: 14, length: 30, angle: 62, loft: 1 });
  assert.equal(big.width, 14);
  assert.equal(big.length, 30);
  assert.equal(big.groundFloor, 420);
  assert.equal(big.ridge, 13.2); // 7 · tan 62°
  assert.equal(big.extraLevel, true, 'над мансардою вміщається ще один рівень');
  assert.equal(lib.aframeGeometry({ width: 6, length: 8, angle: 60, loft: 1 }).extraLevel, false);
  const odd = lib.aframeGeometry({ width: 7.333, length: 9.999, angle: 61.26, loft: 0 });
  assert.deepEqual([odd.width, odd.length, odd.angle], [7.33, 10, 61.3], 'довільні числа округлюються');
});

test('Опис для заявки пишеться з комою як десятковим знаком', () => {
  const g = lib.aframeGeometry({ width: 6.5, length: 8, angle: 60, loft: 0.5 });
  const text = lib.describeAframe(g);
  assert.ok(text.startsWith('А-фрейм 6,5 × 8 м, кут схилу 60°, мансарда над половиною'));
  assert.ok(!/\d\.\d/.test(text), 'без крапки в числах');
});

test('Фото вписується у вікно без спотворень', () => {
  assert.deepEqual(lib.fitPhoto({ width: 1200, height: 1600 }, { width: 375, height: 600 }), {
    width: 375,
    height: 500,
  });
  assert.deepEqual(lib.fitPhoto({ width: 1600, height: 940 }, { width: 800, height: 900 }), {
    width: 800,
    height: 470,
  });
  assert.deepEqual(lib.fitPhoto({ width: 0, height: 10 }, { width: 100, height: 100 }), {
    width: 0,
    height: 0,
  });
});

test('Збільшене фото не виїжджає за край, а при 100% стоїть по центру', () => {
  const image = { width: 375, height: 500 },
    viewport = { width: 375, height: 600 };
  assert.deepEqual(lib.constrainView({ scale: 1, x: 80, y: -40 }, image, viewport), {
    scale: 1,
    x: 0,
    y: 0,
  });
  const zoomed = lib.constrainView({ scale: 2, x: 9999, y: -9999 }, image, viewport);
  assert.equal(zoomed.x, 187.5); // (375·2 − 375) / 2
  assert.equal(zoomed.y, -200); // (500·2 − 600) / 2
  assert.equal(lib.constrainView({ scale: 99, x: 0, y: 0 }, image, viewport).scale, lib.MAX_ZOOM);
  assert.equal(lib.constrainView({ scale: 0.2, x: 0, y: 0 }, image, viewport).scale, 1);
});

test('Масштабування тримає точку під пальцями на місці', () => {
  const image = { width: 800, height: 600 },
    viewport = { width: 800, height: 600 };
  const point = { x: 120, y: -80 };
  const view = lib.zoomPhoto(lib.INITIAL_VIEW, 2, point, point, image, viewport);
  // точка фото, що була під пальцем: (point − зсув) / масштаб — та сама до і після
  assert.equal((point.x - view.x) / view.scale, point.x);
  assert.equal((point.y - view.y) / view.scale, point.y);
  const back = lib.zoomPhoto(view, 1, point, point, image, viewport);
  assert.deepEqual(back, { scale: 1, x: 0, y: 0 });
});

test('Коліщатко й тачпад дають однаковий крок і не виходять за межі', () => {
  assert.equal(lib.wheelZoomScale(2, 16, 0, 600), lib.wheelZoomScale(2, 1, 1, 600));
  assert.equal(lib.wheelZoomScale(2, 120, 0, 600), lib.wheelZoomScale(2, 0.2, 2, 600));
  assert.equal(lib.wheelZoomScale(1, 100, 0, 600), 1);
  assert.equal(lib.wheelZoomScale(4, -100, 0, 600), 4);
  assert.ok(lib.wheelZoomScale(2, -9999, 0, 600) <= 4);
});

test('Свайп: гортання, закриття і випадкові рухи', () => {
  const viewport = { width: 390, height: 700 };
  assert.equal(lib.swipeOutcome(-200, 10, 400, viewport), 'next');
  assert.equal(lib.swipeOutcome(200, -10, 400, viewport), 'previous');
  assert.equal(lib.swipeOutcome(-50, 5, 120, viewport), 'next', 'швидкий короткий змах');
  assert.equal(lib.swipeOutcome(-50, 5, 600, viewport), null, 'повільний короткий рух');
  assert.equal(lib.swipeOutcome(10, 220, 400, viewport), 'close');
  assert.equal(lib.swipeOutcome(10, -220, 400, viewport), null, 'вгору не закриває');
  assert.equal(lib.swipeOutcome(120, 120, 400, viewport), null, 'діагональ — не жест');
  assert.equal(lib.swipeOutcome(0, 0, 50, viewport), null);
});
