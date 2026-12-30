import assert from "node:assert/strict";
import test from "node:test";
import { readDshPatch, hasDshInsertion } from "../scripts/dsh-patch.mjs";

const handler = "file:///tmp/thinloop/.dsh-plugin/continuity.mjs";
const mount = `- insert:\n    - id: thinloop-continuity\n      name: ${handler}\n`;
const recognizes = text => hasDshInsertion([readDshPatch(text)], "thinloop-continuity", [handler]);

test("DSH bounded reader handles documented block structure and quoted scalars", () => {
  assert.deepEqual(readDshPatch(`# comment\n---\n${mount}      disabled: false\n      config:\n        note: 'it''s # a value' # comment\n        items:\n          - one\n          - "two"\n        empty: {}\n...\n`), [{ insert: [{
    id: "thinloop-continuity", name: handler, disabled: false,
    config: { note: "it's # a value", items: ["one", "two"], empty: {} },
  }] }]);
  for (const text of ["[]", "---\n[]\n..."]) assert.deepEqual(readDshPatch(text), []);
});

for (const [label, text] of [
  ["empty file", ""],
  ["comment-only file", "# comment\n"],
  ["empty document", "---\n...\n"],
  ["flow-style maps", `- insert: [{ id: thinloop-continuity, name: ${handler} }]`],
  ["block scalar", `${mount}      config: |\n        arbitrary text\n`],
  ["alias", `${mount}      config: *settings\n`],
  ["anchor", `${mount}      config: &settings false\n`],
  ["tag", `${mount}      disabled: !!js false\n`],
  ["broken quote", `${mount}      config: "broken\n`],
  ["duplicate key", `${mount}      name: other\n`],
  ["wrong indentation", `${mount}     disabled: true\n`],
  ["plain scalar trailing colon", `${mount}      config: value:\n`],
  ["non-ASCII indentation", mount.replaceAll("    ", "\u00a0\u00a0\u00a0\u00a0")],
  ["invalid control character", `${mount}      config: \u007f\n`],
  ["invalid Unicode noncharacter", `${mount}      config: bad\ufffevalue\n`],
  ["tabs", mount.replace("    -", "\t-")],
  ["second document", `${mount}---\n[]\n`],
  ["leading empty document", `---\n---\n${mount}`],
  ["content after end", `${mount}...\n[]\n`],
  ["multiple spaces after dash", mount.replace("- insert", "-   insert")],
  ["expression object", `${mount}      config:\n        __jsExpr: does.not.exist()\n`],
  ["prototype key", `${mount}      __proto__:\n        disabled: false\n`],
  ["non-list root", `insert:\n  - id: thinloop-continuity\n    name: ${handler}\n`],
]) {
  test(`DSH bounded reader rejects ${label}`, () => {
    assert.throws(() => readDshPatch(text), /unsupported or malformed patch YAML/);
  });
}

for (const value of ["false", "False", "FALSE", "null", "~", "0"]) {
  test(`DSH disabled ${value} permits a static insertion`, () => {
    assert.equal(recognizes(`${mount}      disabled: ${value}\n`), true);
  });
}
for (const value of ["true", '"false"', "FaLsE", "yes", "1", "false\u00a0"]) {
  test(`DSH disabled ${value} cannot prove a mount`, () => {
    assert.equal(recognizes(`${mount}      disabled: ${value}\n`), false);
  });
}

test("DSH config does not act as a host-level enabled flag", () => {
  assert.equal(recognizes(`${mount}      config: false\n`), true);
  assert.equal(recognizes(`${mount}      config:\n        enabled: false\n`), true);
});

test("DSH unknown entry semantics, nested groups, duplicate ids and overrides fail closed", () => {
  for (const suffix of ["      group: true\n", "      inject: {}\n", "      isolate: {}\n", "      intercept: {}\n", "      unknown: false\n"]) {
    assert.equal(recognizes(mount + suffix), false);
  }
  assert.equal(recognizes(mount + mount), false);
  assert.equal(recognizes(`${mount}- id: thinloop-continuity\n  disabled: true\n`), false);
  assert.equal(recognizes(`- id: group\n  insert:\n    - id: thinloop-continuity\n      name: ${handler}\n`), false);
});
// Diagnostics: a rejected line is reported by 1-based line number and a stable
// syntax category. The message never echoes line content, because patch files
// can hold tokens, API keys or `!!js` expressions naming environment variables.
const TAIL = "; verify with dsh --dump-config";
const HEAD = "unsupported or malformed patch YAML";
const message = text => { try { readDshPatch(text); } catch (error) { return error.message; } };
const rejected = (line, reason) => `${HEAD} at line ${line}: ${reason}${TAIL}`;

