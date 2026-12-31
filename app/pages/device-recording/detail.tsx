import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import {
  AlertCircle,
  ArrowLeft,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  Play,
  Pause,
  Square,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, DatePicker, Select, Slider, Tag, message } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { GlassButton } from "~/components/ui/glass-button";
import Player, { type PlayerRef } from "~/components/player/player";
import { devicePlaybackLink } from "./playback-link";
import { cn } from "~/lib/utils";
import {
  FindDevicesChannels,
  findDevicesChannelsKey,
} from "~/service/api/device/device";
import { GetToken } from "~/service/config/http";
import {
  BuildDownloadFileUrl,
  ControlDevicePlayback,
  GetDeviceDownloadTask,
  GetDeviceRecordsProgress,
  ListDeviceDownloadFiles,
  QueryDeviceRecords,
  StartDeviceDownload,
  StartDevicePlayback,
  StopDeviceSession,
  deviceDownloadKey,
  deviceDownloadFilesKey,
  deviceRecordsKey,
} from "~/service/api/device-recording/device-recording";
import type {
  DeviceDownloadTask,
  DevicePlaybackControl,
  DeviceRecordDate,
  DeviceRecordItem,
  DeviceRecordType,
} from "~/service/api/device-recording/state";

/** 查询状态机 */
type QueryState =
  | "idle"
  | "querying"
  | "success"
  | "empty"
  | "unsupported"
  | "busy"
  | "timeout"
  | "error";

/**
 * 把后端检索进度快照换算为进度条百分比（真实进度，非计时模拟）：
 * queued 排队 → responding 按已收条目/设备声称总数推进 → done 满格。
 */
/**
 * 生成一次检索的操作身份 query_id（进度轮询与结果归属都按它绑定，与 SIP 协议层 SN 无关）。
 * 页面可能跑在非安全上下文（http），crypto.randomUUID 不可用时用随机串兜底。
 */
