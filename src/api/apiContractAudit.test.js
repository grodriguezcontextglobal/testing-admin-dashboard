import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import contract from "../docs/api-payloads.json";
import { bodyFromAxiosArgs, checkPayload, findEndpoint } from "./apiContract";

/**
 * Every `devitrakApi.*` call in the codebase, checked against the server's
 * payload contract.
 *
 * This is the check the generated docs were missing. `api-payloads.d.ts`
 * declares an interface per endpoint, but the project has no `tsconfig`, so a
 * payload missing a required field was only discovered when the request came
 * back 400 — usually in production, and usually in the middle of a flow that
 * had already written something.
 *
 * The contract is generated from the server's branch, not from what is
 * deployed. As of the 2026-12-01 regeneration that was `release/observabilidad`
 * with two weeks of merged-and-undeployed changes in it, so this test proves a
 * call matches a route that EXISTS, not one that is live: a route that is in
 * git and not on the VM answers 404 just the same. The six entries removed on
 * that date were all deployed before 2026-11-09, which was checked rather than
 * assumed.
 *
 * **Regenerate after a deployment, not before.** The backend's own rule, given
 * on 2026-12-01 with two weeks of merged-and-undeployed changes in the branch
 * the contract was read from. A contract taken ahead of a deploy quietly turns
 * this test from "the route exists" into "the route will exist", and the
 * difference is a 404 in production.
 *
 * It reads the source rather than running it, so it only sees payloads written
 * as object literals. That is most of them; the ones assembled at runtime are
 * covered by the development-only interceptor in devitrakApi.jsx instead.
 *
 * WHEN THIS FAILS, the fix is the call site, not the allowlist. The entries
 * below are the findings that already existed when the check was introduced;
 * each one is a real defect with an owner, not an exemption to copy.
 */

/**
 * Calls to a path the contract does not carry, each with the reason it stays.
 * These are dispositions from the team, not exemptions to copy: a new entry
 * here needs the same answer.
 */
const KNOWN_UNMATCHED = [
  // Answered 2026-12-01 by the backend, searching their own tree: there is no
  // `/api/admin/push/broadcast`, and no route with "broadcast" in it anywhere.
  // Not "pending a backend answer" any more -- the answer is that it was never
  // built, and it is sixteen months since the client started calling it.
  //
  // PushNotificationModal.jsx already says so in its own header and surfaces
  // the failure like any other, so nothing is silently wrong; what is owed is
  // a decision about the button, not a fix. It stays here until that decision
  // is made, and this comment is what stops it waiting for a route to appear.
  "POST /api/admin/push/broadcast",
  // The route exists -- as GET (`searchSubscriptions`) and DELETE
  // (`cancelSubscriptionCompany`), both behind `requireSession` and
  // `ownsParamSubscription`. There is no POST and there never was, so
  // ModalCancelOptions.jsx:52 cannot resolve: "cancel at period end" shows
  // "Something went wrong! Please try later." and nothing is cancelled.
  //
  // NOT swapped to DELETE here, deliberately. That handler ignores the body,
  // so `cancelAtPeriodEnd: true` and the cancellation comment would be
  // dropped and the subscription cancelled immediately -- turning a visible
  // failure into a worse outcome for someone who asked to cancel at the end
  // of their period. It needs a route that expresses the intent, or a product
  // decision, and neither is the client's to guess at.
  "POST /api/stripe/subscriptions/:x",
];

/** Literal payloads that omit a field the handler rejects the request without. */
const KNOWN_MISSING = [
  // Empty on purpose. The only entry was Forming.jsx's item-out-warehouse call,
  // and that file has been deleted — it was unreachable, so the payload it built
  // was never sent. A new entry here means a live call site is short a field.
];

const SUFFIX = {
  devitrakApi: "",
  devitrakApiAdmin: "/admin",
  devitrakApiArticle: "/article",
};

