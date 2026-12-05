const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Два режима хранения:
// - локально — db.json и фото в папке data/;
// - на Vercel (диска там нет) — каталог в Upstash Redis, фото в Vercel Blob.
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const CLOUD = Boolean(REDIS_URL && REDIS_TOKEN && process.env.BLOB_READ_WRITE_TOKEN);

if (process.env.VERCEL && !CLOUD) {
  throw new Error(
    'На Vercel нужны хранилища: Upstash Redis (KV_REST_API_URL, KV_REST_API_TOKEN) и Vercel Blob (BLOB_READ_WRITE_TOKEN)'
  );
}

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DB_KEY = 'catalog:db';
const FAIL_WINDOW_MS = 15 * 60 * 1000;

const RESERVED_SLUGS = new Set(['admin', 'img', 'p', 'favicon.ico', 'robots.txt']);

const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ө: 'o', ү: 'u', ң: 'n',
};

function cloudBackend() {
  const { Redis } = require('@upstash/redis');
  const blob = require('@vercel/blob');
  const redis = new Redis({ url: REDIS_URL, token: REDIS_TOKEN });
  const failKey = (ip) => `login:fail:${ip}`;

  return {
    read: () => redis.get(DB_KEY),
    write: (db) => redis.set(DB_KEY, db),
    async putFile(name, buffer, contentType) {
      const { url } = await blob.put(`img/${name}`, buffer, {
        access: 'public',
        contentType,
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 365 * 24 * 60 * 60,
      });
      return url;
    },
    async deleteFiles(urls) {
      if (urls.length) await blob.del(urls);
    },
    async countFail(ip) {
      const count = await redis.incr(failKey(ip));
      if (count === 1) await redis.pexpire(failKey(ip), FAIL_WINDOW_MS);
      return count;
    },
    getFails: async (ip) => Number(await redis.get(failKey(ip))) || 0,
    clearFails: (ip) => redis.del(failKey(ip)),
  };
}

function localBackend() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  let db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : null;
  let writing = Promise.resolve();
  const fails = new Map();

  const activeFails = (ip) => {
    const entry = fails.get(ip);
    if (entry && entry.until < Date.now()) fails.delete(ip);
    return fails.get(ip);
  };

  return {
    // Копия, чтобы незавершённое изменение (ошибка посреди запроса) не попало в базу.
    read: async () => db && structuredClone(db),
    // Запись через временный файл + rename, чтобы сбой посреди записи не испортил базу.
    write(next) {
      db = structuredClone(next);
      const json = JSON.stringify(db, null, 2);
      writing = writing
        .catch(() => {})
        .then(async () => {
          const tmp = `${DB_FILE}.tmp`;
          await fs.promises.writeFile(tmp, json);
          await fs.promises.rename(tmp, DB_FILE);
        });
      return writing;
    },
    async putFile(name, buffer) {
      await fs.promises.writeFile(path.join(UPLOAD_DIR, name), buffer);
      return `/img/${name}`;
    },
    async deleteFiles(urls) {
      await Promise.all(
        urls.map((url) => fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(url))).catch(() => {}))
      );
    },
    async countFail(ip) {
      const entry = activeFails(ip) || { count: 0, until: Date.now() + FAIL_WINDOW_MS };
      entry.count++;
      fails.set(ip, entry);
      return entry.count;
    },
    getFails: async (ip) => activeFails(ip)?.count || 0,
    clearFails: async (ip) => fails.delete(ip),
  };
}

const backend = CLOUD ? cloudBackend() : localBackend();

function newId() {
  return crypto.randomBytes(6).toString('hex');
}

function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/[а-яёөүң]/g, (ch) => TRANSLIT[ch] ?? '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function seed() {
  return {
    settings: { name: 'Tentech', currency: 'сом' },
    categories: [
      { id: newId(), slug: 'kresla', name: 'Кресла', colors: ['Светлый', 'Тёмный'], sizes: [] },
      { id: newId(), slug: 'stoly', name: 'Столы', colors: [], sizes: [] },
    ],
    products: [],
  };
}

async function load() {
  let db = await backend.read();
  if (!db) {
    db = seed();
    await backend.write(db);
  }
  // Вкладки, созданные до появления фильтров: у кресел сразу есть «Светлый / Тёмный».
  for (const category of db.categories) {
    category.colors ??= category.slug === 'kresla' ? ['Светлый', 'Тёмный'] : [];
    category.sizes ??= [];
  }
  // Фото, загруженные до появления облачного режима, хранили только id.
  for (const product of db.products) {
    for (const img of product.images) {
      img.s ??= `/img/${img.id}-s.webp`;
      img.l ??= `/img/${img.id}-l.webp`;
    }
  }
  return db;
}

// Варианты фильтра из текста «Светлый, Тёмный» (через запятую или с новой строки).
function parseOptions(text) {
  const seen = new Map();
  for (const part of String(text ?? '').split(/[,\n]/)) {
    const value = part.trim().slice(0, 40);
    if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
  }
  return [...seen.values()].slice(0, 30);
}

// Значение поля товара: только из вариантов вкладки (или прежнее, если вариант убрали из списка).
function pickOption(options, value, previous = '') {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return '';
  const match = options.find((o) => o.toLowerCase() === text);
  if (match) return match;
  return previous && previous.toLowerCase() === text ? previous : '';
}

function uniqueSlug(db, name, exceptId) {
  const base = slugify(name) || 'razdel';
  const taken = (slug) =>
    RESERVED_SLUGS.has(slug) || db.categories.some((c) => c.slug === slug && c.id !== exceptId);
  let slug = base;
  for (let n = 2; taken(slug); n++) slug = `${base}-${n}`;
  return slug;
}

// Меняет элемент местами с соседним среди тех, что проходят фильтр.
function move(list, item, dir, sameGroup = () => true) {
  const group = list.filter(sameGroup);
  const other = group[group.indexOf(item) + (dir === 'up' ? -1 : 1)];
  if (!other) return false;
  const a = list.indexOf(item);
  const b = list.indexOf(other);
  [list[a], list[b]] = [list[b], list[a]];
  return true;
}

module.exports = {
  CLOUD,
  DATA_DIR,
  UPLOAD_DIR,
  load,
  save: (db) => backend.write(db),
  putFile: backend.putFile,
  deleteFiles: backend.deleteFiles,
  countFail: backend.countFail,
  getFails: backend.getFails,
  clearFails: backend.clearFails,
  newId,
  uniqueSlug,
  parseOptions,
  pickOption,
  move,
};
