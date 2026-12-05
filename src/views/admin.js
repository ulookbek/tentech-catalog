const { esc, formatPrice, priceInfo } = require('../util');

const CSS = `
*{box-sizing:border-box}
body{margin:0;font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f3f4f6;color:#16181d}
a{color:#1d4ed8}
.bar{display:flex;align-items:center;gap:12px;padding:12px 16px;background:#16181d;color:#fff}
.bar a{color:#fff}.bar strong{margin-right:auto}
.bar button{background:none;border:0;color:#fff;padding:0;min-height:0;text-decoration:underline}
main{max-width:860px;margin:0 auto;padding:16px}
section{background:#fff;border:1px solid #e2e4e9;border-radius:12px;padding:16px;margin-bottom:16px}
h1{font-size:22px;margin:0 0 16px}h2{font-size:18px;margin:0 0 12px}
label{display:block;font-size:14px;color:#555b66;margin-bottom:10px}
input[type=text],input[type=password],select,textarea{display:block;width:100%;margin-top:4px;padding:10px 12px;font:inherit;border:1px solid #c9cdd5;border-radius:8px;background:#fff}
input[type=file]{display:block;margin-top:6px;max-width:100%;font:inherit}
button{font:inherit;min-height:42px;padding:8px 16px;border-radius:8px;border:1px solid #16181d;background:#16181d;color:#fff;cursor:pointer}
button.ghost{background:#fff;color:#16181d;border-color:#c9cdd5}
button.danger{background:#fff;color:#b91c1c;border-color:#f0b4b4}
button.sq{min-width:42px;padding:8px}
button:disabled{opacity:.35;cursor:default}
form.inline{display:inline}
.row{display:flex;align-items:center;gap:8px;padding:10px 0;border-top:1px solid #eef0f3}
.row:first-of-type{border-top:0}
.row .grow{flex:1;min-width:0}
.row.wrap{flex-wrap:wrap;justify-content:flex-end}
.row form.grow{display:flex;gap:8px;flex:1 1 320px}
.row.wrap>div.grow{flex:1 1 200px}
.off .thumb{opacity:.4}
textarea{min-height:140px;resize:vertical;line-height:1.5}
.tag{display:inline-block;padding:1px 8px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:13px}
.row form.grow input{margin-top:0}
.cols{display:grid;gap:0 12px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))}
.thumb{width:56px;height:56px;border-radius:8px;object-fit:cover;background:#e9ebef;flex:none}
.name{display:block;font-weight:500;color:inherit;text-decoration:none;overflow-wrap:anywhere}
.muted{color:#6b7280;font-size:14px}
.pills{display:flex;gap:8px;overflow-x:auto;margin-bottom:12px}
.pills a{flex:none;padding:7px 14px;border-radius:999px;border:1px solid #c9cdd5;color:#16181d;text-decoration:none;font-size:15px}
.pills a.on{background:#16181d;border-color:#16181d;color:#fff}
.photos{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));margin-bottom:16px}
.photo{border:1px solid #e2e4e9;border-radius:10px;overflow:hidden}
.photo img{display:block;width:100%;aspect-ratio:1;object-fit:cover}
.photo div{display:flex;justify-content:space-between;padding:6px}
.photo button{min-height:36px;min-width:36px;padding:4px}
.note{padding:10px 12px;border-radius:8px;background:#fef3c7;margin-bottom:16px}
.err{background:#fee2e2}
[hidden]{display:none!important}
.cat{padding:12px 0;border-top:1px solid #eef0f3}
.cat:first-of-type{border-top:0;padding-top:0}
.cat .row{padding:0;border:0;justify-content:flex-end}
details summary{cursor:pointer;font-weight:600;font-size:18px}
details[open] summary{margin-bottom:12px}
`.replace(/\n/g, '');

