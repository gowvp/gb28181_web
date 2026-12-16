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
};

/** 某一天的录像时段 */
export type DeviceRecordDate = {
  /** 日期，格式 YYYY-MM-DD */
  date: string;
  /** 该天的时段列表 */
  items: DeviceRecordItem[];
};

/** 录像日历某天段数（有录像标蓝点用） */
export type RecordCalendarDay = {
  /** 日期 YYYY-MM-DD */
  date: string;
  /** 当天录像段数 */
  count: number;
};

export type RecordCalendarResponse = {
  code: number;
  data: { month: string; days: RecordCalendarDay[] };
  msg: string;
};

/** 设备录像目录查询结果（GB28181 RecordInfo） */
export type DeviceRecords = {
  /** 存在录像的天数 */
  daynum: number;
  /** 时段总数（连续时段已合并、跨天已拆分的段数） */
  timenum: number;
  /** 按天分组的时段列表 */
  list: DeviceRecordDate[];
};

/** 录像类型：time=定时录像 event=事件录像 */
export type DeviceRecordType = "time" | "event";

/** 设备录像目录查询参数 */
export type QueryDeviceRecordsParams = {
  /** 起始时间，Unix 秒 */
  start: number;
  /** 结束时间，Unix 秒 */
  end: number;
  /** 录像类型，默认 time */
  type?: DeviceRecordType;
};

/** 设备录像回放参数 */
export type DevicePlaybackParams = {
  /** 回放起始时间，Unix 秒 */
  start_time: number;
  /** 回放结束时间，Unix 秒 */
  end_time: number;
};

/** 设备录像回放响应（与实时播放同构，复用 PlayItem） */
export type DevicePlaybackResponse = {
  app: string;
  stream: string;
  items: Array<{
    flv: string;
    rtmp: string;
    rtsp: string;
    "ws-flv"?: string;
    webrtc?: string;
    hls?: string;
  }>;
};

/** 设备录像下载参数 */
export type DownloadDeviceRecordParams = {
  /** 录像起始时间，Unix 秒 */
  start_time: number;
  /** 录像结束时间，Unix 秒 */
  end_time: number;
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
