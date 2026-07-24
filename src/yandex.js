const axios = require('axios');

const API_BASE = {
  sandbox: 'https://sandbox.pay.yandex.ru/api/merchant/v1',
  production: 'https://pay.yandex.ru/api/merchant/v1',
};

const TAX_MAP = {
  1: 'vat20',
  2: 'vat10',
  3: 'vat120',
  4: 'vat110',
  5: 'vat0',
  6: 'none',
};

class YandexPayClient {
  constructor(apiKey, env = 'production') {
    this.apiKey = apiKey;
    this.baseUrl = API_BASE[env] || API_BASE.production;
  }

  async getOrder(orderId) {
    const { data } = await axios.get(`${this.baseUrl}/orders/${orderId}`, {
      headers: {
        Authorization: `Api-Key ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    });
    return data;
  }

  orderToReceipt(orderData) {
    const order = orderData.data?.order;
    if (!order) return null;

    console.log(`[yandex] Order fields: fiscalContact=${order.fiscalContact}, paymentMethod=${JSON.stringify(order.paymentMethod)}, paymentStatus=${order.paymentStatus}`);

    if (!order.cart?.items?.length) return null;

    const items = order.cart.items.map((item) => ({
      name: item.title || 'Товар',
      price: parseFloat(item.finalPrice || item.total || '0'),
      quantity: parseFloat(item.quantity?.count || '1'),
      tax: item.receipt?.tax ? (TAX_MAP[item.receipt.tax] || 'none') : 'none',
    }));

    const total = parseFloat(order.cart.total?.amount || order.orderAmount || '0');
    const contact = order.fiscalContact || null;
    const isPhone = contact && /^[\d+() -]{7,}$/.test(contact);

    return {
      products: items,
      type: 'payment',
      customer_phone: isPhone ? contact : null,
      customer_email: !isPhone ? contact : null,
      card_amount: '#',
      ext_id: order.orderId,
    };
  }
}

module.exports = YandexPayClient;
