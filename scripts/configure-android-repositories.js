"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const buildFilePath = path.join(root, "android", "build.gradle");

function addJitPackRepository(buildFile) {
  const allProjectsStart = buildFile.indexOf("allprojects");
  if (allProjectsStart === -1) {
    throw new Error("Android build.gradle has no allprojects block.");
  }
  const repositoriesStart = buildFile.indexOf("repositories {", allProjectsStart);
  if (repositoriesStart === -1) {
    throw new Error("Android build.gradle has no allprojects repositories block.");
  }
  let depth = 1;
  let repositoriesEnd = repositoriesStart + "repositories {".length;
  for (; repositoriesEnd < buildFile.length && depth > 0; repositoriesEnd += 1) {
    if (buildFile[repositoriesEnd] === "{") depth += 1;
    if (buildFile[repositoriesEnd] === "}") depth -= 1;
  }
  if (depth !== 0) throw new Error("The centralized repositories block is incomplete.");
  if (buildFile.slice(repositoriesStart, repositoriesEnd).includes("https://jitpack.io")) return buildFile;
  const lineStart = buildFile.lastIndexOf("\n", repositoriesStart) + 1;
  const indent = buildFile.slice(lineStart, repositoriesStart).match(/^\s*/)[0];
  const entry = `${indent}    maven { url 'https://jitpack.io' }\n`;
  const insertionPoint = buildFile.indexOf("\n", repositoriesStart) + 1;
  if (insertionPoint === 0) throw new Error("Could not locate the centralized repositories block.");
  return `${buildFile.slice(0, insertionPoint)}${entry}${buildFile.slice(insertionPoint)}`;
}

if (require.main === module) {
  if (!fs.existsSync(buildFilePath)) {
    throw new Error(`Missing generated Android Gradle build file: ${buildFilePath}. Run "npx cap add android" first.`);
  }
  const buildFile = fs.readFileSync(buildFilePath, "utf8");
  const updatedBuildFile = addJitPackRepository(buildFile);
  if (updatedBuildFile !== buildFile) fs.writeFileSync(buildFilePath, updatedBuildFile);
  console.log("Configured JitPack for Android printer dependencies.");
}

module.exports = addJitPackRepository;
