import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Every flag the client reads has to be able to reach a build.
 *
 * `envValidation.js` already tests the opposite direction: it warns about a
 * variable that is declared and nothing reads. Nothing asserted the direction
 * that actually costs something — a variable the client *does* read and the
 * release does not pass, which is empty in every build no matter what anyone
 * sets in the environment, and fails silently because an absent flag is just
 * an off flag.
 *
 * It has happened twice. The platform console shipped without its flag being
 * wired into `release.yml` (2026-11-17), and the staff assistant was built
 * across six pull requests with the same gap, found on 2026-11-26 and still
 * open on 2026-12-01. Both were caught by a person reading a workflow file.
 *
 * The one legitimate exception is a flag that is inert in a build by
 * construction: `import.meta.env.DEV === true && …` is false in anything Vite
 * builds, so such a flag cannot change a release and does not need to be in
 * one. Those are listed as dev-only here, and the test checks that each one
 * really is guarded rather than taking the list's word for it.
 */

const CONFIG = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(CONFIG, "..");
const REPO = path.resolve(SRC, "..");
const RELEASE = path.join(REPO, ".github", "workflows", "release.yml");

const FLAG = /VITE_APP_[A-Z0-9_]+/g;

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "docs" ? [] : walk(full);
    return /\.(js|jsx)$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name) ? [full] : [];
  });

describe("every flag the client reads can reach a build", () => {
  let read = new Set();
  let released = new Set();
  let featureFlagsSource = "";

  beforeAll(() => {
    for (const file of walk(SRC)) {
      const source = fs.readFileSync(file, "utf8");
      for (const name of source.match(FLAG) ?? []) read.add(name);
    }
    featureFlagsSource = fs.readFileSync(path.join(CONFIG, "featureFlags.js"), "utf8");
    for (const name of fs.readFileSync(RELEASE, "utf8").match(FLAG) ?? []) released.add(name);
  });

  /** A flag Vite compiles out: `import.meta.env.DEV` is false in every build. */
  const isDevOnly = (name) =>
    new RegExp(
      `import\\.meta\\.env\\.DEV === true &&[\\s\\S]{0,120}?${name}\\b`
    ).test(featureFlagsSource);

  it("passes every flag that can change a build", () => {
    const missing = [...read].filter((name) => !released.has(name) && !isDevOnly(name));

    expect(
      missing,
      `read by src/ and never passed by release.yml: ${missing.join(", ")}. ` +
        "Add it to .github/workflows/release.yml, or make it dev-only with an " +
        "import.meta.env.DEV guard in featureFlags.js."
    ).toEqual([]);
  });

  it("only excuses a flag that is genuinely inert in a build", () => {
    // The excuse has to be earned: a name on nobody's list is not dev-only
    // just because it is absent from the release.
    const excused = [...read].filter((name) => !released.has(name));
    for (const name of excused) {
      expect(isDevOnly(name), `${name} is in neither release.yml nor a DEV guard`).toBe(true);
    }
  });

  it("does not pass a flag nothing reads", () => {
    // The other direction, kept here so both live in one place. A flag the
    // release passes and nothing reads is dead configuration, and the next
    // person has to work out which it is.
    const unread = [...released].filter((name) => !read.has(name));
    expect(unread, `passed by release.yml and read by nothing: ${unread.join(", ")}`).toEqual([]);
  });
});
