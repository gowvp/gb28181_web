/**
 * GB/T 28181-2022 附录 E（规范性）统一编码规则：
 * 系统编码 = 中心编码(第1-8位) + 行业编码(第9-10位) + 类型编码(第11-13位) + 网络标识(第14位) + 序号(第15-20位)。
 * 类型编码指定设备或通道的具体类型：
 *   118 网络视频录像机(NVR)、120 在线视频图像信息采集系统、131 摄像机、132 网络摄像机(IPC)、
 *   134 报警输入设备(红外/烟感/门禁等)、135 报警输出设备(警灯/警铃) 等。
 */

/** 取国标编码第 11-13 位的类型编码；编码长度不足时返回空串 */
export function getGbTypeCode(channelId: string): string {
  return channelId && channelId.length >= 13 ? channelId.slice(10, 13) : "";
}

/** 是否报警相关通道（134 报警输入 / 135 报警输出）——此类通道无视频流，不可预览 */
export function isAlarmChannel(channelId: string): boolean {
  const code = getGbTypeCode(channelId);
  return code === "134" || code === "135";
}

/** 报警通道的 i18n 词条 key（非报警通道返回空串） */
export function getAlarmChannelTypeKey(channelId: string): "alarm_input" | "alarm_output" | "" {
  const code = getGbTypeCode(channelId);
  if (code === "134") return "alarm_input";
  if (code === "135") return "alarm_output";
  return "";
}
