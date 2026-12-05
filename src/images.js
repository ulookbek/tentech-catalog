const sharp = require('sharp');
const store = require('./store');

// Два размера: s — для карточки на телефоне, l — для retina и широких экранов.
const SIZES = [
  { suffix: 's', width: 600, quality: 74 },
  { suffix: 'l', width: 1200, quality: 78 },
];

async function saveImage(buffer) {
  const id = store.newId();
  const image = { id };
  for (const { suffix, width, quality } of SIZES) {
    const { data, info } = await sharp(buffer, { failOn: 'none' })
      .rotate()
      .resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });
    image[suffix] = await store.putFile(`${id}-${suffix}.webp`, data, 'image/webp');
    image.w = info.width;
    image.h = info.height;
  }
  return image;
}

// Возвращает сохранённые картинки и число файлов, которые не удалось прочитать.
async function saveImages(files = []) {
  const saved = [];
  let failed = 0;
  for (const file of files) {
    try {
      saved.push(await saveImage(file.buffer));
    } catch {
      failed++;
    }
  }
  return { saved, failed };
}

const removeImages = (images) => store.deleteFiles(images.flatMap((img) => [img.s, img.l]));

module.exports = { saveImages, removeImages };
