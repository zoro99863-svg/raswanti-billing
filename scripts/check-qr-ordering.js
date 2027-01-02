"use strict";

const assert = require("node:assert/strict");
const QRCode = require("qrcode");
const { createLocalQrServer } = require("./dev-server.js");

async function run() {
  const { server } = createLocalQrServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const tableToken = "table-4-qr-token-000000000000";
  const requestId = "request-00000000-0000-4000-8000-000000000001";

  try {
    const svg = await QRCode.toString(`${baseUrl}/order.html?token=${tableToken}`, { type: "svg" });
    assert.match(svg, /<svg/);

    const configResponse = await fetch(`${baseUrl}/api/qr/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tables: [1, 2, 3, 4].map((number) => ({
          number,
          token: `table-${number}-qr-token-000000000000`,
        })),
        products: [{ id: "item-1", name: "Test item", category: "Snack", price: 40 }],
        taxRate: 5,
      }),
    });
    assert.equal(configResponse.status, 200);

    const menuResponse = await fetch(`${baseUrl}/api/qr/menu?token=${tableToken}`);
    const menu = await menuResponse.json();
    assert.equal(menuResponse.status, 200);
    assert.equal(menu.table, 4);
    assert.equal(menu.products[0].price, 40);

    const invalidTableResponse = await fetch(`${baseUrl}/api/qr/menu?token=unknown-token-000000000000`);
    assert.equal(invalidTableResponse.status, 404);

    const submit = (items) => fetch(`${baseUrl}/api/qr/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: tableToken, requestId, items }),
    });
    const orderResponse = await submit([{ id: "item-1", quantity: 2, price: 1 }]);
    const orderResult = await orderResponse.json();
    assert.equal(orderResponse.status, 201);
    assert.equal(orderResult.order.items[0].price, 40, "server catalog price must override customer input");
    assert.equal(orderResult.order.total, 84);
    assert.equal(orderResult.order.mode, "dine-in");
    assert.equal(orderResult.order.table, 4);

    const duplicateResponse = await submit([{ id: "item-1", quantity: 2 }]);
    const duplicateResult = await duplicateResponse.json();
    assert.equal(duplicateResult.duplicate, true);
    assert.equal(duplicateResult.order.id, orderResult.order.id);

    const badItemResponse = await fetch(`${baseUrl}/api/qr/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: tableToken,
        requestId: "request-00000000-0000-4000-8000-000000000002",
        items: [{ id: "forged-product", quantity: 1 }],
      }),
    });
    assert.equal(badItemResponse.status, 400);

    const incomingResponse = await fetch(`${baseUrl}/api/qr/orders`);
    const incoming = await incomingResponse.json();
    assert.equal(incoming.orders.length, 1);

    const statusResponse = await fetch(`${baseUrl}/api/qr/orders/${orderResult.order.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "accepted" }),
    });
    assert.equal(statusResponse.status, 200);
    assert.equal((await statusResponse.json()).order.status, "accepted");

    const emptyQueueResponse = await fetch(`${baseUrl}/api/qr/orders`);
    assert.deepEqual((await emptyQueueResponse.json()).orders, []);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }

  console.log("QR ordering checks passed: table routing, trusted prices, idempotency, and order acceptance.");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
