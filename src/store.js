const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'receipts.json');

function load() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    }
  } catch { /* ignore */ }
  return {};
}

function save(data) {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

const store = load();

module.exports = {
  addReceipt(orderId, data) {
    const existing = store[orderId];
    if (existing && existing.status === 'sent') {
      return existing;
    }
    store[orderId] = { ...data, orderId, createdAt: new Date().toISOString(), sentAt: null, status: 'pending', error: null };
    save(store);
    return store[orderId];
  },

  getReceipt(orderId) {
    return store[orderId] || null;
  },

  setSent(orderId, lifepayUuid) {
    if (store[orderId]) {
      store[orderId].status = 'sent';
      store[orderId].sentAt = new Date().toISOString();
      store[orderId].lifepayUuid = lifepayUuid;
      save(store);
    }
  },

  setError(orderId, error) {
    if (store[orderId]) {
      store[orderId].status = 'error';
      store[orderId].error = error;
      save(store);
    }
  },

  getAll() {
    return Object.values(store);
  },

  deleteReceipt(orderId) {
    delete store[orderId];
    save(store);
  }
};
