import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Checkbox, Input, InputNumber, Switch } from "antd";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toastSuccess } from "~/components/xui/toast";
import { ErrorHandle } from "~/service/config/error";
import {
  GetMetadata,
  getMetadataKey,
  SaveMetadata,
} from "~/service/api/metadata/metadata";
import {
  METHOD_KEYS,
  PRIORITY_KEYS,
  TYPE_KEYS,
} from "~/pages/alerts/alarm-constants";

export const ALARM_NOTIFY_POLICY_KEY = "gb_alarm_notify";

export type AlarmNotifyPolicy = {
  enabled: boolean;
  priorities: string[];
  muted_types: string[];
  dedupe_seconds: number;
  /** 是否启用历史告警自动清理（默认关闭；必须管理员显式开启，升级不删历史告警） */
  retention_enabled: boolean;
  retain_days: number;
  quiet_start: string;
  quiet_end: string;
};

const DEFAULT_POLICY: AlarmNotifyPolicy = {
  enabled: true,
  priorities: ["1", "2", "3", "4"],
  muted_types: [],
  dedupe_seconds: 10,
  retention_enabled: false,
  retain_days: 30,
  quiet_start: "",
  quiet_end: "",
};

/** 解析服务端 metadata.ext 里的策略 JSON，缺失字段回落默认（与后端 ParseNotifyPolicy 一致） */
export function parseAlarmNotifyPolicy(ext?: string): AlarmNotifyPolicy {
  if (!ext) return { ...DEFAULT_POLICY, priorities: [...DEFAULT_POLICY.priorities], muted_types: [] };
  try {
    const raw = JSON.parse(ext) as Partial<AlarmNotifyPolicy>;
    return {
      enabled: raw.enabled ?? DEFAULT_POLICY.enabled,
      priorities: raw.priorities ?? [...DEFAULT_POLICY.priorities],
      muted_types: raw.muted_types ?? [],
      dedupe_seconds: raw.dedupe_seconds ?? DEFAULT_POLICY.dedupe_seconds,
      retention_enabled: raw.retention_enabled ?? DEFAULT_POLICY.retention_enabled,
      retain_days: raw.retain_days ?? DEFAULT_POLICY.retain_days,
      quiet_start: raw.quiet_start ?? "",
      quiet_end: raw.quiet_end ?? "",
    };
  } catch {
    return { ...DEFAULT_POLICY, priorities: [...DEFAULT_POLICY.priorities], muted_types: [] };
  }
}

// 按报警方式分组后的可选类型（方式 2/5/6 才有扩展类型）
const TYPE_GROUPS = Object.keys(METHOD_KEYS).map((method) => ({
  method,
  typeKeys: Object.keys(TYPE_KEYS).filter((k) => k.startsWith(method + "_")),
}));

/**
 * 报警通知设置面板（设置 → 报警通知；告警页「通知设置」按钮直达）。
 * 策略存 metadatas.gb_alarm_notify：控制哪些级别/类型通知、同类合并窗口、免打扰时段与记录保留天数。
 * 注意：只影响 WebSocket 通知，报警记录始终入库。
 */
