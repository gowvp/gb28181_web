import { GET, PUT } from "~/service/config/http";

import type {
  FindMediaServersResponse,
  MediaEngineMode,
  MediaEngineStatus,
  MediaServer,
} from "./state.d";

export interface ReceiveAddresses {
  lan_ips: string[];
  public_ip?: string;
}

export async function getReceiveAddresses(initialization: boolean) {
  const path = initialization
    ? "/init/receive-addresses"
    : "/media_servers/receive-addresses";
  return (await GET<ReceiveAddresses>(path)).data;
}

export const findMediaServersKey = "findMediaServers";
// FindMediaServers 查询流媒体服务器列表
export async function FindMediaServers() {
  return await GET<FindMediaServersResponse>(`/media_servers`);
}

export async function EditMediaServer(id: string, data: object) {
  return await PUT<MediaServer>(`/media_servers/${id}`, data);
}

export const mediaEngineKey = ["mediaEngine"] as const;

// 单独读取运行状态，避免用媒体配置类型推断实际引擎。
export async function getMediaEngine() {
  return (await GET<MediaEngineStatus>("/media_engine")).data;
}

// 只在用户确认中断后调用，切换使用已有配置，不提交表单草稿。
export async function switchMediaEngine(mode: MediaEngineMode) {
  return (
    await PUT<MediaEngineStatus>("/media_engine", { mode, confirm: true })
  ).data;
}
