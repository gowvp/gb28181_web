/**
 * 令牌操作类别判定：与后端 ScopeGuard（owl internal/web/api/apitoken.go classOf）同逻辑。
 * 用于文档页接口行徽章与开发者页"各类别覆盖接口"清单，单一来源避免口径漂移。
 */
export type ScopeClass = "read" | "write" | "delete" | "action";

const RE_ACTION_POST =
  /^\/channels\/[^/]+\/(play|stop|record_mode)$|^\/channels\/[^/]+\/ptz\/|^\/channels\/[^/]+\/snapshot$|^\/channels\/[^/]+\/ai\/(enable|disable)$/;
const RE_READ_POST = /^\/channels\/[^/]+\/records$|^\/devices\/[^/]+\/catalog$/;

/** 请求 method+path → 所需操作类别（与后端一致） */
export function scopeOfClass(method: string, path: string): ScopeClass {
  if (method === "GET") return "read";
  if (method === "DELETE") return "delete";
  if (RE_ACTION_POST.test(path)) return "action";
  if (RE_READ_POST.test(path)) return "read";
  return "write";
}

/** 类别顺序（展示用） */
export const SCOPE_CLASSES: ScopeClass[] = ["read", "write", "delete", "action"];
