import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);

function load() {
  const exports = {};
  const source = readFileSync(
    new URL("../app/pages/alerts/alarm-notify-policy.ts", import.meta.url),
    "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(code, { exports, require });
  return exports;
}

const mod = load();

test("默认策略：站内与 Webhook 都允许全部级别（含未分级），不自动清理历史", () => {
  const p = mod.parseAlarmNotifyPolicy("");
  assert.equal(p.enabled, true);
  assert.deepEqual([...p.site.priorities], ["1", "2", "3", "4", "unknown"]);
  assert.deepEqual([...p.webhook.priorities], ["1", "2", "3", "4", "unknown"]);
  assert.equal(p.dedupe_seconds, 10);
  assert.equal(mod.parseAlarmNotifyPolicy("{bad json").enabled, true);
});

test("按通道分级解析：站内与 Webhook 各自覆盖，缺失字段沿用默认", () => {
  const p = mod.parseAlarmNotifyPolicy(
    JSON.stringify({
      site: { priorities: ["1", "2"] },
      webhook: { priorities: ["4"] },
    }),
  );
  assert.deepEqual([...p.site.priorities], ["1", "2"]);
  assert.deepEqual([...p.webhook.priorities], ["4"]);
  assert.equal(p.enabled, true);
  assert.equal(p.dedupe_seconds, 10);
});

test("兼容旧版顶层 priorities：按站内级别读取，webhook 保留默认", () => {
  const p = mod.parseAlarmNotifyPolicy(
    JSON.stringify({
      enabled: false,
      priorities: ["1"],
      muted_types: ["5_2"],
      dedupe_seconds: 5,
    }),
  );
  assert.equal(p.enabled, false);
  assert.deepEqual([...p.site.priorities], ["1"]);
  assert.deepEqual([...p.webhook.priorities], ["1", "2", "3", "4", "unknown"]);
  assert.deepEqual([...p.muted_types], ["5_2"]);
  assert.equal(p.dedupe_seconds, 5);
});

test("空级别数组表示该通道不通知任何级别（不被默认值覆盖）", () => {
  const p = mod.parseAlarmNotifyPolicy(
    JSON.stringify({ site: { priorities: [] } }),
  );
  assert.deepEqual([...p.site.priorities], []);
});
