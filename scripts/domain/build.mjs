import { build } from "esbuild";
import {
  mkdir,
  readdir,
  readFile,
  writeFile,
  copyFile,
} from "node:fs/promises";
import { resolve } from "node:path";
const out = resolve(".local/domain-package");
await mkdir(out, { recursive: true });
await build({
  entryPoints: ["scripts/domain/client.tsx"],
  bundle: true,
  minify: true,
  platform: "browser",
  target: "es2021",
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __SPEAK_TEST_ROOT__: JSON.stringify("/speakup-test"),
  },
  outfile: out + "/preview.js",
  legalComments: "inline",
});
const cssFiles = (await readdir(".next/static/css")).filter((p) =>
  p.endsWith(".css"),
);
if (!cssFiles.length) throw Error("Run npm run build first.");
let css = (
  await Promise.all(
    cssFiles.map((file) => readFile(".next/static/css/" + file, "utf8")),
  )
).join("\n");
for (const [match, path] of css.matchAll(
  /url\((\/_next\/static\/media\/[\w.-]+|\/valley\.svg)\)/g,
)) {
  const file =
    path === "/valley.svg"
      ? "public" + path
      : path.replace("/_next/", ".next/");
  const type = path.endsWith(".svg")
    ? "image/svg+xml"
    : path.endsWith(".woff2")
      ? "font/woff2"
      : "font/woff";
  css = css.replaceAll(
    match,
    `url(data:${type};base64,${(await readFile(file)).toString("base64")})`,
  );
}
if (css.includes("url(/"))
  throw Error("Check for assets outside the test site");
await writeFile(
  out + "/preview.css",
  css + "\n" + (await readFile("scripts/domain/preview.css", "utf8")),
);
for (const file of ["htaccess.txt", "index.php", "gateway.php", "install.sh"])
  await copyFile("scripts/domain/" + file, out + "/" + file);
console.log(
  "Created the private test bundle without passwords or database files.",
);
