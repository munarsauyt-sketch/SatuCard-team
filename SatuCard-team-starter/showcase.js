'use strict';

(() => {
  const renderer = window.SATUCARD_RENDERER;
  const lightweight = matchMedia('(max-width: 767px), (pointer: coarse)');
  const shelf = document.querySelector('.poster-shelf');
  if (!renderer || !shelf || !window.SATUCARD_POSTER_SETTINGS) return;
  shelf.querySelector('.poster-controls').hidden = false;
  const scene = shelf.closest('.cover-spread');
  const stack = shelf.querySelector('.poster-stack');
  const output = shelf.querySelector('[role=status]');
  const compact = matchMedia('(max-width: 740px)');
  const drift = matchMedia('(min-width: 768px) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  const presets = window.SATUCARD_POSTERS;

  // Reuse the six shop examples, including their editor destinations and niche fields.
  for (const item of document.querySelectorAll('.niche-strip nav a')) {
    const url = new URL(item.href);
    const key = url.searchParams.get('photo');
    if (!Object.hasOwn(presets, key)) continue;
    url.searchParams.set('layout', 'poster');
    const link = document.createElement('a');
    link.dataset.poster = key;
    link.href = url.href;
    const thumbnail = item.querySelector('img').cloneNode();
    thumbnail.decoding = 'async';
    thumbnail.fetchPriority = 'low';
    link.append(thumbnail, document.createElement('canvas'));
    link.lastElementChild.hidden = true;
    stack.append(link);
  }
  const [previous, ...posters] = stack.querySelectorAll('[data-poster]');
  posters.push(previous); // Begin with Atelier, between Pulse and Matcha.
  let selected = 0;
  const number = n => String(n).padStart(2, '0');
  const ready = new Set();

  function paint(link) {
    if (!ready.has(link)) return;
    const image = link.querySelector('img');
    const canvas = link.querySelector('canvas');
    const scale = link.classList.contains('satellite') ? .22 : lightweight.matches ? .48 : .8;
    if (!canvas.hidden && canvas.width >= 900 * scale) return;
    try {
      renderer.render(canvas, window.SATUCARD_POSTER_SETTINGS(link.dataset.poster), { photo: image }, { scale });
      canvas.hidden = false;
      image.hidden = true;
    } catch (_) { /* Keep the linked product photograph if canvas is unavailable. */ }
  }

  // Each address is a resting position outside the copy and the controls.
  // Measure only on layout changes. The compositor handles the drift between them.
  function orbitLayout(field, box) {
    // Positions use the centre of the page as x=0. Allow for wrapped Kazakh copy.
    const w = Math.min(document.documentElement.clientWidth, 1580);
    if (compact.matches) {
      const x = Math.min(field.width * .43, 225);
      const size = Math.min(45, field.width * .119);
      const topSize = Math.min(size, 39);
      return [
        [-x, field.top + 38, topSize, -15], [x, field.top + 38, topSize, 14],
        [x, box.top - 17, size, -12], [x, field.bottom - 44, size, 12],
        [-x, field.bottom - 44, size, -14], [-x, box.top - 17, size, 16]
      ];
    }
    const above = scene.querySelector('.cover-kicker').getBoundingClientRect().top - field.top;
    const below = field.bottom - scene.querySelector('.cover-perks').getBoundingClientRect().bottom;
    const high = box.top - field.top + box.height * .14;
    return [
      [-.03 * w, field.top + above / 2 + 15, Math.min(.063 * w, above * .61), 14],
      [.411 * w, field.top + high * .48, Math.min(.075 * w, high * .46), 18],
      [.444 * w, box.bottom + 15, .05 * w, -13],
      [-.055 * w, field.bottom - below / 2 - 16, Math.min(.071 * w, below * .64), -16],
      [-.362 * w, field.bottom - below / 2, Math.min(.051 * w, below * .45), 13],
      [-.414 * w, field.top + above / 2, Math.min(.054 * w, above * .45), -16]
    ];
  }
  function positionOrbits() {
    if (shelf.hidden) return;
    const box = stack.getBoundingClientRect();
    const field = scene.getBoundingClientRect();
    const orbits = orbitLayout(field, box);
    const cardWidth = box.width * .49;
    const cx = box.left + box.width / 2 - field.left - field.width / 2;
    const cy = box.top + cardWidth * .625;
    for (const link of posters) {
      if (!link.classList.contains('satellite')) continue;
      const [x, y, width, angle] = orbits[Number(link.dataset.slot) - 2];
      link.style.setProperty('--orbit', `translate(${x - cx}px,${y - cy}px) rotate(${angle}deg) scale(${width / cardWidth})`);
    }
  }
  if ('ResizeObserver' in window) {
    const resize = new ResizeObserver(positionOrbits);
    resize.observe(scene.querySelector('.hero-studio-backdrop'));
    resize.observe(stack);
    resize.observe(scene.querySelector('.cover-copy'));
  } else {
    window.addEventListener('resize', positionOrbits);
  }

  let visible = true;
  function syncMotion() {
    scene.classList.toggle('in-motion', drift.matches && visible && !document.hidden);
  }
  document.addEventListener('visibilitychange', syncMotion);
  drift.addEventListener('change', syncMotion);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncMotion();
    }).observe(scene);
  }

  function labels() {
    const kk = document.documentElement.lang === 'kk';
    for (const link of posters) {
      const title = presets[link.dataset.poster].title;
      const action = link.classList.contains('satellite')
        ? (kk ? 'Мұқабаны көрсету' : 'Показать обложку')
        : (kk ? 'Редакторда ашу' : 'Открыть в редакторе');
      link.setAttribute('aria-label', action + ' «' + title + '»');
    }
    syncMotion();
  }
  document.addEventListener('DOMContentLoaded', labels, { once: true });
  document.addEventListener('satucard:language-change', labels);
  function selectPoster(delta) {
    const count = posters.length;
    selected = (selected + delta + count) % count;
    const focus = [posters[(selected + count - 1) % count], posters[selected], posters[(selected + 1) % count]];
    // Only the cards changing roles travel. Keep every other background target in place.
    const vacant = new Set(posters.slice(3).map((_, i) => i + 2));
    for (const link of posters) {
      if (!focus.includes(link)) vacant.delete(Number(link.dataset.slot));
    }
    const free = vacant.values();
    for (const link of posters) {
      const side = focus.indexOf(link);
      const far = side === -1;
      if (!far) link.dataset.slot = side - 1;
      else if (!link.classList.contains('satellite')) link.dataset.slot = free.next().value;
      link.classList.toggle('satellite', far);
      if (far) link.setAttribute('role', 'button');
      else link.removeAttribute('role');
      paint(link);
    }
    const key = posters[selected].dataset.poster;
    scene.dataset.product = key;
    output.textContent = presets[key].title + '  ·  ' + number(selected + 1) + ' / ' + number(count);
    positionOrbits();
    labels();
  }
  selectPoster(0);
  // Give the three foreground covers first use of the mobile image decoder.
  const nextIdle = () => new Promise(resolve => {
    if (window.requestIdleCallback) window.requestIdleCallback(resolve, { timeout: 350 });
    else setTimeout(resolve, 32);
  });
  const prints = posters.map((link, index) => {
    link.addEventListener('click', event => {
      if (!link.classList.contains('satellite') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      selectPoster(index - selected);
    });
    link.addEventListener('keydown', event => {
      if (event.key === ' ' && link.classList.contains('satellite')) {
        event.preventDefault();
        link.click();
      }
    });
    const image = link.querySelector('img');
    const state = window.SATUCARD_POSTER_SETTINGS(link.dataset.poster);
    const face = renderer.fonts[state.font].family;
    const prepare = () => Promise.all([image.decode(), document.fonts?.load('500 50px ' + face, state.title), document.fonts?.load('800 40px "Golos Text"', '₸')])
      .then(() => { ready.add(link); paint(link); })
      .catch(() => { /* Keep the photograph as a fallback. */ });
    return { prepare, background: lightweight.matches && link.classList.contains('satellite') };
  });
  const foreground = Promise.all(prints.filter(job => !job.background).map(job => job.prepare()));
  const painted = foreground.then(async () => {
    for (const job of prints) {
      if (!job.background) continue;
      await nextIdle();
      await job.prepare();
    }
  });
  shelf.querySelectorAll('[data-turn]').forEach(button => {
    button.addEventListener('click', () => selectPoster(Number(button.dataset.turn)));
  });
  let start;
  shelf.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  shelf.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0], dx = end.clientX - start.clientX;
    if (Math.abs(dx) > 45 && Math.abs(dx) > 2 * Math.abs(end.clientY - start.clientY)) selectPoster(dx < 0 ? 1 : -1);
    start = null;
  }, { passive: true });
  // Reuse tiny copies of the existing canvases. No extra photos or per-frame drawing.
  const field = document.querySelector('.print-field');
  if (!field) return;
  painted.then(() => {
    const observer = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.classList.toggle('in-view', entry.isIntersecting);
    });
    for (const [index, link] of posters.entries()) {
      const source = link.querySelector('canvas');
      if (source.hidden) continue;
      const tile = document.createElement('canvas');
      tile.width = 112;
      tile.height = 140;
      const context = tile.getContext('2d');
      if (!context) continue;
      context.drawImage(source, 0, 0, tile.width, tile.height);
      tile.style.top = (index + .5) * 100 / posters.length + '%';
      tile.style.animationDelay = -index * 2.7 + 's';
      field.append(tile);
      if (observer) observer.observe(tile);
    }
    field.hidden = !field.childElementCount;
  });
})();
