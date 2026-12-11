import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const env = process.env;
const mode = env.LEAD_MODE;
const origin = new URL(env.SITE_ORIGIN).origin;
const port = Number(env.LEAD_PORT || 8787);
const address = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

if (mode === 'telegram') {
  if (!/^\d+:[\w-]+$/.test(env.TELEGRAM_BOT_TOKEN || '') ||
      !/^-?\d+$/.test(env.TELEGRAM_CHAT_ID || '')) {
    throw new Error('Проверьте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID.');
  }
} else if (mode === 'email') {
  if (![env.MAIL_FROM, env.MAIL_TO].every((value) => address.test(value || ''))) {
    throw new Error('Проверьте MAIL_FROM и MAIL_TO.');
  }
} else {
  throw new Error('LEAD_MODE должен быть email или telegram.');
}

// Настройки SMTP читает msmtp. Адреса берутся только из окружения сервера.
function sendEmail(text) {
  const subject = Buffer.from('Новая заявка — Налоги и право').toString('base64');
  const encoded = Buffer.from(text).toString('base64').match(/.{1,76}/g).join('\r\n');
  const mail = [
    'From: ' + env.MAIL_FROM,
    'To: ' + env.MAIL_TO,
    'Subject: =?UTF-8?B?' + subject + '?=',
    'Date: ' + new Date().toUTCString(),
    'Message-ID: <' + randomUUID() + '@' + env.MAIL_FROM.split('@')[1] + '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encoded,
    '',
  ].join('\r\n');

  return new Promise((resolve, reject) => {
    const child = spawn('msmtp', ['--file=/etc/vikasite/msmtprc', '--read-recipients'], {
      stdio: ['pipe', 'ignore', 'ignore'],
      timeout: 10000,
    });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error('Ошибка SMTP'));
    });
    child.stdin.once('error', reject);
    child.stdin.end(mail);
  });
}

async function sendTelegram(text) {
  const url = 'https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/sendMessage';
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (!response.ok || result.ok !== true) throw new Error('Ошибка Telegram');
}

const send = mode === 'email' ? sendEmail : sendTelegram;
const server = createServer({ requestTimeout: 15000 }, async (request, response) => {
  function reply(status, message) {
    response.setHeader('Cache-Control', 'no-store');
    if (request.headers.accept === 'application/json') {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ ok: status === 200, message }));
    } else {
      response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end('<!doctype html><html lang="ru"><meta charset="utf-8"><title>Заявка</title>' +
        '<p>' + message + '</p><p><a href="/#contact">Вернуться к форме</a></p></html>');
    }
  }

  if (request.url !== '/api/lead') return reply(404, 'Страница не найдена.');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return reply(405, 'Используйте форму на сайте.');
  }
  if (request.headers.origin !== origin) return reply(403, 'Откройте форму на сайте.');
  const contentType = request.headers['content-type']?.split(';')[0];
  if (contentType !== 'application/x-www-form-urlencoded') {
    return reply(415, 'Формат заявки не поддерживается.');
  }

  try {
    // Лимит учитывает фактический размер тела, в том числе при передаче по частям.
    const maxSize = 16384;
    if (Number(request.headers['content-length']) > maxSize) {
      return reply(413, 'Сообщение слишком длинное.');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > maxSize) {
        response.setHeader('Connection', 'close');
        return reply(413, 'Сообщение слишком длинное.');
      }
      chunks.push(chunk);
    }

    const fields = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
    const name = (fields.get('name') || '').trim();
    const phone = (fields.get('phone') || '').trim();
    const message = (fields.get('message') || '').trim();
    const phoneDigits = phone.replace(/\D/g, '');
    const success = 'Заявка отправлена. Мы свяжемся с вами.';

    if (fields.get('website')) return reply(200, success);
    if (!name || name.length > 100 || phone.length > 32 ||
        !/^\+?[\d\s().-]+$/.test(phone) || !/^\d{7,15}$/.test(phoneDigits) ||
        message.length > 1500) {
      return reply(400, 'Проверьте имя, номер телефона и длину сообщения.');
    }

    await send(['Новая заявка с сайта', 'Имя: ' + name, 'Телефон: ' + phone,
      'Сообщение: ' + (message || '—')].join('\n'));
    return reply(200, success);
  } catch {
    // В журнал попадает результат доставки. Данные заявки и токен остаются за его пределами.
    console.error('Ошибка обработки заявки, канал:', mode);
    return reply(502, 'Не удалось отправить заявку. Попробуйте позже или позвоните нам.');
  }
});

server.listen(port, '127.0.0.1', () => console.log('Обработчик заявок запущен.'));
