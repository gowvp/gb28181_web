/**
 * 设备侧录像（GB28181 RecordInfo / Playback / Download）类型定义
 *
 * 与 recording/state.ts 的区别：
 * - recording 是 owl 平台自身在 ZLM 上录制、落盘的本地录像
 * - device-recording 是通过 GB28181 信令向设备（NVR/IPC）查询/回放/下载的录像
 */

/** 录像时间段（设备返回的连续区间） */
export type DeviceRecordItem = {
  /** 段起始时间，Unix 秒 */
  start: number;
  /** 段结束时间，Unix 秒 */
  end: number;
  /** 录像类型（time/alarm/manual 等，GB/T 28181-2022 A.2.4.5；设备未回填时省略） */
  type?: string;
};

/** 某一天的录像时段 */
export type DeviceRecordDate = {
  /** 日期，格式 YYYY-MM-DD */
  date: string;
  /** 该天的时段列表 */
  items: DeviceRecordItem[];
};

/** 设备录像目录查询结果（GB28181 RecordInfo） */
export type DeviceRecords = {
  /** 存在录像的天数 */
  daynum: number;
  /** 时段总数（连续时段已合并、跨天已拆分的段数） */
  timenum: number;
  /** 按天分组的时段列表 */
  list: DeviceRecordDate[];
  /** 本次检索的操作身份（回显请求提交的 query_id；未提交时由服务端生成），用于 /records/progress 轮询 */
  query_id?: string;
  /**
   * 长窗口查询会被拆成多个时间分片串行下发；整体预算耗尽但已收到条目时，
   * partial=true 表示清单不完整（慢设备/NVR 未按时答完全部分片）。
   */
  partial?: boolean;
  /** 已收到的条目数（仅 partial 时返回） */
  received?: number;
  /** 设备声称的条目总数（仅 partial 时返回） */
  sum_num?: number;
};

/**
 * 录像类型（GB/T 28181-2022 A.2.4.5 SourceID）：
 * time=定时录像 alarm=报警录像 manual=手动录像 all=全部。
 * event 为历史别名（后端已归一化为 alarm），不再用于新请求。
 */
export type DeviceRecordType = "time" | "alarm" | "manual" | "all" | "event";

/** 设备录像目录查询参数 */
export type QueryDeviceRecordsParams = {
  /** 起始时间，Unix 秒 */
  start_at: number;
  /** 结束时间，Unix 秒 */
  end_at: number;
  /** 录像类型，默认 time */
  type?: DeviceRecordType;
  /** 本次检索的操作身份（客户端生成、同通道唯一），发起前即可用于进度轮询 */
  query_id?: string;
};

/** 设备录像回放参数 */
export type DevicePlaybackParams = {
  /** 回放起始时间，Unix 秒 */
  start_at: number;
  /** 回放结束时间，Unix 秒 */
  end_at: number;
};

/** 设备录像回放响应（与实时播放同构，复用 PlayItem） */
export type DevicePlaybackResponse = {
  app: string;
  stream: string;
  /** 不透明回放会话身份；控制请求必须携带，以免旧页面控制新会话。 */
  session: string;
  items: Array<{
    flv: string;
    rtmp: string;
    rtsp: string;
    ws_flv?: string;
    webrtc?: string;
    hls?: string;
  }>;
};

export type DevicePlaybackControl =
  | { action: "pause" | "resume" }
  | { action: "seek"; position: number }
  | { action: "speed"; speed: number };

export type DevicePlaybackControlParams = DevicePlaybackControl & { session: string };

export type DevicePlaybackControlResponse = {
  stream: string;
  session: string;
  paused: boolean;
  speed: number;
  /** 仅 seek 成功时返回确认位置（相对初次回放 StartAt 的秒数）。 */
  position?: number;
};

/** 设备录像下载参数 */
export type DownloadDeviceRecordParams = {
  /** 录像起始时间，Unix 秒 */
  start_at: number;
  /** 录像结束时间，Unix 秒 */
  end_at: number;
};

/**
 * 下载任务状态
 * - streaming: INVITE 已建立，正在接收并录制
 * - completed: 设备结束推送，录制文件已归档
 * - stopped: 平台主动停止
 * - failed: INVITE 或录制启动失败
 * - none: 该通道无下载任务（仅 GET 返回）
 */
export type DeviceDownloadState =
  | "streaming"
  | "completed"
  | "stopped"
  | "failed"
  | "none";

/** 设备录像下载任务 */
export type DeviceDownloadTask = {
  device_id?: string;
  channel_id?: string;
  /** 录像起始时间，Unix 秒 */
  start_time?: number;
  /** 录像结束时间，Unix 秒 */
  end_time?: number;
  /** 任务状态 */
  state: DeviceDownloadState;
  /** 文件归档目录（相对 ZLM 录制目录） */
  file_dir?: string;
  created_at?: number;
  updated_at?: number;
};
