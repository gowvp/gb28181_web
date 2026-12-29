import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { QueryClient, QueryObserver, queryOptions } from "@tanstack/react-query";

const require = createRequire(import.meta.url);
function load(getMediaInfo) {
  const exports = {};
  const source = readFileSync(new URL("../app/pages/channels/media-info-query.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (id) => id === "~/service/api/channel/channel"
      ? { GetMediaInfo: getMediaInfo, getMediaInfoKey: "getMediaInfo" }
      : id === "@tanstack/react-query" ? { queryOptions } : require(id),
  });
  return exports.mediaInfoQuery;
}
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const notReady = () => Object.assign(new Error("流不在线或不存在"), { response: { status: 400 } });
async function waitUntil(predicate, timeout = 2000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start >= timeout) throw new Error("timed out");
    await sleep(10);
  }
}

test("Play前不查询；新会话即使同一通道也重新读取，暂时未就绪自动重试", async () => {
  const calls = [];
  const query = load(async (id, signal) => {
    calls.push({ id, signal });
    if (calls.length === 1) throw notReady();
    return { data: { tracks: [{ width: 1920, height: 1080 }], totalReaderCount: 2 } };
  });
  const client = new QueryClient();
  const observer = new QueryObserver(client, query("ch1", null));
  const unsubscribe = observer.subscribe(() => {});
  try {
    await sleep(50);
    assert.equal(calls.length, 0);
    observer.setOptions(query("ch1", 1));
    await waitUntil(() => observer.getCurrentResult().isSuccess);
    assert.equal(calls.length, 2);
    assert.equal(observer.getCurrentResult().data.data.tracks[0].width, 1920);
    assert.ok(calls.every(x => x.signal instanceof AbortSignal));
    observer.setOptions(query("ch1", 2));
    await waitUntil(() => calls.length === 3 && observer.getCurrentResult().isSuccess);
    assert.equal(calls.length, 3);
  } finally { unsubscribe(); client.clear(); }
});

test("重试有界、鉴权失败不重试、关闭中止请求", async () => {
  let observedSignal;
  const query = load(async (_, signal) => {
    observedSignal = signal;
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  });
  const opts = query("ch1", 1);
  assert.equal(opts.retry(0, notReady()), true);
  assert.equal(opts.retry(3, notReady()), true);
  assert.equal(opts.retry(4, notReady()), false);
  assert.equal(opts.retry(0, { response: { status: 401 } }), false);
  assert.equal(opts.retry(0, { response: { status: 403 } }), false);
  assert.equal(opts.retryDelay(9), 2000);
  const client = new QueryClient();
  const observer = new QueryObserver(client, opts);
  const unsubscribe = observer.subscribe(() => {});
  try {
    await waitUntil(() => observedSignal);
    observer.setOptions(query("ch1", null));
    await waitUntil(() => observedSignal.aborted);
    assert.ok(observedSignal.aborted);
  } finally { unsubscribe(); client.clear(); }
});
