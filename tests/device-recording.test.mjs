import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);

// 载入设备录像 API 封装，替换 HTTP 边界以观测 url/body/signal/timeout。
function load(calls) {
  const exports = {};
  const source = readFileSync(
    new URL(
      "../app/service/api/device-recording/device-recording.ts",
      import.meta.url,
    ),
    "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const http = {
    async POST(url, body, signal, timeout) {
      calls.push(["POST", url, body, signal, timeout]);
      return { data: {} };
    },
    async GET(url, params, signal, timeout) {
      calls.push(["GET", url, params, signal, timeout]);
      return { data: {} };
    },
  };
  vm.runInNewContext(code, {
    exports,
    require: (id) => (id === "~/service/config/http" ? http : require(id)),
  });
  return exports;
}

// 后端整个检索请求（含设备排队、SIP 发送、逐片等待与全部分片）共用 45s 总预算，
// 前端 POST 超时必须大于它并留出传输/调度余量，否则接近预算的 partial 结果会先被前端超时丢弃。
test("QueryDeviceRecords 提交 query_id、透传取消 signal，超时大于后端总预算", async () => {
  const calls = [];
  const api = load(calls);
  const controller = new AbortController();
  await api.QueryDeviceRecords(
    "ch1",
    { start_at: 100, end_at: 200, type: "alarm", query_id: "q-1" },
    controller.signal,
  );
  assert.equal(calls.length, 1);
  const [method, url, body, signal, timeout] = calls[0];
  assert.equal(method, "POST");
  assert.equal(url, "/channels/ch1/records");
  // 跨 vm 上下文的对象原型不同，逐字段断言
  assert.equal(body.start_at, 100);
  assert.equal(body.end_at, 200);
  assert.equal(body.type, "alarm");
  assert.equal(body.query_id, "q-1");
  assert.equal(signal, controller.signal, "取消 signal 必须透传给底层请求");
  assert.equal(timeout, 55000);
  assert.ok(
    timeout >= 45000 + 5000,
    `前端超时 ${timeout}ms 应大于后端 45s 总预算并留余量`,
  );
});

test("GetDeviceRecordsProgress 用 query_id 轮询并透传 signal", async () => {
  const calls = [];
  const api = load(calls);
  const controller = new AbortController();
  await api.GetDeviceRecordsProgress("ch1", "q-1", controller.signal);
  const [method, url, , signal] = calls[0];
  assert.equal(method, "GET");
  assert.equal(url, "/channels/ch1/records/progress?query_id=q-1");
  assert.equal(signal, controller.signal, "进度轮询的取消 signal 必须透传");
});

test("录像请求仅允许连续三个自然日，历史不限且截止排他", async () => {
  const calls=[]; const api=load(calls);
  const start=new Date(2024,2,3,0,0,0);
  const next=new Date(2024,2,6,0,0,0);
  const params={start_at:start.getTime()/1000,end_at:next.getTime()/1000};
  await api.QueryDeviceRecords("ch1",params);
  assert.equal(calls.length,1);
  await assert.rejects(api.QueryDeviceRecords("ch1",{...params,end_at:params.end_at+1}),/3 个自然日/);
  assert.equal(calls.length,1);
  await assert.rejects(api.QueryDeviceRecords("ch1",{...params,start_at: new Date(2024,2,3,23).getTime()/1000,end_at:new Date(2024,2,6,1).getTime()/1000}),/3 个自然日/);
  assert.equal(calls.length,1);
});
