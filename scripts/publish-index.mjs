import { mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { indexBase, integrityOf, packedFile, productionRegistry, publisher, publicReadback, verifiedPacks } from "./catalog.mjs";

const json = (data) => JSON.stringify(data, null, 2) + "\n";
const assetField = { "ifaces.json": "ifaces", "icon.svg": "icon", "README.md": "readme" };

export async function publishIndex({
  packsDir, siteDir, registry = new URL(productionRegistry), previous = [],
  updated = new Date().toISOString().slice(0, 10),
}) {
  const packs = await verifiedPacks(packsDir);
  // Finish anonymous checks for every version before producing a deployable catalogue.
  const verified = [];
  for (const pack of packs) {
    const url = await publicReadback(pack, registry);
    if (url === null) throw new Error(pack.name + "@" + pack.version + " is not public");
    verified.push({ pack, url });
  }
  const output = path.join(siteDir, "index", "v1");
  const rows = [];
  for (const { pack, url } of verified) {
    const { pkg, entry, assets, file, integrity } = pack;
    const { id, ...curated } = entry;
    const row = {
      ...curated,
      name: pkg.name, version: pkg.version, description: pkg.description, license: pkg.license,
      repository: "https://github.com/ZhuYanTech/scimate-plugins",
      authors: [...entry.upstreamAuthors], integrity, channels: [{ kind: "npm", url }],
      ...(pkg.keywords?.length ? { keywords: pkg.keywords } : {}),
    };
    for (const asset of assets) {
      const field = assetField[asset];
      if (field === undefined) throw new Error("Unknown catalogue asset: " + asset);
      const relative = "assets/" + id + "/" + pkg.version + "/" + asset;
      const bytes = packedFile(file, asset);
      const dest = path.join(output, relative);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, bytes);
      row[field] = relative;
      row[field + "Integrity"] = integrityOf(bytes);
    }
    rows.push(row);
  }
  // Retain checked historical package tarballs for versioned installs. Optional visual files
  // are emitted only for current packs, so historical rows keep their install metadata alone.
  for (const row of previous) {
    const current = rows.find((entry) => entry.name === row.name && entry.version === row.version);
    if (current !== undefined) {
      if (current.integrity !== row.integrity) {
        throw new Error("Existing catalogue pin differs for " + row.name + "@" + row.version);
      }
      continue;
    }
    if (!row.name?.startsWith("@zhuyan-tech/") || row.publisher !== publisher ||
        (row.provider !== "penguin" && row.provider !== "zhuyantech") ||
        await publicReadback(row, registry) === null) {
      throw new Error("Prior catalogue row is not verifiable: " + row.name + "@" + row.version);
    }
    const { ifaces, ifacesIntegrity, icon, iconIntegrity, readme, readmeIntegrity, ...archived } = row;
    rows.push(archived);
  }
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, "index.json"), json(rows));
  await writeFile(path.join(output, "market.json"), json({
    schema: 1,
    updated,
    publisher,
    hero: [rows[0].name],
    selected: rows.slice(0, packs.length).map((entry) => entry.name),
    plugins: {},
  }));
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [packsDir = "packs", siteDir = "site"] = process.argv.slice(2);
  const prior = await fetch(new URL("index.json", indexBase), {
    redirect: "error", signal: AbortSignal.timeout(30_000),
  });
  if (!prior.ok && prior.status !== 404) throw new Error("Existing Pages index answered " + prior.status);
  const previous = prior.status === 404 ? [] : await prior.json();
  if (!Array.isArray(previous)) throw new Error("Existing Pages index is invalid");
  const updated = execFileSync("git", ["log", "-1", "--format=%cs"], { encoding: "utf8" }).trim();
  await publishIndex({ packsDir: path.resolve(packsDir), siteDir: path.resolve(siteDir), previous, updated });
}
