const axios = require('axios');

const LIFEPAY_API = 'https://sapi.life-pay.ru/cloud-print/create-receipt';

class LifePayClient {
  constructor(apiKey, login) {
    this.apiKey = apiKey;
    this.login = login;
  }

  async sendReceipt(data) {
    const payload = {
      apikey: this.apiKey,
      login: this.login,
      test: data.test || 0,
      type: data.type || 'payment',
      purchase: {
        products: data.products.map(p => ({
          name: p.name,
          price: p.price,
          quantity: p.quantity,
          tax: p.tax || 'none',
          unit: p.unit || 'piece',
          ...(p.discount ? {
            discount: p.discount.type === 'percent'
              ? { type: 'percent', value: p.discount.value }
              : { type: 'amount', value: p.discount.value }
          } : {})
        }))
      },
      ...(data.customer_phone && { customer_phone: data.customer_phone }),
      ...(data.customer_email && { customer_email: data.customer_email }),
      ...(data.cash_amount != null && { cash_amount: data.cash_amount }),
      ...(data.card_amount != null && { card_amount: data.card_amount }),
      ...(data.payment_place && { payment_place: data.payment_place }),
      ...(data.tax_system && { tax_system: data.tax_system }),
      ...(data.mode && { mode: data.mode }),
      ...(data.ext_id && { ext_id: data.ext_id }),
      ...(data.callback_url && { callback_url: data.callback_url }),
      ...(data.callback_data && { callback_data: data.callback_data }),
      ...(data.cashier_name && { cashier_name: data.cashier_name }),
      ...(data.order_number && { order_number: data.order_number }),
    };

    const { data: response } = await axios.post(LIFEPAY_API, payload, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 30000,
    });

    if (response.code !== 0) {
      throw new Error(`LifePay error: ${response.code} - ${response.message || JSON.stringify(response.data)}`);
    }

    return response.data.uuid;
  }
}

module.exports = LifePayClient;
