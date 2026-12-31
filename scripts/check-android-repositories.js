"use strict";

const assert = require("node:assert/strict");
const addJitPackRepository = require("./configure-android-repositories");

const settings = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        maven { url 'https://jitpack.io' }
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
`;
const configured = addJitPackRepository(settings);
const dependencyBlock = configured.slice(configured.indexOf("dependencyResolutionManagement"));
assert.match(dependencyBlock, /repositories \{\n\s+maven \{ url 'https:\/\/jitpack\.io' \}/);
assert.notEqual(configured, settings, "JitPack in pluginManagement must not replace the dependency repository");
const configuredTwice = addJitPackRepository(configured);
assert.equal(configuredTwice, configured, "repository insertion should be idempotent");
assert.throws(() => addJitPackRepository("rootProject.name = 'missing-block'"), /dependencyResolutionManagement/);
console.log("Android Gradle repository checks passed.");
