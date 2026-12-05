const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const SECRETS_FILE = path.join(store.DATA_DIR, 'admin.json');
const COOKIE = 'sid';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function loadSecrets() {
  // На Vercel диска нет: пароль и ключ сессий берутся из переменных окружения проекта.
  if (store.CLOUD) {
    const password = process.env.ADMIN_PASSWORD;
    if (!password) throw new Error('Задайте ADMIN_PASSWORD в переменных окружения проекта');
    // Ключ зависит от пароля, поэтому смена пароля разлогинивает все открытые сессии.
    const secret = crypto
      .createHash('sha256')
      .update(`${process.env.SESSION_SECRET || ''}:session:${password}`)
      .digest('hex');
    return { password, secret };
  }
  if (fs.existsSync(SECRETS_FILE)) return JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8'));
  const secrets = {
    password: crypto.randomBytes(9).toString('base64url'),
    secret: crypto.randomBytes(32).toString('hex'),
  };
  fs.writeFileSync(SECRETS_FILE, JSON.stringify(secrets, null, 2), { mode: 0o600 });
  return secrets;
}

const secrets = loadSecrets();
const password = process.env.ADMIN_PASSWORD || secrets.password;
const passwordFromEnv = Boolean(process.env.ADMIN_PASSWORD);
const username = process.env.ADMIN_USER || 'admin';

const sha = (value) => crypto.createHash('sha256').update(String(value)).digest();
const sign = (value) => crypto.createHmac('sha256', secrets.secret).update(value).digest('hex');

function checkCredentials(user, pass) {
  const userOk = crypto.timingSafeEqual(sha(String(user ?? '').trim()), sha(username));
  const passOk = crypto.timingSafeEqual(sha(pass), sha(password));
  return userOk && passOk;
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return '';
}

function isAuthed(req) {
  const [expires, signature] = readCookie(req, COOKIE).split('.');
  if (!expires || !signature || Number(expires) < Date.now()) return false;
  const expected = sign(expires);
  return (
    signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  );
}

function cookieFlags(req) {
  return `Path=/; HttpOnly; SameSite=Strict${req.secure ? '; Secure' : ''}`;
}

function login(req, res) {
  const expires = String(Date.now() + SESSION_MS);
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${expires}.${sign(expires)}; Max-Age=${SESSION_MS / 1000}; ${cookieFlags(req)}`
  );
}

function logout(req, res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Max-Age=0; ${cookieFlags(req)}`);
}

// Ограничение перебора пароля: 5 неудачных попыток с одного IP — пауза 15 минут.
const isLocked = async (ip) => (await store.getFails(ip)) >= MAX_ATTEMPTS;
const recordFailure = (ip) => store.countFail(ip);
const clearFailures = (ip) => store.clearFails(ip);

// Формы админки принимаем только со своего же сайта.
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

module.exports = {
  password,
  passwordFromEnv,
  SECRETS_FILE,
  checkCredentials,
  username,
  isAuthed,
  login,
  logout,
  isLocked,
  recordFailure,
  clearFailures,
  sameOrigin,
};
