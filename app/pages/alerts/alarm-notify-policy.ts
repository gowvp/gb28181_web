/**
 * GB28181 报警通知策略（存于 metadata `gb_alarm_notify`，与后端
 * internal/core/gbalarm/policy.go 的 NotifyPolicy 结构一一对应）。
 *
 * 站内弹窗（site）与 Webhook（webhook）各自按报警级别（1~4 与未分级 unknown）通知，
 * 未勾选的级别静默；报警记录始终全部入库，此策略只影响通知。
 */
export type AlarmNotifyChannel = {
  /** 允许通知的报警级别（"1"~"4" 与 "unknown"）；空数组表示该通道不通知任何级别 */
  priorities: string[];
};

export type RetentionMode = "off" | "days" | "before";

export const RETENTION_DAY_PRESETS = [7, 30, 90, 100, 180, 365] as const;

export type AlarmNotifyPolicy = {
  enabled: boolean;
  site: AlarmNotifyChannel;
  webhook: AlarmNotifyChannel;
  muted_types: string[];
  dedupe_seconds: number;
  quiet_start: string;
  quiet_end: string;
  /** 历史告警清理：off 关闭 / days 保留最近 N 天 / before 清理指定日期 00:00 之前 */
  retention_mode: RetentionMode;
  retention_days: number;
  /** YYYY-MM-DD（retention_mode=before 生效） */
  retention_before: string;
};

/** 报警级别（含未分级）；与后端 gbalarm.AllPriorities() 保持一致 */
export const ALL_ALARM_PRIORITIES = ["1", "2", "3", "4", "unknown"] as const;

export function defaultAlarmNotifyPolicy(): AlarmNotifyPolicy {
  return {
    enabled: true,
    site: { priorities: [...ALL_ALARM_PRIORITIES] },
    webhook: { priorities: [...ALL_ALARM_PRIORITIES] },
    muted_types: [],
    dedupe_seconds: 10,
    quiet_start: "",
    quiet_end: "",
    // 默认不自动清理：必须在设置中显式选择清理模式
    retention_mode: "off",
    retention_days: 100,
    retention_before: "",
  };
}

function parsePriorities(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  return v.filter((x): x is string => typeof x === "string");
}

/**
 * 解析 metadata.ext 中的策略 JSON：逐字段合并（缺失字段沿用默认值），
 * 兼容旧版顶层 priorities（按站内级别读取）；非法 JSON 回落默认。
 */
export function parseAlarmNotifyPolicy(ext?: string): AlarmNotifyPolicy {
  const out = defaultAlarmNotifyPolicy();
  if (!ext || ext.trim() === "" || ext.trim() === "{}") return out;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(ext);
  } catch {
    return out;
  }
  if (!raw || typeof raw !== "object") return out;
  if (typeof raw.enabled === "boolean") out.enabled = raw.enabled;
  const legacy = parsePriorities(raw.priorities);
  if (legacy) out.site.priorities = legacy;
  const site = raw.site as { priorities?: unknown } | undefined;
  if (site && typeof site === "object") {
    const p = parsePriorities(site.priorities);
    if (p) out.site.priorities = p;
  }
  const webhook = raw.webhook as { priorities?: unknown } | undefined;
  if (webhook && typeof webhook === "object") {
    const p = parsePriorities(webhook.priorities);
    if (p) out.webhook.priorities = p;
  }
  if (Array.isArray(raw.muted_types)) {
    out.muted_types = raw.muted_types.filter(
      (x): x is string => typeof x === "string",
    );
  }
  if (typeof raw.dedupe_seconds === "number") {
    out.dedupe_seconds = Math.max(0, raw.dedupe_seconds);
  }
  if (typeof raw.quiet_start === "string") out.quiet_start = raw.quiet_start;
  if (typeof raw.quiet_end === "string") out.quiet_end = raw.quiet_end;
  const mode = raw.retention_mode;
  if (mode === "off" || mode === "days" || mode === "before") {
    out.retention_mode = mode;
  } else if (typeof raw.retention_enabled === "boolean") {
    // 兼容旧版 retention_enabled/retain_days
    if (raw.retention_enabled) {
      const days =
        typeof raw.retain_days === "number" && raw.retain_days > 0
          ? raw.retain_days
          : out.retention_days;
      if (days > 0) {
        out.retention_mode = "days";
        out.retention_days = days;
      } else {
        out.retention_mode = "off";
      }
    } else {
      out.retention_mode = "off";
    }
  }
  if (typeof raw.retention_days === "number" && raw.retention_days > 0) {
    out.retention_days = Math.min(
      3650,
      Math.max(1, Math.floor(raw.retention_days)),
    );
  }
  if (typeof raw.retention_before === "string")
    out.retention_before = raw.retention_before;
  return out;
}
