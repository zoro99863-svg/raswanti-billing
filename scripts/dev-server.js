"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};
const MAX_BODY_BYTES = 256 * 1024;

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Request body is too large."), { status: 413 }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("Request must contain valid JSON."), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function getLanAddress() {
  const candidates = Object.values(os.networkInterfaces()).flatMap((entries) =>
    (entries || []).filter((entry) => entry.family === "IPv4" && !entry.internal).map((entry) => entry.address));
  return candidates.find((address) =>
    /^10\./.test(address) ||
    /^192\.168\./.test(address) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address)) || candidates[0] || "";
}

function validateConfig(value) {
  if (!value || !Array.isArray(value.tables) || !Array.isArray(value.products) ||
      !Number.isFinite(Number(value.taxRate)) || Number(value.taxRate) < 0 || Number(value.taxRate) > 28) {
    throw Object.assign(new Error("The table, menu, or tax settings are invalid."), { status: 400 });
  }
  if (value.tables.length < 1 || value.tables.length > 100 || value.products.length > 1000) {
    throw Object.assign(new Error("The local preview supports 1–100 tables and up to 1,000 menu items."), { status: 400 });
  }

  const tableNumbers = new Set();
  const tokens = new Set();
  const tables = value.tables.map((table) => {
    const number = Number(table && table.number);
    const token = String(table && table.token || "");
    if (!Number.isSafeInteger(number) || number < 1 || number > 10000 ||
        !/^[a-zA-Z0-9-]{20,64}$/.test(token) || tableNumbers.has(number) || tokens.has(token)) {
      throw Object.assign(new Error("A table number or QR token is invalid or duplicated."), { status: 400 });
    }
    tableNumbers.add(number);
    tokens.add(token);
    return { number, token };
  });

  const productIds = new Set();
  const products = value.products.map((product) => {
    const id = String(product && product.id || "");
    const name = String(product && product.name || "").trim();
    const price = Number(product && product.price);
    if (!id || id.length > 100 || !name || name.length > 120 || !Number.isFinite(price) || price < 0 ||
        price > 1000000 || productIds.has(id)) {
      throw Object.assign(new Error("A menu item is invalid or duplicated."), { status: 400 });
    }
    productIds.add(id);
    return { id, name, category: String(product.category || "Menu").slice(0, 80), price: roundMoney(price) };
  });

  return { tables, products, taxRate: Number(value.taxRate) };
}