const CALL = /\b(devitrakApi|devitrakApiAdmin|devitrakApiArticle)\.(get|post|put|patch|delete)\s*\(/g;
const KEY = /^(?:"([^"]+)"|'([^']+)'|\[[^\]]+\]|([A-Za-z_$][\w$]*))\s*(:|,|$)/;
const STRING_OPEN = /["'`]/;

/** The raw text between the parentheses of a call whose `(` is at `open`. */
function readArgs(source, open) {
  let depth = 0;
  let quote = null;
  let escaped = false;

  for (let i = open; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (STRING_OPEN.test(char)) quote = char;
    else if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  return null;
}

/** Split an argument list on its top-level commas. */
function splitTop(text) {
  const out = [];
  let depth = 0;
  let current = "";
  let quote = null;
  let escaped = false;

  for (const char of text) {
    if (quote) {
      current += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (STRING_OPEN.test(char)) quote = char;
    else if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) depth -= 1;
    else if (char === "," && depth === 0) {
      out.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) out.push(current);
  return out.map((part) => part.trim());
}

/** The request path, with every `${…}` segment turned into a parameter. */
function literalUrl(argument) {
  const match = /^(["'`])([\s\S]*?)\1/.exec(argument.trim());
  if (!match) return null;
  return match[2]
    .replace(/\$\{[^}]*\}/g, "\u0000")
    .split("/")
    .map((part) => (part.includes("\u0000") ? ":x" : part))
    .join("/")
    .split("?")[0];
}

/**
 * The top-level keys of an object literal, or `null` when the text is not one.
 * A spread makes the key list incomplete, so it is reported as unreadable.
 */
function literalKeys(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;

  const keys = [];
  for (const part of splitTop(trimmed.slice(1, -1))) {
    if (!part) continue;
    if (part.startsWith("...")) return null;
    const match = KEY.exec(part);
    if (!match) return null;
    const name = match[1] ?? match[2] ?? match[3];
    if (!name) return null;
    keys.push(name);
  }
  return keys;
}

/** The value of one key inside an object literal, as raw text. */
function literalProperty(text, wanted) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed.startsWith("{")) return null;
  for (const part of splitTop(trimmed.slice(1, -1))) {
    const match = KEY.exec(part.trim());
    const name = match?.[1] ?? match?.[2] ?? match?.[3];
    if (name === wanted) return part.slice(part.indexOf(":") + 1).trim();
  }
  return null;
}

function* sourceFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "docs") continue;
      yield* sourceFiles(full);
    } else if (/\.jsx?$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name)) {
      yield full;
    }
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const unmatched = new Set();
const missing = [];
let calls = 0;

for (const file of sourceFiles(root)) {
  const source = fs.readFileSync(file, "utf-8");
  const relative = path.relative(path.resolve(root, ".."), file).replace(/\\/g, "/");

  CALL.lastIndex = 0;
  let match;
  while ((match = CALL.exec(source)) !== null) {
    const method = match[2].toUpperCase();
    const raw = readArgs(source, match.index + match[0].length - 1);
    if (raw === null) continue;

    const args = splitTop(raw);
    if (args.length === 0) continue;

    const url = literalUrl(args[0]);
    if (!url || !url.startsWith("/")) continue;

    calls += 1;
    const fullPath = `/api${SUFFIX[match[1]]}${url}`;

    if (!findEndpoint(contract, method, fullPath, { pattern: true })) {
      unmatched.add(`${method} ${fullPath}`);
      continue;
    }

    const payloadText =
      method === "GET" || method === "DELETE"
        ? literalProperty(args[1] ?? "", method === "DELETE" ? "data" : "params")
        : args[1] ?? "{}";

    // Only literal objects can be read; anything computed is the interceptor's
    // job, and a missing config on a GET carries no fields by definition.
    if (payloadText === null && method !== "POST" && method !== "PUT" && method !== "PATCH") {
      continue;
    }
    const keys = literalKeys(payloadText ?? "{}");
    if (keys === null) continue;

    const body = Object.fromEntries(keys.map((key) => [key, true]));
    const problem = checkPayload(contract, {
      method,
      url: fullPath,
      body: bodyFromAxiosArgs(method, method === "GET" ? { params: body } : body),
    });
    if (problem) {
      missing.push(`${problem.endpoint} @ ${relative}`);
    }
  }
}

describe("API payload contract", () => {
  it("reads a meaningful number of calls, so a broken scanner cannot pass silently", () => {
    expect(calls).toBeGreaterThan(500);
  });

  it("only calls endpoints the server actually exposes", () => {
    expect([...unmatched].sort()).toEqual([...KNOWN_UNMATCHED].sort());
  });

  it("sends every field the handler rejects the request without", () => {
    expect([...new Set(missing)].sort()).toEqual([...KNOWN_MISSING].sort());
  });
});