function newQueryId(): string {
  const c: any = typeof globalThis !== "undefined" ? (globalThis as any).crypto : undefined;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }
  return `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function progressPercent(p: any): number {
  switch (p?.state) {
    case "done":
      return 100;
    case "queued":
      return 8;
    case "responding": {
      const total = Number(p?.sum_num) || 0;
      const items = Number(p?.items) || 0;
      return total > 0 ? Math.min(95, 20 + (items / total) * 75) : 45;
    }
    default:
      return 15;
  }
}

/**
 * 录像类型展示元数据（GB/T 28181-2022 A.2.4.5）：
 * 时间轴按时段类型着色，复选框按类型筛选；设备未回填类型的条目归入 other（灰）。
 */
const TYPE_KEYS = ["time", "alarm", "manual", "other"] as const;
type SegTypeKey = (typeof TYPE_KEYS)[number];
const TYPE_META: Record<SegTypeKey, { labelKey: string; dot: string; bar: string; active: string }> = {
  time: { labelKey: "record_type_time", dot: "bg-blue-400", bar: "bg-blue-400 hover:bg-blue-500", active: "bg-blue-600" },
  alarm: { labelKey: "record_type_alarm", dot: "bg-orange-500", bar: "bg-orange-400 hover:bg-orange-500", active: "bg-orange-600" },
  manual: { labelKey: "record_type_manual", dot: "bg-emerald-500", bar: "bg-emerald-400 hover:bg-emerald-500", active: "bg-emerald-600" },
  other: { labelKey: "record_type_other", dot: "bg-gray-400", bar: "bg-gray-400 hover:bg-gray-500", active: "bg-gray-600" },
};
const segTypeKey = (seg: { type?: string }): SegTypeKey =>
  seg.type && (TYPE_KEYS as readonly string[]).includes(seg.type) ? (seg.type as SegTypeKey) : "other";
/** 回放状态机 */
type PlayState = "idle" | "connecting" | "playing" | "failed";


function formatDateForUrl(d: Date) {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayRangeSeconds(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(date);
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + 1);
  return { start: Math.floor(start.getTime() / 1000), end: Math.floor(end.getTime() / 1000) };
}

function fmtClock(unixSec: number) {
  const d = new Date(unixSec * 1000);
  return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * 设备录像详情页 —— 查询设备录像目录、回放、下载
 *
 * 与 /playback/detail（本地录像）的核心差异：
 * 1. 数据来自设备 SIP 查询，最长 15s 且有设备不支持的可能
 * 2. 回放需建立 INVITE 会话（3~6s），离开页面必须 /stop 释放设备
 * 3. 下载是异步任务，需轮询状态，完成后可下载文件到本地
 */
export default function DeviceRecordingDetailView() {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const playerRef = useRef<PlayerRef | null>(null);

  const searchParams = new URLSearchParams(window.location.search);
  const [channelId, setChannelId] = useState(searchParams.get("cid") || "");
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = searchParams.get("date");
    return d ? new Date(`${d}T00:00:00`) : new Date();
  });
  const [dateRange,setDateRange] = useState<[Date,Date]>(() => {
    const start = dayjs(selectedDate).startOf("day");
    const endParam=searchParams.get("end_date");
    const end=endParam?dayjs(endParam).startOf("day"):start;
    return [start.toDate(), end.isValid() && end.diff(start,"day")>=0 && end.diff(start,"day")<=2 ? end.toDate():start.toDate()];
  });
  const [recordType, setRecordType] = useState<DeviceRecordType>("time");

  const [queryState, setQueryState] = useState<QueryState>("idle");
  // 本次检索的操作身份：进度轮询按它绑定，避免读到上一次查询或同通道其它查询的进度
  const [queryId, setQueryId] = useState<string>("");
  // 请求代际：切换通道/日期/检索类型或重新发起查询时递增，过期响应一律丢弃
  const queryGenRef = useRef(0);
  // 当前查询的取消控制器：切通道/日期/类型或重新查询时 abort 旧请求（后端也据此停止排队/发 SIP）
  const queryAbortRef = useRef<AbortController | null>(null);
  const queryClient = useQueryClient();
  const [queryProgress, setQueryProgress] = useState(0);
  const [recordDays,setRecordDays] = useState<DeviceRecordDate[]>([]);
  const [queryError, setQueryError] = useState<string>("");
  const [partialNote, setPartialNote] = useState<string>("");
  // 时间轴/列表可见的录像类型（纯前端筛选，不重新查询）
  const [visibleTypes, setVisibleTypes] = useState<Record<SegTypeKey, boolean>>({
    time: true,
    alarm: true,
    manual: true,
    other: true,
  });

  const [playState, setPlayState] = useState<PlayState>("idle");
  const [playLink, setPlayLink] = useState<string>("");
  const [selectedSegment, setSelectedSegment] = useState<DeviceRecordItem | null>(null);
  const [playError, setPlayError] = useState<string>("");
  // 控制状态只接受服务端确认，不以浏览器暂停或修改 playbackRate 冒充 SIP INFO。
  const playbackIdentityRef = useRef<{ channel: string; session: string; stream: string } | null>(null);
  const playbackGeneration = useRef(0);
  const controlPendingRef = useRef(false);
  const [controlReady, setControlReady] = useState(false);
  const [controlBusy, setControlBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [seekDraft, setSeekDraft] = useState(0);
  const confirmedSeek = useRef(0);
  const [controlError, setControlError] = useState("");
  const resetControl = useCallback(() => {
    playbackGeneration.current += 1;
    playbackIdentityRef.current = null;
    controlPendingRef.current = false;
    setControlReady(false);
    setControlBusy(false);
    setPaused(false);
    setSpeed(1);
    setSeekDraft(0);
    confirmedSeek.current = 0;
    setControlError("");
  }, []);


  const [downloadTask, setDownloadTask] = useState<DeviceDownloadTask | null>(null);

  // 通道列表
  const { data: channelsData } = useQuery({
    queryKey: [findDevicesChannelsKey],
    queryFn: () => FindDevicesChannels({ page: 1, size: 100 }),
  });

  const allChannels = useMemo(() => {
    const out: Array<{ id: string; name: string; deviceName: string; online: boolean }> = [];
    for (const dev of channelsData?.data?.items || []) {
      for (const ch of dev.children || []) {
        out.push({
          id: ch.id,
          name: ch.name || ch.channel_id || ch.id,
          deviceName: dev.ext?.name || dev.name || dev.device_id,
          online: ch.is_online && dev.is_online,
        });
      }
    }
    return out;
  }, [channelsData]);

  const currentChannel = allChannels.find((c) => c.id === channelId);

  // 默认选中第一个通道
  useEffect(() => {
    if (!channelId && allChannels.length) {
      setChannelId(allChannels[0].id);
    }
  }, [allChannels, channelId]);

  // 切换通道/日期/检索类型时让上一次检索失效：旧请求的响应不得写进当前页面（评审 #12-2）
  // biome-ignore lint/correctness/useExhaustiveDependencies: 依赖变化即触发的重置副作用，effect 内不读取它们本身
  useEffect(() => {
    queryGenRef.current += 1;
    queryAbortRef.current?.abort();
    queryAbortRef.current = null;
    void queryClient.cancelQueries({ queryKey: ["deviceRecordProgress"] });
    setQueryState("idle");
    setQueryId("");
    setRecordDays([]);
    setQueryError("");
    setPartialNote("");
  }, [channelId, dateRange, recordType]);

  const updateUrl = useCallback((cid: string, date: Date, endDate: Date = date) => {
    const p = new URLSearchParams(window.location.search);
    if (cid) p.set("cid", cid); else p.delete("cid");
    p.set("date", formatDateForUrl(date));
    if (formatDateForUrl(endDate)!==formatDateForUrl(date)) p.set("end_date",formatDateForUrl(endDate)); else p.delete("end_date");
    window.history.replaceState(null, "", `?${p.toString()}`);
  }, []);

  /** 释放设备会话：离开页面或切换通道时必须调用 */
  const releaseSession = useCallback(async () => {
    resetControl();
    if (!channelId) return;
    try {
      await StopDeviceSession(channelId);
    } catch {
      /* 幂等：无会话时后端也返回成功 */
    }
    playerRef.current?.destroy();
    setPlayState("idle");
    setPlayLink("");
    setSelectedSegment(null);
  }, [channelId, resetControl]);

  // 卸载时释放会话 —— 否则设备侧 INVITE 会话长期占用；同时中止在途查询
  useEffect(() => {
    return () => {
      queryAbortRef.current?.abort();
      queryAbortRef.current = null;
      playbackGeneration.current += 1;
      playbackIdentityRef.current = null;
      controlPendingRef.current = false;
      if (channelId) void StopDeviceSession(channelId).catch(() => {});
    };
  }, [channelId]);

  // 查询进度条：按本次检索的 query_id 轮询后端真实进度（检索发起即登记，等待期间即可见）；
  // queryKey 带 query_id，下一次检索自然拿到新的缓存，不会读到上一次的 done 快照
  const { data: progressPoll } = useQuery({
    queryKey: ["deviceRecordProgress", channelId, queryId],
    queryFn: ({ signal }) => GetDeviceRecordsProgress(channelId, queryId, signal),
    enabled: queryState === "querying" && !!channelId && !!queryId,
    retry: false,
    refetchInterval: (q) => {
      const d = (q.state.data as any)?.data;
      const s = d?.state;
      return s === "done" || s === "failed" ? false : 800;
    },
  });

  const progressSnap = (progressPoll as any)?.data;
  const progressPollItems = Number(progressSnap?.items) || 0;
  const progressPollTotal = Number(progressSnap?.sum_num) || 0;

  useEffect(() => {
    if (queryState !== "querying") {
      setQueryProgress(0);
      return;
    }
    setQueryProgress(progressPercent((progressPoll as any)?.data));
  }, [progressPoll, queryState]);

  /** 下载状态轮询 */
  const { data: taskPoll } = useQuery({
    queryKey: [deviceDownloadKey, channelId],
    queryFn: () => GetDeviceDownloadTask(channelId),
    enabled: !!channelId && !!downloadTask,
    refetchInterval: (q) => {
      const s = (q.state.data as DeviceDownloadTask | undefined)?.state;
      return s === "streaming" ? 2000 : false;
    },
  });

  useEffect(() => {
    if (taskPoll) setDownloadTask(taskPoll.data ?? null);
  }, [taskPoll]);

  const { data: filesData, refetch: refetchFiles } = useQuery({
    queryKey: [deviceDownloadFilesKey, channelId],
    queryFn: () => ListDeviceDownloadFiles(channelId),
    enabled: !!channelId,
  });

  const handleQuery = async () => {
    if (!channelId) return;
    const span=dayjs(dateRange[1]).startOf("day").diff(dayjs(dateRange[0]).startOf("day"),"day");
    if(span<0 || span>2) return;
    // 代际 +1：本次查询的结果只认这一代，过期响应（切通道/日期/类型或再次查询）一律丢弃
    queryGenRef.current += 1;
    const gen = queryGenRef.current;
    const qid = newQueryId();
    setQueryId(qid);
    // 先置 idle：停止用新 query_id 轮询尚未登记的进度（旧查询已由下面的 abort 取消）
    setQueryState("idle");
    // 取消上一次仍在途的查询（后端据此停止排队/后续 SIP），再发起本次
    queryAbortRef.current?.abort();
    const controller = new AbortController();
    queryAbortRef.current = controller;
    await releaseSession();
    if (gen !== queryGenRef.current) return;
    setQueryState("querying");
    setQueryError("");
    setPartialNote("");
    setRecordDays([]);
    const start=dayRangeSeconds(dateRange[0]).start;
    const end=dayRangeSeconds(dateRange[1]).end;
    try {
      const res = await QueryDeviceRecords(
        channelId,
        {
          start_at: start,
          end_at: end,
          type: recordType,
          query_id: qid,
        },
        controller.signal,
      );
      if (gen !== queryGenRef.current) return;
      if (queryAbortRef.current === controller) queryAbortRef.current = null;
      const payload: any = (res as any)?.data ?? {};
      // 慢设备未在整体预算内答完查询：清单不完整但可用（后端 200 + partial）
      if (payload.partial) {
        setPartialNote(
          t("records_partial_note", {
            received: payload.received ?? 0,
            total: payload.sum_num ?? "?",
          }),
        );
      }
      const days: DeviceRecordDate[] = Array.isArray(payload.list) ? payload.list : [];
      setRecordDays(days);
      setSelectedDate(dateRange[0]);
      setQueryState(days.some(day=>day.items?.length) ? "success" : "empty");
    } catch (err: any) {
      if (gen !== queryGenRef.current) return;
      // 主动取消（切通道/日期/类型或再次查询）不是设备查询失败，不显示错误
      if (
        controller.signal.aborted ||
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError"
      ) {
        return;
      }
      const msg = String(err?.response?.data?.msg || err?.message || "");
      setQueryError(msg || t("query_failed"));
      // 超时不再一律归为「设备不支持」：排队/繁忙、时限内未应答（可能是不支持、也可能只是慢）
      // 与通用错误分开提示，避免误导大范围时间窗口的误判
      if (/排队|繁忙|busy|queue/i.test(msg)) {
        setQueryState("busy");
      } else if (/不支持|未实现|not\s*support/i.test(msg)) {
        setQueryState("unsupported");
      } else if (/超时|时限|预算|timeout|budget/i.test(msg)) {
        setQueryState("timeout");
      } else {
        setQueryState("error");
      }
    }
  };

  const handlePlaySegment = async (seg: DeviceRecordItem) => {
    if (!channelId || playState === "connecting" || controlPendingRef.current) return;
    if (playState === "playing" && selectedSegment?.start === seg.start && selectedSegment?.end === seg.end && playbackIdentityRef.current) {
      await handleControl({ action: "seek", position: 0 });
      return;
    }
    resetControl();
    const generation = playbackGeneration.current;
    setSelectedSegment(seg);
    setPlayState("connecting");
    setPlayError("");
    try {
      const res = await StartDevicePlayback(channelId, {
        start_at: seg.start,
        end_at: seg.end,
      });
      if (generation !== playbackGeneration.current) return;
      const item = res.data.items?.[0];
      const link = devicePlaybackLink(item?.webrtc, window.location.href);
      if (!link) throw new Error("no play link");
      if (res.data.session && res.data.stream) {
        playbackIdentityRef.current = { channel: channelId, session: res.data.session, stream: res.data.stream };
        setControlReady(true);
      }
      setPlayLink(link);
      playerRef.current?.play(link);
      setPlayState("playing");
    } catch (err: any) {
      if (generation !== playbackGeneration.current) return;
      setPlayState("failed");
      setPlayError(String(err?.response?.data?.msg || err?.message || t("playback_failed")));
    }
  };

  const handleControl = async (action: DevicePlaybackControl) => {
    const identity = playbackIdentityRef.current;
    if (!identity || controlPendingRef.current || playState !== "playing") return;
    const generation = playbackGeneration.current;
    controlPendingRef.current = true;
    setControlBusy(true);
    setControlError("");
    try {
      const { data } = await ControlDevicePlayback(identity.channel, {
        ...action,
        session: identity.session,
      });
      if (generation !== playbackGeneration.current) return;
      if (data.session !== identity.session || data.stream !== identity.stream)
        throw new Error(t("device_playback_control_stale"));
      setPaused(data.paused);
      setSpeed(data.speed);
      if (typeof data.position === "number") {
        confirmedSeek.current = data.position;
        setSeekDraft(data.position);
      }
    } catch (err: any) {
      if (generation !== playbackGeneration.current) return;
      if (action.action === "seek") setSeekDraft(confirmedSeek.current);
      setControlError(String(err?.response?.data?.msg || err?.message || t("device_playback_control_failed")));
    } finally {
      if (generation === playbackGeneration.current) {
        controlPendingRef.current = false;
        setControlBusy(false);
      }
    }
  };

  const handleDownload = async () => {
    if (!channelId) return;
    // 未选段时下载整天范围（由用户在设备端裁剪）
    const { start, end } = selectedSegment
      ? { start: selectedSegment.start, end: selectedSegment.end }
      : dayRangeSeconds(selectedDate);
    try {
      const res = await StartDeviceDownload(channelId, { start_at: start, end_at: selectedSegment ? end : end - 1 });
      const task = (res as any)?.data as DeviceDownloadTask;
      setDownloadTask(task ?? { state: "streaming" });
      message.success(t("download_started"));
    } catch (err: any) {
      message.error(String(err?.response?.data?.msg || err?.message || t("download_failed")));
    }
  };

  const handleStop = async () => {
    await releaseSession();
    message.success(t("session_stopped"));
    void refetchFiles();
  };

  const records = recordDays.find(day=>day.date===formatDateForUrl(selectedDate));
  const segments = records?.items ?? [];
  const rangeDays=Array.from({length: dayjs(dateRange[1]).diff(dayjs(dateRange[0]),"day")+1},(_,i)=>dayjs(dateRange[0]).add(i,"day").toDate());
  const selectRange=(start:Date,end:Date)=>{
    const count=dayjs(end).startOf("day").diff(dayjs(start).startOf("day"),"day");
    if(count<0 || count>2) return;
    setDateRange([start,end]);setSelectedDate(start);updateUrl(channelId,start,end);
  };
  const visibleSegments = segments.filter((s) => visibleTypes[segTypeKey(s)]);
  const totalDuration = visibleSegments.reduce((acc, s) => acc + (s.end - s.start), 0);
  const dayStartSec = dayRangeSeconds(selectedDate).start;
  const dayEndSec = dayRangeSeconds(selectedDate).end;

  return (
    <div className="h-full overflow-auto bg-gray-50">
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-4 sm:px-6">
        {/* 顶栏：返回 + 通道 + 日期 + 类型 + 查询 */}
        <div className="rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="flex items-center gap-2">
              <Button
                type="text"
                icon={<ArrowLeft className="h-4 w-4" />}
                onClick={() => navigate("/device-recording")}
              />
              <span className="text-base font-semibold text-gray-900">
                {t("device_recording_playback")}
              </span>
            </div>

            <div className="grid flex-1 gap-3 lg:grid-cols-[minmax(220px,320px)_auto_auto_auto]">
              <Select
                disabled={controlBusy || playState === "connecting"}
                value={channelId || undefined}
                onChange={(v) => {
                  void releaseSession();
                  setChannelId(v);
                  updateUrl(v,dateRange[0],dateRange[1]);
                  setQueryState("idle");
                  setRecordDays([]);
                  setDownloadTask(null);
                }}
                placeholder={t("select_channel")}
                showSearch
                optionFilterProp="label"
                // 自定义两行选项(optionRender)实际高度远大于虚拟列表默认行高，
                // 默认虚拟列表会按 20px 估算总高度导致下拉只显示约 5 项且无法滚动；
                // 关闭虚拟滚动并给足列表高度，由浏览器自然滚动。
                virtual={false}
                listHeight={360}
                options={allChannels.map((c) => ({
                  value: c.id,
                  label: c.name,
                  deviceName: c.deviceName,
                  disabled: !c.online,
                }))}
                optionRender={(o) => (
                  <div className="flex flex-col py-1">
                    <span className="font-medium text-gray-900">{o.label}</span>
                    <span className="text-xs text-gray-400">
                      {String(o.data.deviceName || "")}
                      {o.data.disabled ? ` · ${t("offline")}` : ""}
                    </span>
                  </div>
                )}
              />

              <div className="flex items-center gap-1">
                <Button
                  type="text"
                  icon={<ChevronLeft className="h-4 w-4" />}
                  onClick={() => selectRange(dayjs(dateRange[0]).subtract(1,"day").toDate(),dayjs(dateRange[1]).subtract(1,"day").toDate())}
                />
                <DatePicker.RangePicker
                  value={[dayjs(dateRange[0]),dayjs(dateRange[1])]}
                  allowClear={false}
                  disabledDate={(current,info)=>Boolean(info.from && Math.abs(current.startOf("day").diff(info.from.startOf("day"),"day"))>2)}
                  onChange={(value)=>{
                    if(!value?.[0] || !value[1])return;
                    selectRange(value[0].startOf("day").toDate(),value[1].startOf("day").toDate());
                  }}
                />
                <Button
                  type="text"
                  icon={<ChevronRight className="h-4 w-4" />}
                  onClick={() => selectRange(dayjs(dateRange[0]).add(1,"day").toDate(),dayjs(dateRange[1]).add(1,"day").toDate())}
                />
              </div>

              <Select
                value={recordType}
                onChange={(v: DeviceRecordType) => setRecordType(v)}
                options={[
                  { value: "time", label: t("record_type_time") },
                  { value: "alarm", label: t("record_type_alarm") },
                  { value: "manual", label: t("record_type_manual") },
                  { value: "all", label: t("record_type_all") },
                ]}
                style={{ minWidth: 120 }}
              />

              <GlassButton
                onClick={handleQuery}
                disabled={!channelId || queryState === "querying" || controlBusy || playState === "connecting"}
              >
                {queryState === "querying" ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Clock className="mr-1 h-4 w-4" />
                )}
                {t("query_records")}
              </GlassButton>
            </div>
          </div>

          {/* 查询进度：轮询后端真实检索进度 */}
          {queryState === "querying" && (
            <div className="mt-3">
              <div className="h-1 w-full overflow-hidden rounded-full bg-gray-200">
                <div
                  className="h-full rounded-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${queryProgress}%` }}
                />
              </div>
              <div className="mt-1.5 text-[12px] text-gray-500">
                {progressPollTotal > 0
                  ? t("querying_device_records_progress", {
                      items: progressPollItems,
                      total: progressPollTotal,
                    })
                  : t("querying_device_records")}
              </div>
            </div>
          )}
        </div>

        {/* 播放器区 */}
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
          {playState === "playing" && playLink ? (
            <Player ref={playerRef} link={playLink} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-gray-400">
              {playState === "connecting" ? (
                <>
                  <Loader2 className="h-8 w-8 animate-spin" />
                  <span className="text-[13px]">{t("connecting_playback")}</span>
                </>
              ) : playState === "failed" ? (
                <>
                  <AlertCircle className="h-8 w-8 text-red-400" />
                  <span className="max-w-md text-center text-[13px] text-red-300">
                    {playError}
                  </span>
                  <span className="text-[12px] text-gray-500">
                    {t("playback_unsupported_hint")}
                  </span>
                </>
              ) : (
                <>
                  <Play className="h-10 w-10 text-gray-600" />
                  <span className="text-[13px]">{t("no_playback_selected")}</span>
                </>
              )}
            </div>
          )}
        </div>

        {playState === "playing" && controlReady && selectedSegment && (
          <section aria-label={t("device_playback_control")} className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="middle"
                disabled={controlBusy}
                icon={paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                onClick={() => void handleControl({ action: paused ? "resume" : "pause" })}
              >
                {t(paused ? "device_playback_resume" : "device_playback_pause")}
              </Button>
              <Select<number>
                aria-label={t("playback_speed")}
                size="middle"
                disabled={controlBusy}
                value={speed}
                options={[0.25, 0.5, 1, 2, 4, 8].map((v) => ({ value: v, label: `${v}×` }))}
                onChange={(value) => void handleControl({ action: "speed", speed: value })}
                className="min-w-24"
              />
              <label className="flex min-w-[180px] flex-1 items-center gap-3 text-xs text-gray-600">
                {t("device_playback_seek")}
                <Slider
                  ariaLabelForHandle={t("device_playback_seek")}
                  disabled={controlBusy}
                  min={0}
                  max={Math.max(0, selectedSegment.end - selectedSegment.start - 1)}
                  step={1}
                  value={seekDraft}
                  onChange={setSeekDraft}
                  onChangeComplete={(value) => void handleControl({ action: "seek", position: value })}
                  tooltip={{ formatter: (value) => fmtClock(selectedSegment.start + (value ?? 0)) }}
                  className="min-w-20 flex-1"
                />
                <span className="tabular-nums">{fmtClock(selectedSegment.start + seekDraft)}</span>
              </label>
            </div>
            {controlError && <p role="alert" className="text-xs text-destructive">{controlError}</p>}
          </section>
        )}

        {/* 时间轴 + 结果 */}
        <div className="rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          {queryState === "idle" && (
            <div className="py-6 text-center text-[13px] text-gray-400">
              {t("select_date_and_query")}
            </div>
          )}

          {queryState === "unsupported" && (
            <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-4">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <div className="text-[13px] leading-relaxed text-amber-900">
                <div className="font-medium">{t("device_query_unsupported")}</div>
                <div className="mt-1 text-amber-800">
                  {t("device_query_unsupported_desc")}
                </div>
              </div>
            </div>
          )}

          {queryState === "busy" && (
            <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-4">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <div className="text-[13px] leading-relaxed text-amber-900">
                <div className="font-medium">{t("device_query_busy")}</div>
                <div className="mt-1 text-amber-800">{t("device_query_busy_desc")}</div>
                {queryError && <div className="mt-1 text-[12px] text-amber-700">{queryError}</div>}
              </div>
            </div>
          )}

          {queryState === "timeout" && (
            <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-4">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <div className="text-[13px] leading-relaxed text-amber-900">
                <div className="font-medium">{t("device_query_timeout")}</div>
                <div className="mt-1 text-amber-800">{t("device_query_timeout_desc")}</div>
                {queryError && <div className="mt-1 text-[12px] text-amber-700">{queryError}</div>}
              </div>
            </div>
          )}

          {queryState === "error" && (
            <div className="flex items-start gap-3 rounded-xl bg-red-50 p-4">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
              <div className="text-[13px] text-red-900">{queryError}</div>
            </div>
          )}

          {(queryState === "success" || queryState === "empty") && partialNote && (
            <div className="mb-3 flex items-start gap-3 rounded-xl bg-amber-50 p-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div className="text-[12px] leading-relaxed text-amber-900">{partialNote}</div>
            </div>
          )}

          {queryState === "empty" && (
            <div className="py-6 text-center text-[13px] text-gray-400">
              {t("no_records_in_range")}
            </div>
          )}

          {queryState === "success" && (
            <>
              {rangeDays.length>1 && <div className="mb-3 flex flex-wrap gap-2">
                {rangeDays.map(date=><Button key={formatDateForUrl(date)}
                  type={formatDateForUrl(date)===formatDateForUrl(selectedDate)?"primary":"default"}
                  onClick={()=>{setSelectedDate(date);setSelectedSegment(null);}}>
                  {formatDateForUrl(date)}
                </Button>)}
              </div>}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[13px] text-gray-600">
                  {t("records_found", {
                    days: 1,
                    segments: visibleSegments.length,
                    duration: Math.round(totalDuration / 60),
                  })}
                </div>
                <div className="flex items-center gap-2">
                  {selectedSegment && (
                    <Tag color="blue">
                      {fmtClock(selectedSegment.start)} - {fmtClock(selectedSegment.end)}
                    </Tag>
                  )}
                  <GlassButton size="sm" onClick={handleDownload}>
                    <Download className="mr-1 h-3.5 w-3.5" />
                    {selectedSegment ? t("download_segment") : t("download_whole_day")}
                  </GlassButton>
                  <Button size="small" icon={<Square className="h-3.5 w-3.5" />} onClick={handleStop}>
                    {t("stop")}
                  </Button>
                </div>
              </div>

              {/* 类型图例 + 勾选筛选（纯前端过滤时间轴与列表） */}
              <div className="mb-2 flex flex-wrap items-center gap-4 text-[12px] text-gray-600">
                {TYPE_KEYS.map((k) => (
                  <label key={k} className="flex cursor-pointer select-none items-center gap-1.5">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-current"
                      checked={visibleTypes[k]}
                      onChange={() => setVisibleTypes((v) => ({ ...v, [k]: !v[k] }))}
                    />
                    <span className={cn("h-2.5 w-2.5 rounded-full", TYPE_META[k].dot)} />
                    {t(TYPE_META[k].labelKey)}
                  </label>
                ))}
                {visibleSegments.length !== segments.length && (
                  <span className="text-gray-400">
                    {t("filtered_hint", { shown: visibleSegments.length, total: segments.length })}
                  </span>
                )}
              </div>

              {/* 时间轴：按整天宽度比例渲染时段色块，颜色=录像类型 */}
              <div className="relative h-14 w-full overflow-hidden rounded-lg bg-gray-100">
                {/* 整点刻度 */}
                {[0, 6, 12, 18, 24].map((h) => (
                  <div
                    key={h}
                    className="absolute top-0 h-full border-l border-gray-200"
                    style={{ left: `${(h / 24) * 100}%` }}
                  >
                    <span className="absolute -top-0.5 left-1 pl-0.5 text-[10px] text-gray-400">
                      {`${h}`.padStart(2, "0")}:00
                    </span>
                  </div>
                ))}
                {visibleSegments.map((seg, i) => {
                  const left = ((seg.start - dayStartSec) / (dayEndSec - dayStartSec)) * 100;
                  const width = ((seg.end - seg.start) / (dayEndSec - dayStartSec)) * 100;
                  const active =
                    selectedSegment?.start === seg.start && selectedSegment?.end === seg.end;
                  const meta = TYPE_META[segTypeKey(seg)];
                  return (
                    <button
                      key={`${seg.start}-${i}`}
                      className={cn(
                        "absolute top-6 h-6 rounded transition-colors",
                        active ? meta.active : meta.bar,
                      )}
                      style={{ left: `${left}%`, width: `max(${width}%, 2px)` }}
                      title={`${fmtClock(seg.start)} - ${fmtClock(seg.end)} · ${t(meta.labelKey)}`}
                      disabled={controlBusy || playState === "connecting"}
                      onClick={() => void handlePlaySegment(seg)}
                    />
                  );
                })}
              </div>

              {/* 时段列表（时间轴过窄时的补充） */}
              <div className="mt-3 max-h-40 space-y-1 overflow-auto">
                {visibleSegments.map((seg, i) => {
                  const meta = TYPE_META[segTypeKey(seg)];
                  return (
                  <div
                    key={`${seg.start}-${i}`}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-lg px-3 py-1.5 text-[13px] hover:bg-gray-50",
                      selectedSegment?.start === seg.start && "bg-blue-50",
                    )}
                    aria-disabled={controlBusy || playState === "connecting"}
                    onClick={() => void handlePlaySegment(seg)}
                  >
                    <span className="flex items-center gap-2 text-gray-700">
                      <span className={cn("h-2 w-2 rounded-full", meta.dot)} />
                      {fmtClock(seg.start)} — {fmtClock(seg.end)}
                      <span className="text-[11px] text-gray-400">{t(meta.labelKey)}</span>
                    </span>
                    <span className="text-gray-400">
                      {Math.round((seg.end - seg.start) / 60)} {t("minutes")}
                    </span>
                  </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* 下载任务 + 归档文件 */}
        <div className="rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[14px] font-medium text-gray-900">
              {t("download_tasks")}
            </span>
            <Button size="small" type="text" onClick={() => void refetchFiles()}>
              {t("refresh")}
            </Button>
          </div>

          {downloadTask && downloadTask.state !== "none" && (
            <div className="mb-2 flex items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-[13px]">
              <DownloadStateBadge state={downloadTask.state} />
              <span className="text-gray-600">
                {downloadTask.state === "streaming" && t("download_receiving")}
                {downloadTask.state === "completed" && t("download_completed")}
                {downloadTask.state === "stopped" && t("download_stopped")}
                {downloadTask.state === "failed" && t("download_failed_state")}
              </span>
              {downloadTask.file_dir && (
                <span className="text-gray-400">· {downloadTask.file_dir}</span>
              )}
            </div>
          )}

          {(filesData as any)?.data?.items?.length ? (
            <div className="divide-y divide-gray-100">
              {(filesData as any).data.items.map((f: any) => (
                <div key={`${f.date}-${f.name}`} className="flex items-center justify-between py-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] text-gray-800">{f.name}</div>
                    <div className="text-[11px] text-gray-400">
                      {f.date} · {fmtBytes(f.size)}
                    </div>
                  </div>
                  <a
                    href={BuildDownloadFileUrl(channelId, f.name, GetToken() || undefined)}
                    className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-[12px] font-medium text-blue-700 hover:bg-blue-100"
                  >
                    {t("download_to_local")}
                  </a>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-4 text-center text-[13px] text-gray-400">
              {t("no_download_files")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DownloadStateBadge({ state }: { state: DeviceDownloadTask["state"] }) {
  const map: Record<string, { cls: string; text: string }> = {
    streaming: { cls: "bg-blue-100 text-blue-700", text: "接收中" },
    completed: { cls: "bg-emerald-100 text-emerald-700", text: "已完成" },
    stopped: { cls: "bg-gray-200 text-gray-600", text: "已停止" },
    failed: { cls: "bg-red-100 text-red-700", text: "失败" },
  };
  const v = map[state] ?? map.stopped;
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", v.cls)}>
      {v.text}
    </span>
  );
}
