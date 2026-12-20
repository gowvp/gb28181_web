import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import {
  MutationObserver,
  QueryClient,
  QueryObserver,
} from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const status = {
  active: "remote-zlm",
  preferred: "auto",
  online: false,
  available: {
    "remote-zlm": true,
    "go-zlm": true,
    "native-zlm": false,
    lal: true,
  },
};

// 用仓库已有的转译方式载入组件，替换浏览器和网络边界。
function load(path, mocks, window = {}) {
  const exports = {};
  const source = readFileSync(
    new URL(`../app/${path}`, import.meta.url),
    "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    window,
    // 只替换指定模块，其余使用真实依赖。
    require: (id) => mocks[id] ?? require(id),
  });
  return exports;
}

// 用真实查询缓存和观察器执行请求，确保失败回读不会重发 PUT。
async function panel(failure, busy = false) {
  const requests = [];
  const api = load("service/api/media/media.ts", {
    "~/service/config/http": {
      // 回读模拟原引擎仍在工作。
      async GET(path) {
        requests.push(["GET", path]);
        return { data: status };
      },
      // 记录完整参数，验证配置草稿不会混入切换。
      async PUT(path, body) {
        requests.push(["PUT", path, { ...body }]);
        if (failure) throw failure;
        return {
          data: {
            ...status,
            active: body.mode,
            preferred: body.mode,
            online: true,
          },
        };
      },
    },
  });
  const client = new QueryClient();
  const query = new QueryObserver(client, {
    queryKey: api.mediaEngineKey,
    queryFn: api.getMediaEngine,
    refetchOnMount: false,
  });
  await query.refetch();
  // 保持查询处于活动状态，使失效行为和挂载时一致。
  query.subscribe(() => {});
  let target = "",
    mutation,
    pending;
  const prompts = [];
  const window = {
    approved: false,
    // 分开模拟取消和确认。
    confirm(message) {
      prompts.push(message);
      return window.approved;
    },
  };
  const { MediaEnginePanel } = load(
    "components/settings/media_engine_panel.tsx",
    {
      "~/service/api/media/media": api,
      "./general_settings": { isDemoMode: () => false },
      // 只保存目标选择，允许测试逐步重绘组件。
      react: {
        useState: () => [
          target,
          (value) => {
            target = value;
          },
        ],
      },
      "@tanstack/react-query": {
        useQueryClient: () => client,
        useQuery: () => query.getCurrentResult(),
        useIsMutating: () => Number(busy),
        // 模拟 useMutation 的触发入口，保留实际异步生命周期。
        useMutation(options) {
          mutation ??= new MutationObserver(client, options);
          return {
            ...mutation.getCurrentResult(),
            mutate(mode) {
              pending = mutation.mutate(mode);
            },
          };
        },
      },
    },
    window,
  );
  // 读取实际渲染的选择器和按钮，验证它们与请求的关联。
  function render() {
    const tree = MediaEnginePanel({ saving: false });
    const [select, button] = tree.props.children[2].props.children;
    return {
      select: select.props,
      button: button.props,
      html: renderToStaticMarkup(tree),
    };
  }
  // 通过组件事件选择引擎，选择本身不应发请求。
  function choose(value) {
    render().select.onChange({ currentTarget: { value } });
    return render().button;
  }
  return {
    api,
    requests,
    prompts,
    window,
    choose,
    render,
    // 模拟轮询更新，保留用户已选的草稿。
    refresh(available) {
      client.setQueryData(api.mediaEngineKey, { ...status, available });
    },
    result: () => pending,
  };
}

// 测试非法和不可用目标，以及离线与不可用的区别。
test("offline remote remains selectable, invalid and unavailable targets cannot switch", async () => {
  const ui = await panel();
  assert.match(ui.render().html, /远程 ZLM.*离线，正在重连/);
  assert.doesNotMatch(ui.render().html, /native-zlm|本机 MediaServer/);
  assert.equal(ui.choose("remote-zlm").disabled, false);
  for (const mode of ["native-zlm", "unknown", ""]) {
    const button = ui.choose(mode);
    assert.equal(button.disabled, true);
    button.onClick();
  }
  assert.equal(ui.prompts.length, 0);
  assert.deepEqual(ui.requests, [["GET", "/media_engine"]]);
});

// 原生引擎消失时清空草稿，恢复可用也要重新选择。
test("native requires explicit availability and never restores a stale selection", async () => {
  const ui = await panel();
  const available = { ...status.available, "native-zlm": true, lal: false };
  for (const native of [false, undefined]) {
    ui.refresh(available);
    assert.equal(ui.render().select.value, "");
    assert.match(ui.render().html, /本机 MediaServer/);
    assert.match(ui.render().html, /Lalmax Pro（不可用）/);
    assert.equal(ui.choose("lal").disabled, true);
    assert.equal(ui.choose("native-zlm").disabled, false);
    ui.refresh({ ...available, "native-zlm": native });
    const view = ui.render();
    assert.doesNotMatch(view.html, /native-zlm|本机 MediaServer/);
    assert.equal(view.select.value, "");
    assert.equal(view.button.disabled, true);
    view.button.onClick();
  }
  assert.equal(ui.prompts.length, 0);
  assert.deepEqual(ui.requests, [["GET", "/media_engine"]]);
});

// 确认时才发送独立切换，成功后读取新缓存。
test("cancel, then explicitly confirm a switch", async () => {
  const ui = await panel();
  const button = ui.choose("go-zlm");
  assert.equal(button.type, "button");
  button.onClick();
  assert.match(ui.prompts[0], /Go-ZLM.*短暂中断/);
  assert.equal(ui.requests.length, 1);
  ui.window.approved = true;
  button.onClick();
  await ui.result();
  assert.deepEqual(ui.requests.slice(1), [
    ["PUT", "/media_engine", { mode: "go-zlm", confirm: true }],
  ]);
  assert.match(ui.render().html, /当前生效：内置 Go-ZLM/);
  assert.equal(ui.render().button.disabled, true);
});

// 失败与超时分别展示服务端回滚结果或不确定状态。
for (const failure of [
  { isAxiosError: true, response: { status: 500, data: { msg: "已回滚" } } },
  new Error("timeout"),
]) {
  test(`refresh after ${failure.message ?? "rollback"}`, async () => {
    const ui = await panel(failure);
    ui.window.approved = true;
    ui.choose("lal").onClick();
    await assert.rejects(ui.result());
    assert.deepEqual(
      ui.requests.map(([method]) => method),
      ["GET", "PUT", "GET"],
    );
    assert.match(
      ui.render().html,
      failure.response ? /已回滚/ : /切换结果未知/,
    );
    assert.match(ui.render().html, /当前生效：远程 ZLM/);
  });
}

// 切换中禁止重复提交，普通配置和默认项仅使用原接口。
test("pending switch is locked and settings writes stay separate", async () => {
  const ui = await panel(null, true);
  assert.equal(ui.choose("lal").disabled, true);
  await ui.api.EditMediaServer("local", { sdp_ip: "192.0.2.1" });
  await ui.api.EditMediaServer("local", { default: true });
  assert.deepEqual(ui.requests.slice(1), [
    ["PUT", "/media_servers/local", { sdp_ip: "192.0.2.1" }],
    ["PUT", "/media_servers/local", { default: true }],
  ]);
});
