import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { Cctv, Download, Film, Monitor } from "lucide-react";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { GlassButton } from "~/components/ui/glass-button";
import { GlassSegment } from "~/components/ui/glass-segment";
import { cn } from "~/lib/utils";
import { isAlarmChannel } from "~/lib/gb-channel-type";
import {
  FindDevicesChannels,
  findDevicesChannelsKey,
} from "~/service/api/device/device";
import type {
  ChannelItem,
  DeviceWithChannelsItem,
} from "~/service/api/device/state";

/**
 * 设备录像页 —— 通道列表
 *
 * 与「本地录像」（/playback）区分：本页查询的是设备（NVR/IPC）自身硬盘上的录像，
 * 通过 GB28181 RecordInfo / Playback / Download 信令获取，而非平台本地录制。
 */
export default function DeviceRecordingsView() {
  const { t } = useTranslation("common");
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: [findDevicesChannelsKey],
    queryFn: () => FindDevicesChannels({ page: 1, size: 100 }),
    refetchInterval: 10000,
  });

  const options: { label: string; value: string }[] = [
    { label: t("preview"), value: "/nchannels" },
    { label: t("recordings"), value: "/playback" },
    { label: t("device_recordings"), value: "/device-recording" },
    { label: t("management"), value: "/devices" },
  ];

  // 仅展示支持 GB28181 的设备（ONVIF/RTSP 暂无设备录像能力）
  const devices = (data?.data?.items || []).filter(
    (d) => !d.type || d.type === "GB28181",
  );

  return (
    <div className="min-h-screen bg-transparent p-6">
      <div className="mx-auto">
        <div className="mb-6 flex flex-row items-center gap-2">
          <GlassSegment
            options={options}
            value="/device-recording"
            onChange={(v) => navigate(v)}
          />
          <Link to="/gb/sip">
            <GlassButton>{t("access_info")}</GlassButton>
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {Array(2)
              .fill(0)
              .map((_, i) => (
                <div
                  key={i}
                  className="h-40 animate-pulse rounded-[24px] bg-white/40"
                />
              ))}
          </div>
        ) : devices.length === 0 ? (
          <EmptyState
            icon={<Film className="h-10 w-10 text-gray-300" />}
            title={t("no_gb28181_device")}
            desc={t("device_recordings_need_gb")}
          />
        ) : (
          <div className="space-y-3">
            {/* 说明条：解释与本地录像的区别 + 设备能力差异 */}
            <div className="rounded-2xl border border-amber-200/70 bg-amber-50/80 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
              {t("device_recordings_notice")}
            </div>

            {devices.map((device) => (
              <DeviceRecordCard key={device.id} device={device} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** 设备卡片：展示设备信息 + 通道列表，每通道提供「查询录像」入口 */
function DeviceRecordCard({ device }: { device: DeviceWithChannelsItem }) {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const [chKey, setChKey] = useState("");
  // 报警通道（GB28181 类型 134/135）无视频流与录像回放，不进列表
  const channels = (device.children || []).filter(
    (ch) => !isAlarmChannel(ch.channel_id),
  );
  const filteredChannels = chKey
    ? channels.filter(
        (c) =>
          (c.name || "").toLowerCase().includes(chKey.toLowerCase()) ||
          (c.channel_id || "").toLowerCase().includes(chKey.toLowerCase()),
      )
    : channels;

  return (
    <Card
      className="w-full rounded-[24px]"
      style={{
        background: "rgba(255, 255, 255, 0.65)",
        backdropFilter: "blur(40px)",
        WebkitBackdropFilter: "blur(40px)",
        border: "1px solid rgba(255, 255, 255, 0.6)",
        boxShadow:
          "0 8px 32px rgba(0,0,0,0.06), 0 2px 8px rgba(0,0,0,0.04), inset 0 1px 0 rgba(255,255,255,0.8)",
      }}
    >
      <CardHeader className="p-2 px-4">
        <div className="flex items-center gap-3">
          <Cctv
            className={cn(
              "h-6 w-6",
              device.is_online ? "text-gray-600" : "text-red-500",
            )}
          />
          <div className="min-w-0 flex-1">
            <CardTitle
              style={{
                fontSize: 16,
                fontWeight: 650,
                color: "#1d1d1f",
                fontFamily:
                  "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Helvetica Neue', sans-serif",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {device.ext?.name || device.name || t("unnamed_device")}
            </CardTitle>
            <div className="mt-1 flex items-center gap-2">
              <span style={{ fontSize: 12, color: "#8e8e93" }}>
                {device.device_id}
              </span>
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 font-medium",
                  device.is_online
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-gray-200 text-gray-600",
                )}
                style={{ fontSize: 11 }}
              >
                {device.is_online ? t("online") : t("offline")}
              </span>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="px-4 pb-4">
        {channels.length === 0 ? (
          <div className="py-3 text-center text-[13px] text-gray-400">
            {t("no_channels")}
          </div>
        ) : (
          <>
          <div className="mb-2">
            <input
              className="w-full rounded border border-gray-200 px-2 py-1 text-[12px]"
              placeholder={t("channel_search_placeholder")}
              value={chKey}
              onChange={(e) => setChKey(e.target.value)}
            />
          </div>
          <div className="max-h-72 divide-y divide-gray-200/60 overflow-y-auto">
            {filteredChannels.length === 0 ? (
              <div className="py-3 text-center text-[12px] text-gray-400">
                {t("channel_no_match")}
              </div>
            ) : (
              filteredChannels.map((ch) => (
              <ChannelRow
                key={ch.id}
                channel={ch}
                deviceOnline={device.is_online}
                onQuery={() =>
                  navigate(
                    `/device-recording/detail?cid=${encodeURIComponent(ch.id)}`,
                  )
                }
              />
              ))
            )}
          </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** 通道行：名称 + 国标编码 + 查询按钮 */
function ChannelRow({
  channel,
  deviceOnline,
  onQuery,
}: {
  channel: ChannelItem;
  deviceOnline: boolean;
  onQuery: () => void;
}) {
  const { t } = useTranslation("common");
  // 通道与设备均在线才可查询
  const usable = channel.is_online && deviceOnline;

  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <Monitor
          className={cn(
            "h-4 w-4 shrink-0",
            usable ? "text-gray-500" : "text-gray-300",
          )}
        />
        <div className="min-w-0">
          <div className="truncate text-[14px] font-medium text-gray-900">
            {channel.name || channel.channel_id || channel.id}
          </div>
          <div className="truncate text-[11px] text-gray-400">
            {channel.channel_id}
          </div>
        </div>
      </div>

      <GlassButton
        size="sm"
        variant={usable ? "default" : "ghost"}
        disabled={!usable}
        title={usable ? undefined : t("channel_offline_hint")}
        onClick={usable ? onQuery : undefined}
      >
        <Download className="mr-1 h-3.5 w-3.5" />
        {t("query_records")}
      </GlassButton>
    </div>
  );
}

function EmptyState({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[24px] border border-white/60 bg-white/40 py-16 backdrop-blur">
      {icon}
      <div className="mt-4 text-[15px] font-medium text-gray-700">{title}</div>
      <div className="mt-1 max-w-md text-center text-[13px] text-gray-500">
        {desc}
      </div>
    </div>
  );
}
