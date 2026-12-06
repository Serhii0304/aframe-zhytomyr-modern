/*
 * Поведінка сторінки. Кожен блок незалежний: якщо один зламається, решта працює.
 * Без бібліотек. Чисті обчислення лежать у lib.js і перевіряються тестами.
 */
(function () {
  'use strict';

  const lib = window.AFrameLib;
  const root = document.documentElement;
  const $ = (selector, scope) => (scope || document).querySelector(selector);
  const $$ = (selector, scope) => Array.from((scope || document).querySelectorAll(selector));
  const PHONE = '+380970864989';
  const PHONE_LABEL = lib.formatPhone(PHONE);
  const EMAIL = 'Avessalom7@gmail.com';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = window.matchMedia('(pointer: coarse)');
  const comma = (value) => String(value).replace('.', ',');

  function block(name, run) {
    try {
      run();
    } catch (error) {
      console.error('[' + name + ']', error);
    }
  }

  /* ---------- Коротке повідомлення внизу екрана ---------- */
  const toastElement = $('#toast');
  let toastTimer = 0;
  function toast(text, ms) {
    if (!toastElement) return;
    // Відкрите вікно лежить у верхньому шарі — підказку показуємо всередині нього
    const host = modalStack.length ? modalStack[modalStack.length - 1] : document.body;
    if (toastElement.parentNode !== host) host.appendChild(toastElement);
    toastElement.hidden = true;
    toastElement.textContent = text;
    void toastElement.offsetWidth;
    toastElement.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastElement.hidden = true;
    }, ms || 4200);
  }

  /* ---------- Вікна: кнопка «Назад» на телефоні закриває вікно, а не сайт ---------- */
  const modalStack = [];
  const session = Math.random().toString(36).slice(2);
  let afterClose = null;
  const modalDepth = () => {
    const state = history.state;
    return state && state.session === session ? state.modal || 0 : 0;
  };
  function settleModal(dialog) {
    if (dialog.open) dialog.close();
    dialog.dispatchEvent(new CustomEvent('modal:closed'));
    if (toastElement && toastElement.parentNode === dialog) {
      document.body.appendChild(toastElement);
      toastElement.hidden = true;
    }
    if (!modalStack.length) root.classList.remove('modal-open');
    document.dispatchEvent(new CustomEvent('modal:change'));
  }
  function openModal(dialog) {
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal !== 'function') return; // дуже старий браузер: вікна недоступні
    dialog.showModal();
    modalStack.push(dialog);
    root.classList.add('modal-open');
    try {
      history.pushState({ session, modal: modalStack.length }, '');
    } catch (error) {
      /* file:// у деяких браузерах — працюємо без історії */
    }
    document.dispatchEvent(new CustomEvent('modal:change'));
  }
  function closeModal(dialog, then) {
    if (!dialog || !dialog.open) {
      if (then) then();
      return;
    }
    afterClose = then || null;
    if (modalDepth() >= modalStack.length && modalStack.length) history.back();
    else unwindModals(modalStack.length - 1);
  }
  function unwindModals(depth) {
    while (modalStack.length > depth) settleModal(modalStack.pop());
    if (afterClose) {
      const run = afterClose;
      afterClose = null;
      // Браузер спершу відновлює позицію прокрутки — переходимо вже після цього
      setTimeout(run, 30);
    }
  }
  block('modals', () => {
    if (history.state && history.state.modal) history.replaceState(null, '');
    window.addEventListener('popstate', () => unwindModals(modalDepth()));
    $$('dialog').forEach((dialog) => {
      dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        closeModal(dialog);
      });
      // Клік поза вікном (по затемненню) закриває його
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (!inside) closeModal(dialog);
      });
      $$('[data-close]', dialog).forEach((button) =>
        button.addEventListener('click', () => closeModal(dialog)),
      );
    });
    $$('[data-open]').forEach((button) =>
      button.addEventListener('click', () => openModal($('#' + button.dataset.open))),
    );
  });

  function goTo(hash) {
    const target = hash && hash.length > 1 ? $(hash) : null;
    if (!target) return;
    target.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' });
    try {
      history.replaceState(history.state, '', hash);
    } catch (error) {
      /* file:// */
    }
  }

  /* ---------- Меню ---------- */
  block('menu', () => {
    const menu = $('#menu');
    if (!menu) return;
    $$('a[href^="#"]', menu).forEach((link) =>
      link.addEventListener('click', (event) => {
        event.preventDefault();
        const hash = link.getAttribute('href');
        closeModal(menu, () => goTo(hash));
      }),
    );
    // Дзвінок чи месенджер із меню: вікно більше не потрібне
    $$('a:not([href^="#"])', menu).forEach((link) =>
      link.addEventListener('click', () => setTimeout(() => closeModal(menu), 400)),
    );
    window.matchMedia('(min-width: 900px)').addEventListener('change', (event) => {
      if (event.matches) closeModal(menu);
    });
  });

  /* ---------- Шапка: ховається при гортанні вниз, повертається при гортанні вгору ---------- */
  block('header', () => {
    const header = $('#site-header');
    if (!header) return;
    let lastY = window.scrollY;
    let queued = false;
    const update = () => {
      queued = false;
      const y = window.scrollY;
      header.classList.toggle('is-solid', y > 20);
      if (Math.abs(y - lastY) < 8) return;
      header.classList.toggle('is-away', y > lastY && y > 360);
      lastY = y;
    };
    window.addEventListener(
      'scroll',
      () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(update);
      },
      { passive: true },
    );
    header.addEventListener('focusin', () => header.classList.remove('is-away'));
    update();

    // Підсвічуємо розділ, який зараз на екрані
    const links = $$('.main-nav a');
    if (!('IntersectionObserver' in window) || !links.length) return;
    const byId = new Map(links.map((link) => [link.getAttribute('href').slice(1), link]));
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          links.forEach((link) => link.removeAttribute('aria-current'));
          const link = byId.get(entry.target.id);
          if (link) link.setAttribute('aria-current', 'true');
        });
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    // Стежимо за всіма розділами: у тих, яких немає в меню, підсвічування знімається
    $$('main > section').forEach((section) => spy.observe(section));
  });

  /* ---------- Поява блоків під час гортання ---------- */
  block('reveal', () => {
    const items = $$('.reveal');
    if (!items.length || calm.matches || !('IntersectionObserver' in window)) return;
    const show = (element) => element.classList.add('is-in');
    const watcher = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          show(entry.target);
          watcher.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    );
    const wide = window.matchMedia('(min-width: 900px)').matches;
    items.forEach((element) => {
      if (element.getBoundingClientRect().top < window.innerHeight) return show(element);
      if (wide) {
        const index = Array.from(element.parentNode.children).indexOf(element);
        element.style.setProperty('--delay', Math.min(index, 3) * 90 + 'ms');
      }
      watcher.observe(element);
    });
    // Ховаємо тільки тепер, коли спостерігач уже працює: без скрипта все видно
    root.classList.add('reveal-ready');
    document.addEventListener('focusin', (event) => {
      const hidden = event.target.closest && event.target.closest('.reveal:not(.is-in)');
      if (hidden) show(hidden);
    });
    calm.addEventListener('change', () => items.forEach(show));
    window.addEventListener('beforeprint', () => items.forEach(show));
  });

  /* ---------- Нижня панель зв’язку ---------- */
  block('dock', () => {
    const dock = $('#dock');
    if (!dock) return;
    const state = { pastHero: false, atForm: false, typing: false };
    const update = () =>
      dock.classList.toggle(
        'is-on',
        state.pastHero && !state.atForm && !state.typing && !modalStack.length,
      );
    if (!('IntersectionObserver' in window)) {
      dock.classList.add('is-on');
      return;
    }
    const actions = $('.hero-actions');
    const form = $('#lead-form');
    if (actions)
      new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        state.pastHero = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        update();
      }).observe(actions);
    else state.pastHero = true;
    if (form)
      new IntersectionObserver(
        (entries) => {
          state.atForm = entries[entries.length - 1].isIntersecting;
          update();
        },
        { rootMargin: '0px 0px -25% 0px' },
      ).observe(form);
    // Коли відкрита клавіатура, панель лише заважає
    const isField = (target) => target && target.matches && target.matches('input, textarea, select');
    document.addEventListener('focusin', (event) => {
      if (!isField(event.target) || event.target.type === 'range') return;
      state.typing = true;
      update();
    });
    document.addEventListener('focusout', () => {
      state.typing = false;
      update();
    });
    document.addEventListener('modal:change', update);
  });

  /* ---------- Viber: чесно кажемо, якщо застосунок не відкрився ---------- */
  function openApp(href, failText) {
    let left = false;
    const onHidden = () => {
      if (document.visibilityState === 'hidden') left = true;
    };
    const onLeft = () => {
      left = true;
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onLeft);
    window.addEventListener('blur', onLeft);
    setTimeout(() => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onLeft);
      window.removeEventListener('blur', onLeft);
      if (!left && document.visibilityState === 'visible') toast(failText, 7000);
    }, 2000);
    window.location.href = href;
  }
  const viberFail = 'Viber не відкрився. Перевірте, чи він встановлений, або подзвоніть: ' + PHONE_LABEL;
  const pageUrl = () => window.location.origin + window.location.pathname + '#contact';
  block('viber', () => {
    $$('a[data-viber]').forEach((link) =>
      link.addEventListener('click', (event) => {
        event.preventDefault();
        openApp(lib.viberLink(PHONE, navigator.userAgent, pageUrl()), viberFail);
      }),
    );
  });

  /* ---------- Галерея: фільтр ---------- */
  const shots = $$('#gallery .shot');
  block('gallery', () => {
    const chips = $$('.chip[data-filter]');
    chips.forEach((chip) => {
      const filter = chip.dataset.filter;
      const count = shots.filter(
        (shot) => filter === 'all' || shot.dataset.category === filter,
      ).length;
      const badge = $('span', chip);
      if (badge) badge.textContent = count; // число завжди збігається з галереєю
      chip.addEventListener('click', () => {
        if (chip.getAttribute('aria-pressed') === 'true') return;
        const apply = () => {
          chips.forEach((item) => item.setAttribute('aria-pressed', String(item === chip)));
          shots.forEach((shot) => {
            shot.hidden = filter !== 'all' && shot.dataset.category !== filter;
          });
        };
        if (document.startViewTransition && !calm.matches) document.startViewTransition(apply);
        else apply();
      });
    });
  });

  /* ---------- Перегляд фото: свайпи, масштаб двома пальцями, клавіатура ---------- */
  block('viewer', () => {
    const viewer = $('#viewer');
    const stage = $('#viewer-stage');
    const image = $('#viewer-img');
    if (!viewer || !stage || !image || !shots.length) return;
    const title = $('#viewer-title');
    const note = $('#viewer-note');
    const counter = $('#viewer-count');
    const status = $('#viewer-state');
    const scaleOut = $('#viewer-scale');
    const zoomIn = $('#viewer-in');
    const zoomOut = $('#viewer-out');
    const hint = $('#viewer-hint');

    let list = [];
    let index = 0;
    let view = { scale: 1, x: 0, y: 0 };
    let offset = { x: 0, y: 0 }; // зсув під пальцем при масштабі 1
    let viewport = { width: 0, height: 0 };
    let fitted = { width: 0, height: 0 };
    let busy = false;
    let loadToken = 0;
    let frame = 0;

    const natural = () => ({
      width: Number(list[index].dataset.w) || 1200,
      height: Number(list[index].dataset.h) || 900,
    });
    function paint() {
      frame = 0;
      const shrink = offset.y > 0 ? Math.max(0.82, 1 - offset.y / 1400) : 1;
      image.style.transform =
        'translate(-50%, -50%) translate3d(' +
        (view.x + offset.x) +
        'px,' +
        (view.y + offset.y) +
        'px,0) scale(' +
        view.scale * shrink +
        ')';
      scaleOut.textContent = Math.round(view.scale * 100) + '%';
      zoomOut.disabled = view.scale <= 1;
      zoomIn.disabled = view.scale >= lib.MAX_ZOOM;
      if (view.scale > 1) stage.dataset.zoomed = '';
      else delete stage.dataset.zoomed;
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    function measure() {
      viewport = { width: stage.clientWidth, height: stage.clientHeight };
      fitted = lib.fitPhoto(natural(), {
        width: viewport.width - (viewport.width > 700 ? 160 : 0),
        height: viewport.height,
      });
      image.style.width = fitted.width + 'px';
      image.style.height = fitted.height + 'px';
    }
    function setView(next) {
      view = next;
      schedule();
    }
    function show(nextIndex) {
      index = nextIndex;
      const shot = list[index];
      const thumb = $('img', shot);
      title.textContent = shot.dataset.title || '';
      note.textContent = shot.dataset.note || '';
      counter.textContent = index + 1 + ' / ' + list.length;
      image.alt = thumb ? thumb.alt : shot.dataset.title || '';
      status.textContent = '';
      view = { scale: 1, x: 0, y: 0 };
      offset = { x: 0, y: 0 };
      measure();
      paint();
      // Спершу мініатюра, яка вже завантажена, потім — повний розмір
      const token = ++loadToken;
      const full = shot.href;
      image.style.opacity = '1';
      if (thumb && thumb.currentSrc && thumb.complete && thumb.naturalWidth) image.src = thumb.currentSrc;
      else {
        image.removeAttribute('src');
        status.textContent = 'Завантажуємо фото…';
      }
      const loader = new Image();
      loader.onload = () => {
        if (token !== loadToken) return;
        image.src = full;
        status.textContent = '';
      };
      loader.onerror = () => {
        if (token !== loadToken) return;
        if (!image.getAttribute('src')) status.textContent = 'Фото не завантажилося. Перевірте з’єднання.';
      };
      loader.src = full;
      // Сусідні фото підтягуємо заздалегідь — гортання без очікування
      if (list.length > 1) {
        new Image().src = list[(index + 1) % list.length].href;
      }
    }
    function go(delta) {
      if (busy || list.length < 2) return;
      const next = (index + delta + list.length) % list.length;
      if (calm.matches) return show(next);
      busy = true;
      image.classList.add('is-settling');
      offset = { x: -delta * viewport.width * 0.5, y: 0 };
      image.style.opacity = '0';
      paint();
      setTimeout(() => {
        image.classList.remove('is-settling');
        show(next);
        offset = { x: delta * viewport.width * 0.3, y: 0 };
        image.style.opacity = '0';
        paint();
        void image.offsetWidth;
        image.classList.add('is-settling');
        offset = { x: 0, y: 0 };
        image.style.opacity = '1';
        paint();
        setTimeout(() => {
          image.classList.remove('is-settling');
          busy = false;
        }, 290);
      }, 170);
    }
    function settle() {
      image.classList.add('is-settling');
      offset = { x: 0, y: 0 };
      paint();
      setTimeout(() => image.classList.remove('is-settling'), 290);
    }
    function zoomTo(scale, point) {
      const at = point || { x: 0, y: 0 };
      image.classList.add('is-settling');
      setView(lib.zoomPhoto(view, scale, at, at, fitted, viewport));
      setTimeout(() => image.classList.remove('is-settling'), 290);
    }

    function open(shot) {
      list = shots.filter((item) => !item.hidden);
      const start = Math.max(0, list.indexOf(shot));
      hint.textContent = coarse.matches
        ? 'Свайп — гортати · два пальці — масштаб · униз — закрити'
        : '← → — гортати · коліщатко — масштаб · Esc — закрити';
      openModal(viewer);
      if (!viewer.open) {
        window.open(shot.href, '_blank', 'noopener');
        return;
      }
      show(start);
    }
    shots.forEach((shot) =>
      shot.addEventListener('click', (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
        event.preventDefault();
        open(shot);
      }),
    );
    viewer.addEventListener('modal:closed', () => {
      loadToken++;
      image.removeAttribute('src');
      busy = false;
      // Повертаємо фокус на те фото, яке переглядали останнім
      const shot = list[index];
      if (shot && !shot.hidden) shot.focus({ preventScroll: true });
    });

    /* Жести */
    const pointers = new Map();
    let gesture = null;
    let lastTap = null;
    const local = (event) => {
      const box = stage.getBoundingClientRect();
      return {
        x: event.clientX - box.left - box.width / 2,
        y: event.clientY - box.top - box.height / 2,
      };
    };
    const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    function begin(fresh) {
      const points = Array.from(pointers.values());
      if (points.length >= 2) {
        gesture = {
          kind: 'pinch',
          point: middle(points[0], points[1]),
          distance: Math.max(1, gap(points[0], points[1])),
          view: Object.assign({}, view),
        };
        offset = { x: 0, y: 0 };
        lastTap = null;
      } else if (points.length === 1) {
        gesture = {
          kind: 'drag',
          point: points[0],
          view: Object.assign({}, view),
          time: performance.now(),
          moved: !fresh,
          // після щипка залишковий палець лише пересуває фото, а не гортає
          swipe: fresh && view.scale === 1,
          axis: null,
        };
      } else gesture = null;
    }
    stage.addEventListener('pointerdown', (event) => {
      if (busy || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (event.pointerType === 'mouse') event.preventDefault(); // без «привида» картинки під курсором
      image.classList.remove('is-settling');
      try {
        stage.setPointerCapture(event.pointerId);
      } catch (error) {
        /* вказівник уже зник */
      }
      pointers.set(event.pointerId, local(event));
      begin(pointers.size === 1);
    });
    stage.addEventListener('pointermove', (event) => {
      if (!pointers.has(event.pointerId) || !gesture) return;
      pointers.set(event.pointerId, local(event));
      const points = Array.from(pointers.values());
      if (gesture.kind === 'pinch' && points.length >= 2) {
        setView(
          lib.zoomPhoto(
            gesture.view,
            (gesture.view.scale * gap(points[0], points[1])) / gesture.distance,
            gesture.point,
            middle(points[0], points[1]),
            fitted,
            viewport,
          ),
        );
      } else if (gesture.kind === 'drag' && points.length === 1) {
        const dx = points[0].x - gesture.point.x;
        const dy = points[0].y - gesture.point.y;
        if (Math.hypot(dx, dy) > 8) gesture.moved = true;
        if (gesture.view.scale > 1) {
          setView(
            lib.constrainView(
              { scale: gesture.view.scale, x: gesture.view.x + dx, y: gesture.view.y + dy },
              fitted,
              viewport,
            ),
          );
        } else if (gesture.swipe && gesture.moved) {
          if (!gesture.axis) gesture.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
          offset = gesture.axis === 'x' ? { x: list.length > 1 ? dx : dx * 0.25, y: 0 } : { x: 0, y: Math.max(0, dy) };
          schedule();
        }
      }
    });
    function release(event, cancelled) {
      if (!pointers.has(event.pointerId)) return;
      const point = local(event);
      const active = gesture;
      if (!cancelled && active && active.kind === 'drag' && pointers.size === 1) {
        const dx = point.x - active.point.x;
        const dy = point.y - active.point.y;
        if (active.swipe && active.moved) {
          const outcome = lib.swipeOutcome(
            active.axis === 'x' ? dx : 0,
            active.axis === 'y' ? dy : 0,
            performance.now() - active.time,
            viewport,
          );
          if (outcome === 'close') closeModal(viewer);
          else if (outcome && list.length > 1) go(outcome === 'next' ? 1 : -1);
          else settle();
          lastTap = null;
        } else if (!active.moved && event.pointerType !== 'mouse') {
          // Подвійний дотик: наблизити саме цю точку або повернути весь кадр
          if (lastTap && event.timeStamp - lastTap.time < 320 && gap(lastTap.point, point) < 30) {
            zoomTo(view.scale > 1 ? 1 : 2.5, point);
            lastTap = null;
          } else lastTap = { time: event.timeStamp, point };
        }
      } else if (cancelled && offset.x + offset.y !== 0) settle();
      pointers.delete(event.pointerId);
      try {
        if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
      } catch (error) {
        /* вказівник уже зник */
      }
      begin(false);
    }
    stage.addEventListener('pointerup', (event) => release(event, false));
    stage.addEventListener('pointercancel', (event) => release(event, true));
    stage.addEventListener('dblclick', (event) => {
      if (coarse.matches) return;
      zoomTo(view.scale > 1 ? 1 : 2.5, local(event));
    });
    stage.addEventListener(
      'wheel',
      (event) => {
        if (event.ctrlKey || event.metaKey) return; // масштаб самого браузера не чіпаємо
        event.preventDefault();
        const point = local(event);
        setView(
          lib.zoomPhoto(
            view,
            lib.wheelZoomScale(view.scale, event.deltaY, event.deltaMode, viewport.height),
            point,
            point,
            fitted,
            viewport,
          ),
        );
      },
      { passive: false },
    );
    stage.addEventListener('dragstart', (event) => event.preventDefault());

    $('#viewer-prev').addEventListener('click', () => go(-1));
    $('#viewer-next').addEventListener('click', () => go(1));
    zoomIn.addEventListener('click', () => zoomTo(view.scale + 0.75));
    zoomOut.addEventListener('click', () => zoomTo(view.scale - 0.75));
    viewer.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key;
      const pan = (dx, dy) =>
        setView(lib.constrainView({ scale: view.scale, x: view.x + dx, y: view.y + dy }, fitted, viewport));
      if (key === 'ArrowRight' || key === 'ArrowLeft') {
        event.preventDefault();
        const direction = key === 'ArrowRight' ? 1 : -1;
        if (view.scale === 1) go(direction);
        else pan(-direction * 70, 0);
      } else if ((key === 'ArrowUp' || key === 'ArrowDown') && view.scale > 1) {
        event.preventDefault();
        pan(0, key === 'ArrowDown' ? -70 : 70);
      } else if (key === '+' || key === '=') {
        event.preventDefault();
        zoomTo(view.scale + 0.75);
      } else if (key === '-') {
        event.preventDefault();
        zoomTo(view.scale - 0.75);
      } else if (key === '0') {
        event.preventDefault();
        zoomTo(1);
      }
    });
    const refit = () => {
      if (!viewer.open) return;
      pointers.clear();
      gesture = null;
      view = { scale: 1, x: 0, y: 0 };
      offset = { x: 0, y: 0 };
      measure();
      paint();
    };
    if ('ResizeObserver' in window) new ResizeObserver(refit).observe(stage);
    else window.addEventListener('resize', refit);
  });

  /* ---------- Формати: крапки під стрічкою на телефоні ---------- */
  block('formats', () => {
    const track = $('#formats-track');
    if (!track) return;
    const cards = $$('.format', track);
    const dots = document.createElement('div');
    dots.className = 'track-dots';
    dots.setAttribute('aria-hidden', 'true');
    cards.forEach(() => dots.appendChild(document.createElement('i')));
    track.after(dots);
    let queued = false;
    const update = () => {
      queued = false;
      const scrollable = track.scrollWidth > track.clientWidth + 8;
      dots.hidden = !scrollable;
      if (!scrollable) return;
      const center = track.scrollLeft + track.clientWidth / 2;
      let best = 0;
      cards.forEach((card, i) => {
        const middle = card.offsetLeft - track.offsetLeft + card.offsetWidth / 2;
        const bestCard = cards[best];
        const bestMiddle = bestCard.offsetLeft - track.offsetLeft + bestCard.offsetWidth / 2;
        if (Math.abs(middle - center) < Math.abs(bestMiddle - center)) best = i;
      });
      // на краях стрічки активною вважаємо першу або останню картку
      if (track.scrollLeft < 8) best = 0;
      if (track.scrollLeft + track.clientWidth > track.scrollWidth - 8) best = cards.length - 1;
      Array.from(dots.children).forEach((dot, i) => dot.classList.toggle('is-on', i === best));
    };
    const request = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };
    track.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    update();
  });

  /* ---------- Форма заявки ---------- */
  const form = $('#lead-form');
  const typeField = $('#f-type');
  function pickType(value) {
    if (!typeField) return;
    const option = Array.from(typeField.options).find((item) => item.value === value);
    if (option) typeField.value = value;
  }
  function flash(element) {
    if (!element || calm.matches || !element.animate) return;
    element.animate(
      [
        { boxShadow: '0 0 0 0 rgb(242 165 65 / 0%)' },
        { boxShadow: '0 0 0 6px rgb(242 165 65 / 55%)' },
        { boxShadow: '0 0 0 0 rgb(242 165 65 / 0%)' },
      ],
      { duration: 1100, delay: 450, easing: 'ease-out' },
    );
  }
  block('pick', () => {
    $$('[data-pick]').forEach((button) =>
      button.addEventListener('click', () => {
        pickType(button.dataset.pick);
        showForm();
        goTo('#lead-form');
        flash(typeField);
      }),
    );
  });

  const fieldsBox = $('#lead-fields');
  const doneBox = $('#lead-done');
  function showForm() {
    if (!fieldsBox || !doneBox) return;
    fieldsBox.hidden = false;
    doneBox.hidden = true;
  }

  block('form', () => {
    if (!form) return;
    const status = $('#lead-status');
    const submit = $('#lead-submit');
    const label = $('.btn-label', submit);
    const nameField = $('#f-name');
    const phoneField = $('#f-phone');
    const consent = $('#f-consent');
    const value = (name) => {
      const field = form.elements[name];
      return field && typeof field.value === 'string' ? field.value.trim() : '';
    };
    const fields = () => ({
      name: value('name'),
      phone: lib.normalizePhone(value('phone')) || value('phone'),
      type: value('type'),
      area: value('area'),
      location: value('location'),
      note: value('note'),
    });
    function setError(field, errorId, on) {
      const error = $('#' + errorId);
      if (on) {
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', errorId);
      } else {
        field.removeAttribute('aria-invalid');
        field.removeAttribute('aria-describedby');
      }
      if (error) error.hidden = !on;
    }
    nameField.addEventListener('input', () => setError(nameField, 'e-name', false));
    phoneField.addEventListener('input', () => setError(phoneField, 'e-phone', false));
    consent.addEventListener('change', () => setError(consent, 'e-consent', false));
    phoneField.addEventListener('blur', () => {
      const normalized = lib.normalizePhone(phoneField.value);
      if (normalized) phoneField.value = lib.formatPhone(normalized);
    });
    function validate(needConsent) {
      const bad = [];
      if (value('name').length < 2) {
        setError(nameField, 'e-name', true);
        bad.push(nameField);
      }
      if (!lib.normalizePhone(value('phone'))) {
        setError(phoneField, 'e-phone', true);
        bad.push(phoneField);
      }
      if (needConsent && !consent.checked) {
        setError(consent, 'e-consent', true);
        bad.push(consent);
      }
      if (bad.length) bad[0].focus();
      return !bad.length;
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      if (value('_honey')) return; // поле-пастка: людина його не бачить
      status.textContent = '';
      if (!validate(true)) return;
      const data = fields();
      submit.disabled = true;
      const original = label.textContent;
      label.textContent = 'Надсилаємо…';
      const spinner = document.createElement('span');
      spinner.className = 'spinner';
      const arrow = $('.icon', submit);
      if (arrow) arrow.replaceWith(spinner);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch('https://formsubmit.co/ajax/' + encodeURIComponent(EMAIL), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            _subject: 'А-ФРЕЙМ — нова заявка: ' + data.type,
            _template: 'table',
            _honey: '',
            'Ім’я': data.name,
            Телефон: data.phone,
            'Тип будівництва': data.type || 'Потрібна консультація',
            'Площа, м²': data.area || 'Не визначено',
            'Населений пункт': data.location || 'Не вказано',
            Коментар: data.note || '—',
            'Згода на зворотний зв’язок': 'Так',
          }),
        });
        const result = await response.json();
        if (!response.ok || !result || String(result.success) !== 'true') throw new Error('rejected');
        form.reset();
        fieldsBox.hidden = true;
        doneBox.hidden = false;
        doneBox.focus({ preventScroll: true });
        doneBox.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
      } catch (error) {
        status.innerHTML = '';
        status.append(
          'Не вдалося надіслати заявку — ваші дані лишилися у формі. Спробуйте ще раз, надішліть опис у месенджер кнопками вище або подзвоніть: ',
        );
        const call = document.createElement('a');
        call.href = 'tel:' + PHONE;
        call.textContent = PHONE_LABEL;
        status.append(call);
      } finally {
        clearTimeout(timer);
        submit.disabled = false;
        label.textContent = original;
        if (arrow) spinner.replaceWith(arrow);
      }
    });
    $('#lead-again').addEventListener('click', () => {
      showForm();
      nameField.focus();
    });

    // Той самий опис — у Viber чи Telegram: людина надсилає його сама зі свого застосунку
    $$('[data-send]', form).forEach((button) =>
      button.addEventListener('click', () => {
        const data = fields();
        if (!lib.normalizePhone(data.phone)) data.phone = '';
        const text = lib.composeLead(data);
        const copied =
          navigator.clipboard && navigator.clipboard.writeText
            ? navigator.clipboard.writeText(text).then(
                () => true,
                () => false,
              )
            : Promise.resolve(false);
        copied.then((ok) => {
          if (ok) toast('Текст заявки скопійовано. Якщо чат відкриється порожнім — вставте його.', 6000);
        });
        if (button.dataset.send === 'viber')
          openApp(lib.viberLink(PHONE, navigator.userAgent, pageUrl(), text), viberFail);
        else window.open(lib.telegramLink(PHONE, text), '_blank', 'noopener');
      }),
    );
  });

  /* ---------- Конструктор А-фрейму ---------- */
  block('calculator', () => {
    const calc = $('#calc-form');
    const svg = $('#calc-svg');
    if (!calc || !svg) return;
    const out = {
      total: $('#r-total'),
      ground: $('#r-ground'),
      loft: $('#r-loft'),
      ridge: $('#r-ridge'),
      roof: $('#r-roof'),
      note: $('#calc-note'),
    };
    // Кожен розмір має два входи: повзунок (звичні значення) і поле для цифр (ширші межі)
    const fields = {};
    ['width', 'length', 'angle'].forEach((key) => {
      fields[key] = {
        num: $('#calc-' + key + '-num'),
        range: $('#calc-' + key),
        limits: lib.LIMITS[key],
        unit: key === 'angle' ? '°' : ' м',
        name: { width: 'Ширина', length: 'Довжина', angle: 'Кут схилу' }[key],
      };
    });
    const state = {
      width: Number(fields.width.range.value),
      length: Number(fields.length.range.value),
      angle: Number(fields.angle.range.value),
      loft: Number(($('input[name="loft"]:checked', calc) || {}).value),
      view: 'model',
    };
    const show = (value) => comma(Math.round(value * 100) / 100);
    const VIEW = { w: 440, h: 400 };
    const MODEL_H = 350; // модель ширша, ніж висока — полотно нижче, щоб не лишалося порожнечі
    const f = (n) => Math.round(n * 10) / 10;
    const LOFT = lib.LOFT_LEVEL;

    /* Тривимірна модель (WebGL). Якщо браузер її не тягне — лишається намальована SVG-модель */
    const stage = $('#calc-3d');
    const canvas = $('#calc-canvas');
    const dims = {};
    ['width', 'length', 'height'].forEach((key) => {
      dims[key] = stage ? $('[data-dim="' + key + '"]', stage) : null;
    });
    let viewer = null;
    if (stage && canvas && window.AFrame3D) {
      viewer = window.AFrame3D.createViewer(canvas, {
        background: '#131e19',
        free: () => stage.classList.contains('is-full'),
        // на сторінці кнопки ракурсів лежать поверх низу полотна — модель тримаємо над ними
        inset: () => (stage.classList.contains('is-full') ? 0 : 54),
        onLabels(points) {
          // два підписи не накладаються: той, що нижче, відсувається ще нижче
          const placed = [];
          ['height', 'length', 'width'].forEach((key) => {
            const p = points[key];
            if (!p) return;
            placed.forEach((q) => {
              if (Math.abs(p[0] - q[0]) < 120 && Math.abs(p[1] - q[1]) < 26) p[1] = q[1] + (p[1] >= q[1] ? 26 : -26);
            });
            placed.push(p);
          });
          Object.keys(dims).forEach((key) => {
            const label = dims[key];
            if (!label) return;
            const p = points[key];
            label.hidden = !p;
            if (p) label.style.transform = 'translate(' + Math.round(p[0]) + 'px,' + Math.round(p[1]) + 'px) translate(-50%,-50%)';
          });
        },
        onInteract() {
          const hint = $('#calc-3d-hint');
          if (hint) hint.hidden = true;
        },
        onLost() {
          viewer = null;
          render();
        },
      });
    }

    /* Людина зростом 175 см: шлях намальовано в сантиметрах, ноги стоять у точці (x, feetY) */
    function person(x, feetY, s, mono) {
      const c = mono
        ? { skin: '#e6e1d3', hair: '#e6e1d3', top: '#e6e1d3', arm: '#d6d1c3', legs: '#c9c4b6', shoe: '#c9c4b6' }
        : { skin: '#d9a57c', hair: '#2b1e15', top: '#3f5d55', arm: '#36514a', legs: '#1e2428', shoe: '#0e1011' };
      const arm =
        'M18.5 31.5C23.5 32.5 25.5 37 25.5 44 26.5 54 26 60 25.5 66 26 74 24.8 81 24.3 87L19.800 87C19.800 80 20.200 72 20.200 66 19.800 58 18.800 50 17.200 44Z';
      const shoe = 'M13.800 175 13.800 171C13.500 168 10 166.500 9.500 166.500L3 166.500 2.600 175Z';
      return (
        '<g transform="translate(' + f(x) + ' ' + f(feetY) + ') scale(' + Math.round((s / 100) * 1000) / 1000 + ') translate(0 -175)">' +
        '<path fill="' + c.legs + '" d="M-17 86C-17.500 100-15 118-13 131-12.500 143-10.500 156-9.500 167L-3.200 167C-3.400 152-3 141-3.200 131-2.600 117-1.800 104-1 94L1 94C1.800 104 2.600 117 3.200 131 3 141 3.400 152 3.200 167L9.500 167C10.500 156 12.500 143 13 131 15 118 17.500 100 17 86Z"/>' +
        '<path fill="' + c.shoe + '" d="' + shoe + '"/><path fill="' + c.shoe + '" transform="scale(-1 1)" d="' + shoe + '"/>' +
        '<ellipse fill="' + c.skin + '" cx="22" cy="90.500" rx="2.800" ry="4.600"/><ellipse fill="' + c.skin + '" cx="-22" cy="90.500" rx="2.800" ry="4.600"/>' +
        '<path fill="' + c.arm + '" d="' + arm + '"/><path fill="' + c.arm + '" transform="scale(-1 1)" d="' + arm + '"/>' +
        '<rect fill="' + c.skin + '" x="-4" y="17" width="8" height="10" rx="2"/>' +
        '<path fill="' + c.top + '" d="M-4.500 25 4.500 25C8 28.500 17 28.500 19 33.500L17 47C16 57 14 62 14 68 14 76 17 82 17.200 90L-17.200 90C-17 82-14 76-14 68-14 62-16 57-17 47L-19 33.500C-17 28.500-8 28.500-4.500 25Z"/>' +
        '<ellipse fill="' + c.skin + '" cx="0" cy="11" rx="8.300" ry="10.300"/>' +
        '<path fill="' + c.hair + '" d="M-8.400 11C-9 2.500-4 0.200 0 0.200 4 0.200 9 2.500 8.400 11 6.500 6.800 2.500 5.600 0 5.600-2.500 5.600-6.500 6.800-8.400 11Z"/>' +
        '</g>'
      );
    }
    const poly = (points, attrs) =>
      '<polygon points="' + points.map((p) => p.join(',')).join(' ') + '" ' + attrs + '/>';
    const seg = (a, b, attrs) => '<path d="M' + a.join(' ') + 'L' + b.join(' ') + '" ' + attrs + '/>';

    /* Вигляд «Модель»: будинок у косокутній проєкції — фасад без спотворень, довжина йде вглиб */
    function drawModel(g) {
      const B = (28 * Math.PI) / 180;
      const ux = 0.55 * Math.cos(B);
      const uy = 0.55 * Math.sin(B);
      const DECK = 2; // тераса перед фасадом, м
      const BASE = 0.55; // підлога над землею: будинок стоїть на палях
      const W = g.width;
      const L = g.length;
      const half = W / 2;
      const tan = Math.tan((g.angle * Math.PI) / 180);
      const H = half * tan;
      const pad = { l: 52, r: 46, t: 14, b: 54 };
      const minX = -half - (DECK + 0.6) * ux - 0.35;
      const maxX = half + L * ux + 0.1;
      const minY = -BASE - (DECK + 0.6) * uy;
      const maxY = H + L * uy + 0.2;
      const s = Math.min(
        (VIEW.w - pad.l - pad.r) / (maxX - minX),
        (MODEL_H - pad.t - pad.b) / (maxY - minY),
      );
      const ox = pad.l + (VIEW.w - pad.l - pad.r - (maxX - minX) * s) / 2 - minX * s;
      const oy = pad.t + (MODEL_H - pad.t - pad.b - (maxY - minY) * s) / 2 + maxY * s;
      const P = (X, Y, Z) => [f(ox + s * (X + Z * ux)), f(oy - s * (Y + Z * uy))];
      const parts = [];
      const A = P(-half, 0, 0);
      const T = P(0, H, 0);
      const C = P(half, 0, 0);

      parts.push(
        '<defs>' +
          '<linearGradient id="cg-glass" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd993"/><stop offset=".4" stop-color="#f2a94c"/><stop offset="1" stop-color="#5c3a1d"/></linearGradient>' +
          '<linearGradient id="cg-roof" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a524d"/><stop offset="1" stop-color="#1e2321"/></linearGradient>' +
          '<radialGradient id="cg-ground"><stop offset="0" stop-color="#2b4033"/><stop offset=".6" stop-color="#1c2b22" stop-opacity=".85"/><stop offset="1" stop-color="#16231c" stop-opacity="0"/></radialGradient>' +
          '<radialGradient id="cg-glow"><stop offset="0" stop-color="#f2a541" stop-opacity=".26"/><stop offset="1" stop-color="#f2a541" stop-opacity="0"/></radialGradient>' +
          '<clipPath id="cg-gable">' + poly([A, T, C], '') + '</clipPath>' +
          '</defs>',
      );

      // земля й сосни позаду: дерева мають справжню висоту, тож більший будинок «виростає» поруч із ними
      const gc = P(0, -BASE, (L - DECK) / 2);
      parts.push(
        '<ellipse cx="' + gc[0] + '" cy="' + gc[1] + '" rx="' + f(s * (half + ((L + DECK) * ux) / 2) * 1.3 + 24) +
          '" ry="' + f(Math.max(20, s * (((L + DECK) * uy) / 2 + 1.6))) + '" fill="url(#cg-ground)"/>',
      );
      [
        [0.6, L + 4.5, 15, '#101c16'],
        [-half - 1.9, L + 1.5, 12.5, '#14231c'],
        [half + 2.8, L + 2.5, 13.5, '#14231c'],
        [-half - 4.4, L * 0.5, 9.5, '#182a21'],
        [half + 5.4, L * 0.55, 10, '#182a21'],
      ].forEach((tree) => {
        const base = P(tree[0], -BASE, tree[1]);
        const h = tree[2] * s;
        let shape = '<rect x="' + f(base[0] - h * 0.022) + '" y="' + f(base[1] - h * 0.16) + '" width="' + f(h * 0.044) + '" height="' + f(h * 0.16) + '"/>';
        for (let i = 0; i < 4; i++) {
          const top = base[1] - h + i * h * 0.2;
          const bottom = top + h * 0.36;
          const hw = h * (0.07 + i * 0.035);
          shape += poly([[f(base[0]), f(top)], [f(base[0] + hw), f(bottom)], [f(base[0] - hw), f(bottom)]], '');
        }
        parts.push('<g fill="' + tree[3] + '">' + shape + '</g>');
      });
      parts.push('<ellipse cx="' + f((A[0] + C[0]) / 2) + '" cy="' + f(oy - H * s * 0.38) + '" rx="' + f(half * s * 1.5) + '" ry="' + f(H * s * 0.62) + '" fill="url(#cg-glow)"/>');

      // тінь під будинком, бічна балка й палі вздовж довгої сторони
      parts.push(poly([P(-half, -BASE, -DECK), P(half + 0.7, -BASE, -DECK), P(half + 0.7, -BASE, L), P(-half, -BASE, L)], 'fill="rgb(0 0 0 / 0.3)"'));
      const pileW = Math.max(2.5, 0.2 * s);
      const pileH = (BASE - 0.2) * s;
      const sidePiles = Math.max(2, Math.round(L / 2.5) + 1);
      for (let i = 0; i < sidePiles; i++) {
        const top = P(half, -0.2, 0.3 + (i * (L - 0.6)) / (sidePiles - 1));
        parts.push('<rect x="' + f(top[0] - pileW / 2) + '" y="' + top[1] + '" width="' + f(pileW) + '" height="' + f(pileH) + '" fill="#c9552b"/>');
      }
      parts.push(poly([P(half, 0, 0), P(half, 0, L), P(half, -0.22, L), P(half, -0.22, 0)], 'fill="#3d2716"'));

      // схил даху: темний фальц зі швами, мансардні вікна над мансардою
      parts.push(poly([T, C, P(half, 0, L), P(0, H, L)], 'fill="url(#cg-roof)"'));
      const seams = Math.min(48, Math.max(3, Math.round(L / 0.6)));
      for (let i = 1; i < seams; i++) {
        const z = (L * i) / seams;
        parts.push(seg(P(0, H, z), P(half, 0, z), 'stroke="rgb(255 255 255 / 0.09)" stroke-width="1"'));
      }
      if (g.loft > 0) {
        const yb = LOFT + 0.85;
        const yt = Math.min(LOFT + 2, H - 0.6);
        if (yt - yb >= 0.6) {
          const xAt = (y) => half * (1 - y / H);
          const hl = Math.min(0.55, L * 0.08);
          (g.loft === 1 ? [L * 0.28, L * 0.72] : [L * 0.75]).forEach((zc) =>
            parts.push(
              poly(
                [P(xAt(yt), yt, zc - hl), P(xAt(yb), yb, zc - hl), P(xAt(yb), yb, zc + hl), P(xAt(yt), yt, zc + hl)],
                'fill="#f2b25a" stroke="#141816" stroke-width="1.5"',
              ),
            ),
          );
        }
      }
      parts.push(seg(P(0, H, 0), P(0, H, L), 'stroke="#5f6863" stroke-width="2" stroke-linecap="round"'));
      parts.push(seg(P(0, H, L), P(half, 0, L), 'stroke="#141816" stroke-width="1"'));

      // фасад: скло з теплим світлом, обшиті деревом низькі кути, імпости, двері, перекриття мансарди
      parts.push(poly([A, T, C], 'fill="url(#cg-glass)"'));
      const inner = ['<g clip-path="url(#cg-gable)">'];
      const lean = H * 0.35;
      [[-half * 0.62, W * 0.075], [-half * 0.3, W * 0.03]].forEach((ray) =>
        inner.push(
          poly([P(ray[0], 0, 0), P(ray[0] + ray[1], 0, 0), P(ray[0] + ray[1] + lean, H, 0), P(ray[0] + lean, H, 0)], 'fill="rgb(255 255 255 / 0.1)"'),
        ),
      );
      const corner = half - 1.15 / tan; // далі від центру стеля нижча за 1,15 м — там глуха обшивка
      if (corner > 0.9) {
        inner.push(poly([P(-half, 0, 0), P(-corner, 1.15, 0), P(-corner, 0, 0)], 'fill="#7d4f2b"'));
        inner.push(poly([P(half, 0, 0), P(corner, 1.15, 0), P(corner, 0, 0)], 'fill="#7d4f2b"'));
      }
      const frame = 'stroke="#171b19" stroke-width="' + f(Math.max(1.4, 0.07 * s)) + '"';
      const hasLoft = g.loft > 0 && LOFT < H - 0.5;
      if (hasLoft) {
        inner.push(poly([P(-half, LOFT, 0), P(half, LOFT, 0), P(half, LOFT - 0.24, 0), P(-half, LOFT - 0.24, 0)], 'fill="' + (g.loft === 1 ? '#4a2e19' : 'rgb(74 46 25 / 0.62)') + '"'));
        if (g.loft < 1) {
          // мансарда лише в глибині: за склом видно її край з поруччям
          inner.push(seg(P(-half, LOFT + 0.95, 0), P(half, LOFT + 0.95, 0), 'stroke="rgb(40 26 14 / 0.7)" stroke-width="' + f(Math.max(1, 0.05 * s)) + '"'));
          for (let x = -Math.floor(half / 0.6) * 0.6; x <= half; x += 0.6)
            inner.push(seg(P(x, LOFT, 0), P(x, LOFT + 0.95, 0), 'stroke="rgb(40 26 14 / 0.5)" stroke-width="1"'));
        }
      }
      const limit = corner > 0.9 ? corner : half;
      for (let x = 0.55; x <= limit + 0.01; x += 1.3) {
        inner.push(seg(P(x, 0, 0), P(x, H, 0), frame));
        inner.push(seg(P(-x, 0, 0), P(-x, H, 0), frame));
      }
      if (corner > 0.9) {
        inner.push(seg(P(corner, 0, 0), P(corner, 1.15, 0), frame));
        inner.push(seg(P(-corner, 0, 0), P(-corner, 1.15, 0), frame));
      }
      if (H > 3.2) inner.push(seg(P(-half, 2.15, 0), P(half, 2.15, 0), frame));
      if (H > 7.5 && !hasLoft) inner.push(seg(P(-half, 4.6, 0), P(half, 4.6, 0), frame));
      const doorTop = Math.min(2.15, H - 0.6);
      inner.push(poly([P(-0.55, 0, 0), P(0.55, 0, 0), P(0.55, doorTop, 0), P(-0.55, doorTop, 0)], 'fill="rgb(255 240 205 / 0.28)" ' + frame));
      inner.push(seg(P(0, 0, 0), P(0, doorTop, 0), frame));
      inner.push('</g>');
      parts.push(inner.join(''));
      const edge = 'M' + A.join(' ') + 'L' + T.join(' ') + 'L' + C.join(' ');
      const board = Math.max(3.5, 0.26 * s);
      parts.push('<path d="' + edge + '" fill="none" stroke="#1a1e1c" stroke-width="' + f(board + 3) + '" stroke-linejoin="miter" stroke-miterlimit="8"/>');
      parts.push('<path d="' + edge + '" fill="none" stroke="#c98548" stroke-width="' + f(board) + '" stroke-linejoin="miter" stroke-miterlimit="8"/>');
      parts.push(seg(A, C, 'stroke="#3d2716" stroke-width="' + f(Math.max(2.5, 0.16 * s)) + '"'));

      // тераса на палях і сходи
      const dl = -half - 0.3;
      const dr = half + 0.3;
      parts.push(poly([P(dl, 0, -DECK), P(dr, 0, -DECK), P(dr, 0, 0), P(dl, 0, 0)], 'fill="#96643b"'));
      const boards = Math.min(8, Math.max(2, Math.round((DECK * uy * s) / 4)));
      for (let i = 1; i < boards; i++) {
        const z = (-DECK * i) / boards;
        parts.push(seg(P(dl, 0, z), P(dr, 0, z), 'stroke="rgb(0 0 0 / 0.17)" stroke-width="1"'));
      }
      const deckPiles = Math.max(2, Math.round(W / 2.4) + 1);
      for (let i = 0; i < deckPiles; i++) {
        const top = P(-half + (i * W) / (deckPiles - 1), -0.2, -DECK);
        parts.push('<rect x="' + f(top[0] - pileW / 2) + '" y="' + top[1] + '" width="' + f(pileW) + '" height="' + f(pileH) + '" fill="#c9552b"/>');
      }
      parts.push(poly([P(dr, 0, -DECK), P(dr, 0, 0), P(dr, -0.2, 0), P(dr, -0.2, -DECK)], 'fill="#432a17"'));
      parts.push(poly([P(dl, 0, -DECK), P(dr, 0, -DECK), P(dr, -0.2, -DECK), P(dl, -0.2, -DECK)], 'fill="#5a391f"'));
      const sw = Math.min(0.8, half - 0.4);
      for (let i = 1; i <= 2; i++) {
        const y = -0.18 * i;
        const z0 = -DECK - (i - 1) * 0.3;
        const z1 = -DECK - i * 0.3;
        parts.push(poly([P(-sw, y, z0), P(sw, y, z0), P(sw, y, z1), P(-sw, y, z1)], 'fill="#8a5a32"'));
        parts.push(poly([P(-sw, y, z1), P(sw, y, z1), P(sw, y - 0.18, z1), P(-sw, y - 0.18, z1)], 'fill="#4d3019"'));
      }

      // людина на терасі — для масштабу
      const px = -Math.min(Math.max(half * 0.5, 1.2), Math.max(half - 0.5, 0.6));
      const feet = P(px, 0, -DECK * 0.5);
      parts.push('<ellipse cx="' + feet[0] + '" cy="' + feet[1] + '" rx="' + f(0.34 * s) + '" ry="' + f(0.09 * s) + '" fill="rgb(0 0 0 / 0.38)"/>');
      parts.push(person(feet[0], feet[1], s, false));

      // розміри: ширина спереду, висота ліворуч, довжина вздовж схилу
      const w1 = P(-half, -BASE, -DECK - 0.6);
      const w2 = P(half, -BASE, -DECK - 0.6);
      const wy = w1[1] + 14;
      parts.push('<path class="c-dim" d="M' + w1[0] + ' ' + wy + 'H' + w2[0] + 'M' + w1[0] + ' ' + (wy - 5) + 'v10M' + w2[0] + ' ' + (wy - 5) + 'v10"/>');
      parts.push('<text text-anchor="middle" x="' + f((w1[0] + w2[0]) / 2) + '" y="' + f(wy + 21) + '">' + comma(g.width) + ' м</text>');
      const hx = Math.max(16, P(dl, 0, -DECK - 0.6)[0] - 12);
      parts.push('<path class="c-grid" stroke-dasharray="3 4" d="M' + hx + ' ' + T[1] + 'H' + T[0] + '"/>');
      parts.push('<path class="c-dim" d="M' + f(hx) + ' ' + f(oy) + 'V' + T[1] + 'M' + f(hx - 5) + ' ' + f(oy) + 'h10M' + f(hx - 5) + ' ' + T[1] + 'h10"/>');
      parts.push('<text text-anchor="middle" transform="translate(' + f(hx - 8) + ' ' + f((oy + T[1]) / 2) + ') rotate(-90)">' + comma(g.ridge) + ' м</text>');
      const nx = Math.sin(B);
      const ny = Math.cos(B);
      const off = BASE * s + 10;
      const l1 = P(half, 0, 0);
      const l2 = P(half, 0, L);
      const a1 = [f(l1[0] + nx * off), f(l1[1] + ny * off)];
      const a2 = [f(l2[0] + nx * off), f(l2[1] + ny * off)];
      const tick = (p) => 'M' + f(p[0] - nx * 5) + ' ' + f(p[1] - ny * 5) + 'L' + f(p[0] + nx * 5) + ' ' + f(p[1] + ny * 5);
      parts.push('<path class="c-dim" d="M' + a1.join(' ') + 'L' + a2.join(' ') + tick(a1) + tick(a2) + '"/>');
      parts.push(
        '<text text-anchor="middle" transform="translate(' + f((a1[0] + a2[0]) / 2 + nx * 17) + ' ' + f((a1[1] + a2[1]) / 2 + ny * 17) + ') rotate(-28)">' + comma(g.length) + ' м</text>',
      );
      return {
        title: 'Модель А-фрейму ' + comma(g.width) + ' × ' + comma(g.length) + ' м із людиною для масштабу',
        body: parts.join(''),
      };
    }

    /* Вигляд «Переріз»: де в будинку можна стояти на повний зріст */
    function drawSection(g) {
      const box = { left: 70, right: 26, top: 34, base: 336 };
      const tan = Math.tan((g.angle * Math.PI) / 180);
      const H = (g.width / 2) * tan;
      const s = Math.min((VIEW.w - box.left - box.right) / g.width, (box.base - box.top) / H);
      const cx = box.left + (VIEW.w - box.left - box.right) / 2;
      const y0 = box.base;
      const half = (g.width / 2) * s;
      const apex = y0 - H * s;
      const parts = [];
      // сітка: лінія на кожен метр, у високих будинках — рідше
      const step = H > 24 ? 5 : H > 12 ? 2 : 1;
      for (let m = step; m < H; m += step)
        parts.push('<path class="c-grid" d="M' + f(cx - half - 14) + ' ' + f(y0 - m * s) + 'H' + f(cx + half + 14) + '"/>');
      if (g.standingWidth > 0) {
        const sw = (g.standingWidth / 2) * s;
        parts.push('<rect class="c-stand" x="' + f(cx - sw) + '" y="' + f(y0 - lib.HEADROOM * s) + '" width="' + f(sw * 2) + '" height="' + f(lib.HEADROOM * s) + '"/>');
      }
      parts.push('<path class="c-roof" d="M' + f(cx - half) + ' ' + y0 + 'L' + cx + ' ' + f(apex) + 'L' + f(cx + half) + ' ' + y0 + 'Z"/>');
      parts.push('<path class="c-ground" d="M' + (box.left - 30) + ' ' + y0 + 'H' + (VIEW.w - 6) + '"/>');
      if (g.standingWidth > 0.6) parts.push(person(cx - Math.min(half * 0.3, (g.standingWidth / 4) * s), y0, s, true));
      if (g.loft > 0 && g.loftWidth > 0) {
        const ly = y0 - LOFT * s;
        const lw = (g.loftWidth / 2) * s;
        if (g.loftStandingWidth > 0) {
          const lsw = (g.loftStandingWidth / 2) * s;
          parts.push('<rect class="c-stand" x="' + f(cx - lsw) + '" y="' + f(ly - lib.HEADROOM * s) + '" width="' + f(lsw * 2) + '" height="' + f(lib.HEADROOM * s) + '"/>');
        }
        parts.push('<path class="c-loft" d="M' + f(cx - lw) + ' ' + f(ly) + 'H' + f(cx + lw) + '"/>');
        if (g.loftStandingWidth > 0.5) parts.push(person(cx, ly, s, true));
        if (cx + lw + 8 + 70 < VIEW.w) parts.push('<text class="t-muted" x="' + f(cx + lw + 8) + '" y="' + f(ly + 4) + '">мансарда</text>');
      }
      const r = 30;
      const rad = (g.angle * Math.PI) / 180;
      parts.push('<path class="c-arc" d="M' + f(cx - half + r) + ' ' + y0 + 'A' + r + ' ' + r + ' 0 0 0 ' + f(cx - half + r * Math.cos(rad)) + ' ' + f(y0 - r * Math.sin(rad)) + '"/>');
      parts.push('<text x="' + f(cx - half + r + 6) + '" y="' + (y0 - 9) + '">' + comma(g.angle) + '°</text>');
      const dx = Math.max(22, cx - half - 26);
      parts.push('<path class="c-dim" d="M' + f(dx) + ' ' + y0 + 'V' + f(apex) + 'M' + f(dx - 5) + ' ' + y0 + 'h10M' + f(dx - 5) + ' ' + f(apex) + 'h10"/>');
      parts.push('<text text-anchor="middle" transform="translate(' + f(dx - 9) + ' ' + f((y0 + apex) / 2) + ') rotate(-90)">' + comma(g.ridge) + ' м</text>');
      const dy = y0 + 24;
      parts.push('<path class="c-dim" d="M' + f(cx - half) + ' ' + dy + 'H' + f(cx + half) + 'M' + f(cx - half) + ' ' + (dy - 5) + 'v10M' + f(cx + half) + ' ' + (dy - 5) + 'v10"/>');
      parts.push('<text text-anchor="middle" x="' + cx + '" y="' + (dy + 22) + '">' + comma(g.width) + ' м</text>');
      return {
        title: 'Поперечний переріз А-фрейму: ширина ' + comma(g.width) + ' м, висота ' + comma(g.ridge) + ' м',
        body: parts.join(''),
      };
    }

    function syncRange(key) {
      const field = fields[key];
      const min = Number(field.range.min);
      const max = Number(field.range.max);
      const value = Math.min(max, Math.max(min, state[key]));
      field.range.value = value;
      field.range.style.setProperty('--p', ((value - min) / (max - min)) * 100 + '%');
      // розмір вписано цифрами й він за межами повзунка — показуємо це на самому повзунку
      field.range.classList.toggle('is-beyond', state[key] < min || state[key] > max);
    }
    function render() {
      const g = lib.aframeGeometry(state);
      out.total.textContent = g.totalFloor;
      out.ground.textContent = comma(Math.round(g.groundFloor));
      out.loft.textContent = g.loft ? comma(Math.round(g.loftFloor)) : '0';
      out.ridge.textContent = comma(g.ridge);
      out.roof.textContent = g.roofArea;
      let note =
        (state.view === 'section'
          ? 'Зелена зона — де стеля вища за ' + comma(lib.HEADROOM) + ' м. '
          : 'Постать на терасі — людина зростом 175 см. ') +
        (g.standingWidth >= 0.5
          ? 'На першому поверсі на повний зріст можна стояти в смузі завширшки ' + comma(g.standingWidth) + ' м.'
          : 'Стати на повний зріст у такому будинку ніде: стеля нижча за ' + comma(lib.HEADROOM) + ' м.');
      if (g.loft > 0) {
        if (!g.loftUsable)
          note += ' Мансарда за таких розмірів вийде затісною: збільште ширину або кут схилу.';
        else if (g.loftStandingWidth > 0)
          note += ' Мансарда — ' + comma(g.loftWidth) + ' м по підлозі, на повний зріст — ' + comma(g.loftStandingWidth) + ' м під коником.';
        else note += ' Мансарда — ' + comma(g.loftWidth) + ' м по підлозі: спальне місце, а не кімната на повний зріст.';
      }
      if (g.extraLevel) note += ' Висота дозволяє ще один рівень над мансардою.';
      if (g.width > fields.width.limits.slider.max || g.length > fields.length.limits.slider.max)
        note += ' Для такого великого будинку конструкцію обов’язково рахує проєктувальник.';
      out.note.textContent = note;
      const use3d = state.view === 'model' && !!viewer;
      if (stage) stage.hidden = !use3d;
      svg.toggleAttribute('hidden', use3d);
      if (use3d) {
        viewer.setScene(window.AFrame3D.buildScene(g));
        // підпис називає свій розмір — не сплутати, навіть коли модель повернуто
        dims.width.textContent = 'ширина ' + comma(g.width) + ' м';
        dims.length.textContent = 'довжина ' + comma(g.length) + ' м';
        dims.height.textContent = 'висота ' + comma(g.ridge) + ' м';
        canvas.setAttribute(
          'aria-label',
          'Тривимірна модель А-фрейму ' + comma(g.width) + ' × ' + comma(g.length) + ' м, висота ' + comma(g.ridge) + ' м. Обертайте мишею, пальцем або стрілками.',
        );
      } else {
        const drawing = state.view === 'section' ? drawSection(g) : drawModel(g);
        svg.setAttribute('viewBox', '0 0 ' + VIEW.w + ' ' + (state.view === 'section' ? VIEW.h : MODEL_H));
        svg.innerHTML = '<title id="calc-svg-title">' + drawing.title + '</title>' + drawing.body;
      }
      return g;
    }

    Object.keys(fields).forEach((key) => {
      const field = fields[key];
      const limits = field.limits;
      field.range.addEventListener('input', () => {
        state[key] = Number(field.range.value);
        field.num.value = show(state[key]);
        field.num.removeAttribute('aria-invalid');
        syncRange(key);
        render();
      });
      // Під час набору нічого не «виправляємо»: креслення оновлюється, щойно число придатне
      field.num.addEventListener('input', () => {
        const value = lib.parseDecimal(field.num.value);
        const ok = Number.isFinite(value) && value >= limits.min && value <= limits.max;
        if (ok) {
          field.num.removeAttribute('aria-invalid');
          state[key] = value;
          syncRange(key);
          render();
        } else field.num.setAttribute('aria-invalid', 'true');
      });
      // Коли поле залишають — підганяємо число під дозволені межі й кажемо про це
      field.num.addEventListener('change', () => {
        const value = lib.parseDecimal(field.num.value);
        if (Number.isFinite(value)) {
          const fixed = Math.min(limits.max, Math.max(limits.min, Math.round(value * 100) / 100));
          if (fixed !== value)
            toast(field.name + ': від ' + comma(limits.min) + ' до ' + comma(limits.max) + field.unit + '.');
          state[key] = fixed;
        }
        field.num.value = show(state[key]);
        field.num.removeAttribute('aria-invalid');
        syncRange(key);
        render();
      });
      field.num.addEventListener('focus', () => field.num.select());
      field.num.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          field.num.blur();
        }
      });
      field.num.value = show(state[key]);
      syncRange(key);
    });
    $$('input[name="loft"]', calc).forEach((radio) =>
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        state.loft = Number(radio.value);
        render();
      }),
    );
    // Ракурси й режим «на весь екран» для тривимірної моделі
    $$('[data-cam]').forEach((button) =>
      button.addEventListener('click', () => {
        if (viewer) viewer.setView(button.dataset.cam, !calm.matches);
      }),
    );
    const full = $('#stage3d');
    const slot = $('#stage3d-slot');
    $$('[data-3d-expand]').forEach((button) =>
      button.addEventListener('click', () => {
        if (!viewer || !full || !slot) return;
        $('#stage3d-title').textContent = 'А-фрейм ' + show(state.width) + ' × ' + show(state.length) + ' м';
        openModal(full);
        if (!full.open) return;
        slot.appendChild(stage);
        stage.classList.add('is-full');
        viewer.resetZoom(); // кадр змінив пропорції — починаємо із цілого будинку
      }),
    );
    if (full)
      full.addEventListener('modal:closed', () => {
        stage.classList.remove('is-full');
        svg.parentNode.insertBefore(stage, svg);
        if (viewer) viewer.resetZoom();
      });
    // Перший показ: модель сама докручується до звичного ракурсу — видно, що її можна крутити
    if (viewer && stage && 'IntersectionObserver' in window && !calm.matches) {
      const once = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        once.disconnect();
        viewer.intro();
      }, { threshold: 0.5 });
      once.observe(stage);
    }
    const viewButtons = $$('[data-view]');
    viewButtons.forEach((button) =>
      button.addEventListener('click', () => {
        state.view = button.dataset.view;
        viewButtons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
        render();
      }),
    );
    render();

    let lastAuto = '';
    $('#calc-apply').addEventListener('click', () => {
      const g = render();
      const text = lib.describeAframe(g);
      pickType('Будинок А-фрейм');
      const area = $('#f-area');
      const note = $('#f-note');
      if (area) area.value = g.totalFloor;
      if (note) {
        const current = note.value.trim();
        if (!current || current === lastAuto) note.value = text;
        else if (lastAuto && current.includes(lastAuto)) note.value = current.replace(lastAuto, text);
        else note.value = current + '\n' + text;
        lastAuto = text;
      }
      showForm();
      goTo('#lead-form');
      flash(area);
      toast('Розміри додано до заявки — лишилось ім’я й телефон.');
    });
  });

  block('year', () => {
    const year = $('#year');
    if (year) year.textContent = new Date().getFullYear();
  });
})();
