// Перевірка самої сторінки: усі файли на місці, посилання живі, контакти правильні,
// чужі фото не повернулися. Запускається перед кожною публікацією.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..', 'site');
const ORIGIN = 'https://serhii0304.github.io/aframe-zhytomyr-modern/';
const PHONE = '+380970864989';
const EMAIL = 'Avessalom7@gmail.com';
const read = (file) => fs.readFileSync(path.join(SITE, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(SITE, file));
const html = read('index.html');
const css = read('css/site.css');
const attrs = (name) => [...html.matchAll(new RegExp('\\s' + name + '="([^"]*)"', 'g'))].map((m) => m[1]);
const isLocal = (url) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url);

test('Сторінка українська, з назвою, описом і одним заголовком першого рівня', () => {
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('<html lang="uk"'));
  assert.ok(/<title>[^<]{20,}<\/title>/.test(html));
  const description = html.match(/<meta\s+name="description"\s+content="([^"]+)"/);
  assert.ok(description && description[1].length >= 80 && description[1].length <= 200);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.ok(html.includes('viewport-fit=cover'), 'враховано вирізи екрана телефона');
});

test('Усі локальні файли, на які посилається сторінка, існують', () => {
  const urls = new Set([...attrs('src'), ...attrs('href')].filter(isLocal));
  for (const set of [...attrs('srcset'), ...attrs('imagesrcset')])
    for (const part of set.split(',')) urls.add(part.trim().split(/\s+/)[0]);
  assert.ok(urls.size > 40, 'знайдено замало посилань — змінився формат сторінки?');
  for (const url of urls) assert.ok(exists(url.split(/[?#]/)[0]), 'немає файла: ' + url);
});

test('Стилі посилаються лише на наявні файли', () => {
  for (const match of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    if (match[1].startsWith('data:')) continue;
    assert.ok(fs.existsSync(path.join(SITE, 'css', match[1])), 'немає файла: ' + match[1]);
  }
});

test('Кожне посилання на розділ веде до наявного розділу, id не повторюються', () => {
  const ids = attrs('id');
  assert.equal(new Set(ids).size, ids.length, 'повтор id: ' + ids.filter((id, i) => ids.indexOf(id) !== i));
  for (const href of attrs('href').filter((url) => url.startsWith('#')))
    assert.ok(ids.includes(href.slice(1)), 'немає розділу ' + href);
  for (const target of [...attrs('data-open'), ...attrs('for'), ...attrs('aria-labelledby')])
    assert.ok(ids.includes(target), 'немає елемента #' + target);
  for (const match of html.matchAll(/<use href="#([^"]+)"/g))
    assert.ok(html.includes('<symbol id="' + match[1] + '"'), 'немає значка ' + match[1]);
});

test('Кожне фото має опис і розміри — сторінка не «стрибає» під час завантаження', () => {
  const images = html.match(/<img\b[^>]*>/g) || [];
  assert.ok(images.length >= 15);
  for (const tag of images) {
    if (tag.includes('id="viewer-img"')) continue; // заповнюється під час перегляду
    assert.ok(/\salt="[^"]{8,}"/.test(tag), 'немає опису: ' + tag.slice(0, 90));
    assert.ok(/\swidth="\d+"/.test(tag) && /\sheight="\d+"/.test(tag), 'немає розмірів: ' + tag.slice(0, 90));
  }
  // усе, що нижче першого екрана, вантажиться відкладено; фото першого екрана — одразу
  const lazy = images.filter((tag) => tag.includes('loading="lazy"')).length;
  assert.equal(lazy, images.length - 2);
  assert.ok(/<img[^>]*class="house-photo"[^>]*fetchpriority="high"/s.test(html));
});

test('Галерея — лише 10 власних фото бригади, розміри записано правильно', () => {
  const shots = html.match(/<a class="shot"[^>]*>/g) || [];
  assert.equal(shots.length, 10);
  const count = {};
  for (const tag of shots) {
    const get = (name) => (tag.match(new RegExp(name + '="([^"]*)"')) || [])[1];
    count[get('data-category')] = (count[get('data-category')] || 0) + 1;
    assert.ok(get('data-title') && get('data-note'));
    assert.ok(Number(get('data-w')) > 600 && Number(get('data-h')) > 600);
    assert.ok(/^images\/[a-z0-9-]+\.webp$/.test(get('href')));
    for (const suffix of ['', '-360', '-600'])
      assert.ok(exists(get('href').replace('.webp', suffix + '.webp')), get('href') + suffix);
  }
  assert.deepEqual(count, { aframe: 4, house: 3, interior: 3 });
  // Знімки з інтернету прибрано в жовтні 2026: на рекламному сайті це ризик щодо прав
  for (const name of ['hero.webp', 'frame-1', 'frame-2', 'frame-3', 'model-3d', 'model-red', 'dusk-vertical', 'house-deck'])
    assert.ok(!html.includes('images/' + name), 'повернулося чуже фото: ' + name);
});

test('Візуалізації ШІ підписані як візуалізації', () => {
  assert.ok(html.includes('Візуалізація, не фото об’єкта'));
  assert.ok(html.includes('Концептуальна візуалізація · не фото виконаного об’єкта'));
  // на першому екрані — справжній об’єкт, а не ілюстрація
  assert.ok(/class="house-photo"[\s\S]{0,200}hero-aframe\.webp/.test(html));
});

test('Контакти однакові всюди: дзвінок, Viber, Telegram, пошта', () => {
  const tel = attrs('href').filter((url) => url.startsWith('tel:'));
  assert.ok(tel.length >= 6);
  for (const url of tel) assert.equal(url, 'tel:' + PHONE);
  assert.ok(html.includes('https://t.me/' + PHONE), 'Telegram працює і без скриптів');
  assert.ok(html.includes('viber://chat?number=' + encodeURIComponent(PHONE)), 'Viber працює і без скриптів');
  assert.ok(html.includes('mailto:' + EMAIL));
  assert.ok(html.includes('action="https://formsubmit.co/' + EMAIL + '"'), 'форма надсилається і без скриптів');
  for (const tag of html.match(/<a\b[^>]*target="_blank"[^>]*>/g) || [])
    assert.ok(tag.includes('rel="noopener noreferrer"'), tag.slice(0, 80));
  const js = read('js/site.js');
  assert.ok(js.includes("'" + PHONE + "'") && js.includes("'" + EMAIL + "'"));
});

test('Форма: підписи, підказки клавіатури, згода', () => {
  for (const id of ['f-name', 'f-phone', 'f-type', 'f-area', 'f-location', 'f-note', 'f-consent'])
    assert.ok(html.includes('<label for="' + id + '"'), 'немає підпису для ' + id);
  assert.ok(/id="f-phone"[^>]*type="tel"[^>]*autocomplete="tel"/s.test(html));
  assert.ok(/id="f-name"[^>]*autocomplete="name"/s.test(html));
  assert.ok(/id="f-consent"[^>]*required/s.test(html) || /type="checkbox"[^>]*id="f-consent"[^>]*required/s.test(html));
  assert.ok(html.includes('name="_honey"'), 'пастка для спам-роботів');
  // поля не менші за 16 px — iPhone не наближає сторінку під час введення
  assert.ok(/\.field input,\s*\.field select,\s*\.field textarea\s*\{[^}]*font-size:\s*1rem/s.test(css));
});

test('Конструктор: кожен розмір має повзунок і поле для цифр із тими самими межами, що в розрахунках', () => {
  const lib = require('../site/js/lib.js');
  for (const key of ['width', 'length', 'angle']) {
    const limits = lib.LIMITS[key];
    const range = html.match(new RegExp('<input id="calc-' + key + '"[^>]*>'));
    assert.ok(range, 'немає повзунка ' + key);
    assert.ok(range[0].includes('min="' + limits.slider.min + '"') && range[0].includes('max="' + limits.slider.max + '"'), range[0]);
    assert.ok(/aria-label="[^"]+"/.test(range[0]), 'повзунок підписано для екранних читачів');
    const num = html.match(new RegExp('<input id="calc-' + key + '-num"[^>]*>'));
    assert.ok(num && num[0].includes('inputmode="decimal"'), 'немає поля для цифр ' + key);
    assert.ok(html.includes('<label for="calc-' + key + '-num"'));
    // підказка поруч із полем називає справжні межі
    const hint = html.match(new RegExp('<small id="calc-' + key + '-range">([^<]+)</small>'));
    assert.ok(hint && hint[1].includes(String(limits.min)) && hint[1].includes(String(limits.max)), key);
  }
  assert.ok(css.includes(".range input[type='range']"), 'стилі повзунка не розтягують поле для цифр');
  for (const view of ['model', 'section']) assert.ok(html.includes('data-view="' + view + '"'));
});

test('Дані для пошуковиків і месенджерів правильні', () => {
  assert.ok(html.includes('<link rel="canonical" href="' + ORIGIN + '"'));
  const og = html.match(/property="og:image"\s+content="([^"]+)"/);
  assert.ok(og && og[1].startsWith(ORIGIN) && og[1].endsWith('.jpg'), 'превʼю — JPEG з повною адресою');
  assert.ok(exists(og[1].slice(ORIGIN.length)));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const business = ld['@graph'].find((item) => item['@type'] === 'HomeAndConstructionBusiness');
  assert.equal(business.telephone, PHONE);
  assert.equal(business.email, EMAIL);
  const faq = ld['@graph'].find((item) => item['@type'] === 'FAQPage');
  const questions = [...html.matchAll(/<summary><span>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(faq.mainEntity.map((item) => item.name), questions, 'запитання на сторінці й у розмітці збігаються');
  const text = (value) => value.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const answers = [...html.matchAll(/<\/summary>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]));
  assert.deepEqual(faq.mainEntity.map((item) => item.acceptedAnswer.text), answers, 'відповіді теж збігаються');
});

test('Службові файли для GitHub Pages на місці', () => {
  for (const file of ['404.html', 'robots.txt', 'sitemap.xml', '.nojekyll', 'favicon.svg', 'apple-touch-icon.png', 'site.webmanifest', 'fonts/OFL.txt'])
    assert.ok(exists(file), file);
  assert.ok(read('robots.txt').includes('Sitemap: ' + ORIGIN + 'sitemap.xml'));
  assert.ok(read('sitemap.xml').includes('<loc>' + ORIGIN + '</loc>'));
  const manifest = JSON.parse(read('site.webmanifest'));
  for (const icon of manifest.icons) assert.ok(exists(icon.src), icon.src);
  // 404 відкривається за будь-якою вкладеною адресою, тому шляхи в ній повні
  const notFound = read('404.html');
  for (const match of notFound.matchAll(/(?:href|src)="([^"#]+)"|url\('([^']+)'\)/g)) {
    const url = match[1] || match[2];
    if (/^(?:tel:|mailto:|https?:)/.test(url)) continue;
    assert.ok(url.startsWith('/aframe-zhytomyr-modern/'), 'відносний шлях у 404: ' + url);
    assert.ok(exists(url.slice('/aframe-zhytomyr-modern/'.length) || 'index.html'), url);
  }
});

test('Сторінка лишається легкою', () => {
  const size = (file) => fs.statSync(path.join(SITE, file)).size;
  assert.ok(size('index.html') < 80 * 1024, 'index.html');
  assert.ok(size('css/site.css') < 70 * 1024, 'site.css');
  assert.ok(size('js/site.js') + size('js/lib.js') < 90 * 1024, 'скрипти');
  assert.ok(!/<script[^>]+src="https?:/.test(html), 'жодних сторонніх скриптів');
  assert.ok(!/<link[^>]+href="https?:\/\/(?!serhii0304\.github\.io)[^"]+"[^>]*rel="stylesheet"/.test(html));
  for (const file of fs.readdirSync(path.join(SITE, 'images')))
    assert.ok(size('images/' + file) < 520 * 1024, 'заважке фото: ' + file);
});

test('Без скриптів сторінка читається: зміст у HTML, а не в JavaScript', () => {
  assert.ok(html.includes('<html lang="uk" class="no-js">'));
  for (const phrase of ['на&nbsp;вашій ділянці', 'Збудовано', 'Каркасні будинки', 'Чотири кроки', 'Скільки коштує будинок?', 'Заявка на консультацію'])
    assert.ok(html.includes(phrase), phrase);
  assert.ok(css.includes('.no-js .js-only'), 'елементи, що потребують скриптів, без них сховані');
  assert.ok(css.includes('.reveal-ready .reveal'), 'блоки ховаються для анімації лише після запуску скрипта');
  assert.ok(!/^\s*\.reveal\s*\{[^}]*opacity:\s*0/m.test(css), 'зміст не можна ховати без запобіжника');
});
