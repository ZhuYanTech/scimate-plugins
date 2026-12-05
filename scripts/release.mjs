import { execFileSync } from "node:child_process";
import path from "node:path";
import { npmTag, productionRegistry, publicReadback, verifiedPacks } from "./catalog.mjs";

const version = /^plugins-v(\d+\.\d+\.\d+)$/.exec(process.env.GITHUB_REF_NAME ?? "")?.[1];
if (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REF_TYPE !== "tag" ||
    process.env.GITHUB_REF_PROTECTED !== "true" || version === undefined ||
    !process.env.ACTIONS_ID_TOKEN_REQUEST_URL || !process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
  throw new Error("npm publication requires the protected tag workflow and its OIDC identity");
}
const packs = await verifiedPacks(path.resolve(process.argv[2] ?? "packs"));
if (!packs.some((pack) => pack.version === version)) {
  throw new Error("Tag version does not occur in the approved catalogue");
}
// Preflight all existing versions before writing any. Exact matching versions make a retry safe.
const absent = [];
for (const pack of packs) {
  if (await publicReadback(pack) === null) absent.push(pack);
}
if (absent.some((pack) => pack.version !== version)) {
  throw new Error("A package absent from npm has a different version from this tag");
}
for (const pack of absent) {
  execFileSync("npm", [
    "publish", pack.file, "--access", "public", "--tag", npmTag, "--registry", productionRegistry,
  ], { stdio: "inherit" });
}
