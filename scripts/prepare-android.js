"use strict";

const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "dist");
require("./prepare-qr.js");
const entries = [
  "index.html",
  "styles.css",
  "app.js",
  "order-reporting.js",
  "qr-order.js",
  "qr-print.js",
  "qr-code.js",
  "thermal-print.js",
  "order.html",
  "print-qrs.html",
  "manifest.webmanifest",
  "sw.js",
  "supabase.sql",
  "assets",
];

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

for (const entry of entries) {
  const source = path.join(root, entry);
  const destination = path.join(output, entry);
  fs.cpSync(source, destination, { recursive: true });
}

esbuild.buildSync({
  entryPoints: [path.join(root, "scripts", "android-printer-bridge.js")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2020",
  outfile: path.join(output, "printer-bridge.js"),
});

const androidIndexPath = path.join(output, "index.html");
const androidHtml = fs.readFileSync(androidIndexPath, "utf8");
const appScriptPattern = /(\s*<script src="app\.js[^"]*" defer><\/script>)/;
if (!appScriptPattern.test(androidHtml)) {
  throw new Error("Could not find the app.js script tag to install the Android printer bridge.");
}
fs.writeFileSync(
  androidIndexPath,
  androidHtml.replace(appScriptPattern, '\n    <script src="printer-bridge.js" defer></script>$1'),
);

console.log("Prepared Android web assets in dist.");
