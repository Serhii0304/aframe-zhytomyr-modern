// Мінімальний клієнт Chrome DevTools Protocol для перевірки сайту у headless Chrome.
// Без серверів і сторонніх пакетів: файли з теки site/ підставляються прямо в браузер
// за адресою справжнього сайту, тож шляхи й поведінка такі самі, як після публікації.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// Шлях до Chrome: змінна CHROME або типові місця встановлення
const CHROME =
  process.env.CHROME ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((file) => fs.existsSync(file));

export async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-profile-'));
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--hide-scrollbars',
      '--mute-audio', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const wsUrl = await new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not start')), 20000);
    child.stderr.on('data', (chunk) => {
      buffer += chunk;
      const match = buffer.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
  });
  const socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(new Error(data.error.message + ' ' + (data.error.data || '')));
      else resolve(data.result);
    } else for (const listener of listeners) listener(data);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const messageId = ++id;
      pending.set(messageId, { resolve, reject });
      socket.send(JSON.stringify({ id: messageId, method, params, sessionId }));
    });
  async function page() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const on = (fn) => {
      const wrapped = (data) => data.sessionId === sessionId && fn(data);
      listeners.add(wrapped);
      return () => listeners.delete(wrapped);
    };
    await call('Page.enable');
    await call('Runtime.enable');
    await call('Network.enable');
    await call('Log.enable');
    const evaluate = async (expression) => {
      const result = await call('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails)
        throw new Error(
          result.exceptionDetails.exception?.description || result.exceptionDetails.text,
        );
      return result.result.value;
    };
    return { call, on, evaluate, sessionId, targetId };
  }
  async function close() {
    try {
      await send('Browser.close');
    } catch {}
    socket.close();
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(() => {
        child.kill();
        resolve();
      }, 4000);
    });
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch {}
  }
  return { page, close, send };
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

/** Віддає файли з диска на вигадану адресу — справжній сервер не потрібен. */
export async function serveFromDisk(tab, origin, prefix, directory, log = []) {
  await tab.call('Fetch.enable', { patterns: [{ urlPattern: origin + '/*' }] });
  tab.on(async (event) => {
    if (event.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = event.params;
    const url = new URL(request.url);
    let pathname = decodeURIComponent(url.pathname);
    let status = 200;
    let file = null;
    if (pathname.startsWith(prefix)) {
      let relative = pathname.slice(prefix.length);
      if (relative === '' || relative.endsWith('/')) relative += 'index.html';
      file = path.join(directory, relative);
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = null;
    }
    if (!file) {
      status = 404;
      log.push('404 ' + pathname);
      const fallback = path.join(directory, '404.html');
      file = fs.existsSync(fallback) ? fallback : null;
    }
    const body = file ? fs.readFileSync(file) : Buffer.from('Not found');
    try {
      await tab.call('Fetch.fulfillRequest', {
        requestId,
        responseCode: status,
        responseHeaders: [
          {
            name: 'Content-Type',
            value: (file && TYPES[path.extname(file).toLowerCase()]) || 'text/plain',
          },
          { name: 'Cache-Control', value: 'no-store' },
        ],
        body: body.toString('base64'),
      });
    } catch {}
  });
}
