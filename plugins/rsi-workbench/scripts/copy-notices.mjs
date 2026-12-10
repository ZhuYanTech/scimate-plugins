import { copyFile, cp, readFile, writeFile } from "node:fs/promises";

const output = new URL("../workbenches/benchmark/ui/licenses/", import.meta.url);
const ui = import.meta.resolve("@prismshadow/penguin-ui");
const listFile = new URL("dependencies.json", output);
const dependencies = JSON.parse(await readFile(listFile, "utf8"));
// Both registry tarballs omit the monorepo's root license. Their gitHead commits contain
// the same license blob, ea3803784aa58da6fa7cd6e196948608def87bf9.
const mathPackages = new Set(["remark-math@6.0.0", "rehype-katex@7.0.1"]);
for (const dep of dependencies) {
  if (!dep.text && mathPackages.has(`${dep.name}@${dep.version}`)) {
    dep.text = (await readFile(new URL("remark-math-LICENSE.txt", import.meta.url), "utf8")).trim();
  }
  if (!dep.text?.trim()) throw new Error(`Missing bundled license for ${dep.name}@${dep.version}`);
}
await Promise.all([
  writeFile(listFile, JSON.stringify(dependencies, null, 2) + "\n"),
  copyFile(new URL("../LICENSE", ui), new URL("penguin-ui.txt", output)),
  copyFile(new URL("katex-fonts-OFL.txt", import.meta.url), new URL("katex-fonts-OFL.txt", output)),
  copyFile(new URL("LICENSE", import.meta.resolve("tailwindcss/package.json")), new URL("tailwindcss.txt", output)),
  cp(new URL("./assets/LICENSES/", ui), output, { recursive: true }),
]);
