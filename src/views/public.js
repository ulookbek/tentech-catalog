const { esc, formatPrice, priceInfo } = require('../util');

// Стили и скрипт встроены в страницу: каталог открывается одним запросом (плюс картинки).
const CSS = `
:root{--bg:#f5f4f1;--card:#fff;--ink:#1b1a18;--muted:#79756d;--line:#e6e3dc;--sale:#c8372d}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink)}
.wrap{max-width:1200px;margin:0 auto;padding:0 16px}
.top{position:sticky;top:0;z-index:5;background:rgba(245,244,241,.92);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.brand{display:block;padding:14px 0 4px;font-size:20px;font-weight:700;letter-spacing:-.01em;color:inherit;text-decoration:none}
.tabs{display:flex;gap:8px;overflow-x:auto;margin:0 -16px;padding:8px 16px 12px;scrollbar-width:none}
.tabs::-webkit-scrollbar,.track::-webkit-scrollbar{display:none}
.tabs a{flex:none;padding:9px 16px;border-radius:999px;background:var(--card);border:1px solid var(--line);color:var(--ink);font-size:15px;font-weight:500;text-decoration:none}
.tabs a[aria-current]{background:var(--ink);border-color:var(--ink);color:#fff}
main.wrap{padding-top:16px;padding-bottom:40px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.card{min-width:0;background:var(--card);border-radius:16px;overflow:hidden;border:1px solid var(--line);content-visibility:auto;contain-intrinsic-size:auto 380px}
.car{position:relative;background:#eceae5}
.track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain}
.track>*{flex:0 0 100%;scroll-snap-align:start;scroll-snap-stop:always}
.track img,.nophoto{width:100%;height:auto;aspect-ratio:1;object-fit:cover;display:block}
.nophoto{display:grid;place-items:center;color:var(--muted);font-size:14px}
.badge{position:absolute;top:10px;left:10px;padding:3px 9px;border-radius:999px;background:var(--sale);color:#fff;font-size:13px;font-weight:700;pointer-events:none}
.dots{position:absolute;left:0;right:0;bottom:10px;display:flex;justify-content:center;gap:5px;pointer-events:none}
.dots i{width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.6);box-shadow:0 0 2px rgba(0,0,0,.35)}
.dots i.on{background:#fff;transform:scale(1.25)}
.nav{position:absolute;top:50%;width:36px;height:36px;margin-top:-18px;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:var(--ink);font-size:20px;line-height:1;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.2);display:none}
.nav:disabled{opacity:0;pointer-events:none}
.prev{left:8px}.next{right:8px}
@media(hover:hover){.car:hover .nav{display:block}}
.info{display:block;padding:12px 14px 14px;color:inherit;text-decoration:none}
.info h2{margin:0;font-size:16px;font-weight:500;line-height:1.3;overflow-wrap:anywhere}
.old{margin:4px 0 0;font-size:14px;color:var(--muted);text-decoration:line-through}
.price{margin:4px 0 0;font-size:18px;font-weight:700}
.old+.price{margin-top:0}
.sale{color:var(--sale)}
.back{margin:0 0 12px}.back a{color:var(--muted);text-decoration:none;font-size:15px}
.detail{display:grid;gap:20px}
.detail .car{border-radius:16px;overflow:hidden}
.detail h1{margin:0;font-size:24px;line-height:1.25;letter-spacing:-.01em;overflow-wrap:anywhere}
.detail .old{font-size:16px;margin-top:8px}.detail .price{font-size:24px}
.desc{margin-top:20px;padding-top:20px;border-top:1px solid var(--line);white-space:pre-line;line-height:1.6;overflow-wrap:anywhere}
@media(min-width:860px){.detail{grid-template-columns:1.1fr 1fr;gap:40px;align-items:start}.detail h1{font-size:30px}}
.empty{padding:60px 0;text-align:center;color:var(--muted)}
.empty a{color:var(--ink)}
.filters{display:grid;gap:8px;margin-bottom:16px}
.fgroup{display:flex;align-items:center;gap:6px;overflow-x:auto;margin:0 -16px;padding:0 16px;scrollbar-width:none}
.fgroup::-webkit-scrollbar{display:none}
.fgroup span{flex:none;min-width:84px;color:var(--muted);font-size:14px}
.fgroup a{flex:none;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:14px;text-decoration:none}
.fgroup a[aria-current]{background:var(--ink);border-color:var(--ink);color:#fff}
.specs{margin:12px 0 0;color:var(--muted);font-size:15px}
`.replace(/\n/g, '');

