"use strict";

const assert = require("node:assert/strict");
const addJitPackRepository = require("./configure-android-repositories");

const buildFile = `buildscript {
    repositories {
        google()
        mavenCentral()
        maven { url 'https://jitpack.io' }
    }
}
allprojects {
    repositories {
        google()
        mavenCentral()
    }
}
`;
const configured = addJitPackRepository(buildFile);
const dependencyBlock = configured.slice(configured.indexOf("allprojects"));
assert.match(dependencyBlock, /repositories \{\n\s+maven \{ url 'https:\/\/jitpack\.io' \}/);
assert.notEqual(configured, buildFile, "JitPack in buildscript repositories must not replace the dependency repository");
const configuredTwice = addJitPackRepository(configured);
assert.equal(configuredTwice, configured, "repository insertion should be idempotent");
assert.throws(() => addJitPackRepository("rootProject.name = 'missing-block'"), /allprojects block/);
console.log("Android Gradle repository checks passed.");
