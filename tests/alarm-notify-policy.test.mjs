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

test("历史清理策略：默认关闭，支持按天/指定日期与旧版兼容", () => {
  const p = mod.parseAlarmNotifyPolicy("");
  assert.equal(p.retention_mode, "off");
  assert.equal(p.retention_days, 100);
  assert.equal(p.retention_before, "");

  // 旧配置只有 retain_days、没有启用标记：不得开启清理
  const oldLive = mod.parseAlarmNotifyPolicy(
    JSON.stringify({ enabled: true, priorities: ["1", "2"], retain_days: 30 }),
  );
  assert.equal(oldLive.retention_mode, "off");

  // 超大天数钳制到上限，避免时间计算溢出
  const huge = mod.parseAlarmNotifyPolicy(
    JSON.stringify({ retention_mode: "days", retention_days: 999999999 }),
  );
  assert.equal(huge.retention_days, 3650);

  const byDate = mod.parseAlarmNotifyPolicy(
    JSON.stringify({
      retention_mode: "before",
      retention_before: "2026-12-01",
    }),
  );
  assert.equal(byDate.retention_mode, "before");
  assert.equal(byDate.retention_before, "2026-12-01");

  const custom = mod.parseAlarmNotifyPolicy(
    JSON.stringify({ retention_mode: "days", retention_days: 45 }),
  );
  assert.equal(custom.retention_days, 45);

  const off = mod.parseAlarmNotifyPolicy(
    JSON.stringify({ retention_mode: "off" }),
  );
  assert.equal(off.retention_mode, "off");

  // 旧版 retention_enabled/retain_days 兼容
  const legacyOn = mod.parseAlarmNotifyPolicy(
    JSON.stringify({ retention_enabled: true, retain_days: 30 }),
  );
  assert.equal(legacyOn.retention_mode, "days");
  assert.equal(legacyOn.retention_days, 30);
  const legacyOff = mod.parseAlarmNotifyPolicy(
    JSON.stringify({ retention_enabled: false, retain_days: 30 }),
  );
  assert.equal(legacyOff.retention_mode, "off");

  // 非法模式回落默认（关闭）
  const bad = mod.parseAlarmNotifyPolicy(
    JSON.stringify({ retention_mode: "weird" }),
  );
  assert.equal(bad.retention_mode, "off");
  assert.equal(bad.retention_days, 100);
});
