/**
 * 平台 API 访问令牌（后端 api_tokens 表）。
 * 独立于登录 JWT，供脚本/集成调用方使用；列表仅返回掩码，明文仅创建时返回一次。
 * v1.6.0 起直接返回实体或列表。
 */
export type APITokenItem = {
  id: number;
  name: string;
  /** 掩码令牌（如 owl-abcd****wxyz） */
  token_masked: string;
  expires_at: string | null;
  ip_whitelist: string[];
  expired: boolean;
  /** 最后一次使用时间（null=从未使用） */
  last_used_at: string | null;
  created_at: string;
  /** 是否已作废 */
  revoked: boolean;
};

export type FindAPITokensResponse = {
  items: APITokenItem[];
  total: number;
};

export type CreateAPITokenResponse = {
  id: number;
  name: string;
  token: string;
};