export default function AlarmSettings() {
  const { t } = useTranslation("common");
  const queryClient = useQueryClient();
  const [policy, setPolicy] = useState<AlarmNotifyPolicy>(DEFAULT_POLICY);
  const [dirty, setDirty] = useState(false);

  const { data, isFetching } = useQuery({
    queryKey: [getMetadataKey, ALARM_NOTIFY_POLICY_KEY],
    queryFn: () => GetMetadata(ALARM_NOTIFY_POLICY_KEY),
    retry: false,
  });

  useEffect(() => {
    if (dirty) return;
    if (data?.data?.ext !== undefined) {
      setPolicy(parseAlarmNotifyPolicy(data.data.ext));
    }
  }, [data, dirty]);

  const { mutate: save, isPending } = useMutation({
    mutationFn: (next: AlarmNotifyPolicy) =>
      SaveMetadata(ALARM_NOTIFY_POLICY_KEY, JSON.stringify(next)),
    onSuccess: () => {
      setDirty(false);
      toastSuccess(t("alarm_notify_saved"));
      queryClient.invalidateQueries({
        queryKey: [getMetadataKey, ALARM_NOTIFY_POLICY_KEY],
      });
    },
    onError: ErrorHandle,
  });

  const update = (patch: Partial<AlarmNotifyPolicy>) => {
    setDirty(true);
    setPolicy((prev) => ({ ...prev, ...patch }));
  };

  const typeTotal = useMemo(() => Object.keys(TYPE_KEYS).length, []);

  return (
    <div className="space-y-4">
      <h3 className="text-base font-medium">{t("alarm_notify_title")}</h3>
      <p className="text-xs text-slate-500">{t("alarm_notify_desc")}</p>

      <div className="flex items-center justify-between py-2 border-b border-slate-100">
        <div>
          <div className="text-sm font-medium text-gray-900">{t("alarm_notify_enabled")}</div>
          <div className="text-xs text-gray-500 mt-0.5">{t("alarm_notify_enabled_desc")}</div>
        </div>
        <Switch
          checked={policy.enabled}
          onChange={(v) => update({ enabled: v })}
        />
      </div>

      <div className="py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900 mb-1">{t("alarm_notify_levels")}</div>
        <div className="text-xs text-gray-500 mb-2">{t("alarm_notify_levels_desc")}</div>
        <Checkbox.Group
          value={policy.priorities}
          options={Object.entries(PRIORITY_KEYS).map(([value, key]) => ({
            label: t(key),
            value,
          }))}
          onChange={(vals) => update({ priorities: vals.map(String) })}
        />
      </div>

      <div className="py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900 mb-1">{t("alarm_notify_muted_types")}</div>
        <div className="text-xs text-gray-500 mb-2">
          {t("alarm_notify_muted_types_desc", { total: typeTotal })}
        </div>
        <div className="max-h-56 overflow-y-auto pr-1 space-y-2 rounded-lg border border-slate-100 p-2 bg-slate-50/60">
          {TYPE_GROUPS.filter((g) => g.typeKeys.length > 0).map((g) => (
            <div key={g.method}>
              <div className="text-[11px] font-semibold text-slate-500 mb-1">
                {t(METHOD_KEYS[g.method])}
              </div>
              <Checkbox.Group
                value={policy.muted_types}
                options={g.typeKeys.map((k) => ({
                  label: t(TYPE_KEYS[k]),
                  value: k,
                }))}
                onChange={(vals) => {
                  const set = new Set(vals.map(String));
                  const others = policy.muted_types.filter((k) => !k.startsWith(g.method + "_"));
                  update({ muted_types: [...others, ...Array.from(set)] });
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between py-2 border-b border-slate-100">
        <div>
          <div className="text-sm font-medium text-gray-900">{t("alarm_notify_dedupe_seconds")}</div>
          <div className="text-xs text-gray-500 mt-0.5">{t("alarm_notify_dedupe_seconds_desc")}</div>
        </div>
        <InputNumber
          min={0}
          max={3600}
          value={policy.dedupe_seconds}
          onChange={(v) => update({ dedupe_seconds: Number(v ?? 0) })}
          style={{ width: 110 }}
        />
      </div>

      <div className="py-2 border-b border-slate-100">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-medium text-gray-900">{t("alarm_notify_retention_enabled")}</div>
            <div className="text-xs text-gray-500 mt-0.5">{t("alarm_notify_retention_enabled_desc")}</div>
          </div>
          <Switch
            checked={policy.retention_enabled}
            onChange={(v) => update({ retention_enabled: v })}
          />
        </div>
        {policy.retention_enabled && (
          <div className="flex items-center justify-between mt-2">
            <div>
              <div className="text-sm font-medium text-gray-900">{t("alarm_notify_retain_days")}</div>
              <div className="text-xs text-gray-500 mt-0.5">{t("alarm_notify_retain_days_desc")}</div>
            </div>
            <InputNumber
              min={1}
              max={3650}
              value={policy.retain_days}
              onChange={(v) => update({ retain_days: Number(v ?? 30) })}
              style={{ width: 110 }}
            />
          </div>
        )}
      </div>

      <div className="py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900 mb-1">{t("alarm_notify_quiet_hours")}</div>
        <div className="text-xs text-gray-500 mb-2">{t("alarm_notify_quiet_hours_desc")}</div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="22:00"
            value={policy.quiet_start}
            onChange={(e) => update({ quiet_start: e.target.value })}
            style={{ width: 100 }}
          />
          <span className="text-slate-400">-</span>
          <Input
            placeholder="07:00"
            value={policy.quiet_end}
            onChange={(e) => update({ quiet_end: e.target.value })}
            style={{ width: 100 }}
          />
        </div>
      </div>

      <div className="pt-1 flex items-center gap-2">
        <Button
          type="primary"
          loading={isPending || isFetching}
          disabled={!dirty}
          onClick={() => save(policy)}
        >
          {t("alarm_notify_save")}
        </Button>
        {dirty && <span className="text-xs text-amber-600">{t("alarm_notify_unsaved")}</span>}
      </div>
    </div>
  );
}
