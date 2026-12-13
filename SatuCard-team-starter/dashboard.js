'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const auth = window.SATUCARD_AUTH;
  const status = document.querySelector('#dashboard-status');
  const grid = document.querySelector('#my-cards');
  const count = document.querySelector('#cards-count');
  const page = document.querySelector('.dashboard-main');
  const loading = document.querySelector('#cards-loading');
  const empty = document.querySelector('#dashboard-empty');
  const retry = document.querySelector('#dashboard-retry');
  const profilePanel = document.querySelector('.profile-panel');
  retry?.addEventListener('click', () => location.reload());
  profilePanel.setAttribute('aria-busy', 'true');
  grid.setAttribute('aria-busy', 'true');
  const logout = document.querySelector('#logout-button');
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    await auth.signOut();
    location.replace(auth.accountPage('auth.html', {}, false));
  });

  const session = await auth.getSession();
  if (!session) { location.replace(auth.accountPage('auth.html')); return; }
  try {
    const profile = await auth.getProfile();
    if (!profile) throw new Error('Профиль не найден. Попробуйте войти снова.');
    if (!profile.profile_completed_at) { location.replace(auth.accountPage('profile.html', { registration: '1' })); return; }
    document.querySelector('#profile-title').textContent = profile.name;
    document.querySelector('#profile-email').textContent = profile.email;
    const created = new Date(profile.created_at);
    const updateCreated = () => {
      const kk = document.documentElement.lang === 'kk';
      const formatted = Number.isFinite(created.getTime()) ? new Intl.DateTimeFormat(kk ? 'kk-KZ' : 'ru-RU', { dateStyle: 'long' }).format(created) : '';
      document.querySelector('#profile-created').textContent = formatted ? (kk ? 'Тіркелген күні — ' : 'В SatuCard с ') + formatted : '';
    };
    updateCreated();
    document.addEventListener('satucard:language-change', updateCreated);
    document.querySelector('.profile-avatar').textContent = profile.name[0].toUpperCase();
  } catch (error) {
    if (['sign_in_required', 'mail_proof_required', 'email_unconfirmed'].includes(error.code)) { location.replace(auth.accountPage('auth.html', { verify: '1' })); return; }
    status.textContent = error.message || 'Не удалось загрузить профиль.';
    status.dataset.state = 'error';
    if (retry) retry.hidden = false;
    document.querySelector('#profile-title').textContent = 'Профиль недоступен';
    loading.hidden = true;
    page.dataset.state = 'error';
    grid.setAttribute('aria-busy', 'false');
    return;
  } finally {
    profilePanel.setAttribute('aria-busy', 'false');
  }

  try {
    let loadedTotal = 0;
    const renderCards = (cards) => {
      cards.forEach(card => {
        const link = document.createElement('a');
        link.className = 'my-card';
        link.href = `api/share?id=${encodeURIComponent(card.id)}`;
        link.setAttribute('aria-label', `Открыть карточку «${card.title}»`);
        const media = document.createElement('div');
        media.className = 'my-card-image-stage';
        const image = document.createElement('img');
        image.src = card.imageUrl;
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        const format = document.createElement('span');
        format.className = 'my-card-format';
        format.textContent = { portrait: 'ПОСТ / 4:5', portrait34: 'МАРКЕТПЛЕЙС / 3:4', square: 'КАТАЛОГ / 1:1', story: 'ИСТОРИЯ / 9:16' }[card.format] || 'КАРТОЧКА';
        media.append(image, format);
        const body = document.createElement('div');
        body.className = 'my-card-body';
        const title = document.createElement('strong');
        title.textContent = card.title;
        const price = document.createElement('span');
        price.className = 'my-card-price';
        price.textContent = card.price === null ? 'Цена не указана' : `${new Intl.NumberFormat('ru-RU').format(Number(card.price))} ₸`;
        const arrow = document.createElement('span');
        arrow.className = 'my-card-arrow';
        arrow.textContent = '↗';
        arrow.setAttribute('aria-hidden', 'true');
        const date = document.createElement('span');
        date.className = 'my-card-date';
        date.textContent = `Опубликовано ${new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(card.createdAt))}`;
        body.append(title, price, arrow, date);
        link.append(media, body);
        const item = document.createElement('article');
        const actions = document.createElement('div');
        actions.className = 'publication-actions';
        const edit = document.createElement('a');
        edit.className = 'button button-light';
        edit.textContent = 'Обновить карточку';
        const params = new URLSearchParams({ publication: card.id });
        try { const draft = localStorage.getItem('satucard-publication-draft-' + card.id); if (draft) params.set('draft', draft); } catch (_) {}
        edit.href = 'editor.html?' + params;
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'button button-danger'; remove.textContent = 'Снять с публикации';
        remove.addEventListener('click', async () => {
          if (!confirm('Снять «' + card.title + '» с публикации? Ссылка перестанет открываться.')) return;
          remove.disabled = true;
          try {
            const active = await auth.getSession();
            const query = new URLSearchParams({ id: card.id, imagePath: card.imagePath });
            const response = await fetch('api/cards?' + query, { method: 'DELETE', headers: { Authorization: 'Bearer ' + active.access_token } });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            item.remove(); status.textContent = 'Карточка снята с публикации.';
            loadedTotal = Math.max(0, loadedTotal - 1);
            count.textContent = String(grid.children.length);
            status.dataset.state = 'ready';
            empty.hidden = grid.children.length > 0 || !!document.querySelector('#load-more-cards');
            page.dataset.state = empty.hidden ? 'ready' : 'empty';
          } catch (error) { status.textContent = error.message || 'Не удалось снять карточку с публикации.'; status.dataset.state = 'error'; }
          finally { remove.disabled = false; }
        });
        actions.append(edit, remove); item.append(link, actions); grid.append(item);
      });
      loadedTotal = grid.children.length;
      count.textContent = `${loadedTotal}`;
    };

    const initial = typeof auth.getMyCardsPage === 'function'
      ? await auth.getMyCardsPage(0)
      : { cards: await auth.getMyCards(), nextOffset: null };
    const cards = initial.cards;
    status.textContent = cards.length ? '' : 'В коллекции пока нет опубликованных карточек.';
    empty.hidden = cards.length > 0;
    page.dataset.state = cards.length ? 'ready' : 'empty';
    status.dataset.state = page.dataset.state;
    renderCards(cards);

    if (initial.nextOffset !== null) {
      const moreButton = document.createElement('button');
      moreButton.id = 'load-more-cards';
      moreButton.type = 'button';
      moreButton.className = 'button button-light';
      moreButton.textContent = 'Показать ещё';
      let nextOffset = initial.nextOffset;
      moreButton.addEventListener('click', async () => {
        if (nextOffset === null) return;
        moreButton.disabled = true;
        try {
          const next = await auth.getMyCardsPage(nextOffset);
          renderCards(next.cards);
          nextOffset = next.nextOffset;
          if (nextOffset === null) moreButton.remove();
          empty.hidden = grid.children.length > 0 || nextOffset !== null;
          page.dataset.state = empty.hidden ? 'ready' : 'empty';
          status.textContent = '';
          status.dataset.state = page.dataset.state;
        } catch (error) {
          status.textContent = error.message || 'Не удалось загрузить ещё карточки.';
          status.dataset.state = 'error';
        } finally {
          moreButton.disabled = false;
        }
      });
      grid.after(moreButton);
    }
  } catch (error) {
    status.textContent = error.message || 'Не удалось загрузить карточки.';
    status.dataset.state = 'error';
    if (retry) retry.hidden = false;
    page.dataset.state = 'error';
  } finally {
    loading.hidden = true;
    grid.setAttribute('aria-busy', 'false');
  }
});
