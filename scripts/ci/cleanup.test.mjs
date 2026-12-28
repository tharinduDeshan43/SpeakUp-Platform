import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { retire } from "./cleanup.mjs";

test(
  "only completed manual builds lose their reusable output",
  { skip: process.platform !== "linux" },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), "speakup-cleanup-"));
    t.after(() => rmSync(root, { recursive: true }));
    const shared = join(root, ".local");
    mkdirSync(shared);
    const data = join(shared, "preserve");
    writeFileSync(data, "private");
    const release = (name, rev) => {
      const p = join(root, "releases", name);
      mkdirSync(join(p, ".next"), { recursive: true });
      writeFileSync(join(p, ".next", "BUILD_ID"), "a");
      mkdirSync(join(p, "node_modules"));
      writeFileSync(join(p, "node_modules", ".package-lock.json"), "{}");
      writeFileSync(join(p, "package-lock.json"), "{}");
      symlinkSync(shared, join(p, ".local"));
      if (rev) writeFileSync(join(p, ".revision"), rev);
      else {
        writeFileSync(join(p, "code.tar.gz"), "fixture");
        const marker = join(p, ".mail-release-ready");
        writeFileSync(marker, "");
        utimesSync(marker, 1, 1);
      }
      return p;
    };
    const active = release("active", "b".repeat(40)),
      previous = release("old", "a".repeat(40));
    symlinkSync(active, join(root, "current"));
    const old = release("resend-12345678"),
      other = release("operator"),
      link = release("resend-99999999");
    const unknown = join(root, "SpeakUp-Preview-v1.zip");
    writeFileSync(unknown, Buffer.alloc(238594));
    utimesSync(unknown, 1, 1);
    symlinkSync(shared, join(old, "node_modules", "state"));
    rmSync(join(link, ".next"), { recursive: true });
    symlinkSync(shared, join(link, ".next"));
    symlinkSync(shared, join(root, "releases", "resend-00000000"));
    const sha = "b".repeat(40);
    assert.throws(() => retire(root, previous, active, sha));
    assert.throws(() => retire(root, active, previous, "a".repeat(40)));
    assert.ok(existsSync(join(old, ".next")));
    assert.deepEqual(retire(root, active, previous, sha), {
      builds: 1,
      uploads: 0,
    });
    assert.deepEqual(retire(root, active, previous, sha), {
      builds: 0,
      uploads: 0,
    });
    assert.equal(readFileSync(data, "utf8"), "private");
    for (const p of [active, previous, link, other]) {
      for (const dir of ["node_modules", ".next"])
        assert.ok(existsSync(join(p, dir)));
    }
    assert.ok(existsSync(unknown));
    assert.ok(existsSync(join(old, "code.tar.gz")));
    assert.ok(
      !existsSync(join(old, "node_modules")) && !existsSync(join(old, ".next")),
    );
  },
);