const JS = `
(function(){
var g=document.querySelector('.tabs'),a=g.querySelector('[aria-current]');
if(a)g.scrollLeft+=a.getBoundingClientRect().left-g.getBoundingClientRect().left-(g.clientWidth-a.offsetWidth)/2;
document.querySelectorAll('[data-car]').forEach(function(c){
var t=c.querySelector('.track'),d=c.querySelectorAll('.dots i'),p=c.querySelector('.prev'),n=c.querySelector('.next'),cur=0,raf=0;
function upd(){raf=0;var i=Math.max(0,Math.min(d.length-1,Math.round(t.scrollLeft/t.clientWidth)));if(i===cur)return;d[cur].classList.remove('on');d[i].classList.add('on');cur=i;p.disabled=i===0;n.disabled=i===d.length-1}
t.addEventListener('scroll',function(){if(!raf)raf=requestAnimationFrame(upd)},{passive:true});
p.onclick=function(){t.scrollBy({left:-t.clientWidth,behavior:'smooth'})};
n.onclick=function(){t.scrollBy({left:t.clientWidth,behavior:'smooth'})};
});
})();
`.replace(/\n/g, '');

const CARD_SIZES = '(min-width:900px) 300px, (min-width:580px) 50vw, 100vw';
const DETAIL_SIZES = '(min-width:860px) 600px, 100vw';

const productUrl = (product) => `/p/${product.id}`;

function image(img, alt, sizes, eager) {
  const loading = eager ? 'fetchpriority="high"' : 'loading="lazy"';
  return (
    `<img src="${img.s}" srcset="${img.s} 600w, ${img.l} 1200w" ` +
    `sizes="${sizes}" width="${img.w}" height="${img.h}" alt="${alt}" decoding="async" ${loading}>`
  );
}

function prices(product, currency) {
  const { current, old } = priceInfo(product);
  if (current == null) return '';
  const now = `<p class="price${old ? ' sale' : ''}">${esc(formatPrice(current, currency))}</p>`;
  return old ? `<p class="old"><s>${esc(formatPrice(old, currency))}</s></p>${now}` : now;
}

function discountBadge(product) {
  const { current, old } = priceInfo(product);
  const percent = old ? Math.round((1 - current / old) * 100) : 0;
  return percent > 0 ? `<span class="badge">−${percent}%</span>` : '';
}

// Карусель фото. В ленте каждое фото — ссылка на страницу товара, на ней самой — просто фото.
function carousel(product, { sizes, eager, link }) {
  const title = esc(product.title);
  const many = product.images.length > 1;
  const wrapLink = (html) => (link ? `<a href="${link}" tabindex="-1">${html}</a>` : `<div>${html}</div>`);
  const slides = product.images.length
    ? product.images
        .map((img, i) => wrapLink(image(img, i ? `${title} — фото ${i + 1}` : title, sizes, eager && i === 0)))
        .join('')
    : wrapLink('<div class="nophoto">Нет фото</div>');
  const controls = many
    ? '<button class="nav prev" aria-label="Предыдущее фото" disabled>‹</button>' +
      '<button class="nav next" aria-label="Следующее фото">›</button>' +
      `<div class="dots">${product.images.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>`
    : '';
  return (
    `<div class="car"${many ? ' data-car' : ''}><div class="track">${slides}</div>` +
    `${discountBadge(product)}${controls}</div>`
  );
}

function card(product, currency, index) {
  const url = productUrl(product);
  return (
    '<article class="card">' +
    carousel(product, { sizes: CARD_SIZES, eager: index < 2, link: url }) +
    `<a class="info" href="${url}"><h2>${esc(product.title)}</h2>${prices(product, currency)}</a></article>`
  );
}

function page({ title, description, canonical, db, current, body }) {
  const tabs = db.categories
    .map(
      (c, i) =>
        `<a href="${i ? `/${c.slug}` : '/'}"${c === current ? ' aria-current="page"' : ''}>${esc(c.name)}</a>`
    )
    .join('');
  return (
    '<!doctype html><html lang="ru"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    `<title>${esc(title)}</title><meta name="description" content="${esc(description)}">` +
    (canonical ? `<link rel="canonical" href="${canonical}">` : '') +
    `<meta name="theme-color" content="#f5f4f1"><link rel="icon" href="data:,"><style>${CSS}</style></head><body>` +
    `<header class="top"><div class="wrap"><a class="brand" href="/">${esc(db.settings.name)}</a>` +
    `<nav class="tabs" aria-label="Разделы каталога">${tabs}</nav></div></header>` +
    `<main class="wrap">${body}</main><script>${JS}</script></body></html>`
  );
}

const SORTS = [
  ['', 'По порядку'],
  ['cheap', 'Сначала дешевле'],
  ['expensive', 'Сначала дороже'],
];
const valueKey = (value) => String(value ?? '').trim().toLowerCase();
const currentPrice = (product) => priceInfo(product).current;

// Варианты фильтра — из настроек вкладки, в их порядке, и только те, что есть у товаров.
function filterOptions(products, field, options) {
  return options
    .filter((o) => products.some((p) => valueKey(p[field]) === valueKey(o)))
    .map((o) => [valueKey(o), o]);
}

