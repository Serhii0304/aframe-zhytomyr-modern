/*
 * Чисті функції сайту: телефон і посилання месенджерів, геометрія А-фрейму,
 * математика перегляду фото. Без DOM — тому той самий файл працює і в браузері
 * (window.AFrameLib), і в тестах Node (require).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AFrameLib = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- Контакти ---------- */

  /** Приймає український номер у національному чи міжнародному записі. */
  function normalizePhone(input) {
    const value = String(input == null ? '' : input).trim();
    if (!/^[+\d\s()-]+$/.test(value)) return null;
    if ((value.match(/\+/g) || []).length > 1) return null;
    if (value.includes('+') && !value.startsWith('+')) return null;
    const digits = value.replace(/\D/g, '');
    if (/^0\d{9}$/.test(digits) && !value.includes('+')) return '+38' + digits;
    return /^380\d{9}$/.test(digits) ? '+' + digits : null;
  }

  /** +380970864989 → 097 086 49 89 */
  function formatPhone(phone) {
    const digits = String(phone).replace(/\D/g, '');
    const local = digits.startsWith('380') ? '0' + digits.slice(3) : digits;
    return local.replace(/^(\d{3})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
  }

  /**
   * Чат Viber. На Android — intent із поверненням на сайт, якщо застосунку немає;
   * деінде — схема viber://. Чернетка повідомлення необов'язкова.
   */
  function viberLink(phone, userAgent, fallbackUrl, draft) {
    const query =
      'number=' +
      encodeURIComponent(phone) +
      (draft ? '&draft=' + encodeURIComponent(draft) : '');
    if (/Android/i.test(userAgent || ''))
      return (
        'intent://chat?' +
        query +
        '#Intent;scheme=viber;package=com.viber.voip;S.browser_fallback_url=' +
        encodeURIComponent(fallbackUrl || '') +
        ';end'
      );
    return 'viber://chat?' + query;
  }

  /** Офіційне посилання Telegram на номер телефону, за бажанням із чернеткою. */
  function telegramLink(phone, draft) {
    return (
      'https://t.me/' + phone + (draft ? '?text=' + encodeURIComponent(draft) : '')
    );
  }

  /** Текст заявки для листа або месенджера: лише заповнені поля. */
  function composeLead(fields) {
    const lines = ['Добрий день! Хочу обговорити будівництво.'];
    const add = (label, value) => {
      const text = String(value == null ? '' : value).trim();
      if (text) lines.push(label + ': ' + text);
    };
    add('Що будуємо', fields.type);
    add('Орієнтовна площа', fields.area ? fields.area + ' м²' : '');
    add('Де', fields.location);
    add('Деталі', fields.note);
    add('Ім’я', fields.name);
    add('Телефон', fields.phone);
    return lines.join('\n');
  }

  /* ---------- Геометрія А-фрейму ---------- */

  const HEADROOM = 1.9; // м: висота, з якої людина стоїть на повний зріст
  const LOFT_LEVEL = 2.7; // м: рівень підлоги мансарди над підлогою першого поверху
  // min…max — що можна вписати цифрами; slider — звичні розміри, які покриває повзунок
  const LIMITS = {
    width: { min: 3, max: 20, step: 0.5, slider: { min: 5, max: 9 } },
    length: { min: 3, max: 40, step: 0.5, slider: { min: 6, max: 12 } },
    angle: { min: 45, max: 75, step: 1, slider: { min: 55, max: 65 } },
  };
  // «+ 0» прибирає від’ємний нуль, який інакше потрапляє в transform як «-0px»
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value)) + 0;
  const round1 = (value) => Math.round(value * 10) / 10;
  const round2 = (value) => Math.round(value * 100) / 100;

  /** «6,5», «6.5», « 7,25 м» → число; усе інше → NaN. */
  function parseDecimal(input) {
    const text = String(input == null ? '' : input)
      .trim()
      .replace(/\s*(м|m|°)\.?$/i, '')
      .replace(',', '.');
    return /^\d+(\.\d*)?$/.test(text) ? Number(text) : NaN;
  }

  /**
   * Рівнобедрений переріз: основа width, кут схилу angle (градуси від горизонту).
   * loft — частка довжини будинку під мансардою: 0, 0.5 або 1.
   */
  function aframeGeometry(input) {
    const side = (value, limits) => clamp(round2(Number(value) || 0), limits.min, limits.max);
    const width = side(input.width, LIMITS.width);
    const length = side(input.length, LIMITS.length);
    const angle = clamp(round1(Number(input.angle) || 0), LIMITS.angle.min, LIMITS.angle.max);
    const loft = [0, 0.5, 1].includes(Number(input.loft)) ? Number(input.loft) : 0.5;
    const tan = Math.tan((angle * Math.PI) / 180);
    const cos = Math.cos((angle * Math.PI) / 180);
    const ridge = (width / 2) * tan;
    /** Ширина між схилами на висоті h над підлогою. */
    const widthAt = (h) => Math.max(0, width - (2 * h) / tan);
    const rafter = width / 2 / cos;
    const loftLength = length * loft;
    const groundFloor = width * length;
    const groundStanding = widthAt(HEADROOM) * length;
    const loftFloor = widthAt(LOFT_LEVEL) * loftLength;
    const loftStanding = widthAt(LOFT_LEVEL + HEADROOM) * loftLength;
    return {
      width,
      length,
      angle,
      loft,
      ridge: round1(ridge),
      rafter: round1(rafter),
      roofArea: Math.round(2 * rafter * length),
      groundFloor: round1(groundFloor),
      groundStanding: round1(groundStanding),
      loftFloor: round1(loftFloor),
      loftStanding: round1(loftStanding),
      totalFloor: Math.round(groundFloor + loftFloor),
      standingWidth: round1(widthAt(HEADROOM)),
      loftWidth: round1(widthAt(LOFT_LEVEL)),
      loftStandingWidth: round1(widthAt(LOFT_LEVEL + HEADROOM)),
      // Чи взагалі є де стати на мансарді: потрібна хоч якась ширина на повний зріст
      loftUsable: loft > 0 && widthAt(LOFT_LEVEL) >= 1.5,
      // У високому будинку над мансардою вміщається ще один рівень
      extraLevel: widthAt(2 * LOFT_LEVEL) >= 3,
    };
  }

  function describeAframe(g) {
    const loftText =
      g.loft === 0
        ? 'без мансарди'
        : g.loft === 1
          ? 'мансарда над усім будинком'
          : 'мансарда над половиною, друге світло';
    const n = (value) => String(value).replace('.', ',');
    return (
      'А-фрейм ' +
      n(g.width) +
      ' × ' +
      n(g.length) +
      ' м, кут схилу ' +
      n(g.angle) +
      '°, ' +
      loftText +
      '. Площа підлоги ≈ ' +
      g.totalFloor +
      ' м², висота до коника ≈ ' +
      n(g.ridge) +
      ' м.'
    );
  }

  /* ---------- Перегляд фото ---------- */

  const MAX_ZOOM = 4;
  const INITIAL_VIEW = Object.freeze({ scale: 1, x: 0, y: 0 });

  /** Вписує фото у вікно перегляду, зберігаючи пропорції. */
  function fitPhoto(image, viewport) {
    if (image.width <= 0 || image.height <= 0 || viewport.width <= 0 || viewport.height <= 0)
      return { width: 0, height: 0 };
    const ratio = Math.min(viewport.width / image.width, viewport.height / image.height);
    return { width: image.width * ratio, height: image.height * ratio };
  }

  /** Не дає збільшеному фото виїхати за край вікна. */
  function constrainView(view, image, viewport) {
    const scale = clamp(view.scale, 1, MAX_ZOOM);
    const limitX = Math.max(0, (image.width * scale - viewport.width) / 2);
    const limitY = Math.max(0, (image.height * scale - viewport.height) / 2);
    return {
      scale,
      x: clamp(view.x, -limitX, limitX),
      y: clamp(view.y, -limitY, limitY),
    };
  }

  /** Точка фото під пальцями (або курсором) лишається на місці під час масштабування. */
  function zoomPhoto(view, scale, from, to, image, viewport) {
    const nextScale = clamp(scale, 1, MAX_ZOOM);
    const ratio = nextScale / view.scale;
    return constrainView(
      {
        scale: nextScale,
        x: to.x - (from.x - view.x) * ratio,
        y: to.y - (from.y - view.y) * ratio,
      },
      image,
      viewport,
    );
  }

  /** Коліщатко й тачпад дають різні дельти — зводимо до плавного кроку. */
  function wheelZoomScale(scale, delta, mode, height) {
    const pixels = delta * (mode === 1 ? 16 : mode === 2 ? height : 1);
    const bounded = clamp(pixels, -240, 240);
    return clamp(scale * Math.exp(-bounded * 0.002), 1, MAX_ZOOM);
  }

  /**
   * Чим закінчився жест одним пальцем при масштабі 1:
   * 'next' | 'previous' | 'close' | null. Швидкий короткий рух теж зараховується.
   */
  function swipeOutcome(dx, dy, elapsedMs, viewport) {
    const ax = Math.abs(dx),
      ay = Math.abs(dy);
    const fast = elapsedMs > 0 && elapsedMs < 280;
    if (ax > ay * 1.3) {
      const threshold = fast ? 36 : Math.min(120, viewport.width * 0.22);
      if (ax >= threshold) return dx < 0 ? 'next' : 'previous';
    } else if (dy > 0 && ay > ax * 1.3) {
      const threshold = fast ? 60 : Math.min(160, viewport.height * 0.18);
      if (ay >= threshold) return 'close';
    }
    return null;
  }

  return {
    normalizePhone,
    formatPhone,
    viberLink,
    telegramLink,
    composeLead,
    aframeGeometry,
    describeAframe,
    LIMITS,
    parseDecimal,
    HEADROOM,
    LOFT_LEVEL,
    MAX_ZOOM,
    INITIAL_VIEW,
    fitPhoto,
    constrainView,
    zoomPhoto,
    wheelZoomScale,
    swipeOutcome,
  };
});