// Блокирует кнопку на время отправки, чтобы действие не запустили дважды.
// Формы с фото отправляются скриптом: каждое фото уменьшается в браузере и уходит
// отдельным запросом — так загрузка укладывается в лимит размера запроса на хостинге
// и не зависит от того, сколько фото выбрано.
const JS = `
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88))) || file;
  } catch {
    return file;
  }
}
async function send(form, button) {
  const files = [...form.querySelector('input[type=file]').files];
  let page = form.action.replace(/\\/images$/, '');
  let target = form.action;
  if (form.hasAttribute('data-create')) {
    const fields = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (typeof v === 'string') fields.append(k, v);
    const r = await fetch(form.action, { method: 'POST', body: fields });
    if (!r.ok || !r.url.includes('/admin/products/')) throw new Error();
    page = r.url;
    target = page + '/images';
  }
  let failed = 0;
  for (let i = 0; i < files.length; i++) {
    button.textContent = 'Загрузка фото ' + (i + 1) + ' из ' + files.length + '…';
    const body = new FormData();
    body.append('photos', await shrink(files[i]), 'photo.jpg');
    const r = await fetch(target, { method: 'POST', body });
    failed += r.ok ? Number(new URL(r.url).searchParams.get('failed')) || 0 : 1;
  }
  location.href = page + (failed ? '?failed=' + failed : '');
}
document.addEventListener('change', (e) => {
  if (e.target.name !== 'categoryId') return;
  e.target.form.querySelectorAll('[data-cat]').forEach((el) => {
    const on = el.dataset.cat === e.target.value;
    el.hidden = !on;
    el.querySelector('select').disabled = !on;
  });
});
document.addEventListener('submit', (e) => {
  if (e.defaultPrevented) return;
  const form = e.target;
  const button = form.querySelector('button[data-busy]');
  if (!button) return;
  if (!form.querySelector('input[type=file]') || !window.fetch) {
    setTimeout(() => { button.disabled = true; button.textContent = button.dataset.busy; });
    return;
  }
  e.preventDefault();
  const label = button.textContent;
  button.disabled = true;
  send(form, button).catch(() => {
    alert('Не удалось сохранить. Проверьте интернет и попробуйте ещё раз.');
    button.disabled = false;
    button.textContent = label;
  });
});
`;

function layout(title, body, { bar = true } = {}) {
  return (
    '<!doctype html><html lang="ru"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<meta name="robots" content="noindex"><link rel="icon" href="data:,"><title>${esc(title)}</title><style>${CSS}</style></head><body>` +
    (bar
      ? '<div class="bar"><strong><a href="/admin">Админка</a></strong>' +
        '<a href="/" target="_blank" rel="noopener">Открыть сайт</a>' +
        '<form class="inline" method="post" action="/admin/logout"><button>Выйти</button></form></div>'
      : '') +
    `<main>${body}</main><script>${JS}</script></body></html>`
  );
}

function post(action, label, { cls = 'ghost sq', confirm, disabled, title } = {}) {
  return (
    `<form class="inline" method="post" action="${action}"` +
    (confirm ? ` onsubmit="return confirm('${confirm}')"` : '') +
    `><button class="${cls}"${title ? ` title="${title}" aria-label="${title}"` : ''}` +
    `${disabled ? ' disabled' : ''}>${label}</button></form>`
  );
}

function categoryOptions(db, selectedId) {
  return db.categories
    .map((c) => `<option value="${c.id}"${c.id === selectedId ? ' selected' : ''}>${esc(c.name)}</option>`)
    .join('');
}

function priceFields(db, p) {
  const currency = esc(db.settings.currency);
  return (
    `<label>Цена, ${currency}<input type="text" name="price" inputmode="numeric" value="${p.price ?? ''}" placeholder="необязательно"></label>` +
    `<label>Цена со скидкой, ${currency}<input type="text" name="salePrice" inputmode="numeric" value="${p.salePrice ?? ''}" placeholder="если есть скидка"></label>`
  );
}

const ATTRIBUTES = [
  ['color', 'colors', 'Цвет'],
  ['size', 'sizes', 'Размер'],
];

// Поля «Цвет» и «Размер» — выпадающие списки из вариантов вкладки. Поля всех вкладок
// уже в форме; скрипт показывает только поля выбранной вкладки (скрытые не отправляются).
function attributeFields(db, p, categoryId) {
  return db.categories
    .flatMap((c) =>
      ATTRIBUTES.map(([field, list, label]) => {
        const own = c.id === categoryId;
        const options = [...c[list]];
        const value = own ? p[field] || '' : '';
        if (value && !options.some((o) => o.toLowerCase() === value.toLowerCase())) options.push(value);
        if (!options.length) return '';
        const items = options
          .map((o) => `<option${o === value ? ' selected' : ''}>${esc(o)}</option>`)
          .join('');
        return (
          `<label data-cat="${c.id}"${own ? '' : ' hidden'}>${label}` +
          `<select name="${field}"${own ? '' : ' disabled'}><option value="">— не указан —</option>${items}</select></label>`
        );
      })
    )
    .join('');
}

function descriptionField(value) {
  return (
    '<label>Описание (видно на странице товара)' +
    `<textarea name="description" maxlength="5000" placeholder="Материалы, размеры, цвета, гарантия…">${esc(value)}</textarea></label>`
  );
}

