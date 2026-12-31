"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const settingsPath = path.join(root, "android", "settings.gradle");

function addJitPackRepository(settings) {
  const dependencyManagementStart = settings.indexOf("dependencyResolutionManagement");
  if (dependencyManagementStart === -1) {
    throw new Error("Android settings.gradle has no dependencyResolutionManagement block.");
  }
  const repositoriesStart = settings.indexOf("repositories {", dependencyManagementStart);
  if (repositoriesStart === -1) {
    throw new Error("Android settings.gradle has no centralized repositories block.");
  }
  let depth = 1;
  let repositoriesEnd = repositoriesStart + "repositories {".length;
  for (; repositoriesEnd < settings.length && depth > 0; repositoriesEnd += 1) {
    if (settings[repositoriesEnd] === "{") depth += 1;
    if (settings[repositoriesEnd] === "}") depth -= 1;
  }
  if (depth !== 0) throw new Error("The centralized repositories block is incomplete.");
  if (settings.slice(repositoriesStart, repositoriesEnd).includes("https://jitpack.io")) return settings;
  const lineStart = settings.lastIndexOf("\n", repositoriesStart) + 1;
  const indent = settings.slice(lineStart, repositoriesStart).match(/^\s*/)[0];
  const entry = `${indent}    maven { url 'https://jitpack.io' }\n`;
  const insertionPoint = settings.indexOf("\n", repositoriesStart) + 1;
  if (insertionPoint === 0) throw new Error("Could not locate the centralized repositories block.");
  return `${settings.slice(0, insertionPoint)}${entry}${settings.slice(insertionPoint)}`;
}

if (require.main === module) {
  if (!fs.existsSync(settingsPath)) {
    throw new Error(`Missing generated Android Gradle settings: ${settingsPath}. Run "npx cap add android" first.`);
  }
  const settings = fs.readFileSync(settingsPath, "utf8");
  const updatedSettings = addJitPackRepository(settings);
  if (updatedSettings !== settings) fs.writeFileSync(settingsPath, updatedSettings);
  console.log("Configured JitPack for Android printer dependencies.");
}

module.exports = addJitPackRepository;
