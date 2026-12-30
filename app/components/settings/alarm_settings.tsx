import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Checkbox,
  DatePicker,
  Input,
  InputNumber,
  Radio,
  Select,
  Switch,
} from "antd";
import dayjs from "dayjs";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toastSuccess } from "~/components/xui/toast";
import {
  METHOD_KEYS,
  PRIORITY_KEYS,
  TYPE_KEYS,
} from "~/pages/alerts/alarm-constants";
import {
  ALL_ALARM_PRIORITIES,
  type AlarmNotifyChannel,
  type AlarmNotifyPolicy,
  defaultAlarmNotifyPolicy,
  isValidRetentionDays,
  MAX_RETENTION_DAYS,
  parseAlarmNotifyPolicy,
  RETENTION_DAY_PRESETS,
  type RetentionMode,
} from "~/pages/alerts/alarm-notify-policy";
import {
  GetMetadata,
  getMetadataKey,
  SaveMetadata,
} from "~/service/api/metadata/metadata";
import { ErrorHandle } from "~/service/config/error";

export const ALARM_NOTIFY_POLICY_KEY = "gb_alarm_notify";

const TYPE_GROUPS = Object.keys(METHOD_KEYS).map((method) => ({
  method,
  typeKeys: Object.keys(TYPE_KEYS).filter((k) => k.startsWith(`${method}_`)),
}));

/**
 * 报警通知设置面板（设置 → 报警通知；告警页「通知设置」按钮直达）。
 * 策略存 metadatas.gb_alarm_notify：按 GB/T 28181-2022 报警级别分别控制
 * 站内弹窗（WebSocket）与 Webhook（设备推送机器人）通知，未勾选的级别静默。
 */