function login(error) {
  return layout(
    'Вход',
    '<section><h1>Вход в админку</h1>' +
      (error ? `<p class="note err">${esc(error)}</p>` : '') +
      '<form method="post" action="/admin/login">' +
      '<label>Логин<input type="text" name="username" autocomplete="username" autocapitalize="none" autofocus required></label>' +
      '<label>Пароль<input type="password" name="password" autocomplete="current-password" required></label>' +
      '<button>Войти</button></form></section>',
    { bar: false }
  );
}

function dashboard(db, category) {
  const pills = db.categories
    .map((c) => `<a href="/admin?cat=${c.id}"${c === category ? ' class="on"' : ''}>${esc(c.name)}</a>`)
    .join('');

  const products = category ? db.products.filter((p) => p.categoryId === category.id) : [];
  const productRows = products
    .map((p, i) => {
      const url = `/admin/products/${p.id}`;
      const thumb = p.images[0]
        ? `<img class="thumb" src="${p.images[0].s}" alt="" loading="lazy">`
        : '<div class="thumb"></div>';
      const { current, old } = priceInfo(p);
      const price = current == null
        ? 'без цены'
        : formatPrice(current, db.settings.currency) + (old ? ` (было ${formatPrice(old, db.settings.currency)})` : '');
      const attrs = [p.color, p.size].filter(Boolean).map((v) => ` · ${esc(v)}`).join('');
      return (
        `<div class="row wrap${p.hidden ? ' off' : ''}"><a href="${url}">${thumb}</a><div class="grow">` +
        `<a class="name" href="${url}">${esc(p.title)}</a>` +
        `<span class="muted">${esc(price)} · фото: ${p.images.length}${attrs}</span>` +
        `${p.hidden ? ' <span class="tag">скрыт</span>' : ''}</div>` +
        post(`${url}/visibility?from=list`, p.hidden ? 'Показать' : 'Скрыть', { cls: 'ghost' }) +
        post(`${url}/move?dir=up`, '↑', { disabled: i === 0, title: 'Выше' }) +
        post(`${url}/move?dir=down`, '↓', { disabled: i === products.length - 1, title: 'Ниже' }) +
        post(`${url}/delete`, '✕', {
          cls: 'danger sq',
          title: 'Удалить товар насовсем',
          confirm: 'Удалить товар насовсем вместе с фото? Это нельзя отменить.',
        }) +
        '</div>'
      );
    })
    .join('');

  const productsSection = category
    ? '<section><h2>Товары</h2>' +
      `<div class="pills">${pills}</div>` +
      (productRows || '<p class="muted">В этой вкладке пока нет товаров.</p>') +
      '</section>' +
      '<section><h2>Добавить товар</h2>' +
      '<form method="post" action="/admin/products" enctype="multipart/form-data" data-create><div class="cols">' +
      '<label>Название<input type="text" name="title" maxlength="120" required></label>' +
      priceFields(db, {}) +
      attributeFields(db, {}, category.id) +
      `<label>Вкладка<select name="categoryId">${categoryOptions(db, category.id)}</select></label></div>` +
      descriptionField('') +
      '<label>Фото для карусели (можно выбрать несколько)<input type="file" name="photos" accept="image/*" multiple></label>' +
      '<button data-busy="Загрузка…">Добавить товар</button></form></section>'
    : '<section><p class="muted">Сначала создайте вкладку — потом в неё можно будет добавлять товары.</p></section>';

  const categoryRows = db.categories
    .map((c, i) => {
      const url = `/admin/categories/${c.id}`;
      const count = db.products.filter((p) => p.categoryId === c.id).length;
      return (
        `<div class="cat"><form id="cat-${c.id}" method="post" action="${url}"><div class="cols">` +
        `<label>Название<input type="text" name="name" value="${esc(c.name)}" maxlength="40" required></label>` +
        `<label>Цвета для фильтра<input type="text" name="colors" value="${esc(c.colors.join(', '))}" placeholder="например: Светлый, Тёмный"></label>` +
        `<label>Размеры для фильтра<input type="text" name="sizes" value="${esc(c.sizes.join(', '))}" placeholder="например: 120×60, 140×70"></label>` +
        '</div></form><div class="row">' +
        `<button class="ghost" form="cat-${c.id}">Сохранить</button>` +
        post(`${url}/move?dir=up`, '↑', { disabled: i === 0, title: 'Левее' }) +
        post(`${url}/move?dir=down`, '↓', { disabled: i === db.categories.length - 1, title: 'Правее' }) +
        post(`${url}/delete`, '✕', {
          cls: 'danger sq',
          disabled: count > 0,
          title: count > 0 ? 'Сначала удалите или перенесите товары' : 'Удалить вкладку',
          confirm: 'Удалить вкладку?',
        }) +
        '</div></div>'
      );
    })
    .join('');

  return layout(
    'Админка',
    productsSection +
      '<section><h2>Вкладки</h2>' +
      '<p class="muted">Цвета и размеры пишите через запятую. Они появятся в карточке товара ' +
      'выпадающим списком и фильтром на сайте. Пустое поле — у вкладки нет такого фильтра.</p>' +
      categoryRows +
      '<form class="row" method="post" action="/admin/categories">' +
      '<input class="grow" style="margin-top:0" type="text" name="name" maxlength="40" placeholder="Новая вкладка, например «Диваны»" required>' +
      '<button>Добавить</button></form></section>' +
      '<section><details><summary>Настройки сайта</summary>' +
      '<form method="post" action="/admin/settings"><div class="cols">' +
      `<label>Название сайта<input type="text" name="name" value="${esc(db.settings.name)}" maxlength="60" required></label>` +
      `<label>Валюта<input type="text" name="currency" value="${esc(db.settings.currency)}" maxlength="10"></label>` +
      '</div><button>Сохранить</button></form></details></section>'
  );
}

