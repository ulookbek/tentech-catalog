const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESC[ch]);
}

function formatPrice(price, currency) {
  if (price == null) return '';
  const digits = String(price).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return currency ? `${digits} ${currency}` : digits;
}

// Цена со скидкой действует, только если она ниже обычной; тогда обычная показывается зачёркнутой.
function priceInfo(product) {
  const { price = null, salePrice = null } = product;
  if (salePrice != null && (price == null || salePrice < price)) return { current: salePrice, old: price };
  return { current: price, old: null };
}

module.exports = { esc, formatPrice, priceInfo };
