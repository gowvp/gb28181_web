/**
 * 平台 API 访问令牌（后端 api_tokens 表）。
 * 独立于登录 JWT，供脚本/集成调用方使用；列表仅返回掩码，明文仅创建时返回一次。
 * scopes 为操作类别组合（read/write/delete/action）；空=legacy 全类别兼容。
 * 响应为平台信封结构 {code, data, msg}。
 */
export type APITokenItem = {
  id: number;
  name: string;
  /** 掩码令牌（如 owl-abcd****wxyz） */
  token_masked: string;
  /** 操作类别组合；空数组=legacy 全类别 */
  scopes: string[];
  /** 调用量累计 */
  call_count: number;
  /** 最后一次使用时间（null=从未使用） */
  last_used_at: string | null;
  created_at: string;
  /** 是否已作废 */
  revoked: boolean;
};

export type FindAPITokensResponse = {
  code: number;
  data: { items: APITokenItem[] };
  msg: string;
};

export type CreateAPITokenResponse = {
  code: number;
  data: { id: number; name: string; token: string; scopes: string[] };
  msg: string;
};
