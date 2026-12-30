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

export type AlarmNotifyPolicy = {
  enabled: boolean;
  site: AlarmNotifyChannel;
  webhook: AlarmNotifyChannel;
  muted_types: string[];
  dedupe_seconds: number;
  quiet_start: string;
  quiet_end: string;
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
  return out;
}
