const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");

async function getFreePort() {
  const listener = net.createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startServer(port, databasePath, extraEnv) {
  const process = spawn(global.process.execPath, [path.join(root, "server.js")], {
    cwd: root,
    env: {
      ...global.process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DATABASE_PATH: databasePath,
      ADMIN_API_KEY: "test-admin-key",
      ESEWA_SECRET_KEY: "",
      KHALTI_SECRET_KEY: "",
      PUBLIC_BASE_URL: "",
      USD_TO_NPR_RATE: "",
      ...extraEnv
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  process.stdout.on("data", (chunk) => { output += chunk.toString(); });
  process.stderr.on("data", (chunk) => { output += chunk.toString(); });
  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (process.exitCode !== null) throw new Error(`Server exited early: ${output}`);
    try {
      const response = await fetch(`${baseUrl}/api/config`);
      if (response.ok) return { process, baseUrl };
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  process.kill();
  throw new Error(`Server did not start in time: ${output}`);
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await once(child, "exit");
}

function createOrderRequest(paymentMethod, token, time) {
  return {
    customerToken: token,
    customer: { name: "Test Buyer", phone: "+977 9800000000", email: "buyer@example.test" },
    delivery: {
      address: "12 Example Street, Kathmandu",
      date: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
      time,
      instructions: ""
    },
    paymentMethod,
    items: [{
      quantity: 1,
      design: {
        shape: "round", size: "medium", flavor: "vanilla", frosting: "white",
        filling: "vanilla", tiers: 1, message: "", toppings: []
      }
    }]
  };
}

test("customer checkout creates durable orders and keeps provider payments unconfirmed", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sweetcraft-test-"));
  const databasePath = path.join(directory, "orders.sqlite");
  const port = await getFreePort();
  let server = await startServer(port, databasePath);
  const token = "a".repeat(64);
  const orderRequest = createOrderRequest("cod", token, "12:00–15:00");
  orderRequest.items[0].design.toppings.push({
    id: "decoration-test", type: "strawberry", x: 50, y: 40, rotation: 0, scale: 100
  });

  try {
    const config = await (await fetch(`${server.baseUrl}/api/config`)).json();
    assert.deepEqual(config.payments, { cod: true, esewa: false, khalti: false });
    const page = await fetch(server.baseUrl);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /SweetCraft Cakes/);
    assert.equal((await fetch(`${server.baseUrl}/server.js`)).status, 404);
    assert.equal((await fetch(`${server.baseUrl}/.env.example`)).status, 404);

    const unavailablePayment = await fetch(`${server.baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...orderRequest, paymentMethod: "esewa" })
    });
    assert.equal(unavailablePayment.status, 503);

    const createdResponse = await fetch(`${server.baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderRequest)
    });
    assert.equal(createdResponse.status, 201);
    const { order } = await createdResponse.json();
    assert.match(order.id, /^SC-/);
    assert.equal(order.subtotal, 45.25);
    assert.equal(order.deliveryCharge, 7.5);
    assert.equal(order.total, 52.75);
    assert.equal(order.paymentStatus, "cash_on_delivery");
    assert.equal(order.status, "pending");

    const forgedPayment = await fetch(`${server.baseUrl}/api/payments/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: order.id, provider: "esewa" })
    });
    assert.equal(forgedPayment.status, 502);
    assert.equal((await forgedPayment.json()).verified, undefined);

    const historyResponse = await fetch(`${server.baseUrl}/api/orders/mine`, {
      headers: { "X-Customer-Token": token }
    });
    assert.equal(historyResponse.status, 200);
    assert.equal((await historyResponse.json()).orders.length, 1);
    const unauthorizedAdmin = await fetch(`${server.baseUrl}/api/admin/orders`);
    assert.equal(unauthorizedAdmin.status, 401);

    const adminOrders = await fetch(`${server.baseUrl}/api/admin/orders`, {
      headers: { Authorization: "Bearer test-admin-key" }
    });
    assert.equal((await adminOrders.json()).orders[0].id, order.id);
    const statusUpdate = await fetch(`${server.baseUrl}/api/admin/orders/${order.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer test-admin-key",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ status: "preparing" })
    });
    assert.equal(statusUpdate.status, 200);

    await stopServer(server.process);
    server = await startServer(port, databasePath);
    const persistedHistory = await fetch(`${server.baseUrl}/api/orders/mine`, {
      headers: { "X-Customer-Token": token }
    });
    const persistedOrder = (await persistedHistory.json()).orders[0];
    assert.equal(persistedOrder.id, order.id);
    assert.equal(persistedOrder.status, "preparing");
    assert.equal(persistedOrder.items[0].design.toppings[0].type, "strawberry");
  } finally {
    await stopServer(server.process);
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Khalti is confirmed only after a successful server-side lookup", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sweetcraft-khalti-test-"));
  const databasePath = path.join(directory, "orders.sqlite");
  let lookupStatus = "Pending";
  let initiatePayload;
  const mockProvider = http.createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const payload = JSON.parse(body || "{}");
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/api/v2/epayment/initiate/") {
      initiatePayload = payload;
      response.end(JSON.stringify({ pidx: "mock-pidx", payment_url: "https://pay.khalti.com/?pidx=mock-pidx" }));
      return;
    }
    if (request.url === "/api/v2/epayment/lookup/") {
      response.end(JSON.stringify({
        pidx: payload.pidx,
        total_amount: 515000,
        status: lookupStatus,
        transaction_id: lookupStatus === "Completed" ? "mock-transaction" : null
      }));
      return;
    }
    response.writeHead(404).end();
  });
  mockProvider.listen(0, "127.0.0.1");
  await once(mockProvider, "listening");
  const providerPort = mockProvider.address().port;
  const port = await getFreePort();
  let server;

  try {
    server = await startServer(port, databasePath, {
      KHALTI_SECRET_KEY: "test-secret-key",
      KHALTI_API_BASE_URL: `http://127.0.0.1:${providerPort}/api/v2`,
      PUBLIC_BASE_URL: "https://sweetcraft.example",
      USD_TO_NPR_RATE: "100"
    });
    const orderRequest = createOrderRequest("khalti", "b".repeat(64), "15:00–18:00");
    const config = await (await fetch(`${server.baseUrl}/api/config`)).json();
    assert.equal(config.payments.khalti, true);

    const initiated = await fetch(`${server.baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderRequest)
    });
    assert.equal(initiated.status, 201);
    const payment = await initiated.json();
    assert.equal(payment.redirect, "https://pay.khalti.com/?pidx=mock-pidx");
    assert.equal(payment.order.total, 51.5);
    assert.equal(initiatePayload.amount, 515000);

    const verify = () => fetch(`${server.baseUrl}/api/payments/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: payment.order.id, provider: "khalti" })
    });
    const pending = await (await verify()).json();
    assert.equal(pending.verified, false);
    assert.equal(pending.paymentStatus, "awaiting_payment");

    lookupStatus = "Completed";
    const verified = await (await verify()).json();
    assert.equal(verified.verified, true);
    assert.equal(verified.paymentStatus, "paid");
    assert.equal(verified.order.status, "confirmed");
  } finally {
    if (server) await stopServer(server.process);
    await new Promise((resolve, reject) =>
      mockProvider.close((error) => error ? reject(error) : resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("eSewa form signatures and status lookup are verified on the server", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sweetcraft-esewa-test-"));
  const databasePath = path.join(directory, "orders.sqlite");
  const mockProvider = http.createServer((request, response) => {
    const query = new URL(request.url, "http://localhost").searchParams;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({
      product_code: query.get("product_code"),
      transaction_uuid: query.get("transaction_uuid"),
      total_amount: Number(query.get("total_amount")),
      status: "COMPLETE",
      ref_id: "mock-esewa-reference"
    }));
  });
  mockProvider.listen(0, "127.0.0.1");
  await once(mockProvider, "listening");
  const providerPort = mockProvider.address().port;
  const port = await getFreePort();
  let server;

  try {
    server = await startServer(port, databasePath, {
      ESEWA_SECRET_KEY: "mock-secret",
      ESEWA_PRODUCT_CODE: "EPAYTEST",
      ESEWA_STATUS_URL: `http://127.0.0.1:${providerPort}/status/`,
      ESEWA_PAYMENT_URL: "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
      PUBLIC_BASE_URL: "https://sweetcraft.example",
      USD_TO_NPR_RATE: "100"
    });
    const orderRequest = createOrderRequest("esewa", "c".repeat(64), "09:00–12:00");
    const created = await fetch(`${server.baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderRequest)
    });
    assert.equal(created.status, 201);
    const result = await created.json();
    const fields = result.paymentForm.fields;
    const message = `total_amount=${fields.total_amount},transaction_uuid=${fields.transaction_uuid},product_code=${fields.product_code}`;
    const expectedSignature = crypto.createHmac("sha256", "mock-secret").update(message).digest("base64");
    assert.equal(fields.signature, expectedSignature);
    assert.equal(fields.signed_field_names, "total_amount,transaction_uuid,product_code");
    assert.equal(fields.total_amount, "5150.00");
    assert.ok(!JSON.stringify(result).includes("mock-secret"));

    const verification = await fetch(`${server.baseUrl}/api/payments/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: result.order.id, provider: "esewa" })
    });
    const verified = await verification.json();
    assert.equal(verification.status, 200);
    assert.equal(verified.verified, true);
    assert.equal(verified.paymentStatus, "paid");
  } finally {
    if (server) await stopServer(server.process);
    await new Promise((resolve, reject) =>
      mockProvider.close((error) => error ? reject(error) : resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
