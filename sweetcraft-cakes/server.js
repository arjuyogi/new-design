const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || Object.hasOwn(process.env, match[1])) continue;
    const rawValue = match[2];
    const quoted = rawValue.match(/^(["'])(.*)\1$/);
    process.env[match[1]] = quoted ? quoted[2] : rawValue;
  }
}

const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const DATABASE_PATH = process.env.DATABASE_PATH || path.join(DATA_DIR, "sweetcraft.sqlite");
const PORT = Number(process.env.PORT || 3000);
const STORE_CURRENCY = process.env.STORE_CURRENCY || "USD";
const USD_TO_NPR_RATE = Number(process.env.USD_TO_NPR_RATE || 0);
if (STORE_CURRENCY !== "USD") throw new Error("This storefront currently supports USD pricing only.");
const DELIVERY_CHARGE = 7.5;
const DELIVERY_TIMES = ["09:00–12:00", "12:00–15:00", "15:00–18:00", "18:00–20:00"];
const STATUS_VALUES = ["pending", "confirmed", "preparing", "ready", "out_for_delivery", "delivered", "cancelled"];

const prices = {
  sizes: { small: 32, medium: 44, large: 62 },
  flavors: { chocolate: 3, vanilla: 0, strawberry: 4, redVelvet: 5, blackForest: 6 },
  frostings: { white: 0, pink: 3, chocolate: 4, cream: 2, lavender: 4 },
  fillings: { vanilla: 0, chocolate: 3, strawberry: 3, raspberry: 4, caramel: 3 },
  tiers: { 1: 0, 2: 18, 3: 34 }
};

const toppings = {
  strawberry: 1.25, blueberry: 0.75, cherry: 1, raspberry: 1.1,
  chocolateCurl: 1.1, chocolatePiece: 1.35, creamSwirl: 0.9,
  creamRosette: 1.1, macaron: 1.5, bonbon: 1.2, sugarPearls: 0.8,
  blossom: 1.4, rose: 1.6, confetti: 0.65, rainbowSprinkles: 0.8
};

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function calculateCakePrice(design) {
  let total = prices.sizes[design.size] + prices.flavors[design.flavor] +
    prices.frostings[design.frosting] + prices.fillings[design.filling || "vanilla"] +
    prices.tiers[design.tiers || 1] + (design.message ? 3 : 0);
  for (const topping of design.toppings) total += toppings[topping.type];
  return roundMoney(total);
}

function validateDesign(design) {
  if (!design || typeof design !== "object" || Array.isArray(design)) return false;
  if (!["round", "square", "heart"].includes(design.shape)) return false;
  if (!Object.hasOwn(prices.sizes, design.size) ||
      !Object.hasOwn(prices.flavors, design.flavor) ||
      !Object.hasOwn(prices.frostings, design.frosting)) return false;
  if (!Object.hasOwn(prices.fillings, design.filling || "vanilla") ||
      !Object.hasOwn(prices.tiers, design.tiers === undefined ? 1 : design.tiers)) return false;
  if (typeof (design.message || "") !== "string" || (design.message || "").length > 40) return false;
  if (!Array.isArray(design.toppings) || design.toppings.length > 40) return false;
  return design.toppings.every((item) =>
    item && Object.hasOwn(toppings, item.type) &&
    Number.isFinite(item.x) && item.x >= 0 && item.x <= 100 &&
    Number.isFinite(item.y) && item.y >= 0 && item.y <= 100 &&
    Number.isFinite(item.rotation) && Math.abs(item.rotation) <= 3600 &&
    Number.isFinite(item.scale) && item.scale >= 60 && item.scale <= 160
  );
}

function validationError(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Invalid order details.";
  if (typeof body.customerToken !== "string" || !/^[a-f0-9]{64}$/i.test(body.customerToken)) {
    return "A valid private order-history token is required.";
  }
  const customer = body.customer;
  if (!customer || typeof customer.name !== "string" || customer.name.trim().length < 2 ||
      customer.name.length > 100 || typeof customer.phone !== "string" ||
      customer.phone.trim().length < 7 || customer.phone.length > 30 ||
      typeof customer.email !== "string" || customer.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
    return "Enter a valid name, phone number, and email address.";
  }
  const delivery = body.delivery;
  if (!delivery || typeof delivery.address !== "string" ||
      delivery.address.trim().length < 5 || delivery.address.length > 500 ||
      typeof delivery.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(delivery.date) ||
      !Number.isFinite(Date.parse(`${delivery.date}T00:00:00Z`)) ||
      new Date(`${delivery.date}T00:00:00Z`).toISOString().slice(0, 10) !== delivery.date ||
      delivery.date < new Date().toISOString().slice(0, 10) ||
      !DELIVERY_TIMES.includes(delivery.time) ||
      typeof (delivery.instructions || "") !== "string" || (delivery.instructions || "").length > 1000) {
    return "Enter a valid delivery address, future date, and available time.";
  }
  if (!["cod", "esewa", "khalti"].includes(body.paymentMethod)) return "Choose a supported payment method.";
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) {
    return "Your cart must contain between 1 and 20 cake designs.";
  }
  for (const item of body.items) {
    if (!item || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50 ||
        !validateDesign(item.design)) return "One or more cake designs or quantities are invalid.";
  }
  return null;
}

