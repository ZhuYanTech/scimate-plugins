import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { catalog, integrityOf, packedFile } from "./catalog.mjs";

const directory = path.resolve(process.argv[2] ?? "packs");
await mkdir(directory, { recursive: true });
const sourceEpoch = { ...process.env, TZ: "UTC", LC_ALL: "C" };
const manifest = [];
for (const { pkg, dir } of await catalog()) {
  if (pkg.scripts?.build !== undefined) {
    execFileSync("npm", ["run", "build"], { cwd: dir, env: sourceEpoch, stdio: "inherit" });
  }
  const [pack] = JSON.parse(execFileSync("npm", [
    "pack", "--ignore-scripts", "--json", "--pack-destination", directory,
  ], { cwd: dir, env: sourceEpoch }));
  const required = ["ifaces.json", "LICENSE", "NOTICE"];
  if (pkg.name === "@zhuyan-tech/rsi-workbench") {
    const ui = "workbenches/benchmark/ui/";
    required.push(ui + "index.html", ...[
      "dependencies.json", "katex.txt", "katex-fonts-OFL.txt", "lucide.txt", "octicons.txt", "penguin-ui.txt", "tailwindcss.txt",
    ].map((name) => ui + "licenses/" + name));
  }
  for (const file of required) {
    if (!pack.files.some((entry) => entry.path === file)) {
      throw new Error(pkg.name + " is missing " + file + " from its archive");
    }
  }
  const file = path.join(directory, pack.filename);
  const table = JSON.parse(packedFile(file, "ifaces.json"));
  if (!Array.isArray(table.plugin?.modules) || table.plugin.modules.length === 0) {
    throw new Error(pkg.name + " lacks its usable plugin declaration");
  }
  const integrity = integrityOf(await readFile(file));
  if (pack.integrity !== integrity) throw new Error(pkg.name + " npm pack integrity mismatch");
  manifest.push({
    name: pkg.name,
    version: pkg.version,
    integrity,
    filename: pack.filename,
    assets: ["ifaces.json", "icon.svg", "README.md"].filter((file) =>
      pack.files.some((entry) => entry.path === file)),
  });
  console.log(pkg.name + "@" + pkg.version, integrity);
}
await writeFile(path.join(directory, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