test("DSH bounded reader reports the line and syntax category of a rejected line", () => {
  const line4 = reason => rejected(4, reason);
  assert.equal(message(`${mount}      disabled: !!js false\n`), line4("tag expression (`!!`) is not supported"));
  assert.equal(message(`${mount}      config: >-\n        text\n`), line4("folded or block scalar (`>`) is not supported"));
  assert.equal(message(`${mount}      config: |\n        text\n`), line4("folded or block scalar (`|`) is not supported"));
  assert.equal(message("- insert: [{ id: thinloop-continuity }]"), rejected(1, "flow collection (`[`) is not supported"));
  assert.equal(message(`${mount}      config: &settings false\n`), line4("anchor or alias (`&`) is not supported"));
  assert.equal(message(`${mount}      config: *settings\n`), line4("anchor or alias (`*`) is not supported"));
  assert.equal(message(`${mount}      name: other\n`), line4("duplicate key"));
  assert.equal(message(`${mount}      __proto__:\n        disabled: false\n`), line4("reserved key"));
  assert.equal(message(`${mount}      config: "broken\n`), line4("unterminated quote"));
  assert.equal(message(`${mount}...\n[]\n`), rejected(5, "content after document end"));
  assert.equal(message(mount.replace("    -", "\t-")), rejected(2, "tab or control character"));
  assert.equal(message(mount.replace("- insert", "-   insert")), rejected(1, "bare update row"));
  assert.equal(message(`${mount}      config: value:\n`), line4("invalid scalar"));
  // Line numbers count the original file after BOM stripping and CRLF handling.
  const crlf = `\uFEFF# comment\r\n---\r\n${mount.replaceAll("\n", "\r\n")}      config: !!js false\r\n`;
  assert.equal(message(crlf), rejected(6, "tag expression (`!!`) is not supported"));
  // Failures without a line keep the original wording.
  for (const text of ["", "# comment\n", "---\n...\n"]) assert.equal(message(text), `${HEAD}${TAIL}`);
});

test("DSH bounded reader never echoes rejected line content", () => {
  const secret = "sk-abcdef123456";
  for (const text of [
    `${mount}      config:\n        X-API-Key: !!js process.env.MEM0_KEY ?? '${secret}'\n`,
    `${mount}      token: "${secret}\n`,
    `${mount}      config: !!js ${secret}\n`,
  ]) {
    const msg = message(text);
    assert.match(msg, /^unsupported or malformed patch YAML at line \d+: (?:[a-z]+ )*[a-z]+(?: \(`[!|>&*\[\]{}]+`\))?(?: is not supported)?; verify with dsh --dump-config$/);
    for (let i = 0; i + 4 <= secret.length; i++) {
      assert.equal(msg.includes(secret.slice(i, i + 4)), false, `leaks ${secret.slice(i, i + 4)}`);
    }
    assert.equal(/MEM0|process|env\./.test(msg), false);
  }
});

// Inputs shared by the verdict comparison below; labels match the recorded baseline.
const samples = [
  ["ok-doc", "# comment\n---\n" + mount + "      disabled: false\n      config:\n        note: 'it''s # a value' # comment\n        items:\n          - one\n          - \"two\"\n        empty: {}\n...\n"],
  ["ok-empty-1", "[]"], ["ok-empty-2", "---\n[]\n..."],
  ["ok-disabled-0", mount + "      disabled: 0\n"],
  ["empty", ""], ["comment-only", "# comment\n"], ["empty-doc", "---\n...\n"],
  ["flow", "- insert: [{ id: thinloop-continuity, name: " + handler + " }]"],
  ["block-scalar", mount + "      config: |\n        arbitrary text\n"],
  ["folded", mount + "      config: >-\n        arbitrary text\n"],
  ["alias", mount + "      config: *settings\n"], ["anchor", mount + "      config: &settings false\n"],
  ["tag", mount + "      disabled: !!js false\n"],
  ["tag-js-real", "- insert:\n    - id: mem0\n      name: x\n      config:\n        X-API-Key: !!js process.env.MEM0_KEY ?? ''\n"],
  ["secret", mount + "      config: sk-abcdef123456\n"],
  ["broken-quote", mount + "      config: \"broken\n"],
  ["dup-key", mount + "      name: other\n"],
  ["bad-indent", mount + "     disabled: true\n"],
  ["trailing-colon", mount + "      config: value:\n"],
  ["nbsp-indent", mount.replaceAll("    ", "\u00a0\u00a0\u00a0\u00a0")],
  ["ctrl", mount + "      config: \u007f\n"], ["nonchar", mount + "      config: bad\ufffevalue\n"],
  ["tabs", mount.replace("    -", "\t-")],
  ["second-doc", mount + "---\n[]\n"], ["lead-empty-doc", "---\n---\n" + mount],
  ["after-end", mount + "...\n[]\n"], ["multi-space-dash", mount.replace("- insert", "-   insert")],
  ["js-expr", mount + "      config:\n        __jsExpr: does.not.exist()\n"],
  ["proto", mount + "      __proto__:\n        disabled: false\n"],
  ["non-list-root", "insert:\n  - id: thinloop-continuity\n    name: " + handler + "\n"],
  ["crlf", "# c\r\n---\r\n" + mount.replaceAll("\n","\r\n") + "      disabled: false\r\n"],
  ["bom", "\uFEFF" + mount],
];

// Success/failure per sample recorded from main@01414c6 before the diagnostics
// change. Only booleans are compared: the wording may change, the verdict may not.
const BASELINE = {"ok-doc":true,"ok-empty-1":true,"ok-empty-2":true,"ok-disabled-0":true,"empty":false,"comment-only":false,"empty-doc":false,"flow":false,"block-scalar":false,"folded":false,"alias":false,"anchor":false,"tag":false,"tag-js-real":false,"secret":true,"broken-quote":false,"dup-key":false,"bad-indent":false,"trailing-colon":false,"nbsp-indent":false,"ctrl":false,"nonchar":false,"tabs":false,"second-doc":false,"lead-empty-doc":false,"after-end":false,"multi-space-dash":false,"js-expr":false,"proto":false,"non-list-root":false,"crlf":true,"bom":true};

test("DSH bounded reader keeps the pre-diagnostics success and failure verdicts", () => {
  const actual = {};
  for (const [label, text] of samples) {
    let ok = false;
    try { readDshPatch(text); ok = true; } catch { /* verdict only */ }
    actual[label] = ok;
  }
  assert.deepEqual(actual, BASELINE);
});
