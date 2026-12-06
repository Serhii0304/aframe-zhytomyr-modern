// Знімки сторінки без запуску сервера: екран за екраном, складені в аркуші.
//   node tools/screenshots.mjs local 375 812 .preview phone
//   node tools/screenshots.mjs https://serhii0304.github.io/aframe-zhytomyr-modern/ 1440 900 .preview live --cols=2
// «local» — файли з теки site/; адреса — уже опублікований сайт. Друкує також перевірки:
// горизонтальну прокрутку, биті фото, помилки в консолі.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, serveFromDisk } from './cdp.mjs';

const [target, widthArg, heightArg, outDir, name, ...rest] = process.argv.slice(2);
const option = (key, fallback) => {
  const hit = rest.find((item) => item.startsWith(`--${key}=`));
  return hit ? hit.slice(key.length + 3) : fallback;
};
const width = Number(widthArg),
  height = Number(heightArg);
const cols = Number(option('cols', width <= 480 ? 4 : width <= 900 ? 2 : 1));
const dpr = Number(option('dpr', 1));
const dist =
  option('dist', null) ||
  (target === 'local' ? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site') : null);
const ORIGIN = 'https://serhii0304.github.io';
const PREFIX = '/aframe-zhytomyr-modern/';
const url = target === 'local' ? ORIGIN + PREFIX : target;
const mobile = width <= 900;

fs.mkdirSync(outDir, { recursive: true });
const browser = await launch();
const problems = [];
try {
  const tab = await browser.page();
  tab.on((event) => {
    if (event.method === 'Runtime.exceptionThrown')
      problems.push('EXCEPTION ' + (event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text));
    if (event.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(event.params.type))
      problems.push('CONSOLE ' + event.params.type + ' ' + event.params.args.map((a) => a.value ?? a.description).join(' '));
    if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error')
      problems.push('LOG ' + event.params.entry.text + ' ' + (event.params.entry.url || ''));
    if (event.method === 'Network.loadingFailed' && !event.params.canceled)
      problems.push('NETFAIL ' + event.params.errorText);
  });
  if (dist) await serveFromDisk(tab, ORIGIN, PREFIX, dist, problems);
  await tab.call('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: dpr,
    mobile,
  });
  if (mobile) {
    await tab.call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await tab.call('Emulation.setUserAgentOverride', {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    });
  }
  await tab.call('Page.navigate', { url });
  await sleep(3500);
  const info = await tab.evaluate(`(() => {
    const doc = document.documentElement;
    const wide = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > innerWidth + 1 || r.left < -1)) {
        const style = getComputedStyle(el);
        if (style.position === 'fixed') continue;
        let scroller = false;
        for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
          const ox = getComputedStyle(up).overflowX;
          if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') { scroller = true; break; }
        }
        if (scroller || el.closest('dialog')) continue;
        wide.push((el.tagName + '.' + String(el.className).slice(0, 50) + ' ' + Math.round(r.left) + '..' + Math.round(r.right)));
      }
    }
    return { scrollWidth: doc.scrollWidth, innerWidth, total: doc.scrollHeight, wide: wide.slice(0, 25) };
  })()`);
  const shots = [];
  const steps = Math.ceil(info.total / height);
  for (let i = 0; i < steps; i++) {
    await tab.evaluate(`window.scrollTo({top: ${i * height}, behavior: 'instant'})`);
    await sleep(900);
    const { data } = await tab.call('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
    shots.push(data);
  }
  const after = await tab.evaluate(`(() => {
    const broken = [...document.images].filter((img) => img.getAttribute('src') && img.complete && !img.naturalWidth).map((img) => img.currentSrc || img.src);
    const hidden = [...document.querySelectorAll('[data-reveal-pending], .reveal:not(.is-in)')].length;
    return { broken, hidden, total: document.documentElement.scrollHeight };
  })()`);
  // Аркуші: кілька екранів поруч в одному зображенні
  const sheet = await browser.page();
  const perSheet = cols * (width <= 480 ? 1 : 1);
  let sheetIndex = 0;
  for (let i = 0; i < shots.length; i += perSheet) {
    const group = shots.slice(i, i + perSheet);
    const html =
      '<body style="margin:0;background:#f0f;display:flex;gap:6px">' +
      group.map((data) => `<img style="width:${width}px;height:${height}px;display:block" src="data:image/jpeg;base64,${data}">`).join('') +
      '</body>';
    await sheet.call('Emulation.setDeviceMetricsOverride', {
      width: group.length * width + (group.length - 1) * 6,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const { frameTree } = await sheet.call('Page.getFrameTree');
    await sheet.call('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
    await sleep(900);
    const { data } = await sheet.call('Page.captureScreenshot', { format: 'jpeg', quality: 78 });
    fs.writeFileSync(path.join(outDir, `${name}-${String(++sheetIndex).padStart(2, '0')}.jpg`), Buffer.from(data, 'base64'));
  }
  console.log(JSON.stringify({ url, width, height, screens: shots.length, sheets: sheetIndex, ...info, ...after, problems: [...new Set(problems)].slice(0, 30) }, null, 1));
} finally {
  await browser.close();
}
