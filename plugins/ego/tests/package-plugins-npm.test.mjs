import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { resolveNpmCommand } from "../../scripts/package-plugins.mjs";

test("resolveNpmCommand uses bare npm on non-Windows platforms", () => {
  const args = ["pack", "--json", "--ignore-scripts"];
  assert.deepEqual(
    resolveNpmCommand(args, {
      platform: "linux",
      env: { npm_execpath: "/usr/lib/node_modules/npm/bin/npm-cli.js" },
      execPath: "/usr/bin/node",
      pathExists: () => true,
    }),
    { command: "npm", args },
  );
  assert.deepEqual(
    resolveNpmCommand(args, {
      platform: "darwin",
      env: {},
      execPath: "/usr/local/bin/node",
      pathExists: () => false,
    }),
    { command: "npm", args },
  );
});

test("resolveNpmCommand uses process.execPath with npm_execpath on Windows", () => {
  const args = ["pack", "--json", "--ignore-scripts"];
  const npmCli =
    "C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js";
  assert.deepEqual(
    resolveNpmCommand(args, {
      platform: "win32",
      env: { npm_execpath: npmCli },
      execPath: "C:\\Program Files\\nodejs\\node.exe",
      pathExists: () => false,
    }),
    {
      command: "C:\\Program Files\\nodejs\\node.exe",
      args: [npmCli, ...args],
    },
  );
});

test("resolveNpmCommand falls back to bundled npm-cli.js on Windows when npm_execpath is unset or non-npm", () => {
  const args = ["pack", "--json"];
  const execPath = "C:\\Program Files\\nodejs\\node.exe";
  const bundled =
    "C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js";

  assert.deepEqual(
    resolveNpmCommand(args, {
      platform: "win32",
      env: {},
      execPath,
      pathExists: (candidate) => candidate === bundled,
    }),
    {
      command: execPath,
      args: [bundled, ...args],
    },
  );

  assert.deepEqual(
    resolveNpmCommand(args, {
      platform: "win32",
      env: {
        npm_execpath: "C:\\Users\\dev\\AppData\\Local\\pnpm\\pnpm.cjs",
      },
      execPath,
      pathExists: (candidate) => candidate === bundled,
    }),
    {
      command: execPath,
      args: [bundled, ...args],
    },
  );
});

test("resolveNpmCommand falls back to npm.cmd with shell on Windows when no npm-cli.js is found", () => {
  const args = ["pack", "--json"];
  assert.deepEqual(
    resolveNpmCommand(args, {
      platform: "win32",
      env: {},
      execPath: "C:\\custom\\node.exe",
      pathExists: () => false,
    }),
    {
      command: "npm.cmd",
      args,
      options: { shell: true },
    },
  );
});

test("resolveNpmCommand runs npm pack end-to-end on the current platform", () => {
  const workDir = mkdtempSync(join(tmpdir(), "ego-npm-pack-"));
  try {
    writeFileSync(
      join(workDir, "package.json"),
      `${JSON.stringify({ name: "@example/win-pack-check", version: "1.0.0" }, null, 2)}\n`,
    );
    const npm = resolveNpmCommand([
      "pack",
      "--json",
      "--ignore-scripts",
      "--pack-destination",
      workDir,
    ]);
    const result = spawnSync(npm.command, npm.args, {
      cwd: workDir,
      encoding: "utf8",
      ...npm.options,
    });
    assert.equal(
      result.error,
      undefined,
      `npm pack could not be started: ${result.error?.message}`,
    );
    assert.equal(
      result.status,
      0,
      `npm pack failed\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
    const [packed] = JSON.parse(result.stdout);
    assert.equal(packed.name, "@example/win-pack-check");
    assert.equal(existsSync(join(workDir, packed.filename)), true);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});
