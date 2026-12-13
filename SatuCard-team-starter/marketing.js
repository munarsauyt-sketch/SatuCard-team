'use strict';

(() => {
  const renderer = window.SATUCARD_RENDERER;
  if (!renderer) return;
  const samples = window.SATUCARD_SAMPLES;
  const images = new Map();
  const cards = [...document.querySelectorAll('[data-mark-card]')];
  const deferPreviews = typeof IntersectionObserver === 'function' &&
    typeof matchMedia === 'function' && matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  const nearby = new Set();
  const galleryRoot = document.querySelector('.gallery-grid') || document.querySelector('[data-template-item]')?.parentElement;
  if (galleryRoot) {
    const sizeButton = document.getElementById('gallery-size');
    if (sizeButton) {
      sizeButton.hidden = false;
      sizeButton.addEventListener('click', () => {
        const large = galleryRoot.classList.toggle('large-prints');
        sizeButton.setAttribute('aria-pressed', String(large));
      });
    }
    const existing = new Set([...document.querySelectorAll('[data-template-item]')].map(item => item.dataset.templateItem));
    for (const [key, template] of Object.entries(renderer.templates)) {
      if (existing.has(key)) continue;
      const article = document.querySelector('[data-template-item]').cloneNode(true);
      article.dataset.templateItem = key;
      const tone = renderer.templateTone(key);
      article.dataset.category = ['rays', 'blocks', 'rings'].includes(template.surface) ? tone + ' expressive' : tone;
      article.querySelector('h2').textContent = template.label;
      const link = article.querySelector('[data-editor-template]');
      link.dataset.editorTemplate = key;
      const canvas = article.querySelector('canvas');
      canvas.dataset.template = key;
      canvas.dataset.photo = window.SATUCARD_TEMPLATE_SAMPLES?.[key] || 'headphones';
      galleryRoot.append(article);
      cards.push(canvas);
    }
    for (const item of galleryRoot.querySelectorAll('[data-template-item]')) {
      if (!renderer.templateTone) continue;
      const accent = item.dataset.category.split(' ').includes('expressive');
      item.dataset.category = renderer.templateTone(item.dataset.templateItem) + (accent ? ' expressive' : '');
    }
  }
  const galleryCards = cards.filter(canvas => canvas.closest('[data-template-item]'));
  const originalSamples = new Map(galleryCards.map(canvas => [canvas, canvas.dataset.photo]));
  const productSelector = document.querySelector('[data-demo-product]');
  const prices = new Intl.NumberFormat('ru-RU');
  let gallerySample = 'mixed';
  function loadImage(key) {
    if (images.has(key)) return images.get(key);
    const promise = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image); image.onerror = reject;
      image.src = window.SATUCARD_DEMO_IMAGES?.[key] || `assets/images/${key}.jpg`;
    });
    images.set(key, promise); return promise;
  }
  async function renderCard(canvas) {
    const key = canvas.dataset.photo || 'headphones';
    try {
      const image = await loadImage(key);
      if (canvas.dataset.photo !== key) return;
      const sample = samples[key];
      renderer.render(canvas, { ...sample, title: sample.headline, subtitle: sample.title, description: '', template: canvas.dataset.template, format: 'portrait', brandName: 'YOUR STORE', photo: { fit: 'cover', radius: 24, ...sample.photo } }, { photo: image }, { scale: .48 });
      canvas.classList.add('rendered');
    } catch (_) {
      // Keep the real photo visible if local canvas or image rendering is unavailable.
    }
  }
  function updateGalleryCard(canvas) {
    const key = canvas.dataset.photo, sample = samples[key];
    const link = canvas.closest('[data-editor-template]'), article = canvas.closest('[data-template-item]');
    const fallback = link.querySelector('.canvas-fallback');
    fallback.src = `assets/images/${key}.jpg`; fallback.alt = sample.title;
    article.querySelector('[data-product-label]').textContent = `${sample.title} · ${prices.format(sample.price)} ₸`;
    link.setAttribute('aria-label', `${sample.title}. Открыть шаблон ${renderer.templates[link.dataset.editorTemplate].label} в редакторе`);
    const url = new URL(link.href, location.href);
    url.searchParams.set('photo', key); url.searchParams.set('style', link.dataset.editorTemplate);
    url.searchParams.set('theme', document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    link.href = url.href;
    canvas.classList.remove('rendered');
    if (!deferPreviews || nearby.has(canvas)) renderCard(canvas);
  }
  function updateCatalogStatus() {
    const status = document.getElementById('catalog-status'); if (!status) return;
    const kk = window.SATUCARD_LANGUAGE?.getLanguage() === 'kk';
    const all = document.querySelector('[data-template-filter="all"]');
    if (all) all.textContent = (kk ? 'Барлығы ' : 'Все ') + galleryCards.length;
    const visible = document.querySelectorAll('[data-template-item]:not([hidden])').length;
    status.textContent = kk
      ? 'Үлгілер: ' + visible + ' / ' + galleryCards.length + '. ' + (gallerySample === 'mixed' ? 'Әртүрлі тауарлар' : 'Бір тауар: ' + productSelector.selectedOptions[0].textContent) + '.'
      : `Шаблонов: ${visible} из ${galleryCards.length}. ${gallerySample === 'mixed' ? 'Разные товары' : 'Один товар: ' + samples[gallerySample].label}.`;
    const empty = document.getElementById('catalog-empty');
    if (empty) empty.hidden = visible !== 0;
  }
  function updateGallery() {
    gallerySample = samples[productSelector?.value] ? productSelector.value : 'mixed';
    if (productSelector) productSelector.value = gallerySample;
    galleryCards.forEach(canvas => {
      canvas.dataset.photo = gallerySample === 'mixed' ? originalSamples.get(canvas) : gallerySample;
      updateGalleryCard(canvas);
    });
    updateCatalogStatus();
  }
  document.querySelectorAll('[data-template-filter]').forEach(button => {
    button.addEventListener('click', () => {
      const filter = button.dataset.templateFilter;
      document.querySelectorAll('[data-template-filter]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      document.querySelectorAll('[data-template-item]').forEach(item => {
        const visible = filter === 'all' || item.dataset.category.split(' ').includes(filter);
        item.hidden = !visible;
      });
      updateCatalogStatus();
    });
  });
  document.addEventListener('satucard:language-change', updateCatalogStatus);
  productSelector?.addEventListener('change', updateGallery);
  // Browsers may restore a select after Back; keep the links and previews in sync.
  window.addEventListener('pageshow', updateGallery);
  document.querySelectorAll('[data-editor-template]').forEach(link => link.addEventListener('click', () => {
    const url = new URL(link.href, location.href);
    url.searchParams.set('theme', document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); link.href = url.href;
  }));
  Promise.resolve(document.fonts?.ready).then(() => {
    updateGallery();
    if (!deferPreviews) {
      cards.filter(canvas => !originalSamples.has(canvas)).forEach(renderCard);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          nearby.add(target);
          if (!target.classList.contains('rendered')) renderCard(target);
        } else {
          nearby.delete(target);
        }
      }
    }, { rootMargin: '180px 0px' });
    cards.forEach(card => observer.observe(card));
  });
})();
