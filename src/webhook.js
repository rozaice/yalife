const jwt = require('jsonwebtoken');
const jwksClient = require('jwks-rsa');
const axios = require('axios');

const YANDEX_JWKS = {
  sandbox: 'https://sandbox.pay.yandex.ru/api/jwks',
  production: 'https://pay.yandex.ru/api/jwks',
};

function createJwksClient(env = 'production') {
  return jwksClient({ jwksUri: YANDEX_JWKS[env] || YANDEX_JWKS.production });
}

function getKey(env) {
  const client = createJwksClient(env);
  return (header, callback) => {
    client.getSigningKey(header.kid, (err, key) => {
      if (err) return callback(err);
      callback(null, key.getPublicKey());
    });
  };
}

async function verifyToken(token, env = 'production') {
  return new Promise((resolve, reject) => {
    jwt.verify(token, getKey(env), { algorithms: ['ES256'] }, (err, decoded) => {
      if (err) return reject(err);
      resolve(decoded);
    });
  });
}

async function tryAutoFetchReceipt(orderId, yandexClient) {
  if (!yandexClient || !yandexClient.apiKey) return { receipt: null, error: 'YANDEX_API_KEY not set' };
  try {
    const orderData = await yandexClient.getOrder(orderId);
    const receipt = yandexClient.orderToReceipt(orderData);
    if (receipt && receipt.products.length > 0) {
      console.log(`[webhook] Auto-fetched receipt data for order ${orderId}`);
      return { receipt, error: null };
    }
    return { receipt: null, error: 'Empty cart in Yandex order' };
  } catch (err) {
    const msg = `Yandex API error: ${err.message}`;
    console.log(`[webhook] ${msg} (orderId=${orderId})`);
    return { receipt: null, error: msg };
  }
}

async function forwardToKontur(token, payload, forwardUrl) {
  if (!forwardUrl) return;
  try {
    await axios.post(forwardUrl, { token, payload }, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 10000,
    });
    console.log(`[webhook] Forwarded to Контур.Отель`);
  } catch (err) {
    console.error(`[webhook] Failed to forward to Контур.Отель: ${err.message}`);
  }
}

const locks = new Map();

async function withLock(orderId, fn) {
  while (locks.has(orderId)) {
    await locks.get(orderId);
  }
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  locks.set(orderId, promise);
  try {
    return await fn();
  } finally {
    locks.delete(orderId);
    release();
  }
}

function createWebhookHandler(lifepayClient, store, config) {
  return async (req, res) => {
    try {
      const token = req.body?.toString() || req.body;
      if (!token || typeof token !== 'string') {
        return res.status(400).json({ status: 'fail', reasonCode: 'OTHER', reason: 'Missing JWT token' });
      }

      const payload = await verifyToken(token, config.yandexEnv || 'production');
      const { event, order, merchantId } = payload;

      if (config.yandexMerchantId && merchantId !== config.yandexMerchantId) {
        return res.status(400).json({ status: 'fail', reasonCode: 'OTHER', reason: 'Invalid merchantId' });
      }

      console.log(`[webhook] event=${event}, orderId=${order?.orderId}, status=${order?.paymentStatus}`);

      const isCaptured = event === 'ORDER_STATUS_UPDATED' && order?.paymentStatus === 'CAPTURED';
      const isRefunded = event === 'ORDER_STATUS_UPDATED' && order?.paymentStatus === 'REFUNDED';

      if (isCaptured) {
        await withLock(order.orderId, async () => {
          let receipt = store.getReceipt(order.orderId);
          let fetchError = null;

          if (!receipt) {
            receipt = store.addReceipt(order.orderId, {
              products: [],
              type: 'payment',
              status: 'pending',
            });
          }

          if (receipt.status === 'sent') {
            console.log(`[webhook] Already sent for ${order.orderId}, skipping`);
          } else if (receipt.products?.length === 0) {
            const result = await tryAutoFetchReceipt(order.orderId, config.yandexClient);
            if (result.receipt) {
              receipt = store.addReceipt(order.orderId, result.receipt);
            }
            fetchError = result.error;
          }

          if (receipt.status !== 'sent' && receipt.products?.length > 0) {
            try {
              const uuid = await lifepayClient.sendReceipt(receipt);
              store.setSent(order.orderId, uuid);
              console.log(`[webhook] Receipt sent for ${order.orderId}, uuid=${uuid}`);
            } catch (err) {
              store.setError(order.orderId, `LifePay: ${err.message}`);
              console.error(`[webhook] Failed to send receipt for ${order.orderId}:`, err.message);
            }
          } else if (receipt.products?.length === 0) {
            const errorNote = fetchError ? ` (${fetchError})` : '';
            console.log(`[webhook] No receipt data for order ${order.orderId}${errorNote}`);
            store.addReceipt(order.orderId, {
              products: [],
              type: 'payment',
              status: 'awaiting_data',
              yandexEvent: payload,
              fetchError,
            });
          }
        });
      }

      if (isRefunded) {
        await withLock(order.orderId, async () => {
          let receipt = store.getReceipt(order.orderId);
          if (!receipt) {
            const result = await tryAutoFetchReceipt(order.orderId, config.yandexClient);
            if (result.receipt) {
              receipt = store.addReceipt(order.orderId, result.receipt);
            }
          }
          if (receipt && receipt.products?.length > 0) {
            if (receipt.status === 'sent') {
              console.log(`[webhook] Refund already sent for ${order.orderId}, skipping`);
            } else {
              try {
                const uuid = await lifepayClient.sendReceipt({ ...receipt, type: 'refund' });
                store.setSent(order.orderId, uuid);
              } catch (err) {
                store.setError(order.orderId, err.message);
              }
            }
          }
        });
      }

      if (isCaptured || isRefunded) {
        forwardToKontur(token, payload, config.konturForwardUrl);
      }

      return res.status(200).json({ status: 'success' });
    } catch (err) {
      console.error('[webhook] Error:', err.message);
      return res.status(400).json({ status: 'fail', reasonCode: 'OTHER', reason: err.message });
    }
  };
}

module.exports = { createWebhookHandler, verifyToken };
