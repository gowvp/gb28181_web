import { useQuery } from "@tanstack/react-query";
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
  Square,
} from "lucide-react";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button, DatePicker, Select, Tag, message } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { GlassButton } from "~/components/ui/glass-button";
import Player, { type PlayerRef } from "~/components/player/player";
import { cn } from "~/lib/utils";
import {
  FindDevicesChannels,
  findDevicesChannelsKey,
} from "~/service/api/device/device";
import { GetToken } from "~/service/config/http";
import {
  BuildDownloadFileUrl,
  GetDeviceDownloadTask,
  FindRecordCalendar,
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
  | "error";
/** 回放状态机 */
type PlayState = "idle" | "connecting" | "playing" | "failed";

const QUERY_TIMEOUT_MS = 15_000;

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
  end.setHours(23, 59, 59, 0);
  return {
    start: Math.floor(start.getTime() / 1000),
    end: Math.floor(end.getTime() / 1000),
  };
}

function fmtClock(unixSec: number) {
  const d = new Date(unixSec * 1000);
  return d.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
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

/** 错误提取：优先后端真实返回 msg/reason；仅 trace_id 时如实告知并附 trace 线索；最后兜底 */
function extractErrMsg(err: any, fallback: string): string {
  const d = err?.response?.data;
  if (d?.msg) return String(d.msg);
  if (d?.reason) return String(d.reason);
  if (d?.trace_id) {
    return `后端未返回具体原因（trace_id=${d.trace_id}），可凭此查服务端日志`;
  }
  return String(err?.message || fallback);
}

export default function DeviceRecordingDetailView() {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const playerRef = useRef<PlayerRef | null>(null);
  const [nativeUrl, setNativeUrl] = useState("");

  const searchParams = new URLSearchParams(window.location.search);
  const [channelId, setChannelId] = useState(searchParams.get("cid") || "");
  // 录像日历：按月拉取有录像的天（DatePicker 蓝点）
  const [calDays, setCalDays] = useState<Map<string, number>>(new Map());
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = searchParams.get("date");
    return d ? new Date(`${d}T00:00:00`) : new Date();
  });
  // 前端串行队列：日历拉取与查询录像共用，避免两条 RecordInfo 并发打同一 NVR
  // 互相挤掉唯一响应（设备串行单应答 → 后到的超时/排队超时）
  const opChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const enqueueOp = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const next = opChainRef.current.then(fn, fn);
    opChainRef.current = next.catch(() => {});
    return next;
  }, []);

  // 按月拉取录像日历（DatePicker 蓝点）
  const calMonth = dayjs(selectedDate).format("YYYY-MM");
  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    enqueueOp(() => FindRecordCalendar(channelId, calMonth))
      .then((res) => {
        if (cancelled) return;
        const m = new Map<string, number>();
        for (const d of res.data?.data?.days ?? []) m.set(d.date, d.count);
        setCalDays(m);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [channelId, calMonth, enqueueOp]);
  const [recordType, setRecordType] = useState<DeviceRecordType>("time");

  const [queryState, setQueryState] = useState<QueryState>("idle");
  const [queryProgress, setQueryProgress] = useState(0);
  const [records, setRecords] = useState<DeviceRecordDate | null>(null);
  const [queryError, setQueryError] = useState<string>("");

  const [playState, setPlayState] = useState<PlayState>("idle");
  const [playLink, setPlayLink] = useState<string>("");
  const [selectedSegment, setSelectedSegment] =
    useState<DeviceRecordItem | null>(null);
  const [playError, setPlayError] = useState<string>("");

  const [downloadTask, setDownloadTask] = useState<DeviceDownloadTask | null>(
    null,
  );
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 通道列表
  const { data: channelsData } = useQuery({
    queryKey: [findDevicesChannelsKey],
    queryFn: () => FindDevicesChannels({ page: 1, size: 100 }),
  });

  const allChannels = useMemo(() => {
    const out: Array<{
      id: string;
      name: string;
      deviceName: string;
      online: boolean;
    }> = [];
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

  const updateUrl = useCallback((cid: string, date: Date) => {
    const p = new URLSearchParams(window.location.search);
    if (cid) p.set("cid", cid);
    else p.delete("cid");
    p.set("date", formatDateForUrl(date));
    window.history.replaceState(null, "", `?${p.toString()}`);
  }, []);

  /** 释放设备会话：离开页面或切换通道时必须调用 */
  const releaseSession = useCallback(async () => {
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
  }, [channelId]);

  // 卸载时释放会话 —— 否则设备侧 INVITE 会话长期占用
  useEffect(() => {
    return () => {
      if (channelId) void StopDeviceSession(channelId).catch(() => {});
    };
  }, [channelId]);

  // 查询进度条：15s 真实等待，不给进度用户会以为卡死
  useEffect(() => {
    if (queryState !== "querying") {
      setQueryProgress(0);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    const started = Date.now();
    timerRef.current = setInterval(() => {
      const pct = Math.min(
        100,
        ((Date.now() - started) / QUERY_TIMEOUT_MS) * 100,
      );
      setQueryProgress(pct);
    }, 150);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [queryState]);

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
    await releaseSession();
    setQueryState("querying");
    setQueryError("");
    setRecords(null);
    const { start, end } = dayRangeSeconds(selectedDate);
    try {
      // 经前端串行队列：等日历拉取结束再发查询，防并发挤掉设备唯一响应
      const res = await enqueueOp(() =>
        QueryDeviceRecords(channelId, {
          start,
          end,
          type: recordType,
        }),
      );
      const day = (res as any)?.data?.list?.[0] ?? null;
      setRecords(day);
      setQueryState(day && day.items?.length ? "success" : "empty");
    } catch (err: any) {
      const msg = extractErrMsg(err, t("query_failed"));
      // 只有设备明确不支持（如"仅 GB28181 通道支持设备录像查询"）才走不支持提示；
      // 超时（含排队超时/设备无响应）按错误展示后端真实原因，不再误标"不支持"
      if (/不支持|仅 GB28181/i.test(msg)) {
        setQueryState("unsupported");
      } else {
        setQueryState("error");
        setQueryError(msg);
      }
    }
  };

  const handlePlaySegment = async (seg: DeviceRecordItem) => {
    if (!channelId) return;
    setSelectedSegment(seg);
    setPlayState("connecting");
    setPlayError("");
    try {
      const res = await StartDevicePlayback(channelId, {
        start_time: seg.start,
        end_time: seg.end,
      });
      const item = (res as any)?.data?.items?.[0];
      const link = item?.webrtc ? `webrtc:${item.webrtc}` : item?.["ws-flv"] || item?.flv || "";
      if (!link) throw new Error("no play link");
      // 原生地址（ws-flv/rtsp/flv）：桌面端 webrtc 失败时回退 libmpv 用
      setNativeUrl(item?.["ws-flv"] || item?.flv || item?.rtsp || item?.rtmp || "");
      setPlayLink(link);
      playerRef.current?.play(link);
      setPlayState("playing");
    } catch (err: any) {
      setPlayState("failed");
      setPlayError(extractErrMsg(err, t("playback_failed")));
    }
  };

  // 下载时间范围选择（datetime-local，默认同步选中段或整天）
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");

  useEffect(() => {
    const range = selectedSegment
      ? { start: selectedSegment.start, end: selectedSegment.end }
      : dayRangeSeconds(selectedDate);
    setRangeStart(dayjs(range.start * 1000).format("YYYY-MM-DDTHH:mm"));
    setRangeEnd(dayjs(range.end * 1000).format("YYYY-MM-DDTHH:mm"));
  }, [selectedSegment, selectedDate]);

  const handleDownload = async () => {
    if (!channelId) return;
    // 未选段时下载整天范围（由用户在设备端裁剪）
    const { start, end } = selectedSegment
      ? { start: selectedSegment.start, end: selectedSegment.end }
      : dayRangeSeconds(selectedDate);
    try {
      const res = await StartDeviceDownload(channelId, {
        start_time: start,
        end_time: end,
      });
      const task = (res as any)?.data as DeviceDownloadTask;
      setDownloadTask(task ?? { state: "streaming" });
      message.success(t("download_started"));
    } catch (err: any) {
      message.error(
        String(
          err?.response?.data?.msg || err?.message || t("download_failed"),
        ),
      );
    }
  };

  const handleDownloadRange = async () => {
    if (!channelId || !rangeStart || !rangeEnd) return;
    const start = dayjs(rangeStart).unix();
    const end = dayjs(rangeEnd).unix();
    if (end <= start) {
      message.error(t("download_range_invalid"));
      return;
    }
    try {
      const res = await StartDeviceDownload(channelId, {
        start_time: start,
        end_time: end,
      });
      const task = (res as any)?.data as DeviceDownloadTask;
      setDownloadTask(task ?? { state: "streaming" });
      message.success(t("download_started"));
    } catch (err: any) {
      message.error(
        String(
          err?.response?.data?.msg || err?.message || t("download_failed"),
        ),
      );
    }
  };

  const handleStop = async () => {
    await releaseSession();
    message.success(t("session_stopped"));
    void refetchFiles();
  };

  const segments = records?.items ?? [];
  const totalDuration = segments.reduce((acc, s) => acc + (s.end - s.start), 0);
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
                value={channelId || undefined}
                onChange={(v) => {
                  void releaseSession();
                  setChannelId(v);
                  updateUrl(v, selectedDate);
                  setQueryState("idle");
                  setRecords(null);
                  setDownloadTask(null);
                }}
                placeholder={t("select_channel")}
                showSearch
                optionFilterProp="label"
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
                  onClick={() => {
                    const d = new Date(selectedDate);
                    d.setDate(d.getDate() - 1);
                    setSelectedDate(d);
                    updateUrl(channelId, d);
                  }}
                />
                <DatePicker
                  value={dayjs(selectedDate)}
                  allowClear={false}
                  dateRender={(current) => {
                    const cnt = calDays.get(current.format("YYYY-MM-DD")) ?? 0;
                    return (
                      <div className="flex h-full w-full flex-col items-center justify-center leading-none">
                        <span>{current.date()}</span>
                        {cnt > 0 ? (
                          <span className="mt-0.5 h-1 w-1 rounded-full bg-blue-500" />
                        ) : (
                          <span className="mt-0.5 h-1 w-1" />
                        )}
                      </div>
                    );
                  }}
                  onChange={(v: Dayjs | null) => {
                    if (!v) return;
                    const d = v.toDate();
                    setSelectedDate(d);
                    updateUrl(channelId, d);
                  }}
                />
                <Button
                  type="text"
                  icon={<ChevronRight className="h-4 w-4" />}
                  onClick={() => {
                    const d = new Date(selectedDate);
                    d.setDate(d.getDate() + 1);
                    setSelectedDate(d);
                    updateUrl(channelId, d);
                  }}
                />
              </div>

              <Select
                value={recordType}
                onChange={(v: DeviceRecordType) => setRecordType(v)}
                options={[
                  { value: "time", label: t("record_type_time") },
                  { value: "event", label: t("record_type_event") },
                ]}
                style={{ minWidth: 120 }}
              />

              <GlassButton
                onClick={handleQuery}
                disabled={!channelId || queryState === "querying"}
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

          {/* 查询进度：15s 真实等待 */}
          {queryState === "querying" && (
            <div className="mt-3">
              <div className="h-1 w-full overflow-hidden rounded-full bg-gray-200">
                <div
                  className="h-full rounded-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${queryProgress}%` }}
                />
              </div>
              <div className="mt-1.5 text-[12px] text-gray-500">
                {t("querying_device_records")}
              </div>
            </div>
          )}
        </div>

        {/* 播放器区 */}
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
          {playState === "playing" && playLink ? (
            <Player ref={playerRef} link={playLink} nativeUrl={nativeUrl} channelId={channelId} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-gray-400">
              {playState === "connecting" ? (
                <>
                  <Loader2 className="h-8 w-8 animate-spin" />
                  <span className="text-[13px]">
                    {t("connecting_playback")}
                  </span>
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
                  <span className="text-[13px]">
                    {t("no_playback_selected")}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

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
                <div className="font-medium">
                  {t("device_query_unsupported")}
                </div>
                <div className="mt-1 text-amber-800">
                  {t("device_query_unsupported_desc")}
                </div>
              </div>
            </div>
          )}

          {queryState === "error" && (
            <div className="flex items-start gap-3 rounded-xl bg-red-50 p-4">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
              <div className="text-[13px] text-red-900">{queryError}</div>
            </div>
          )}

          {queryState === "empty" && (
            <div className="py-6 text-center text-[13px] text-gray-400">
              {t("no_records_in_range")}
            </div>
          )}

          {queryState === "success" && (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[13px] text-gray-600">
                  {t("records_found", {
                    days: 1,
                    segments: segments.length,
                    duration: Math.round(totalDuration / 60),
                  })}
                </div>
                <div className="flex items-center gap-2">
                  {selectedSegment && (
                    <Tag color="blue">
                      {fmtClock(selectedSegment.start)} -{" "}
                      {fmtClock(selectedSegment.end)}
                    </Tag>
                  )}
                  <GlassButton size="sm" onClick={handleDownload}>
                    <Download className="mr-1 h-3.5 w-3.5" />
                    {selectedSegment
                      ? t("download_segment")
                      : t("download_whole_day")}
                  </GlassButton>
                  <input
                    type="datetime-local"
                    className="rounded border border-gray-200 px-2 py-1 text-[12px]"
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                  />
                  <span className="text-[12px] text-gray-400">-</span>
                  <input
                    type="datetime-local"
                    className="rounded border border-gray-200 px-2 py-1 text-[12px]"
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                  />
                  <GlassButton size="sm" onClick={handleDownloadRange}>
                    <Download className="mr-1 h-3.5 w-3.5" />
                    {t("download_range")}
                  </GlassButton>
                  <Button
                    size="small"
                    icon={<Square className="h-3.5 w-3.5" />}
                    onClick={handleStop}
                  >
                    {t("stop")}
                  </Button>
                </div>
              </div>

              {/* 时间轴：按整天宽度比例渲染时段色块 */}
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
                {segments.map((seg, i) => {
                  const left =
                    ((seg.start - dayStartSec) / (dayEndSec - dayStartSec)) *
                    100;
                  const width =
                    ((seg.end - seg.start) / (dayEndSec - dayStartSec)) * 100;
                  const active =
                    selectedSegment?.start === seg.start &&
                    selectedSegment?.end === seg.end;
                  return (
                    <button
                      key={`${seg.start}-${i}`}
                      className={cn(
                        "absolute top-6 h-6 rounded transition-colors",
                        active
                          ? "bg-blue-600"
                          : "bg-blue-400 hover:bg-blue-500",
                      )}
                      style={{ left: `${left}%`, width: `max(${width}%, 2px)` }}
                      title={`${fmtClock(seg.start)} - ${fmtClock(seg.end)}`}
                      onClick={() => void handlePlaySegment(seg)}
                    />
                  );
                })}
              </div>

              {/* 时段列表（时间轴过窄时的补充） */}
              <div className="mt-3 max-h-40 space-y-1 overflow-auto">
                {segments.map((seg, i) => (
                  <div
                    key={`${seg.start}-${i}`}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-lg px-3 py-1.5 text-[13px] hover:bg-gray-50",
                      selectedSegment?.start === seg.start && "bg-blue-50",
                    )}
                    onClick={() => void handlePlaySegment(seg)}
                  >
                    <span className="text-gray-700">
                      {fmtClock(seg.start)} — {fmtClock(seg.end)}
                    </span>
                    <span className="text-gray-400">
                      {Math.round((seg.end - seg.start) / 60)} {t("minutes")}
                    </span>
                  </div>
                ))}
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
            <Button
              size="small"
              type="text"
              onClick={() => void refetchFiles()}
            >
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
                <div
                  key={`${f.date}-${f.name}`}
                  className="flex items-center justify-between py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] text-gray-800">
                      {f.name}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {f.date} · {fmtBytes(f.size)}
                    </div>
                  </div>
                  <a
                    href={BuildDownloadFileUrl(
                      channelId,
                      f.name,
                      GetToken() || undefined,
                    )}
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
    <span
      className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", v.cls)}
    >
      {v.text}
    </span>
  );
}
