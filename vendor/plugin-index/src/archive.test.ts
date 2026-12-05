import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { archiveIntegrity, filesUnder, packArchive, packTar, type ArchiveFile } from "./archive.js";

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "archive-test-"));
afterAll(() => fs.rmSync(workDir, { recursive: true, force: true }));

let seq = 0;
/** Writes `files` into a fresh directory; a name ending in `*` is made executable. */
function tree(files: Record<string, string>): string {
  seq += 1;
  const dir = path.join(workDir, `tree-${seq}`);
  for (const [name, content] of Object.entries(files)) {
    const exec = name.endsWith("*");
    const full = path.join(dir, ...name.replace(/\*$/, "").split("/"));
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    fs.chmodSync(full, exec ? 0o700 : 0o600);
  }
  return dir;
}

const LONG = `node_modules/${"deep/".repeat(40)}file.js`;

const FILES = {
  "package.json": '{"name":"x","version":"1.0.0"}\n',
  "dist/index.js": "export function activate() {}\n",
  "vendor/x64/bin/tool*": "#!/bin/sh\n",
  [LONG]: "long\n",
  "λ/unicode.txt": "unicode\n",
};

/** An independent tar reader validates the logical paths, including pax paths. */
function listing(bytes: Buffer): string[] {
  const file = path.join(workDir, `listing-${(seq += 1)}.tar`);
  fs.writeFileSync(file, bytes);
  return execFileSync("tar", ["-tf", file], { encoding: "utf8" })
    .trim()
    .split("\n");
}

function regularHeaders(bytes: Buffer) {
  const octal = (start: number, length: number) =>
    Number.parseInt(bytes.toString("ascii", start, start + length), 8);
  const headers = [];
  for (let offset = 0; bytes[offset] !== 0; ) {
    const size = octal(offset + 124, 12);
    if (bytes[offset + 156] === 0 || bytes[offset + 156] === 48) {
      headers.push([
        octal(offset + 100, 8), octal(offset + 108, 8),
        octal(offset + 116, 8), octal(offset + 136, 12),
      ]);
    }
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return headers;
}

describe("the archiver", () => {
  it("writes the same bytes for the same files, whatever their order, mtimes and owner modes", async () => {
    const a = await filesUnder(tree(FILES), "package");
    const bDir = tree(FILES);
    fs.utimesSync(path.join(bDir, "package.json"), new Date(2001, 1, 1), new Date(2001, 1, 1));
    const b = (await filesUnder(bDir, "package")).reverse();
    expect((await packTar(b)).equals(await packTar(a))).toBe(true);
    expect((await packArchive(b)).equals(await packArchive(a))).toBe(true);
    expect(gunzipSync(await packArchive(a)).equals(await packTar(a))).toBe(true);
  });

  it("is a tar that tar reads: sorted, epoch, root, 0755 for what executes and 0644 otherwise", async () => {
    const files = await filesUnder(tree(FILES), "package");
    const bytes = await packTar(files);
    const paths = listing(bytes);
    expect(paths).toEqual([
      "package/dist/index.js",
      `package/${LONG}`,
      "package/package.json",
      "package/vendor/x64/bin/tool",
      "package/λ/unicode.txt",
    ]);
    expect(regularHeaders(bytes)).toEqual(
      paths.map((file) => [file.endsWith("/tool") ? 0o755 : 0o644, 0, 0, 0]),
    );
  });

  it("leaves symlinks out", async () => {
    const dir = tree({ "a.js": "a\n" });
    fs.mkdirSync(path.join(dir, ".bin"));
    fs.symlinkSync("../a.js", path.join(dir, ".bin", "a"));
    expect((await filesUnder(dir, "")).map((f) => f.rel)).toEqual(["a.js"]);
  });

  it("refuses a path an unpacker could escape with, and a path twice", async () => {
    const abs = path.join(tree({ "a.js": "a\n" }), "a.js");
    const bad: ArchiveFile[] = [{ rel: "package/../a.js", abs, exec: false }];
    await expect(packTar(bad)).rejects.toThrow("is not a relative posix path");
    const twice: ArchiveFile[] = [
      { rel: "package/a.js", abs, exec: false },
      { rel: "package/a.js", abs, exec: true },
    ];
    await expect(packTar(twice)).rejects.toThrow("appears twice");
  });

  it("pins the format: one known tree has one known integrity", async () => {
    const files = await filesUnder(tree(FILES), "package");
    const { integrity, size } = await archiveIntegrity(files);
    expect(size).toBe((await packTar(files)).byteLength);
    expect(integrity).toBe(GOLDEN);
  });
});

/**
 * The integrity of FILES. Changing it means every entry in every index and store changes
 * its key: a breaking release of this package, never a test to update in passing.
 */
const GOLDEN = "sha256-686e836725496c43a6a419146d198592f2e5bd653a00a68ae51b695b72cd0a2f";
