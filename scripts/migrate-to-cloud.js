// Переносит локальный каталог (data/db.json и data/uploads) в Upstash Redis и Vercel Blob.
// Запуск: vercel env pull .env.local && npm run migrate
// Если в облаке уже есть товары, скрипт ничего не трогает — добавьте --force, чтобы перезаписать.
const fs = require('fs');
const path = require('path');
const store = require('../src/store');

const dataDir = path.join(__dirname, '..', 'data');

async function main() {
  if (!store.CLOUD) throw new Error('Нет переменных облачных хранилищ. Сначала: vercel env pull .env.local');

  const local = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  const remote = await store.load();
  if (remote.products.length && !process.argv.includes('--force')) {
    throw new Error(`В облаке уже ${remote.products.length} товаров. Чтобы перезаписать, добавьте --force`);
  }

  for (const product of local.products) {
    for (const img of product.images) {
      for (const suffix of ['s', 'l']) {
        const file = path.join(dataDir, 'uploads', `${img.id}-${suffix}.webp`);
        img[suffix] = await store.putFile(`${img.id}-${suffix}.webp`, fs.readFileSync(file), 'image/webp');
      }
    }
    console.log(`  ${product.title}: фото ${product.images.length}`);
  }

  await store.save(local);
  console.log(`Готово: вкладок ${local.categories.length}, товаров ${local.products.length}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
