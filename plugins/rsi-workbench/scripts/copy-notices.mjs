import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const output = new URL("../workbenches/benchmark/ui/licenses/", import.meta.url);
const ui = import.meta.resolve("@prismshadow/penguin-ui");
const katex = createRequire(ui).resolve("katex/package.json");
await mkdir(output, { recursive: true });
await Promise.all([
  copyFile(new URL("../LICENSE", ui), new URL("penguin-ui.txt", output)),
  copyFile(new URL("LICENSE", pathToFileURL(katex)), new URL("katex.txt", output)),
]);
