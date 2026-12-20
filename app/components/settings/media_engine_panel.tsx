import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState } from "react";
import {
  getMediaEngine,
  mediaEngineKey,
  switchMediaEngine,
} from "~/service/api/media/media";
import type {
  MediaEngineMode,
  MediaEngineStatus,
} from "~/service/api/media/state.d";
import { isDemoMode } from "./general_settings";

const labels = {
  "remote-zlm": "远程 ZLM",
  "go-zlm": "内置 Go-ZLM",
  "native-zlm": "本机 MediaServer",
  lal: "StreamSvr / Lalmax Pro",
} satisfies Record<MediaEngineMode, string>;
const modes = Object.keys(labels) as MediaEngineMode[];
// 远程重连不会触发表单更新，定期单独刷新运行状态。
const refreshInterval = 10_000;

// 区分请求被拒绝和响应丢失，回滚是否成功由服务端说明。
function failureMessage(error: Error) {
  if (!isAxiosError(error) || !error.response)
    return "切换结果未知，请核对当前引擎和回滚状态。";
  const msg = error.response.data?.msg;
  return `切换失败（${error.response.status}）${typeof msg === "string" && msg ? msg : "请核对当前引擎和回滚状态。"}`;
}

// 将偏好和实际状态分开显示，远程离线时仍保留远程引擎名称。
function EngineStatus({ status }: { status: MediaEngineStatus }) {
  const { active, preferred, online } = status;
  return (
    <div className="mt-1 text-xs text-slate-600">
      当前生效：{active ? labels[active] : "未运行"}
      {active && (
        <span
          className={online ? "ml-2 text-green-700" : "ml-2 text-amber-700"}
        >
          {online
            ? "在线"
            : active === "remote-zlm"
              ? "离线，正在重连"
              : "离线"}
        </span>
      )}
      <div className="mt-1">
        已保存偏好：{preferred === "auto" ? "自动" : labels[preferred]}
      </div>
    </div>
  );
}

// 只更新引擎缓存，避免刷新收流表单覆盖尚未保存的地址和密钥。
function useEngineSwitch() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: mediaEngineKey,
    mutationFn: switchMediaEngine,
    retry: false,
    // 阻止切换前的轮询结果覆盖新状态。
    onMutate: () => client.cancelQueries({ queryKey: mediaEngineKey }),
    // 立即展示服务端确认的状态，避免乐观更新掩盖回滚。
    onSuccess: (status) => client.setQueryData(mediaEngineKey, status),
    // 超时也可能已切换，只回读状态，不重发切换。
    onError: () => client.invalidateQueries({ queryKey: mediaEngineKey }),
  });
}

// 引擎选择只是草稿，只有独立按钮和二次确认才能提交。
export function MediaEnginePanel({ saving }: { saving: boolean }) {
  const busy = useIsMutating({ mutationKey: mediaEngineKey }) > 0;
  const { data, isError, refetch } = useQuery({
    queryKey: mediaEngineKey,
    queryFn: getMediaEngine,
    refetchInterval: busy ? false : refreshInterval,
    retry: false,
  });
  const change = useEngineSwitch();
  // 只在明确可用时展示本机引擎，其余引擎保留不可用提示。
  const visibleModes = modes.filter(
    (mode) => mode !== "native-zlm" || data?.available?.[mode] === true,
  );
  const [draft, setTarget] = useState<MediaEngineMode | "">("");
  // 轮询移除选项时同步清空草稿，避免恢复可用后自动选回。
  const target = draft && visibleModes.includes(draft) ? draft : "";
  if (draft !== target) setTarget(target);
  const disabled =
    saving ||
    busy ||
    isError ||
    isDemoMode() ||
    !target ||
    !data?.available?.[target] ||
    (target === data.active && target === data.preferred);

  // 明确说明切换对象和中断影响，取消时不改配置。
  function confirmSwitch() {
    if (disabled || !target) return;
    if (
      window.confirm(
        `立即切换到${labels[target]}？将使用已保存的配置，媒体服务会短暂中断。`,
      )
    )
      change.mutate(target);
  }

  // 仅接受当前显示的引擎，防止篡改选项提交未知值。
  function selectTarget(event: React.ChangeEvent<HTMLSelectElement>) {
    const value = event.currentTarget.value as MediaEngineMode;
    setTarget(visibleModes.includes(value) ? value : "");
    change.reset();
  }

  return (
    <section className="mb-4 border-b border-slate-100 pb-4 text-xs">
      <h3 className="font-semibold text-slate-800">媒体引擎</h3>
      {isError ? (
        <p role="alert">
          无法获取引擎状态，
          <button
            type="button"
            className="text-blue-600"
            onClick={() => void refetch()}
          >
            重新查询
          </button>
        </p>
      ) : data ? (
        <EngineStatus status={data} />
      ) : (
        "正在查询…"
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <select
          aria-label="目标媒体引擎"
          value={target}
          onChange={selectTarget}
          disabled={busy || !data || isError || isDemoMode()}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-2"
        >
          <option value="">选择目标引擎</option>
          {visibleModes.map((mode) => (
            <option key={mode} value={mode} disabled={!data?.available?.[mode]}>
              {labels[mode]}
              {data && !data.available?.[mode] ? "（不可用）" : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={disabled}
          onClick={confirmSwitch}
          className="apple-btn-capsule bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
        >
          {busy ? "切换中…" : "立即切换"}
        </button>
      </div>
      {change.error && (
        <p role="alert" className="mt-2 text-red-700">
          {failureMessage(change.error)}
        </p>
      )}
      {change.isSuccess && (
        <p role="status" className="mt-2 text-green-700">
          引擎偏好已保存
        </p>
      )}
    </section>
  );
}