fs.mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });
const database = new DatabaseSync(DATABASE_PATH);
database.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    delivery_json TEXT NOT NULL,
    items_json TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL,
    status TEXT NOT NULL,
    subtotal REAL NOT NULL,
    delivery_charge REAL NOT NULL,
    total REAL NOT NULL,
    provider_reference TEXT,
    provider_transaction_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS orders_customer_id_created_at
    ON orders(customer_id, created_at DESC);
`);

const insertCustomer = database.prepare(`
  INSERT INTO customers (token_hash, name, phone, email, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(token_hash) DO UPDATE SET
    name = excluded.name, phone = excluded.phone, email = excluded.email, updated_at = excluded.updated_at
`);
const getCustomer = database.prepare("SELECT * FROM customers WHERE token_hash = ?");
const insertOrder = database.prepare(`
  INSERT INTO orders (
    id, customer_id, delivery_json, items_json, payment_method, payment_status,
    status, subtotal, delivery_charge, total, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const updatePayment = database.prepare(`
  UPDATE orders SET payment_status = ?, provider_reference = ?, updated_at = ? WHERE id = ?
`);

function toOrder(row) {
  if (!row) return null;
  const customer = getCustomerById.get(row.customer_id);
  return {
    id: row.id,
    customer: { name: customer.name, phone: customer.phone, email: customer.email },
    delivery: JSON.parse(row.delivery_json),
    items: JSON.parse(row.items_json),
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    status: row.status,
    subtotal: row.subtotal,
    deliveryCharge: row.delivery_charge,
    total: row.total,
    currency: STORE_CURRENCY,
    createdAt: row.created_at
  };
}

const getCustomerById = database.prepare("SELECT name, phone, email FROM customers WHERE id = ?");
const getOrder = database.prepare("SELECT * FROM orders WHERE id = ?");
const listCustomerOrders = database.prepare(`
  SELECT orders.* FROM orders JOIN customers ON customers.id = orders.customer_id
  WHERE customers.token_hash = ? ORDER BY orders.created_at DESC LIMIT 100
`);

function send(response, status, data) {
  const payload = JSON.stringify(data);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(payload);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let data = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1024 * 1024) {
        const error = new Error("Request body exceeds 1 MB.");
        error.statusCode = 413;
        reject(error);
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(data || "{}"));
      } catch {
        const error = new Error("Request body must be valid JSON.");
        error.statusCode = 400;
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function isProviderConfigured(provider) {
  let baseUrlReady = false;
  if (process.env.PUBLIC_BASE_URL && URL.canParse(process.env.PUBLIC_BASE_URL)) {
    const publicUrl = new URL(process.env.PUBLIC_BASE_URL);
    baseUrlReady = publicUrl.protocol === "https:" ||
      (publicUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(publicUrl.hostname));
  }
  const conversionReady = Boolean(process.env.USD_TO_NPR_RATE) &&
    Number.isFinite(USD_TO_NPR_RATE) && USD_TO_NPR_RATE > 0;
  if (!baseUrlReady || !conversionReady) return false;
  if (provider === "esewa") {
    return Boolean(process.env.ESEWA_SECRET_KEY && process.env.ESEWA_PRODUCT_CODE);
  }
  if (provider === "khalti") return Boolean(process.env.KHALTI_SECRET_KEY);
  return false;
}

function getProviderAmount(order) {
  return roundMoney(order.total * USD_TO_NPR_RATE);
}

function ensureSafePublicUrl() {
  const url = new URL(process.env.PUBLIC_BASE_URL);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("PUBLIC_BASE_URL must use HTTPS outside local development.");
  }
  return url.origin;
}

function signEsewa(fields) {
  const signedFields = "total_amount,transaction_uuid,product_code";
  const message = `total_amount=${fields.total_amount},transaction_uuid=${fields.transaction_uuid},product_code=${fields.product_code}`;
  const signature = crypto.createHmac("sha256", process.env.ESEWA_SECRET_KEY)
    .update(message).digest("base64");
  return { ...fields, signed_field_names: signedFields, signature };
}

async function initiatePayment(order) {
  if (!isProviderConfigured(order.paymentMethod)) {
    throw new Error(`${order.paymentMethod} is not configured on this server.`);
  }
  const publicUrl = ensureSafePublicUrl();
  const nprAmount = getProviderAmount(order);
  if (!Number.isFinite(nprAmount) || nprAmount <= 0) throw new Error("Payment amount is invalid.");

  if (order.paymentMethod === "esewa") {
    const productCode = process.env.ESEWA_PRODUCT_CODE;
    const fields = signEsewa({
      amount: nprAmount.toFixed(2),
      tax_amount: "0",
      total_amount: nprAmount.toFixed(2),
      transaction_uuid: order.id,
      product_code: productCode,
      product_service_charge: "0",
      product_delivery_charge: "0",
      success_url: `${publicUrl}/?payment=esewa&orderId=${encodeURIComponent(order.id)}`,
      failure_url: `${publicUrl}/?payment=esewa&orderId=${encodeURIComponent(order.id)}`,
      signed_field_names: ""
    });
    updatePayment.run("awaiting_payment", null, new Date().toISOString(), order.id);
    return {
      paymentForm: {
        url: process.env.ESEWA_PAYMENT_URL || "https://epay.esewa.com.np/api/epay/main/v2/form",
        fields
      }
    };
  }

  const response = await fetch(`${process.env.KHALTI_API_BASE_URL || "https://khalti.com/api/v2"}/epayment/initiate/`, {
    method: "POST",
    headers: {
      Authorization: `Key ${process.env.KHALTI_SECRET_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      return_url: `${publicUrl}/?payment=khalti&orderId=${encodeURIComponent(order.id)}`,
      website_url: publicUrl,
      amount: Math.round(nprAmount * 100),
      purchase_order_id: order.id,
      purchase_order_name: `SweetCraft cake order ${order.id}`,
      customer_info: {
        name: order.customer.name,
        email: order.customer.email,
        phone: order.customer.phone
      }
    }),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.pidx || !result.payment_url) {
    throw new Error("Khalti did not return a valid payment session.");
  }
  updatePayment.run("awaiting_payment", result.pidx, new Date().toISOString(), order.id);
  return { redirect: result.payment_url };
}

async function verifyPayment(order, provider) {
  if (provider !== order.payment_method) throw new Error("Payment provider does not match this order.");
  if (!isProviderConfigured(provider)) throw new Error(`${provider} is not configured on this server.`);
  const amountNpr = getProviderAmount(toOrder(order));
  if (provider === "esewa") {
    const query = new URLSearchParams({
      product_code: process.env.ESEWA_PRODUCT_CODE,
      total_amount: amountNpr.toFixed(2),
      transaction_uuid: order.id
    });
    const endpoint = process.env.ESEWA_STATUS_URL ||
      "https://esewa.com.np/api/epay/transaction/status/";
    const response = await fetch(`${endpoint}?${query}`, { signal: AbortSignal.timeout(10000) });
    const result = await response.json().catch(() => ({}));
    const transactionReference = result.ref_id || result.transaction_code;
    const verified = response.ok && result.status === "COMPLETE" &&
      result.transaction_uuid === order.id && result.product_code === process.env.ESEWA_PRODUCT_CODE &&
      roundMoney(Number(result.total_amount)) === amountNpr &&
      typeof transactionReference === "string" && transactionReference.length > 0;
    if (verified) {
      database.prepare(`
        UPDATE orders SET payment_status = 'paid', provider_transaction_id = ?, status = 'confirmed',
        updated_at = ? WHERE id = ?
      `).run(transactionReference, new Date().toISOString(), order.id);
    }
    return verified;
  }

  if (!order.provider_reference) throw new Error("Khalti payment session is missing for this order.");
  const response = await fetch(`${process.env.KHALTI_API_BASE_URL || "https://khalti.com/api/v2"}/epayment/lookup/`, {
    method: "POST",
    headers: {
      Authorization: `Key ${process.env.KHALTI_SECRET_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ pidx: order.provider_reference }),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json().catch(() => ({}));
  const verified = response.ok && result.status === "Completed" &&
    result.pidx === order.provider_reference &&
    Number(result.total_amount) === Math.round(amountNpr * 100) &&
    typeof result.transaction_id === "string" && result.transaction_id.length > 0;
  if (verified) {
    database.prepare(`
      UPDATE orders SET payment_status = 'paid', provider_transaction_id = ?, status = 'confirmed',
      updated_at = ? WHERE id = ?
    `).run(result.transaction_id, new Date().toISOString(), order.id);
  }
  return verified;
}

function authorizeAdmin(request) {
  const configured = process.env.ADMIN_API_KEY || "";
  const supplied = (request.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const expected = Buffer.from(configured);
  const actual = Buffer.from(supplied);
  if (!configured || expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

async function handleApi(request, response, url) {
  if (request.method === "GET" && url.pathname === "/api/config") {
    return send(response, 200, {
      currency: STORE_CURRENCY,
      paymentCurrency: "NPR",
      payments: { cod: true, esewa: isProviderConfigured("esewa"), khalti: isProviderConfigured("khalti") }
    });
  }

  if (request.method === "POST" && url.pathname === "/api/orders") {
    const body = await readJson(request);
    const invalid = validationError(body);
    if (invalid) return send(response, 400, { error: invalid });
    if (body.paymentMethod !== "cod" && !isProviderConfigured(body.paymentMethod)) {
      return send(response, 503, { error: `${body.paymentMethod} is not configured. Select cash on delivery or contact the shop.` });
    }
    const subtotal = roundMoney(body.items.reduce((sum, item) =>
      sum + calculateCakePrice(item.design) * item.quantity, 0));
    const total = roundMoney(subtotal + DELIVERY_CHARGE);
    const id = `SC-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const now = new Date().toISOString();
    const tokenHash = crypto.createHash("sha256").update(body.customerToken).digest("hex");
    const items = body.items.map((item) => ({
      design: {
        ...item.design,
        filling: item.design.filling || "vanilla",
        tiers: item.design.tiers || 1,
        message: item.design.message || ""
      },
      quantity: item.quantity,
      unitPrice: calculateCakePrice(item.design)
    }));

    database.exec("BEGIN");
    try {
      insertCustomer.run(tokenHash, body.customer.name.trim(), body.customer.phone.trim(),
        body.customer.email.trim().toLowerCase(), now, now);
      const customer = getCustomer.get(tokenHash);
      insertOrder.run(
        id, customer.id, JSON.stringify({
          address: body.delivery.address.trim(),
          date: body.delivery.date,
          time: body.delivery.time,
          instructions: (body.delivery.instructions || "").trim()
        }), JSON.stringify(items), body.paymentMethod,
        body.paymentMethod === "cod" ? "cash_on_delivery" : "pending",
        body.paymentMethod === "cod" ? "pending" : "awaiting_payment",
        subtotal, DELIVERY_CHARGE, total, now, now
      );
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    const orderRow = getOrder.get(id);
    const order = toOrder(orderRow);
    if (body.paymentMethod === "cod") return send(response, 201, { order });
    try {
      const payment = await initiatePayment(order);
      return send(response, 201, { order: { id, total, currency: STORE_CURRENCY }, ...payment });
    } catch (error) {
      console.error("Khalti payment initiation failed:", error.message);
      updatePayment.run("initiation_failed", null, new Date().toISOString(), id);
      return send(response, 502, {
        error: "The order was saved, but payment could not be started. Contact the shop with this order ID.",
        orderId: id
      });
    }
  }

  if (request.method === "GET" && url.pathname === "/api/orders/mine") {
    const token = request.headers["x-customer-token"];
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
      return send(response, 401, { error: "A valid private order-history token is required." });
    }
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    return send(response, 200, { orders: listCustomerOrders.all(hash).map(toOrder) });
  }

  if (request.method === "POST" && url.pathname === "/api/payments/verify") {
    const body = await readJson(request);
    if (typeof body.orderId !== "string" || body.orderId.length > 80 ||
        !["esewa", "khalti"].includes(body.provider)) {
      return send(response, 400, { error: "A valid order ID and payment provider are required." });
    }
    const order = getOrder.get(body.orderId);
    if (!order) return send(response, 404, { error: "Order not found." });
    if (order.payment_status === "paid") {
      return send(response, 200, {
        verified: true, paymentStatus: order.payment_status,
        order: { id: order.id, status: order.status, total: order.total, currency: STORE_CURRENCY }
      });
    }
    try {
      const verified = await verifyPayment(order, body.provider);
      const updated = getOrder.get(order.id);
      return send(response, 200, {
        verified,
        paymentStatus: updated.payment_status,
        order: { id: updated.id, status: updated.status, total: updated.total, currency: STORE_CURRENCY }
      });
    } catch (error) {
      console.error("Payment verification request failed:", error.message);
      return send(response, 502, { error: "The payment provider could not verify this order." });
    }
  }

  if (url.pathname === "/api/admin/orders" && request.method === "GET") {
    if (!authorizeAdmin(request)) return send(response, 401, { error: "Admin authorization failed." });
    const rows = database.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200").all();
    return send(response, 200, { orders: rows.map(toOrder) });
  }

  const adminOrderMatch = url.pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
  if (adminOrderMatch && request.method === "PATCH") {
    if (!authorizeAdmin(request)) return send(response, 401, { error: "Admin authorization failed." });
    const body = await readJson(request);
    if (!STATUS_VALUES.includes(body.status)) return send(response, 400, { error: "Order status is invalid." });
    const id = decodeURIComponent(adminOrderMatch[1]);
    const result = database.prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?")
      .run(body.status, new Date().toISOString(), id);
    if (!result.changes) return send(response, 404, { error: "Order not found." });
    return send(response, 200, { order: { id, status: body.status } });
  }

  return send(response, 404, { error: "API route not found." });
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp"
};

async function serveStatic(response, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^[/\\]+/, "");
  const normalizedRelativePath = relativePath.replace(/\\/g, "/");
  const publicFile = normalizedRelativePath === "index.html" ||
    /^(assets|css|js)\/[A-Za-z0-9._/-]+$/.test(normalizedRelativePath);
  if (!publicFile || normalizedRelativePath.split("/").some((part) => part.startsWith("."))) {
    response.writeHead(404).end("Not found");
    return;
  }
  const filePath = path.resolve(ROOT, relativePath);
  if (filePath !== ROOT && !filePath.startsWith(`${ROOT}${path.sep}`)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const data = await fs.promises.readFile(filePath);
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https://images.unsplash.com; connect-src 'self'; form-action 'self' https://epay.esewa.com.np https://rc-epay.esewa.com.np; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
      "Cache-Control": "no-cache"
    });
    response.end(data);
  } catch {
    response.writeHead(404).end("Not found");
  }
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
    } else if (request.method === "GET" || request.method === "HEAD") {
      await serveStatic(response, url.pathname);
    } else {
      send(response, 405, { error: "Method not allowed." });
    }
  } catch (error) {
    console.error("Request failed:", error.message);
    if (response.headersSent) {
      response.destroy();
      return;
    }
    const status = error.statusCode || 500;
    send(response, status, {
      error: status < 500 ? error.message : "The shop could not complete this request."
    });
  }
});

server.listen(PORT, process.env.HOST || "127.0.0.1", () => {
  console.log(`SweetCraft Cakes listening on http://${process.env.HOST || "127.0.0.1"}:${PORT}`);
  console.log(`Orders database: ${DATABASE_PATH}`);
});

function closeServer() {
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.on("SIGINT", closeServer);
process.on("SIGTERM", closeServer);
