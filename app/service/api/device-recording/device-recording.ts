import type { GenericAbortSignal } from "axios";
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
 * 后端行为（owl feat/record-search-v2 起）：
 * - 超过 72h 的窗口自动拆成连续分片串行查询，整体预算约 45s；
 * - 已收到条目但没答完时返回 200 + partial=true/received/sum_num（清单不完整，可缩小窗口重试）；
 * - 设备完全无应答时返回 400 超时错误（多为不支持 RecordInfo，GB28181 选配）；
 * - 设备应答"无录像"（SumNum=0）时返回 200 + 空清单。
 * 前端需给出明确的等待提示与"设备不支持"兜底文案。
 */
export async function QueryDeviceRecords(
  channelId: string,
  params: QueryDeviceRecordsParams,
  signal?: GenericAbortSignal,
) {
  // 后端整个请求（含设备排队、SIP 发送、逐片等待与全部分片）共用同一份 45s 总预算，
  // 前端超时必须大于该最大完成时间并留出传输/调度余量（55s），不能把各环节超时简单相加。
  return await POST<DeviceRecords>(
    `/channels/${channelId}/records`,
    {
      start_at: params.start_at,
      end_at: params.end_at,
      type: params.type ?? "time",
      query_id: params.query_id,
    },
    signal,
    55000,
  );
}

/**
 * 查询录像检索进度：query_id 为发起检索时客户端生成并提交的操作身份（同通道唯一），
 * 检索发起即登记进度，因此等待 QueryDeviceRecords 返回期间即可轮询到本次任务的真实进度。
 * state: queued/responding/done/failed。
 */
export async function GetDeviceRecordsProgress(
  channelId: string,
  queryId: string,
  signal?: GenericAbortSignal,
) {
  return await GET<{
    query_id?: string;
    op?: string;
    state?: "queued" | "responding" | "done" | "failed";
    pages?: number;
    items?: number;
    sum_num?: number;
    last_msg?: string;
  }>(
    `/channels/${channelId}/records/progress?query_id=${encodeURIComponent(queryId)}`,
    undefined,
    signal,
  );
}

/**
 * 发起设备录像回放（GB28181 Playback INVITE）
 * 返回与实时播放同构的播放地址；失败时设备可能拒绝（不支持 Playback）。
 */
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

/** 录像类型选项（取值对齐 GB/T 28181-2022 A.2.4.5；event 是旧别名，勿再下发） */
export const RECORD_TYPE_OPTIONS: Array<{ label: string; value: DeviceRecordType }> = [
  { label: "定时录像", value: "time" },
  { label: "报警录像", value: "alarm" },
  { label: "全部录像", value: "all" },
];

