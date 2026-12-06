// Обкладинка для превʼю посилання в месенджерах (site/images/og-cover.jpg, 1200×630).
// Малюється сторінкою з тим самим шрифтом і фото, що й сайт:  node tools/og-cover.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';
const SITE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site') + path.sep;
const b64 = (file) => fs.readFileSync(SITE + file).toString('base64');
const html = `<!doctype html><html lang="uk"><head><meta charset="utf-8"><style>
@font-face{font-family:Manrope;font-weight:400 800;src:url(data:font/woff2;base64,${b64('fonts/manrope-cyrillic.woff2')}) format('woff2');unicode-range:U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116}
@font-face{font-family:Manrope;font-weight:400 800;src:url(data:font/woff2;base64,${b64('fonts/manrope-latin.woff2')}) format('woff2');unicode-range:U+0000-00FF,U+2000-206F}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;background:radial-gradient(90% 90% at 80% 45%,rgb(242 165 65/.16),transparent 62%),#0d1411;color:#f4f1e7;font-family:Manrope,sans-serif;position:relative}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgb(244 241 231/.1) 1px,transparent 1px),linear-gradient(90deg,rgb(244 241 231/.1) 1px,transparent 1px);background-size:50px 50px;-webkit-mask-image:radial-gradient(70% 90% at 78% 50%,#000 10%,transparent 80%)}
.copy{position:absolute;left:70px;top:62px;width:640px}
.brand{display:flex;align-items:center;gap:16px;font-weight:800;font-size:30px;letter-spacing:.05em}
.brand svg{width:46px;height:46px;color:#f2a541}
h1{margin-top:52px;font-size:70px;line-height:1.03;font-weight:800;letter-spacing:-.045em}
h1 em{display:block;font-style:normal;color:#f2a541}
p{position:absolute;left:70px;bottom:52px;font-size:25px;font-weight:600;color:#b3bcb2;letter-spacing:.01em;line-height:1.3}
p b{display:block;color:#f4f1e7;font-weight:800;font-size:42px;letter-spacing:-.03em}
.house{position:absolute;right:92px;top:58px;width:440px;height:515px}
.house img{width:100%;height:100%;object-fit:cover;clip-path:polygon(52.33% .6%,99.6% 92.4%,99.6% 100%,.4% 100%,.4% 91.9%)}
.house svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.house path{fill:none;stroke:#f2a541;stroke-width:5;stroke-linejoin:round}
.house .dim{stroke:rgb(244 241 231/.5);stroke-width:3}
</style></head><body><div class="grid"></div>
<div class="copy"><div class="brand"><svg viewBox="0 0 32 32"><path d="M16 3.5 29.5 28.5h-27Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="m16 15 6.5 13.5h-13Z" fill="currentColor"/></svg>А-ФРЕЙМ</div>
<h1>А-фрейми та&nbsp;каркасні будинки<em>на&nbsp;вашій ділянці</em></h1></div>
<p>Житомирська та Київська області<b>097 086 49 89</b></p>
<div class="house"><img src="data:image/webp;base64,${b64('images/hero-aframe.webp')}"><svg viewBox="0 0 902 1056"><path d="M0 1056V970L472 0 902 975V1056Z"/><path class="dim" d="M-60 0V1056M-78 0h36M-78 1056h36"/></svg></div>
</body></html>`;
const browser = await launch();
try {
  const tab = await browser.page();
  await tab.call('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
  const { frameTree } = await tab.call('Page.getFrameTree');
  await tab.call('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
  await sleep(1800);
  await tab.evaluate('document.fonts.ready.then(() => true)');
  const { data } = await tab.call('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
  fs.writeFileSync(SITE + 'images/og-cover.jpg', Buffer.from(data, 'base64'));
  console.log('og-cover.jpg', Math.round(Buffer.from(data, 'base64').length / 1024) + ' KB');
} finally { await browser.close(); }
