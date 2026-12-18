import { GET, POST } from "~/service/config/http";
import type {
  DeviceDownloadTask,
  DevicePlaybackParams,
  DevicePlaybackResponse,
  DeviceRecordType,
  DeviceRecords,
  QueryDeviceRecordsParams,
  DownloadDeviceRecordParams,
} from "./state";

export const deviceRecordsKey = "deviceRecords";
export const deviceDownloadKey = "deviceDownload";
export const deviceDownloadFilesKey = "deviceDownloadFiles";

/**
 * 查询设备侧录像目录（GB28181 RecordInfo）
 *
 * 注意：这是同步 SIP 查询，设备不支持时后端会在 15 秒后返回 400。
 * 前端需给出明确的等待提示与"设备不支持"兜底文案。
 */
export async function QueryDeviceRecords(
  channelId: string,
  params: QueryDeviceRecordsParams,
) {
  return await POST<DeviceRecords>(`/channels/${channelId}/records`, {
    start_at: params.start_at,
    end_at: params.end_at,
    type: params.type ?? "time",
  }, undefined, 60000); // 后端：排队最多 15s + 查询 15s = 30s，留余量防前端先超时
}

/**
 * 发起设备录像回放（GB28181 Playback INVITE）
 * 返回与实时播放同构的播放地址；失败时设备可能拒绝（不支持 Playback）。
 */
import type { RecordCalendarResponse } from "./state";

/** 某通道某月哪些天有录像（日历蓝点用） */
export async function FindRecordCalendar(channelId: string, month: string) {
  return await GET<RecordCalendarResponse>(
    `/channels/${channelId}/record-calendar`,
    { month },
  );
}

export async function StartDevicePlayback(
  channelId: string,
  params: DevicePlaybackParams,
) {
  return await POST<DevicePlaybackResponse>(
    `/channels/${channelId}/playback`,
    params,
    undefined,
    30000,
  );
}

/** 发起设备录像下载（GB28181 Download INVITE + ZLM 录制） */
export async function StartDeviceDownload(
  channelId: string,
  params: DownloadDeviceRecordParams,
) {
  return await POST<DeviceDownloadTask>(
    `/channels/${channelId}/download`,
    params,
    undefined,
    40000,
  );
}

/** 查询下载任务状态 */
export async function GetDeviceDownloadTask(channelId: string) {
  return await GET<DeviceDownloadTask>(`/channels/${channelId}/download`);
}

/** 列出已归档的下载文件 */
export async function ListDeviceDownloadFiles(channelId: string) {
  return await GET<{ items: DownloadFileItem[]; total: number }>(
    `/channels/${channelId}/download/files`,
  );
}

/** 下载文件项的返回结构 */
export type DownloadFileItem = {
  name: string;
  stream: string;
  /** 短时、限定本文件的下载直链令牌（由列表接口签发，不暴露登录 JWT） */
  download_token?: string;
  date: string;
  size: number;
  mod_time: number;
};

/**
 * 构造文件下载直链（浏览器直接 GET 即可，走 http.ServeFile 支持 Range）。
 * token 通过 query 传递，与现有 /static/recordings 的鉴权方式一致。
 */
export function BuildDownloadFileUrl(channelId: string, name: string, token?: string) {
  const base = `/channels/${channelId}/download/files/${encodeURIComponent(name)}`;
  if (!token) return base;
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}token=${encodeURIComponent(token)}`;
}

/**
 * 停止设备会话（回放/下载通用）。
 * 必须调用：否则设备侧会话被长期占用，ZLM 侧流不释放。
 */
export async function StopDeviceSession(channelId: string) {
  return await POST<{ msg: string }>(`/channels/${channelId}/stop`);
}

/** 录像类型选项 */
export const RECORD_TYPE_OPTIONS: Array<{ label: string; value: DeviceRecordType }> = [
  { label: "定时录像", value: "time" },
  { label: "事件录像", value: "event" },
];

