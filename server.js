const express = require('express');
const compression = require('compression');
const multer = require('multer');
const store = require('./src/store');
const auth = require('./src/auth');
const images = require('./src/images');
const publicView = require('./src/views/public');
const adminView = require('./src/views/admin');

const PORT = process.env.PORT || 3000;
const MAX_PHOTOS = 20;
const MAX_PHOTO_BYTES = 20 * 1024 * 1024;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Локально фото лежат на диске; в облаке у них свои ссылки на Vercel Blob.
// Имена файлов уникальны, поэтому браузер может кэшировать их навсегда.
if (!store.CLOUD) {
  app.use('/img', express.static(store.UPLOAD_DIR, { immutable: true, maxAge: '365d', index: false }));
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const loadDb = wrap(async (req, res, next) => {
  req.db = await store.load();
  next();
});

// ---------- Админка ----------

const admin = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS },
}).array('photos', MAX_PHOTOS);

const cleanText = (value, max) => String(value ?? '').trim().slice(0, max);

const cleanDescription = (value) =>
  String(value ?? '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 5000);

function parsePrice(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 12);
  return digits ? Number(digits) : null;
}

admin.use(express.urlencoded({ extended: false }));
admin.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && !auth.sameOrigin(req)) return res.status(403).send('Forbidden');
  next();
});

admin.get('/login', (req, res) => {
  if (auth.isAuthed(req)) return res.redirect('/admin');
  res.send(adminView.login());
});

admin.post(
  '/login',
  wrap(async (req, res) => {
    if (await auth.isLocked(req.ip)) {
      return res.status(429).send(adminView.login('Слишком много попыток. Попробуйте через 15 минут.'));
    }
    if (!auth.checkCredentials(req.body.username, req.body.password)) {
      await auth.recordFailure(req.ip);
      return res.status(401).send(adminView.login('Неверный логин или пароль'));
    }
    await auth.clearFailures(req.ip);
    auth.login(req, res);
    res.redirect('/admin');
  })
);

admin.use((req, res, next) => {
  if (auth.isAuthed(req)) return next();
  res.redirect('/admin/login');
});

admin.post('/logout', (req, res) => {
  auth.logout(req, res);
  res.redirect('/admin/login');
});

admin.use(loadDb);

admin.get('/', (req, res) => {
  const { categories } = req.db;
  const category = categories.find((c) => c.id === req.query.cat) || categories[0];
  res.send(adminView.dashboard(req.db, category));
});

admin.post(
  '/settings',
  wrap(async (req, res) => {
    const name = cleanText(req.body.name, 60);
    if (name) req.db.settings.name = name;
    req.db.settings.currency = cleanText(req.body.currency, 10);
    await store.save(req.db);
    res.redirect('/admin');
  })
);

// Вкладки

admin.param('categoryId', (req, res, next, id) => {
  req.category = req.db.categories.find((c) => c.id === id);
  if (!req.category) return res.status(404).send(adminView.message('Не найдено', 'Такой вкладки нет.'));
  next();
});

admin.post(
  '/categories',
  wrap(async (req, res) => {
    const name = cleanText(req.body.name, 40);
    if (!name) return res.redirect('/admin');
    const category = { id: store.newId(), slug: store.uniqueSlug(req.db, name), name, colors: [], sizes: [] };
    req.db.categories.push(category);
    await store.save(req.db);
    res.redirect(`/admin?cat=${category.id}`);
  })
);

admin.post(
  '/categories/:categoryId',
  wrap(async (req, res) => {
    const name = cleanText(req.body.name, 40);
    if (name && name !== req.category.name) {
      req.category.name = name;
      req.category.slug = store.uniqueSlug(req.db, name, req.category.id);
    }
    req.category.colors = store.parseOptions(req.body.colors);
    req.category.sizes = store.parseOptions(req.body.sizes);
    await store.save(req.db);
    res.redirect(`/admin?cat=${req.category.id}`);
  })
);

admin.post(
  '/categories/:categoryId/move',
  wrap(async (req, res) => {
    if (store.move(req.db.categories, req.category, req.query.dir)) await store.save(req.db);
    res.redirect(`/admin?cat=${req.category.id}`);
  })
);

admin.post(
  '/categories/:categoryId/delete',
  wrap(async (req, res) => {
    if (req.db.products.some((p) => p.categoryId === req.category.id)) {
      return res
        .status(409)
        .send(adminView.message('Вкладка не пуста', 'Сначала удалите товары или перенесите их в другую вкладку.'));
    }
    req.db.categories.splice(req.db.categories.indexOf(req.category), 1);
    await store.save(req.db);
    res.redirect('/admin');
  })
);

// Товары

admin.param('productId', (req, res, next, id) => {
  req.product = req.db.products.find((p) => p.id === id);
  if (!req.product) return res.status(404).send(adminView.message('Не найдено', 'Такого товара нет.'));
  next();
});

admin.param('imageId', (req, res, next, id) => {
  req.image = req.product.images.find((img) => img.id === id);
  if (!req.image) return res.redirect(`/admin/products/${req.product.id}`);
  next();
});

const afterUpload = (productId, failed) =>
  `/admin/products/${productId}${failed ? `?failed=${failed}` : ''}`;

admin.post(
  '/products',
  upload,
  wrap(async (req, res) => {
    const title = cleanText(req.body.title, 120);
    const category = req.db.categories.find((c) => c.id === req.body.categoryId);
    if (!title || !category) return res.redirect('/admin');
    const { saved, failed } = await images.saveImages(req.files);
    const product = {
      id: store.newId(),
      categoryId: category.id,
      title,
      price: parsePrice(req.body.price),
      salePrice: parsePrice(req.body.salePrice),
      color: store.pickOption(category.colors, req.body.color),
      size: store.pickOption(category.sizes, req.body.size),
      description: cleanDescription(req.body.description),
      images: saved,
    };
    req.db.products.push(product);
    await store.save(req.db);
    res.redirect(afterUpload(product.id, failed));
  })
);

