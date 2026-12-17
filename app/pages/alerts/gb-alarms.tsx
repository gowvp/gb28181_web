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

const { RangePicker } = DatePicker;
const PAGE_SIZE = 20;

// 报警方式（GB/T 28181-2022 A.2.5.3：1电话 2设备 3短信 4GPS 5视频 6设备故障 7其他）
const METHOD_KEYS: Record<string, string> = {
  "1": "alarm_method_phone",
  "2": "alarm_method_device",
  "3": "alarm_method_sms",
  "4": "alarm_method_gps",
  "5": "alarm_method_video",
  "6": "alarm_method_fault",
  "7": "alarm_method_other",
};

// 报警级别（1-一级警情 ~ 4-四级警情，1 最高）
const PRIORITY_KEYS: Record<string, string> = {
  "1": "alarm_level_1",
  "2": "alarm_level_2",
  "3": "alarm_level_3",
  "4": "alarm_level_4",
};
const PRIORITY_CLASSES: Record<string, string> = {
  "1": "bg-red-500/90 text-white",
  "2": "bg-orange-500/90 text-white",
  "3": "bg-yellow-500/90 text-black",
  "4": "bg-blue-500/90 text-white",
};

// 报警类型（取值随报警方式变化，标准 A.2.5.3）——key 为「方式_类型」
const TYPE_KEYS: Record<string, string> = {
  // 报警方式 2（设备报警）
  "2_1": "alarm_type_video_loss",
  "2_2": "alarm_type_tamper",
  "2_3": "alarm_type_disk_full",
  "2_4": "alarm_type_high_temp",
  "2_5": "alarm_type_low_temp",
  // 报警方式 5（视频报警）
  "5_1": "alarm_type_manual",
  "5_2": "alarm_type_motion",
  "5_3": "alarm_type_left_object",
  "5_4": "alarm_type_object_removal",
  "5_5": "alarm_type_line_crossing",
  "5_6": "alarm_type_intrusion",
  "5_7": "alarm_type_wrong_way",
  "5_8": "alarm_type_queue",
  "5_9": "alarm_type_flow",
  "5_10": "alarm_type_density",
  "5_11": "alarm_type_video_anomaly",
  "5_12": "alarm_type_fast_move",
  "5_13": "alarm_type_occlusion",
  // 报警方式 6（设备故障）
  "6_1": "alarm_type_disk_fault",
  "6_2": "alarm_type_fan_fault",
};

const SELECT_TRIGGER_CLASS =
  "h-8 min-w-[140px] w-auto rounded-full text-[13px] bg-white/55 backdrop-blur-[20px] backdrop-saturate-150 border-white/60 shadow-[0_1px_4px_rgba(0,0,0,0.08),inset_0_0.5px_0_rgba(255,255,255,0.7)] hover:bg-white/75";

/**
 * GB/T 28181-2022 9.4 报警事件列表（后端 GET /alarms）。
 * 与 AI 事件页（alerts.tsx 原内容）同属「告警」入口的两个 Tab 之一。
 */
export default function GbAlarmsView() {
  const { t } = useTranslation("common");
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
        start_at: timeRange[0]?.startOf("day").valueOf(),
        end_at: timeRange[1]?.endOf("day").valueOf(),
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
