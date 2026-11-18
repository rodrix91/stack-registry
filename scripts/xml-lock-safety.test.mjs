// Offline contract: an affected XML parser cannot re-enter the locked build graph.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const lock = JSON.parse(readFileSync(new URL("package-lock.json", root), "utf8"));
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));

function patched(value) {
  if (typeof value !== "string" || !/^\d+\.\d+\.\d+$/.test(value)) return false;
  const [major, minor, patch] = value.split(".").map(Number);
  return major > 5 || (major === 5 && (minor > 12 || (minor === 12 && patch >= 0)));
}

test("all locked XML parsers are at or above the upstream patched 5.12.0 release", () => {
  const packages = Object.entries(lock.packages ?? {}).filter(([path]) =>
    path === "node_modules/fast-xml-parser" || path.endsWith("/node_modules/fast-xml-parser"));
  assert.ok(packages.length > 0, "missing expected @astrojs/rss transitive XML parser");
  for (const [path, data] of packages) {
    assert.ok(patched(data.version), `${path} is not a patched fast-xml-parser: ${data.version}`);
    assert.equal(
      data.resolved,
      `https://registry.npmjs.org/fast-xml-parser/-/fast-xml-parser-${data.version}.tgz`,
      "tarball URL must match the pinned version",
    );
    assert.match(data.integrity, /^sha512-[A-Za-z0-9+/]+={0,2}$/);
  }
});

test("XML parser remains an upstream transitive dependency, not a new direct dependency", () => {
  assert.equal(Object.hasOwn(pkg.dependencies ?? {}, "fast-xml-parser"), false);
  assert.equal(Object.hasOwn(pkg.devDependencies ?? {}, "fast-xml-parser"), false);
  assert.ok(lock.packages["node_modules/@astrojs/rss"], "upstream RSS dependency must remain installed");
  assert.equal(lock.packages[""].dependencies.astro, pkg.dependencies.astro);
});

test("existing pinned fflate mitigation remains installed alongside the XML fix", () => {
  assert.equal(pkg.overrides.fflate, "0.7.5");
  assert.equal(lock.packages["node_modules/fflate"].version, "0.7.5");
});