export default function AlarmSettings() {
  const { t } = useTranslation("common");
  const queryClient = useQueryClient();
  const [policy, setPolicy] = useState<AlarmNotifyPolicy>(
    defaultAlarmNotifyPolicy,
  );
  const [dirty, setDirty] = useState(false);
  const [customDays, setCustomDays] = useState(false);

  const { data, isFetching } = useQuery({
    queryKey: [getMetadataKey, ALARM_NOTIFY_POLICY_KEY],
    queryFn: () => GetMetadata(ALARM_NOTIFY_POLICY_KEY),
    retry: false,
  });

  useEffect(() => {
    if (dirty) return;
    if (data?.data?.ext !== undefined) {
      const parsed = parseAlarmNotifyPolicy(data.data.ext);
      setPolicy(parsed);
      setCustomDays(
        !(RETENTION_DAY_PRESETS as readonly number[]).includes(
          parsed.retention_days,
        ),
      );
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

  const levelOptions = useMemo(
    () =>
      ALL_ALARM_PRIORITIES.map((value) => ({
        value,
        label:
          value === "unknown"
            ? t("alarm_level_unknown")
            : t(PRIORITY_KEYS[value] ?? value),
      })),
    [t],
  );

  const setChannelPriorities = (
    channel: "site" | "webhook",
    values: string[],
  ) => {
    const next: AlarmNotifyChannel = { priorities: values };
    update(channel === "site" ? { site: next } : { webhook: next });
  };

  const today = dayjs().startOf("day");
  const beforeDay = policy.retention_before
    ? dayjs(policy.retention_before)
    : null;
  const retentionBeforeValid =
    !!beforeDay &&
    beforeDay.isValid() &&
    !beforeDay.startOf("day").isAfter(today);
  const retentionDaysValid = isValidRetentionDays(policy.retention_days);
  const retentionValid =
    policy.retention_mode === "off" ||
    (policy.retention_mode === "days"
      ? retentionDaysValid
      : retentionBeforeValid);

  const channelBlock = (channel: "site" | "webhook") => {
    const selected = policy[channel].priorities;
    return (
      <div key={channel} className="py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900">
          {channel === "site"
            ? t("alarm_notify_site")
            : t("alarm_notify_webhook")}
        </div>
        {channel === "webhook" && (
          <div className="text-xs text-gray-500 mt-0.5">
            {t("alarm_notify_webhook_precondition")}
          </div>
        )}
        <Checkbox.Group
          className="mt-2"
          value={selected}
          options={levelOptions}
          onChange={(vals) => setChannelPriorities(channel, vals.map(String))}
        />
        {selected.length === 0 && (
          <div className="text-xs text-amber-600 mt-1">
            {t("alarm_notify_levels_empty_hint")}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-medium">{t("alarm_notify_title")}</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          {t("alarm_notify_desc")}
        </p>
      </div>

      <div className="flex items-center justify-between py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900">
          {t("alarm_notify_enabled")}
        </div>
        <Switch
          checked={policy.enabled}
          onChange={(v) => update({ enabled: v })}
        />
      </div>

      {channelBlock("site")}
      {channelBlock("webhook")}

      <div className="py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900 mb-1">
          {t("alarm_notify_level_explain_title")}
        </div>
        <ul className="space-y-1 text-xs text-gray-500">
          {ALL_ALARM_PRIORITIES.map((level) => (
            <li key={level}>
              <span className="font-medium text-gray-700">
                {level === "unknown"
                  ? t("alarm_level_unknown")
                  : t(PRIORITY_KEYS[level] ?? level)}
              </span>
              {"："}
              {t(
                level === "unknown"
                  ? "alarm_level_unknown_desc"
                  : `alarm_level_${level}_desc`,
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900 mb-1">
          {t("alarm_notify_muted_types")}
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
                  const others = policy.muted_types.filter(
                    (k) => !k.startsWith(`${g.method}_`),
                  );
                  update({ muted_types: [...others, ...Array.from(set)] });
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900">
          {t("alarm_notify_dedupe_seconds")}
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
        <div className="text-sm font-medium text-gray-900 mb-2">
          {t("alarm_notify_quiet_hours")}
        </div>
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

      <div className="py-2 border-b border-slate-100">
        <div className="text-sm font-medium text-gray-900 mb-2">
          {t("alarm_notify_retention")}
        </div>
        <Radio.Group
          value={policy.retention_mode}
          onChange={(e) => {
            const mode = e.target.value as RetentionMode;
            if (mode === "before" && !policy.retention_before) {
              update({
                retention_mode: mode,
                retention_before: dayjs().format("YYYY-MM-DD"),
              });
            } else {
              update({ retention_mode: mode });
            }
          }}
        >
          <Radio value="days">{t("alarm_notify_retention_days")}</Radio>
          <Radio value="before">{t("alarm_notify_retention_before")}</Radio>
          <Radio value="off">{t("alarm_notify_retention_off")}</Radio>
        </Radio.Group>
        {policy.retention_mode === "days" && (
          <div className="flex items-center gap-2 mt-2">
            <Select
              style={{ width: 140 }}
              value={customDays ? "custom" : policy.retention_days}
              options={[
                ...RETENTION_DAY_PRESETS.map((days) => ({
                  value: days,
                  label: t("alarm_notify_retention_days_option", { days }),
                })),
                { value: "custom", label: t("alarm_notify_retention_custom") },
              ]}
              onChange={(v) => {
                if (v === "custom") {
                  setCustomDays(true);
                } else {
                  setCustomDays(false);
                  update({ retention_days: Number(v) });
                }
              }}
            />
            {customDays && (
              <InputNumber
                min={1}
                max={MAX_RETENTION_DAYS}
                value={policy.retention_days}
                onChange={(v) => update({ retention_days: Number(v ?? 1) })}
                addonAfter={t("alarm_notify_retention_days_unit")}
              />
            )}
          </div>
        )}
        {policy.retention_mode === "before" && (
          <div className="mt-2">
            <DatePicker
              value={retentionBeforeValid ? beforeDay : null}
              format="YYYY-MM-DD"
              disabledDate={(d) => !!d && d.startOf("day").isAfter(today)}
              onChange={(d) =>
                update({
                  retention_before: d ? d.format("YYYY-MM-DD") : "",
                })
              }
            />
          </div>
        )}
        <div className="text-xs text-gray-500 mt-2">
          {t("alarm_notify_retention_hint")}
        </div>
      </div>

      <div className="pt-1 flex items-center gap-2">
        <Button
          type="primary"
          loading={isPending || isFetching}
          disabled={!dirty || !retentionValid}
          onClick={() => save(policy)}
        >
          {t("alarm_notify_save")}
        </Button>
        {dirty && (
          <span className="text-xs text-amber-600">
            {t("alarm_notify_unsaved")}
          </span>
        )}
      </div>
    </div>
  );
}
