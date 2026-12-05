import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";
import { integrityOf, publisher, readJson, verifiedPacks } from "./catalog.mjs";
import { publishIndex } from "./publish-index.mjs";

const packsDir = path.resolve(process.argv[2] ?? "packs");
const siteDir = path.resolve(process.argv[3] ?? "site");
const serve = process.argv[4] === "--serve";
const port = serve ? Number(process.argv[5] ?? 7515) : 0;
const packs = await verifiedPacks(packsDir);
const dummy = await mkdtemp(path.join(os.tmpdir(), "scimate-index-negative-"));
let corrupt = false;
const calls = [];
const server = createServer(async (req, res) => {
  calls.push(req.url);
  try {
    assert.equal(req.headers.authorization, undefined);
    if (serve && /^\/index\/v1\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+$/.test(req.url)) {
      res.end(await readFile(path.join(siteDir, req.url)));
      return;
    }
    const found = packs.find(({ name, version }) =>
      decodeURIComponent(req.url) === "/" + name + "/" + version ||
      req.url === "/" + name + "/-/" + name.split("/")[1] + "-" + version + ".tgz");
    if (!found) { res.writeHead(404).end(); return; }
    const { name, version, integrity, file } = found;
    const tarball = "http://127.0.0.1:" + server.address().port +
      "/" + name + "/-/" + name.split("/")[1] + "-" + version + ".tgz";
    if (req.url.endsWith(".tgz")) res.end(corrupt ? "different bytes" : await readFile(file));
    else res.end(JSON.stringify({ name, version, dist: { integrity, tarball } }));
  } catch {
    res.writeHead(500).end();
  }
});
server.listen(port, "127.0.0.1");
await once(server, "listening");
try {
  const registry = new URL("http://127.0.0.1:" + server.address().port);
  corrupt = true;
  await assert.rejects(publishIndex({ packsDir, siteDir: dummy, registry }), /tarball integrity mismatch/);
  await assert.rejects(readFile(path.join(dummy, "index/v1/index.json")), { code: "ENOENT" });
  corrupt = false;
  await publishIndex({ packsDir, siteDir, registry });
  const rows = await readJson(path.join(siteDir, "index", "v1", "index.json"));
  const market = await readJson(path.join(siteDir, "index", "v1", "market.json"));
  assert.equal(rows.length, packs.length);
  assert.equal(market.publisher, publisher);
  assert.deepEqual(market.selected, rows.map((row) => row.name));
  assert.ok(market.hero.every((name) => market.selected.includes(name)));
  for (const pack of packs) {
    const row = rows.find(({ name, version }) => name === pack.name && version === pack.version);
    assert.ok(row, "Missing index row for " + pack.name + "@" + pack.version);
    assert.equal(row.provider, pack.entry.provider);
    assert.equal(row.publisher, publisher);
    assert.deepEqual(row.authors, pack.entry.upstreamAuthors);
    assert.deepEqual(row.upstreamAuthors, pack.entry.upstreamAuthors);
    assert.deepEqual(row.legacyNames, pack.entry.legacyNames);
    assert.equal(row.integrity, pack.integrity);
    assert.equal(row.channels[0].kind, "npm");
    assert.equal(new URL(row.channels[0].url).origin, registry.origin);
    const bytes = await (await fetch(row.channels[0].url)).arrayBuffer();
    assert.equal(integrityOf(Buffer.from(bytes)), pack.integrity);
  }
  assert.equal(calls.length, 2 + packs.length * 3);
  console.log(rows.length + " packages, supplier and publisher read back from both JSON files; changed bytes prevented index creation");
  if (serve) {
    console.log(new URL("/index/v1/index.json", registry).href);
    await once(server, "close");
  }
} finally {
  if (server.listening) server.close();
  await rm(dummy, { recursive: true, force: true });
}
