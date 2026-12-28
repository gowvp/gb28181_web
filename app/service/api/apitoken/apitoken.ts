import { DELETE, GET, POST } from "~/service/config/http";
import type {
  CreateAPITokenResponse,
  FindAPITokensResponse,
} from "./state";

export const findAPITokensKey = "findAPITokens";

/** 令牌列表（掩码 + 有效期 + 最后使用） */
export async function FindAPITokens() {
  return await GET<FindAPITokensResponse>("/api_tokens");
}

/** 创建令牌（明文仅本次返回） */
export async function CreateAPIToken(name: string, expires_at: string, ip_whitelist: string[]) {
  return await POST<CreateAPITokenResponse>("/api_tokens", { name, expires_at, ip_whitelist });
}

/** 作废令牌（保留记录） */
export async function RevokeAPIToken(id: number) {
  return await POST<unknown>(`/api_tokens/${id}/revoke`);
}

/** 永久删除令牌行（仅已作废令牌） */
export async function DeleteAPIToken(id: number) {
  return await DELETE<unknown>(`/api_tokens/${id}`);
}
