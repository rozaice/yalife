# Fiscal Proxy — связка Yandex Pay → LifePay

Прокси-сервис для автоматической фискализации платежей, принятых через Yandex Pay, в облачной кассе LifePay.

## Схема работы

```
Yandex Pay (оплата)
     ↓ (webhook)
Fiscal Proxy (этот сервис)
     ↓ (POST /cloud-print/create-receipt)
LifePay (фискализация)
     ↓
ФНС + чек покупателю
```

## Установка

```bash
git clone ...
cd fiscal-proxy
npm install
cp .env.example .env
# отредактировать .env
npm start
```

## Настройка

### 1. LifePay

В `.env` укажите:

- `LIFEPAY_API_KEY` — из ЛК LifePay → Настройки → Разработчикам
- `LIFEPAY_LOGIN` — логин (телефон) администратора

### 2. Yandex Pay

В личном кабинете Яндекс Пэй → Настройки → **Callback URL** укажите:

```
https://ваш-сервер/webhook/yandex
```

### 3. Создание чека

**Вариант A — вручную** (если API Контур.Отеля пока недоступен):

```bash
POST /receipts
Content-Type: application/json

{
  "orderId": "номер_брони_из_контур",
  "type": "payment",
  "products": [
    {
      "name": "Проживание (стандарт)",
      "price": 3500.00,
      "quantity": 1,
      "tax": "vat22"
    }
  ],
  "customer_email": "guest@mail.ru",
  "customer_phone": "79991112233",
  "card_amount": "#"
}
```

После оплаты вебхук от Yandex Pay придет на `/webhook/yandex`, сервис найдет receipt по `orderId` и отправит в LifePay.

**Вариант B — через API Контур.Отеля** (предпочтительный):

Когда появится документация API Контур.Отеля, сервис будет сам запрашивать данные брони. Готовьте запрос в поддержку Контура на доступ к REST API.

## Endpoints

| Метод | Путь | Описание |
|-------|------|----------|
| POST | `/webhook/yandex` | Прием вебхуков от Yandex Pay |
| POST | `/receipts` | Создать/зарегистрировать чек |
| POST | `/receipts/:orderId/send` | Отправить чек в LifePay вручную |
| GET | `/receipts` | Список всех чеков |
| GET | `/receipts/:orderId` | Статус конкретного чека |
| DELETE | `/receipts/:orderId` | Удалить чек |
| GET | `/health` | Проверка сервера |

## Пример полного цикла

1. В Контур.Отеле создали бронь #123 на 3500 руб.
2. Отправляете запрос в наш сервис:
   ```bash
   curl -X POST https://ваш-сервер/receipts \
     -H 'Content-Type: application/json' \
     -d '{"orderId":"123","products":[{"name":"Проживание","price":3500,"quantity":1,"tax":"vat22"}],"card_amount":"#"}'
   ```
3. Гость оплачивает по ссылке Yandex Pay.
4. Yandex шлет вебхук → сервис находит чек по orderId → отправляет в LifePay.
5. LifePay фискализирует → гость получает электронный чек.

## Deploy

Можно разместить на любом сервере с Node.js (VDS, Railway, Render, и т.д.).
Главное — чтобы был публичный HTTPS-адрес для приема вебхуков от Yandex Pay.