admin.get('/products/:productId', (req, res) => {
  res.send(adminView.product(req.db, req.product, { failed: Number(req.query.failed) || 0 }));
});

admin.post(
  '/products/:productId',
  wrap(async (req, res) => {
    const title = cleanText(req.body.title, 120);
    if (title) req.product.title = title;
    req.product.price = parsePrice(req.body.price);
    req.product.salePrice = parsePrice(req.body.salePrice);
    req.product.description = cleanDescription(req.body.description);
    const category =
      req.db.categories.find((c) => c.id === req.body.categoryId) ||
      req.db.categories.find((c) => c.id === req.product.categoryId);
    req.product.categoryId = category.id;
    req.product.color = store.pickOption(category.colors, req.body.color, req.product.color);
    req.product.size = store.pickOption(category.sizes, req.body.size, req.product.size);
    await store.save(req.db);
    res.redirect(`/admin/products/${req.product.id}`);
  })
);

admin.post(
  '/products/:productId/visibility',
  wrap(async (req, res) => {
    const { product } = req;
    product.hidden = !product.hidden;
    await store.save(req.db);
    res.redirect(
      req.query.from === 'list' ? `/admin?cat=${product.categoryId}` : `/admin/products/${product.id}`
    );
  })
);

admin.post(
  '/products/:productId/move',
  wrap(async (req, res) => {
    const { product } = req;
    const sameCategory = (p) => p.categoryId === product.categoryId;
    if (store.move(req.db.products, product, req.query.dir, sameCategory)) await store.save(req.db);
    res.redirect(`/admin?cat=${product.categoryId}`);
  })
);

admin.post(
  '/products/:productId/delete',
  wrap(async (req, res) => {
    const { product } = req;
    req.db.products.splice(req.db.products.indexOf(product), 1);
    await store.save(req.db);
    await images.removeImages(product.images);
    res.redirect(`/admin?cat=${product.categoryId}`);
  })
);

// Фото дописываются к свежей версии товара, прочитанной уже после обработки файлов:
// админка шлёт фото по одному, и так параллельные загрузки не затирают друг друга.
admin.post(
  '/products/:productId/images',
  upload,
  wrap(async (req, res) => {
    const { saved, failed } = await images.saveImages(req.files);
    const db = await store.load();
    const product = db.products.find((p) => p.id === req.product.id);
    if (!product) {
      await images.removeImages(saved);
      return res.status(404).send(adminView.message('Не найдено', 'Товар удалён.'));
    }
    product.images.push(...saved);
    await store.save(db);
    res.redirect(afterUpload(product.id, failed));
  })
);

admin.post(
  '/products/:productId/images/:imageId/move',
  wrap(async (req, res) => {
    if (store.move(req.product.images, req.image, req.query.dir)) await store.save(req.db);
    res.redirect(`/admin/products/${req.product.id}`);
  })
);

admin.post(
  '/products/:productId/images/:imageId/delete',
  wrap(async (req, res) => {
    req.product.images.splice(req.product.images.indexOf(req.image), 1);
    await store.save(req.db);
    await images.removeImages([req.image]);
    res.redirect(`/admin/products/${req.product.id}`);
  })
);

admin.use((err, req, res, next) => {
  if (!(err instanceof multer.MulterError)) return next(err);
  const text =
    err.code === 'LIMIT_FILE_SIZE'
      ? 'Одно из фото больше 20 МБ. Уменьшите его и попробуйте снова.'
      : `За один раз можно загрузить не больше ${MAX_PHOTOS} фото.`;
  res.status(400).send(adminView.message('Не удалось загрузить', text));
});

app.use('/admin', admin);

// ---------- Каталог ----------

// CDN хостинга отдаёт страницу из кэша до 30 секунд, а потом ещё какое-то время
// показывает старую копию, пока в фоне собирает новую. Поэтому правки из админки
// появляются на сайте не мгновенно, но большинство посетителей вообще не ждут сервер.
const PUBLIC_CACHE = 'public, max-age=0, s-maxage=30, stale-while-revalidate=300';

function sendCatalog(req, res, category) {
  res.setHeader('Cache-Control', PUBLIC_CACHE);
  res.send(publicView.catalog(req.db, category, req.query));
}

app.get('/', loadDb, (req, res, next) => {
  const first = req.db.categories[0];
  if (!first) return next();
  sendCatalog(req, res, first);
});

app.get('/p/:id', loadDb, (req, res, next) => {
  const product = req.db.products.find((p) => p.id === req.params.id && !p.hidden);
  if (!product) return next();
  res.setHeader('Cache-Control', PUBLIC_CACHE);
  res.send(publicView.productPage(req.db, product));
});

app.get('/:slug', loadDb, (req, res, next) => {
  const category = req.db.categories.find((c) => c.slug === req.params.slug);
  if (!category) return next();
  sendCatalog(req, res, category);
});

app.use(
  loadDb,
  (req, res) => {
    res.status(404).send(publicView.notFound(req.db));
  }
);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send('Ошибка сервера');
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Каталог:  http://localhost:${PORT}`);
    console.log(`Админка:  http://localhost:${PORT}/admin`);
    console.log(
      auth.passwordFromEnv
        ? `Логин админки: ${auth.username}, пароль задан в ADMIN_PASSWORD`
        : `Логин админки: ${auth.username}, пароль: ${auth.password}  (хранится в ${auth.SECRETS_FILE})`
    );
  });
}

module.exports = app;
