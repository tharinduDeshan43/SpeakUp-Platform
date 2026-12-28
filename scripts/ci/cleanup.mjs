// One-time retirement of the manual upload builds. Keep source and private state.
// A replacement file with the same name is never a match.
import { createHash } from "node:crypto";
import {
  lstatSync,
  realpathSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";

const packages = [
  [
    "SpeakUp-Preview-v1.zip",
    238594,
    "70aa2509395f4637b3f67eee730139329fb66ab757467c01dd17853f3219f361",
  ],
  [
    "SpeakUp-Preview-v2.zip",
    116286,
    "e86a2924f858f6cec9cc0b83378ae4e68528c57d8c36d3a2d54604bccbe04b70",
  ],
  [
    "SpeakUp-Virtualmin-test.zip",
    194800,
    "aba85a8e0c0f6ca352a05eca727cb2ada156be85253c12719ec550cec1a1b3e3",
  ],
  [
    "SpeakUp-Send-Test.cmd",
    410,
    "21e89eab414dacf6521da8aee32e1db6fb07430e13f5db2a112e741ccd433fd7",
  ],
  [
    "SpeakUp-Resend-Test.sh",
    279390,
    "1398e27dd839aabb34529bce85ff11dcfb4016f6fa78aa8fe1082d62daae1fe3",
  ],
  [
    "SpeakUp-Mail.sh",
    3550,
    "f667ac9e9d95bf28293d77154834e59d16f3597988eff4b07f628e1ea8f411b1",
  ],
  [
    "SpeakUp-Email-Login.sh",
    279484,
    "fba586b4a57f3ba7be98335b14c9a18e99f904328c1aabe493fa056d76f14750",
  ],
  [
    "SpeakUp-Forms.sh",
    279804,
    "611604498e50c641ec6f9f9725ecfa0c171b2d2c0d126039cbaba1d8d38a38db",
  ],
  [
    "SpeakUp-OTP.sh",
    280799,
    "83174928842f088e09263ef9869403d6bddf6203d89d00236a9d977017832ec4",
  ],
  [
    "SpeakUp-Gmail.sh",
    280763,
    "8e7a04b6b8c5888b10e7706b8848f7fd341ef43d8b21f06882b031b358d4198a",
  ],
  [
    "SpeakUp-Gmail-Key.sh",
    1212,
    "238242464a2ee1f325ab199d43992704e9fd1b53ea102bb832925220da946b2a",
  ],
];

const stat = (path) => lstatSync(path, { throwIfNoEntry: false });
const owned = (s) => s && s.uid === process.getuid();
function directory(path) {
  const s = stat(path);
  return owned(s) && s.isDirectory() && realpathSync(path) === path;
}
function regular(path) {
  const s = stat(path);
  return owned(s) && s.isFile() && s.nlink === 1;
}
function knownPackage(path, size, sum) {
  return (
    regular(path) &&
    stat(path).size === size &&
    createHash("sha256").update(readFileSync(path)).digest("hex") === sum
  );
}
function revision(dir) {
  const file = join(dir, ".revision");
  return regular(file) ? readFileSync(file, "utf8").trim() : "";
}
export function retire(root, active, previous, sha) {
  const releases = join(root, "releases");
  const shared = join(root, ".local");
  const current = join(root, "current");
  if (
    ![root, releases, shared, active, previous].every(directory) ||
    dirname(active) !== releases ||
    dirname(previous) !== releases ||
    active === previous ||
    !stat(current)?.isSymbolicLink() ||
    realpathSync(current) !== active ||
    !/^[0-9a-f]{40}$/.test(sha) ||
    revision(active) !== sha ||
    !/^[0-9a-f]{40}$/.test(revision(previous)) ||
    ![active, previous].every((p) => regular(join(p, ".next", "BUILD_ID")))
  )
    throw new Error("Unexpected test release layout");

  const boundary = stat(join(previous, ".revision")).mtimeMs;
  let builds = 0,
    uploads = 0;
  for (const entry of readdirSync(releases)) {
    if (!/^resend-[A-Za-z0-9]{8}$/.test(entry)) continue;
    const old = join(releases, entry);
    if (old === active || old === previous || !directory(old)) continue;
    const marker = join(old, ".mail-release-ready");
    const state = join(old, ".local");
    if (
      !regular(marker) ||
      stat(marker).mtimeMs >= boundary ||
      !regular(join(old, "code.tar.gz")) ||
      !regular(join(old, "package-lock.json")) ||
      !stat(state)?.isSymbolicLink() ||
      realpathSync(state) !== shared
    )
      continue;
    const targets = [".next", "node_modules"].map((name) => join(old, name));
    if (
      !targets.every((p) => directory(p) && stat(p).dev === stat(old).dev) ||
      !regular(join(targets[0], "BUILD_ID")) ||
      !regular(join(targets[1], ".package-lock.json"))
    )
      continue;
    // Never recurse through the release directory. Its .local link points to live data.
    for (const path of targets) rmSync(path, { recursive: true });
    builds++;
  }
  for (const [name, size, sum] of packages) {
    const path = join(root, name);
    if (!knownPackage(path, size, sum) || stat(path).mtimeMs >= boundary)
      continue;
    unlinkSync(path);
    uploads++;
  }
  return { builds, uploads };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (
    process.platform !== "linux" ||
    process.getuid() === 0 ||
    !process.env.CI_RELEASE_SHA
  )
    throw new Error("Test release only");
  const root = join(homedir(), "speakup-test");
  const result = retire(
    root,
    process.cwd(),
    process.argv[2],
    process.env.CI_RELEASE_SHA,
  );
  console.log("Legacy build cleanup", result);
}
