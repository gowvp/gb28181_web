// GB/T 28181-2022 A.2.5.3 报警方式/级别/类型 的展示映射（告警页与通知设置共用）
export const METHOD_KEYS: Record<string, string> = {
  "1": "alarm_method_phone",
  "2": "alarm_method_device",
  "3": "alarm_method_sms",
  "4": "alarm_method_gps",
  "5": "alarm_method_video",
  "6": "alarm_method_fault",
  "7": "alarm_method_other",
};

export const PRIORITY_KEYS: Record<string, string> = {
  "1": "alarm_level_1",
  "2": "alarm_level_2",
  "3": "alarm_level_3",
  "4": "alarm_level_4",
};

export const PRIORITY_CLASSES: Record<string, string> = {
  "1": "bg-red-500/90 text-white",
  "2": "bg-orange-500/90 text-white",
  "3": "bg-yellow-500/90 text-black",
  "4": "bg-blue-500/90 text-white",
};

// 报警类型（取值随报警方式变化，标准 A.2.5.3）——key 为「方式_类型」
export const TYPE_KEYS: Record<string, string> = {
  // 报警方式 2（设备报警）
  "2_1": "alarm_type_video_loss",
  "2_2": "alarm_type_tamper",
  "2_3": "alarm_type_disk_full",
  "2_4": "alarm_type_high_temp",
  "2_5": "alarm_type_low_temp",
  // 报警方式 5（视频报警）
  "5_1": "alarm_type_manual",
  "5_2": "alarm_type_motion",
  "5_3": "alarm_type_left_object",
  "5_4": "alarm_type_object_removal",
  "5_5": "alarm_type_line_crossing",
  "5_6": "alarm_type_intrusion",
  "5_7": "alarm_type_wrong_way",
  "5_8": "alarm_type_queue",
  "5_9": "alarm_type_flow",
  "5_10": "alarm_type_density",
  "5_11": "alarm_type_video_anomaly",
  "5_12": "alarm_type_fast_move",
  "5_13": "alarm_type_occlusion",
  // 报警方式 6（设备故障）
  "6_1": "alarm_type_disk_fault",
  "6_2": "alarm_type_fan_fault",
};
