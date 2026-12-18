/**
 * GB/T 28181-2022 9.4 报警事件（后端 gb_alarms 表）。
 * 字段与标准 A.2.5.3 报警事件通知命令一一对应。
 */
export type GBAlarm = {
  /** 事件 ID */
  id: number;
  /** 设备 ID (devices 表的 id，解析失败为空) */
  did: string;
  /** 报警源设备国标编码 */
  device_id: string;
  /** 报警级别 (1-一级警情 ~ 4-四级警情，1 最高) */
  alarm_priority: string;
  /** 设备上报的报警时间（原始字符串，格式随设备实现） */
  alarm_time: string;
  /** 报警方式 (1电话 2设备 3短信 4GPS 5视频 6设备故障 7其他) */
  alarm_method: string;
  /** 经度 */
  longitude: string;
  /** 纬度 */
  latitude: string;
  /** 报警描述（设备上报，如 Local Channel05 Motion） */
  alarm_description: string;
  /** 扩展报警类型（取值随报警方式变化，见标准 A.2.5.3） */
  alarm_type: string;
  /** 报警类型参数 */
  alarm_type_param: string;
  /** 命令序列号 */
  sn: number;
  /** 平台接收时间 */
  created_at: string;
};

export type FindGBAlarmsParams = {
  page?: number;
  size?: number;
  /** 设备 ID (devices 表的 id) */
  did?: string;
  /** 国标设备编码 */
  device_id?: string;
  /** 报警方式 */
  alarm_method?: string;
  /** 报警级别 */
  alarm_priority?: string;
  /** 接收时间范围起 (毫秒时间戳) */
  start_at?: number;
  /** 接收时间范围止 (毫秒时间戳) */
  end_at?: number;
  sort?: string;
};

export type FindGBAlarmsResponse = {
  items: GBAlarm[];
  total: number;
};
