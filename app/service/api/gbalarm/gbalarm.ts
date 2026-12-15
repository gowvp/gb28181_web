import { GET } from "~/service/config/http";
import type { FindGBAlarmsParams, FindGBAlarmsResponse } from "./state";

export const findGBAlarmsKey = "findGBAlarms";

/** 查询 GB/T 28181-2022 9.4 报警事件（后端 GET /alarms，分页+过滤） */
export async function FindGBAlarms(params: FindGBAlarmsParams) {
  return await GET<FindGBAlarmsResponse>("/alarms", params);
}
