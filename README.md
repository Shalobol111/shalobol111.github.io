# Налоги и право

Статический лендинг на HTML, CSS и JavaScript. Фотографии и шрифты лежат в проекте. Сборка и npm-пакеты не нужны. Для отправки заявок Nginx передаёт запросы небольшому процессу Node.js на том же сервере.

## Файлы

```text
index.html              Главная: тексты, услуги, цены, FAQ, контакты и форма
documents/index.html    Страница документов
assets/fonts/           Локальные шрифты WOFF2
images/                 Два портрета с исходного сайта
css/styles.css          Цвета, типографика, сетка и стили исходного лендинга
css/site.css            Стили меню, FAQ, формы и видимого фокуса
js/site.js              Мобильное меню, шапка и отправка заявки
server/lead.mjs         Отправка через Telegram Bot API или SMTP
deploy/                 Шаблоны Nginx, systemd и настроек доставки
robots.txt              Правила обхода
sitemap.xml             Карта сайта
```

Тексты и цены редактируются в `index.html`. Для просмотра запустите в корне `python -m http.server 8000` и откройте [локальную страницу](http://localhost:8000). Для отправки формы нужен маршрут `/api/lead`, описанный ниже.

## 1. Подготовьте домен и файлы

В DNS добавьте A-запись с IPv4 VPS. Если есть рабочий IPv6, добавьте AAAA. Разрешите входящие TCP-подключения на 80 и 443 в панели VPS и в фаерволе сервера.

Замените `example.com` своим доменом в `index.html`, `documents/index.html`, `robots.txt`, `sitemap.xml` и `deploy/nginx.conf`. Укажите адрес с HTTPS в `SITE_ORIGIN` при настройке формы. В командах ниже тоже подставьте свой домен.

Исходный сайт отдаёт 404 по ссылкам на оферту, политику и согласие. На копии у документов есть карточки и адрес для запроса. Получите у владельца актуальные файлы и положите их в `documents/`. Замените почтовые ссылки в карточках ссылками на `/documents/oferta.pdf`, `/documents/privacy.pdf` и `/documents/consent.pdf`. Проверьте с владельцем контактные адреса и тексты документов для выбранного канала приёма заявок.

## 2. Загрузите сайт на Ubuntu

Из каталога, содержащего папку `VikaSite`, отправьте её в домашний каталог пользователя VPS.

```bash
scp -r VikaSite deploy@VPS_HOST:~/
ssh deploy@VPS_HOST
cd ~/VikaSite

sudo apt update
sudo apt install nginx nodejs ca-certificates snapd
node --version  # Требуется Node.js 18.13+; команды рассчитаны на Ubuntu 24.04 или новее.
sudo install -d -m 755 /var/www/vikasite /opt/vikasite
sudo cp -r index.html robots.txt sitemap.xml assets css js images documents /var/www/vikasite/
sudo install -m 644 server/lead.mjs /opt/vikasite/lead.mjs

sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin vikasite
sudo install -d -m 750 -o root -g vikasite /etc/vikasite
sudo install -m 600 deploy/lead.env.example /etc/vikasite/lead.env
sudoedit /etc/vikasite/lead.env
```

`useradd` и копирование шаблона `lead.env` выполняются при первом развёртывании. При обновлении сохраняйте действующие настройки в `/etc/vikasite`.

## 3. Настройте канал доставки

Выберите один режим в `/etc/vikasite/lead.env`.

### Telegram

1. Создайте отдельного бота командой `/newbot` у [BotFather](https://t.me/BotFather).
2. Откройте личный чат с ботом и отправьте `/start`.
3. Получите ID личного чата из поля `result[].message.chat.id` в ответе `getUpdates`. Ниже временный ввод токена без отображения в терминале.
4. Запишите `LEAD_MODE=telegram`, `TELEGRAM_BOT_TOKEN` и числовой `TELEGRAM_CHAT_ID` в файл окружения.

```bash
read -rsp 'Токен бота: ' bot_token
printf '\n'
printf 'url = "https://api.telegram.org/bot%s/getUpdates"\n' "$bot_token" | curl -fsS --config -
unset bot_token
```

[Руководство Telegram по созданию ботов](https://core.telegram.org/bots/tutorial) · [Telegram Bot API](https://core.telegram.org/bots/api#getupdates)

### Email

В файле окружения задайте `LEAD_MODE=email`, `MAIL_FROM` и `MAIL_TO`. Укажите в `MAIL_FROM` адрес отправителя, разрешённый SMTP-провайдером.

```bash
sudo apt install msmtp
sudo install -m 640 -o root -g vikasite deploy/msmtprc.example /etc/vikasite/msmtprc
sudoedit /etc/vikasite/msmtprc
```

Подставьте SMTP-хост, логин и пароль приложения или SMTP-ключ по инструкции провайдера. Шаблон использует STARTTLS на 587. Для TLS сразу при подключении на 465 поменяйте `port` на `465` и задайте `tls_starttls off`. Значение `from` должно совпадать с `MAIL_FROM`.

### Запустите обработчик

```bash
sudo install -m 644 deploy/vikasite.service /etc/systemd/system/vikasite.service
sudo systemctl daemon-reload
sudo systemctl enable --now vikasite
sudo systemctl status vikasite --no-pager
```

После изменения настроек выполните `sudo systemctl restart vikasite`. Журнал сервиса доступен через `sudo journalctl -u vikasite -n 50 --no-pager`.

## 4. Подключите Nginx и HTTPS

```bash
sudo install -m 644 deploy/nginx.conf /etc/nginx/sites-available/vikasite
sudo ln -s /etc/nginx/sites-available/vikasite /etc/nginx/sites-enabled/vikasite
sudo nginx -t
sudo systemctl reload nginx

sudo snap install --classic certbot
sudo /snap/bin/certbot --nginx --redirect -d example.com
sudo /snap/bin/certbot renew --dry-run
```

Флаг `-d` должен совпадать с `server_name` и публичной DNS-записью. Команды рассчитаны на один основной домен. Если Certbot уже установлен на VPS, используйте существующую установку с плагином Nginx.

[Документация Certbot для Nginx](https://certbot.eff.org/instructions?os=snap&ws=nginx)

## 5. Проверьте публикацию

```bash
curl -I https://example.com/
curl -fsS https://example.com/robots.txt
curl -fsS https://example.com/sitemap.xml
```

Откройте сайт на телефоне и компьютере. Проверьте меню, цены, раскрытие FAQ и документы. После подключения канала отправьте одну тестовую заявку из браузера и проверьте, что имя, телефон и сообщение пришли в выбранный чат или почтовый ящик.
