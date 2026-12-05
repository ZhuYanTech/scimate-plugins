import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkLicense, isPackageName } from "../vendor/plugin-index/src/index.ts";
import { npmTarballUrl } from "../vendor/penguin-plugin-index/src/lib/channels.ts";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const productionRegistry = "https://registry.npmjs.org";
export const indexBase = "https://zhuyantech.github.io/scimate-plugins/index/v1/";
export const npmTag = "scimate-candidate";
export const publisher = "ZhuYanTech";
export const integrityOf = (bytes) => "sha512-" + createHash("sha512").update(bytes).digest("base64");
export const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));

export async function catalog() {
  const entries = await readJson(path.join(root, "catalog.json"));
  const seen = new Set();
  return Promise.all(entries.map(async (entry) => {
    const { id } = entry;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || seen.has(id)) {
      throw new Error("Invalid or duplicate catalogue ID: " + id);
    }
    seen.add(id);
    const dir = path.join(root, "plugins", id);
    const pkg = await readJson(path.join(dir, "package.json"));
    const legacyNames = entry.legacyNames;
    const penguinSource = entry.collection === "official" &&
      Array.isArray(legacyNames) && legacyNames.includes("@penguinharness/" + id);
    if (!isPackageName(pkg.name) || pkg.name !== "@zhuyan-tech/" + id ||
        !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(pkg.version) ||
        pkg.private === true || checkLicense(pkg.license) !== null ||
        (entry.collection !== "official" && entry.collection !== "community") ||
        (entry.provider !== "penguin" && entry.provider !== "zhuyantech") ||
        (penguinSource && entry.provider !== "penguin") ||
        (entry.provider === "penguin" && !penguinSource) ||
        (legacyNames !== undefined && (!Array.isArray(legacyNames) || !legacyNames.every(isPackageName))) ||
        entry.publisher !== publisher || !Array.isArray(entry.upstreamAuthors) ||
        entry.upstreamAuthors.length === 0 ||
        !entry.upstreamAuthors.every((author) => typeof author === "string" && author.trim() !== "") ||
        !pkg.repository?.url?.startsWith("git+https://github.com/ZhuYanTech/scimate-plugins.git")) {
      throw new Error("Unapproved package metadata for " + id);
    }
    await Promise.all(["LICENSE", "NOTICE"].map((file) => readFile(path.join(dir, file))));
    return { entry, pkg, dir };
  }));
}

export function packedFile(file, member) {
  return execFileSync("tar", ["-xOzf", file, "package/" + member], { maxBuffer: 16 * 1024 * 1024 });
}

export async function verifiedPacks(directory) {
  const manifest = await readJson(path.join(directory, "manifest.json"));
  const declared = await catalog();
  if (!Array.isArray(manifest) || manifest.length !== declared.length) {
    throw new Error("Pack manifest does not cover the approved catalogue");
  }
  return Promise.all(declared.map(async ({ entry, pkg }) => {
    const filename = pkg.name.slice(1).replace("/", "-") + "-" + pkg.version + ".tgz";
    const row = manifest.find((pack) => pack.name === pkg.name && pack.version === pkg.version);
    const file = path.join(directory, filename);
    if (row?.filename !== filename || row.integrity !== integrityOf(await readFile(file))) {
      throw new Error("Pack integrity mismatch for " + pkg.name + "@" + pkg.version);
    }
    const actual = JSON.parse(packedFile(file, "package.json"));
    if (actual.name !== row.name || actual.version !== row.version || actual.license !== pkg.license) {
      throw new Error("Archive identity does not match " + pkg.name);
    }
    return { ...row, file, entry, pkg };
  }));
}

export async function publicReadback(pack, registry = new URL(productionRegistry)) {
  const { name, version, integrity } = pack;
  const metadata = new URL(encodeURIComponent(name) + "/" + encodeURIComponent(version), registry);
  const init = { redirect: "error", signal: AbortSignal.timeout(30_000) };
  const response = await fetch(metadata, { ...init, headers: { accept: "application/json" } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(metadata.href + " answered " + response.status);
  const payload = await response.json();
  const canonical = new URL(npmTarballUrl(name, version)).pathname;
  const expected = new URL(canonical, registry).href;
  if (payload.name !== name || payload.version !== version || payload.dist?.integrity !== integrity ||
      payload.dist?.tarball !== expected) {
    throw new Error("Registry metadata mismatch for " + name + "@" + version);
  }
  const tarball = await fetch(expected, init);
  if (!tarball.ok) throw new Error(expected + " answered " + tarball.status);
  if (integrityOf(Buffer.from(await tarball.arrayBuffer())) !== integrity) {
    throw new Error("Registry tarball integrity mismatch for " + name + "@" + version);
  }
  return expected;
}
