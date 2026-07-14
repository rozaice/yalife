require('dotenv').config();
const express = require('express');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const LifePayClient = require('./src/lifepay');
const YandexPayClient = require('./src/yandex');
const { createWebhookHandler } = require('./src/webhook');
const store = require('./src/store');

const app = express();
const PORT = process.env.PORT || 3000;

const lifepay = new LifePayClient(
  process.env.LIFEPAY_API_KEY,
  process.env.LIFEPAY_LOGIN
);

const yandexClient = new YandexPayClient(process.env.YANDEX_API_KEY, process.env.YANDEX_ENV);

const config = {
  yandexEnv: process.env.YANDEX_ENV || 'production',
  yandexMerchantId: process.env.YANDEX_MERCHANT_ID || null,
  yandexClient,
  konturForwardUrl: process.env.CONTOUR_FORWARD_URL || null,
};

app.use(express.text({ type: 'application/octet-stream', limit: '100kb' }));
app.use(express.json({ limit: '1mb' }));

app.post('/v1/webhook', createWebhookHandler(lifepay, store, config));

app.post('/receipts', (req, res) => {
  try {
    const { orderId, products, type, customer_phone, customer_email, cash_amount, card_amount,
            payment_place, tax_system, mode, ext_id, callback_url, cashier_name, order_number } = req.body;

    if (!orderId) return res.status(400).json({ error: 'orderId is required' });
    if (!products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ error: 'products array is required' });
    }
    for (const p of products) {
      if (!p.name || p.price == null || p.quantity == null) {
        return res.status(400).json({ error: 'Each product needs name, price, quantity' });
      }
    }

    const receipt = store.addReceipt(orderId, {
      products,
      type: type || 'payment',
      customer_phone: customer_phone || null,
      customer_email: customer_email || null,
      cash_amount: cash_amount ?? '#',
      card_amount: card_amount ?? null,
      payment_place: payment_place || null,
      tax_system: tax_system || null,
      mode: mode || null,
      ext_id: ext_id || orderId,
      callback_url: callback_url || process.env.LIFEPAY_CALLBACK_URL || null,
      cashier_name: cashier_name || null,
      order_number: order_number || null,
    });

    res.status(201).json(receipt);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/receipts/:orderId/send', async (req, res) => {
  try {
    const receipt = store.getReceipt(req.params.orderId);
    if (!receipt) return res.status(404).json({ error: 'Receipt not found' });

    const uuid = await lifepay.sendReceipt(receipt);
    store.setSent(req.params.orderId, uuid);
    res.json({ status: 'sent', lifepayUuid: uuid });
  } catch (err) {
    store.setError(req.params.orderId, err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/receipts', (req, res) => {
  res.json(store.getAll());
});

app.get('/receipts/:orderId', (req, res) => {
  const receipt = store.getReceipt(req.params.orderId);
  if (!receipt) return res.status(404).json({ error: 'Not found' });
  res.json(receipt);
});

app.delete('/receipts/:orderId', (req, res) => {
  store.deleteReceipt(req.params.orderId);
  res.json({ status: 'deleted' });
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    yandexEnv: config.yandexEnv,
    lifepayConfigured: !!(process.env.LIFEPAY_API_KEY && process.env.LIFEPAY_LOGIN),
    yandexApiConfigured: !!process.env.YANDEX_API_KEY,
    konturForwardConfigured: !!process.env.CONTOUR_FORWARD_URL,
  });
});

const server = app.listen(PORT, () => {
  console.log(`Fiscal proxy running on http://localhost:${PORT}`);
  console.log(`Yandex Pay env: ${config.yandexEnv}`);
  console.log(`LifePay configured: ${!!(process.env.LIFEPAY_API_KEY && process.env.LIFEPAY_LOGIN)}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
