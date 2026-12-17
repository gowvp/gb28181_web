import { DELETE, GET, POST } from "~/service/config/http";
import type {
  CreateAPITokenResponse,
  FindAPITokensResponse,
} from "./state";

export const findAPITokensKey = "findAPITokens";

/** 令牌列表（掩码 + scopes + 调用量 + 最后使用） */
export async function FindAPITokens() {
  return await GET<FindAPITokensResponse>("/api_tokens");
}

/** 创建令牌（scopes 操作类别多选，默认 read；明文仅本次返回） */
export async function CreateAPIToken(name: string, scopes: string[]) {
  return await POST<CreateAPITokenResponse>("/api_tokens", { name, scopes });
}

export type APITokenMutationResponse = {
  code: number;
  msg: string;
  data?: { id?: number | string };
};

/** 作废令牌（保留行以留存统计） */
export async function RevokeAPIToken(id: number) {
  return await POST<APITokenMutationResponse>(`/api_tokens/${id}/revoke`);
}

/** 永久删除令牌行（仅已作废令牌） */
export async function DeleteAPIToken(id: number) {
  return await DELETE<APITokenMutationResponse>(`/api_tokens/${id}`);
}