// Фильтр нужен, если есть из чего выбрать: два варианта или товары без значения.
const worthShowing = (products, field, options) =>
  options.length > 1 || (options.length === 1 && products.some((p) => !valueKey(p[field])));

function filterUrl(base, state, change) {
  const next = { ...state, ...change };
  const query = new URLSearchParams(Object.entries(next).filter(([, v]) => v)).toString();
  return query ? `${base}?${query}` : base;
}

function chipGroup(label, items, param, base, state) {
  const chips = items
    .map(
      ([value, text]) =>
        `<a href="${esc(filterUrl(base, state, { [param]: value }))}" rel="nofollow"` +
        `${value === state[param] ? ' aria-current="true"' : ''}>${esc(text)}</a>`
    )
    .join('');
  return `<div class="fgroup"><span>${label}</span>${chips}</div>`;
}

function applyFilters(all, category, base, query) {
  const pick = (name, allowed) => {
    const value = typeof query[name] === 'string' ? valueKey(query[name]) : '';
    return allowed.includes(value) ? value : '';
  };
  const colors = filterOptions(all, 'color', category.colors);
  const sizes = filterOptions(all, 'size', category.sizes);
  const priced = all.filter((p) => currentPrice(p) != null).length;
  const state = {
    color: pick('color', colors.map(([k]) => k)),
    size: pick('size', sizes.map(([k]) => k)),
    sort: pick('sort', SORTS.map(([k]) => k)),
  };

  let products = all.filter(
    (p) =>
      (!state.color || valueKey(p.color) === state.color) && (!state.size || valueKey(p.size) === state.size)
  );
  if (state.sort) {
    const dir = state.sort === 'cheap' ? 1 : -1;
    // Товары без цены — в конце списка.
    products = [...products].sort((a, b) => {
      const pa = currentPrice(a);
      const pb = currentPrice(b);
      if (pa == null || pb == null) return (pa == null) - (pb == null);
      return (pa - pb) * dir;
    });
  }

  const groups = [
    worthShowing(all, 'color', colors) ? chipGroup('Цвет', [['', 'Все'], ...colors], 'color', base, state) : '',
    worthShowing(all, 'size', sizes) ? chipGroup('Размер', [['', 'Все'], ...sizes], 'size', base, state) : '',
    priced > 1 ? chipGroup('Цена', SORTS, 'sort', base, state) : '',
  ].join('');
  return {
    products,
    filtered: Boolean(state.color || state.size),
    html: groups ? `<div class="filters" role="group" aria-label="Фильтры">${groups}</div>` : '',
  };
}

function catalog(db, category, query = {}) {
  const base = category === db.categories[0] ? '/' : `/${category.slug}`;
  const all = db.products.filter((p) => p.categoryId === category.id && !p.hidden);
  const { products, filtered, html } = applyFilters(all, category, base, query);
  const list = products.length
    ? `<div class="grid">${products.map((p, i) => card(p, db.settings.currency, i)).join('')}</div>`
    : filtered
      ? `<p class="empty">Ничего не найдено. <a href="${base}">Сбросить фильтры</a></p>`
      : '<p class="empty">В этом разделе пока нет товаров</p>';
  const body = html + list;
  return page({
    title: `${category.name} — ${db.settings.name}`,
    description: `${category.name}: каталог ${db.settings.name} с фото и ценами`,
    canonical: base,
    db,
    current: category,
    body,
  });
}

function specs(product) {
  const parts = [
    product.color && `Цвет: ${esc(product.color)}`,
    product.size && `Размер: ${esc(product.size)}`,
  ].filter(Boolean);
  return parts.length ? `<p class="specs">${parts.join(' · ')}</p>` : '';
}

function productPage(db, product) {
  const category = db.categories.find((c) => c.id === product.categoryId);
  const backUrl = category === db.categories[0] ? '/' : `/${category.slug}`;
  const description = product.description || '';
  const summary = description.replace(/\s+/g, ' ').slice(0, 160);
  return page({
    title: `${product.title} — ${db.settings.name}`,
    description: summary || `${product.title} — ${db.settings.name}`,
    canonical: productUrl(product),
    db,
    current: category,
    body:
      `<p class="back"><a href="${backUrl}">← ${esc(category.name)}</a></p>` +
      '<div class="detail">' +
      carousel(product, { sizes: DETAIL_SIZES, eager: true }) +
      `<div><h1>${esc(product.title)}</h1>${prices(product, db.settings.currency)}` +
      specs(product) +
      (description ? `<div class="desc">${esc(description)}</div>` : '') +
      '</div></div>',
  });
}

function notFound(db) {
  return page({
    title: `Страница не найдена — ${db.settings.name}`,
    description: '',
    db,
    body: '<p class="empty">Страница не найдена</p>',
  });
}

module.exports = { catalog, productPage, notFound };
