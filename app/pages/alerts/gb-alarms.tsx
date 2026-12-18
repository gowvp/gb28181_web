import { useQuery } from "@tanstack/react-query";
import { DatePicker, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { RefreshCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "~/components/ui/badge";
import { GlassButton } from "~/components/ui/glass-button";
import { formatDate } from "~/components/util/date";
import { cn } from "~/lib/utils";
import { FindDevices, findDevicesKey } from "~/service/api/device/device";
import { FindGBAlarms, findGBAlarmsKey } from "~/service/api/gbalarm/gbalarm";
import type { GBAlarm } from "~/service/api/gbalarm/state";
import { useSettings } from "~/components/settings/settings_context";
import { BellRing } from "lucide-react";
import {
  METHOD_KEYS,
  PRIORITY_KEYS,
  PRIORITY_CLASSES,
  TYPE_KEYS,
} from "./alarm-constants";

const { RangePicker } = DatePicker;
const PAGE_SIZE = 20;

const SELECT_TRIGGER_CLASS =
  "h-8 min-w-[140px] w-auto rounded-full text-[13px] bg-white/55 backdrop-blur-[20px] backdrop-saturate-150 border-white/60 shadow-[0_1px_4px_rgba(0,0,0,0.08),inset_0_0.5px_0_rgba(255,255,255,0.7)] hover:bg-white/75";

/**
 * GB/T 28181-2022 9.4 报警事件列表（后端 GET /alarms）。
 * 与 AI 事件页（alerts.tsx 原内容）同属「告警」入口的两个 Tab 之一。
 */
export default function GbAlarmsView() {
  const { t } = useTranslation("common");
  const { openSettings } = useSettings();
  const [page, setPage] = useState(1);
  const [deviceFilter, setDeviceFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [timeRange, setTimeRange] = useState<
    [import("dayjs").Dayjs | null, import("dayjs").Dayjs | null]
  >([null, null]);

  // 设备列表：名称解析 + 筛选选项
  const { data: devicesData } = useQuery({
    queryKey: [findDevicesKey, { page: 1, size: 500 }],
    queryFn: () => FindDevices({ page: 1, size: 500 }),
  });
  const devices = devicesData?.data?.items || [];
  const deviceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of devices) map.set(d.device_id, d.name || d.device_id);
    return map;
  }, [devices]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      findGBAlarmsKey,
      page,
      deviceFilter,
      methodFilter,
      priorityFilter,
      timeRange[0]?.valueOf(),
      timeRange[1]?.valueOf(),
    ],
    queryFn: () =>
      FindGBAlarms({
        page,
        size: PAGE_SIZE,
        device_id: deviceFilter || undefined,
        alarm_method: methodFilter || undefined,
        alarm_priority: priorityFilter || undefined,
        start_ms: timeRange[0]?.startOf("day").valueOf(),
        end_ms: timeRange[1]?.endOf("day").valueOf(),
      }),
  });

  const alarms = data?.data?.items || [];
  const total = data?.data?.total || 0;

  const columns: ColumnsType<GBAlarm> = [
    {
      title: t("alarm_time"),
      dataIndex: "alarm_time",
      key: "alarm_time",
      render: (v: string) => v || "-",
    },
    {
      title: t("alarm_device"),
      dataIndex: "device_id",
      key: "device_id",
      render: (v: string) => deviceNameMap.get(v) || v,
    },
    {
      title: t("alarm_priority"),
      dataIndex: "alarm_priority",
      key: "alarm_priority",
      render: (v: string) =>
        v ? (
          <Badge variant="secondary" className={PRIORITY_CLASSES[v] || ""}>
            {t(PRIORITY_KEYS[v] || "")}
          </Badge>
        ) : (
          "-"
        ),
    },
    {
      title: t("alarm_method"),
      dataIndex: "alarm_method",
      key: "alarm_method",
      render: (v: string) => (v ? t(METHOD_KEYS[v] || "") : "-"),
    },
    {
      title: t("alarm_type"),
      key: "alarm_type",
      render: (_, record) => {
        if (!record.alarm_type) return "-";
        const key = TYPE_KEYS[record.alarm_method + "_" + record.alarm_type];
        return key ? t(key) : record.alarm_type;
      },
    },
    {
      title: t("alarm_type_param"),
      key: "alarm_type_param",
      render: (_, record) => record.alarm_type_param || "-",
    },
    {
      title: t("alarm_description"),
      key: "alarm_description",
      render: (_, record) => record.alarm_description || "-",
    },
    {
      title: t("alarm_location"),
      key: "location",
      render: (_, record) =>
        record.longitude || record.latitude
          ? (record.longitude || "-") + ", " + (record.latitude || "-")
          : "-",
    },
    { title: t("alarm_sn"), dataIndex: "sn", key: "sn" },
    {
      title: t("alarm_received_at"),
      dataIndex: "created_at",
      key: "created_at",
      render: (v: string) => formatDate(v),
    },
  ];

  return (
    <div className="h-full flex flex-col p-4 sm:p-6">
      {/* 筛选栏 — 与 AI 事件页同风格 */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select
          value={deviceFilter || "__all__"}
          onValueChange={(v) => {
            setDeviceFilter(v === "__all__" ? "" : v);
            setPage(1);
          }}
        >
          <SelectTrigger className={SELECT_TRIGGER_CLASS}>
            <SelectValue placeholder={t("filter_device")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">{t("all_devices")}</SelectItem>
            {devices.map((d) => (
              <SelectItem key={d.id} value={d.device_id}>
                {d.name || d.device_id}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={methodFilter || "__all__"}
          onValueChange={(v) => {
            setMethodFilter(v === "__all__" ? "" : v);
            setPage(1);
          }}
        >
          <SelectTrigger className={SELECT_TRIGGER_CLASS}>
            <SelectValue placeholder={t("alarm_method")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">{t("all_alarm_methods")}</SelectItem>
            {Object.entries(METHOD_KEYS).map(([value, key]) => (
              <SelectItem key={value} value={value}>
                {t(key)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={priorityFilter || "__all__"}
          onValueChange={(v) => {
            setPriorityFilter(v === "__all__" ? "" : v);
            setPage(1);
          }}
        >
          <SelectTrigger className={SELECT_TRIGGER_CLASS}>
            <SelectValue placeholder={t("alarm_priority")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">{t("all_alarm_levels")}</SelectItem>
            {Object.entries(PRIORITY_KEYS).map(([value, key]) => (
              <SelectItem key={value} value={value}>
                {t(key)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <RangePicker
          className="rounded-full bg-white/55 backdrop-blur-[20px] border-white/60"
          value={timeRange}
          onChange={(v) => {
            setTimeRange(v || [null, null]);
            setPage(1);
          }}
        />

        <GlassButton onClick={() => refetch()}>
          <RefreshCcw className={cn("w-3.5 h-3.5", isFetching && "animate-spin")} />
          {t("refresh")}
        </GlassButton>

        <GlassButton onClick={() => openSettings("alarm")}>
          <BellRing className="w-3.5 h-3.5" />
          {t("alarm_notify_settings")}
        </GlassButton>
      </div>

      <Table<GBAlarm>
        rowKey="id"
        loading={isLoading}
        dataSource={alarms}
        columns={columns}
        size="middle"
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total,
          onChange: (p) => setPage(p),
          showSizeChanger: false,
          showTotal: (count) => t("total_items") + " " + count,
        }}
        locale={{ emptyText: t("no_alarms") }}
      />
    </div>
  );
}
