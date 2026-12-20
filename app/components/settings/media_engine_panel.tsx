import { Popconfirm } from "antd";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";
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

const modes: readonly MediaEngineMode[] = ["remote-zlm", "go-zlm", "lal"];
const refreshInterval = 10_000;
const copy = {
  zh: {
    labels: {
      "remote-zlm": "远程 ZLM",
      "go-zlm": "内置 Go-ZLM",
      lal: "StreamSvr",
    },
    heading: "媒体引擎",
    active: "当前生效：",
    preferred: "已保存偏好：",
    inactive: "未运行",
    online: "在线",
    offline: "离线",
    retrying: "离线，正在重连",
    auto: "自动",
    fetchError: "无法获取引擎状态，",
    retry: "重新查询",
    loading: "正在查询…",
    target: "目标媒体引擎",
    select: "选择目标引擎",
    unavailable: "（不可用）",
    confirm: (label: string) => `立即切换到${label}？`,
    interruption: "将使用已保存的配置，媒体服务会短暂中断。",
    switch: "切换",
    cancel: "取消",
    switching: "切换中…",
    switchNow: "立即切换",
    saved: "引擎偏好已保存",
    unknown: "切换结果未知，请核对当前引擎和回滚状态。",
    failed: (status: number) => `切换失败（${status}）`,
    check: "请核对当前引擎和回滚状态。",
  },
  en: {
    labels: {
      "remote-zlm": "Remote ZLM",
      "go-zlm": "Built-in Go-ZLM",
      lal: "StreamSvr",
    },
    heading: "Media engine",
    active: "Active: ",
    preferred: "Saved preference: ",
    inactive: "Not running",
    online: "Online",
    offline: "Offline",
    retrying: "Offline, reconnecting",
    auto: "Automatic",
    fetchError: "Could not load the engine status. ",
    retry: "Retry",
    loading: "Loading…",
    target: "Target media engine",
    select: "Select an engine",
    unavailable: " (unavailable)",
    confirm: (label: string) => `Switch to ${label} now?`,
    interruption:
      "Media service will be briefly interrupted. Saved settings will be used.",
    switch: "Switch",
    cancel: "Cancel",
    switching: "Switching…",
    switchNow: "Switch now",
    saved: "Engine preference saved",
    unknown:
      "Switch outcome unknown. Check the active engine and rollback status.",
    failed: (status: number) => `Switch failed (${status}). `,
    check: "Check the active engine and rollback status.",
  },
};
type Copy = (typeof copy)[keyof typeof copy];

function failureMessage(error: Error, strings: Copy) {
  if (!isAxiosError(error) || !error.response) return strings.unknown;
  const msg = error.response.data?.msg;
  const detail =
    strings === copy.zh && typeof msg === "string" && msg ? msg : strings.check;
  return strings.failed(error.response.status) + detail;
}

function EngineStatus({
  status,
  strings,
}: {
  status: MediaEngineStatus;
  strings: Copy;
}) {
  const { active, preferred, online } = status;
  return (
    <div className="mt-1 text-xs text-slate-600">
      {strings.active}
      {active ? (strings.labels[active] ?? active) : strings.inactive}
      {active && (
        <span
          className={online ? "ml-2 text-green-700" : "ml-2 text-amber-700"}
        >
          {online
            ? strings.online
            : active === "remote-zlm"
              ? strings.retrying
              : strings.offline}
        </span>
      )}
      <div className="mt-1">
        {strings.preferred}
        {preferred === "auto"
          ? strings.auto
          : (strings.labels[preferred] ?? preferred)}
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
  const { i18n } = useTranslation();
  const strings = i18n.resolvedLanguage?.startsWith("en") ? copy.en : copy.zh;
  const busy = useIsMutating({ mutationKey: mediaEngineKey }) > 0;
  const { data, isError, refetch } = useQuery({
    queryKey: mediaEngineKey,
    queryFn: getMediaEngine,
    refetchInterval: busy ? false : refreshInterval,
    retry: false,
  });
  const change = useEngineSwitch();
  const [target, setTarget] = useState<MediaEngineMode | "">("");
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
    change.mutate(target);
  }

  // 仅接受当前显示的引擎，防止篡改选项提交未知值。
  function selectTarget(event: React.ChangeEvent<HTMLSelectElement>) {
    const value = event.currentTarget.value as MediaEngineMode;
    setTarget(modes.includes(value) ? value : "");
    change.reset();
  }

  return (
    <section className="mb-4 border-b border-slate-100 pb-4 text-xs">
      <h3 className="font-semibold text-slate-800">{strings.heading}</h3>
      {isError ? (
        <p role="alert">
          {strings.fetchError}
          <button
            type="button"
            className="text-blue-600"
            onClick={() => void refetch()}
          >
            {strings.retry}
          </button>
        </p>
      ) : data ? (
        <EngineStatus status={data} strings={strings} />
      ) : (
        strings.loading
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <select
          aria-label={strings.target}
          value={target}
          onChange={selectTarget}
          disabled={busy || !data || isError || isDemoMode()}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-2"
        >
          <option value="">{strings.select}</option>
          {modes.map((mode) => (
            <option key={mode} value={mode} disabled={!data?.available?.[mode]}>
              {strings.labels[mode]}
              {data && !data.available?.[mode] ? strings.unavailable : ""}
            </option>
          ))}
        </select>
        <Popconfirm
          title={
            target ? strings.confirm(strings.labels[target]) : strings.switchNow
          }
          description={strings.interruption}
          okText={strings.switch}
          cancelText={strings.cancel}
          disabled={disabled}
          onConfirm={confirmSwitch}
        >
          <button
            type="button"
            disabled={disabled}
            className="apple-btn-capsule bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            {busy ? strings.switching : strings.switchNow}
          </button>
        </Popconfirm>
      </div>
      {change.error && (
        <p role="alert" className="mt-2 text-red-700">
          {failureMessage(change.error, strings)}
        </p>
      )}
      {change.isSuccess && (
        <p role="status" className="mt-2 text-green-700">
          {strings.saved}
        </p>
      )}
    </section>
  );
}