function createLocalQrServer() {
  const state = { config: null, orders: [], requests: new Map() };
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    try {
      if (url.pathname.startsWith("/api/")) {
        await handleApi(request, response, url, state, server);
        return;
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (url.pathname === "/" || url.pathname === "/index.html") {
        if (!url.searchParams.has("localPreview")) {
          url.searchParams.set("localPreview", "1");
          response.writeHead(302, { Location: `${url.pathname}?${url.searchParams.toString()}` });
          response.end();
          return;
        }
      }
      const requestedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
      const filePath = path.resolve(root, `.${requestedPath}`);
      if (!filePath.startsWith(`${root}${path.sep}`) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Not found");
        return;
      }
      response.writeHead(200, {
        "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      if (request.method === "HEAD") response.end();
      else fs.createReadStream(filePath).pipe(response);
    } catch (error) {
      if (!response.headersSent) {
        sendJson(response, error.status || 500, { error: error.message || "Local preview request failed." });
      } else response.destroy(error);
      if (!error.status || error.status >= 500) console.error("Local QR preview request failed.", error);
    }
  });
  return { server, state };
}

async function handleApi(request, response, url, state, server) {
  if (request.method === "GET" && url.pathname === "/api/qr/preview-info") {
    const address = getLanAddress();
    const port = server.address().port;
    return sendJson(response, 200, {
      networkUrl: address ? `http://${address}:${port}` : "",
    });
  }
  if (request.method === "GET" && url.pathname === "/api/qr/menu") {
    const token = url.searchParams.get("token") || "";
    const table = state.config && state.config.tables.find((entry) => entry.token === token);
    if (!table) return sendJson(response, 404, { error: "This table QR code is invalid or no longer active." });
    return sendJson(response, 200, {
      table: table.number,
      products: state.config.products,
      taxRate: state.config.taxRate,
    });
  }
  if (request.method === "POST" && url.pathname === "/api/qr/config") {
    state.config = validateConfig(await readJson(request));
    return sendJson(response, 200, { configured: true, tables: state.config.tables.length });
  }
  if (request.method === "POST" && url.pathname === "/api/qr/orders") {
    const value = await readJson(request);
    const token = String(value && value.token || "");
    const table = state.config && state.config.tables.find((entry) => entry.token === token);
    if (!table) return sendJson(response, 404, { error: "This table QR code is invalid or no longer active." });
    const requestId = String(value && value.requestId || "");
    if (!/^[a-zA-Z0-9-]{20,64}$/.test(requestId)) {
      return sendJson(response, 400, { error: "Order submission is missing its request identifier." });
    }
    const requestKey = `${token}:${requestId}`;
    const existing = state.requests.get(requestKey);
    if (existing) return sendJson(response, 200, { order: existing, duplicate: true });
    if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 50) {
      return sendJson(response, 400, { error: "Choose between 1 and 50 menu items." });
    }
    const productById = new Map(state.config.products.map((product) => [product.id, product]));
    const items = [];
    for (const requested of value.items) {
      const product = productById.get(String(requested && requested.id || ""));
      const quantity = Number(requested && requested.quantity);
      if (!product || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 50) {
        return sendJson(response, 400, { error: "An item or quantity is invalid. Refresh the menu and try again." });
      }
      items.push({ id: product.id, name: product.name, price: product.price, quantity });
    }
    const subtotal = roundMoney(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
    const tax = roundMoney(subtotal * state.config.taxRate / 100);
    const createdAt = new Date().toISOString();
    const order = {
      id: crypto.randomUUID(),
      number: state.orders.length + 1,
      createdAt,
      status: "new",
      mode: "dine-in",
      modeLabel: "Dine-in",
      table: table.number,
      customer: String(value.customer || "").trim().slice(0, 80),
      note: String(value.note || "").trim().slice(0, 300),
      items,
      subtotal,
      taxRate: state.config.taxRate,
      tax,
      total: roundMoney(subtotal + tax),
    };
    state.orders.push(order);
    state.requests.set(requestKey, order);
    return sendJson(response, 201, { order, duplicate: false });
  }
  if (request.method === "GET" && url.pathname === "/api/qr/orders") {
    return sendJson(response, 200, { orders: state.orders.filter((order) => order.status === "new") });
  }
  const statusMatch = url.pathname.match(/^\/api\/qr\/orders\/([a-f0-9-]+)\/status$/i);
  if (request.method === "POST" && statusMatch) {
    const order = state.orders.find((entry) => entry.id === statusMatch[1]);
    if (!order) return sendJson(response, 404, { error: "QR order not found." });
    if (order.status !== "new") return sendJson(response, 409, { error: "This QR order has already been handled." });
    const value = await readJson(request);
    if (!["accepted", "rejected"].includes(value && value.status)) {
      return sendJson(response, 400, { error: "Choose accept or reject for this order." });
    }
    order.status = value.status;
    order.updatedAt = new Date().toISOString();
    return sendJson(response, 200, { order });
  }
  sendJson(response, 404, { error: "QR preview endpoint not found." });
}

function getOption(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1] || fallback;
}

if (require.main === module) {
  const { server } = createLocalQrServer();
  const host = getOption("--host", "0.0.0.0");
  const port = Number(getOption("--port", process.env.PORT || "4173"));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("The preview port must be between 1 and 65535.");
  server.listen(port, host, () => {
    console.log(`Local QR preview: http://localhost:${port}/`);
    const address = getLanAddress();
    if (address) console.log(`Phone/table QR preview (same Wi-Fi): http://${address}:${port}/`);
    console.log("QR orders and preview settings stay in memory on this dev server; production ordering is not connected.");
    if (host !== "127.0.0.1" && host !== "localhost") {
      console.warn("This local preview has no staff authentication. Use only on a trusted network and stop it when finished.");
    }
  });
}

module.exports = { createLocalQrServer };