function product(db, p, { failed = 0 } = {}) {
  const url = `/admin/products/${p.id}`;
  const photos = p.images
    .map(
      (img, i) =>
        `<div class="photo"><img src="${img.s}" alt="Фото ${i + 1}" loading="lazy"><div>` +
        post(`${url}/images/${img.id}/move?dir=up`, '←', { disabled: i === 0, title: 'Ближе к началу' }) +
        post(`${url}/images/${img.id}/move?dir=down`, '→', {
          disabled: i === p.images.length - 1,
          title: 'Ближе к концу',
        }) +
        post(`${url}/images/${img.id}/delete`, '✕', {
          cls: 'danger sq',
          title: 'Удалить фото',
          confirm: 'Удалить фото?',
        }) +
        '</div></div>'
    )
    .join('');

  return layout(
    p.title,
    `<p><a href="/admin?cat=${p.categoryId}">← К списку товаров</a></p>` +
      (failed
        ? `<p class="note">Не удалось обработать файлов: ${failed}. Подойдут JPEG, PNG, WebP, AVIF, GIF.</p>`
        : '') +
      `<section><h2>Товар</h2><form method="post" action="${url}"><div class="cols">` +
      `<label>Название<input type="text" name="title" value="${esc(p.title)}" maxlength="120" required></label>` +
      priceFields(db, p) +
      attributeFields(db, p, p.categoryId) +
      `<label>Вкладка<select name="categoryId">${categoryOptions(db, p.categoryId)}</select></label>` +
      `</div>${descriptionField(p.description)}<button>Сохранить</button></form>` +
      (p.hidden ? '' : `<p class="muted">На сайте: <a href="/p/${p.id}" target="_blank" rel="noopener">страница товара</a></p>`) +
      '</section>' +
      '<section><h2>Карусель</h2>' +
      (photos
        ? `<p class="muted">Первое фото — обложка карточки.</p><div class="photos">${photos}</div>`
        : '<p class="muted">Фото пока нет.</p>') +
      `<form method="post" action="${url}/images" enctype="multipart/form-data">` +
      '<label>Добавить фото (можно выбрать несколько)<input type="file" name="photos" accept="image/*" multiple required></label>' +
      '<button data-busy="Загрузка…">Загрузить</button></form></section>' +
      '<section><h2>Наличие</h2>' +
      (p.hidden
        ? '<p><span class="tag">скрыт</span> Клиенты не видят этот товар на сайте.</p>'
        : '<p class="muted">Товар виден на сайте. Если его нет в наличии, скройте — он останется в админке.</p>') +
      post(`${url}/visibility`, p.hidden ? 'Показать на сайте' : 'Скрыть с сайта', { cls: p.hidden ? '' : 'ghost' }) +
      '</section>' +
      '<section>' +
      post(`${url}/delete`, 'Удалить товар насовсем', {
        cls: 'danger',
        confirm: 'Удалить товар насовсем вместе с фото? Это нельзя отменить.',
      }) +
      '</section>'
  );
}

function message(title, text) {
  return layout(
    title,
    `<section><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/admin">← В админку</a></p></section>`
  );
}

module.exports = { login, dashboard, product, message };
