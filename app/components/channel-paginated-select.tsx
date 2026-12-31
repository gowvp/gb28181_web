import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Select } from "antd";
import { type UIEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FindChannels } from "~/service/api/channel/channel";
import type { ChannelItem } from "~/service/api/channel/state";
import { FindDevices, findDevicesKey } from "~/service/api/device/device";

const PAGE_SIZE = 20;

type ChannelOption = {
  value: string;
  label: string;
  deviceName: string;
  online: boolean;
  deviceOnline: boolean;
};

export type ChannelPaginatedSelectProps = {
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  /** 是否要求所属设备在线（设备侧历史录像来自 NVR/IPC 设备硬盘，只看设备本身是否在线） */
  requireOnlineDevice?: boolean;
};

function toOption(
  ch: ChannelItem,
  devices: Map<string, { name: string; online: boolean }>,
): ChannelOption {
  const dev = devices.get(ch.did);
  return {
    value: ch.id,
    label: ch.name || ch.channel_id || ch.id,
    deviceName: dev?.name || "",
    online: ch.is_online,
    deviceOnline: dev?.online ?? false,
  };
}

/**
 * 通道分页选择器：复用 GET /channels 的搜索与分页（每页 20 条），
 * 下拉滚动到底部按需加载下一页，避免一次性拉取/渲染所有设备的全部通道；
 * 保留首页预览接口 /devices/channels 每设备 5 条的限制。
 * 虚拟列表按两行选项实际行高（约 54px）配置，解决默认行高导致只显示约 5 项且无法滚动的问题。
 */
export default function ChannelPaginatedSelect({
  value,
  onChange,
  disabled,
  placeholder,
  requireOnlineDevice,
}: ChannelPaginatedSelectProps) {
  const { t } = useTranslation("common");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [search]);

  // 通道接口不带设备名称/在线状态，按设备 ID 映射；每 10 秒刷新设备在线状态，
  // 设备侧历史录像只能按所属 NVR/IPC 设备本身是否在线判断（子通道离线不阻止查询）
  const { data: devicesData } = useQuery({
    queryKey: [findDevicesKey, { page: 1, size: 500 }],
    queryFn: () => FindDevices({ page: 1, size: 500 }),
    staleTime: 5_000,
    refetchInterval: 10_000,
  });
  const devices = useMemo(() => {
    const map = new Map<string, { name: string; online: boolean }>();
    for (const dev of devicesData?.data?.items || []) {
      map.set(dev.id, {
        name: dev.ext?.name || dev.name || dev.device_id,
        online: dev.is_online,
      });
    }
    return map;
  }, [devicesData]);

  const channelsQuery = useInfiniteQuery({
    queryKey: ["channelPaginatedSelect", debouncedSearch],
    queryFn: async ({ pageParam }) => {
      const res = await FindChannels({
        page: pageParam,
        size: PAGE_SIZE,
        ...(debouncedSearch ? { key: debouncedSearch } : {}),
      });
      return res.data;
    },
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce(
        (sum, page) => sum + (page.items?.length || 0),
        0,
      );
      return loaded < lastPage.total ? allPages.length + 1 : undefined;
    },
    initialPageParam: 1,
    staleTime: 10_000,
  });

  const options = useMemo(() => {
    const seen = new Set<string>();
    const out: ChannelOption[] = [];
    for (const page of channelsQuery.data?.pages || []) {
      for (const ch of page.items || []) {
        if (seen.has(ch.id)) continue;
        seen.add(ch.id);
        out.push(toOption(ch, devices));
      }
    }
    return out;
  }, [channelsQuery.data, devices]);

  // 已选通道可能不在当前分页结果中（例如直接打开带 cid 的链接）；按 id 精确查询一次用于显示名称
  const selectedInOptions = useMemo(
    () => !!value && options.some((o) => o.value === value),
    [options, value],
  );
  const { data: selectedChannel } = useQuery({
    queryKey: ["channelPaginatedSelectSelected", value],
    queryFn: async () => {
      if (!value) return null;
      const res = await FindChannels({ page: 1, size: PAGE_SIZE, id: value });
      return res.data?.items?.find((ch) => ch.id === value) || null;
    },
    enabled: !!value && !selectedInOptions,
    staleTime: 30_000,
  });

  const selectedOption = useMemo(() => {
    const fromList = options.find((o) => o.value === value);
    if (fromList) return fromList;
    return selectedChannel ? toOption(selectedChannel, devices) : null;
  }, [options, selectedChannel, devices, value]);

  const handlePopupScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (
      el.scrollHeight - el.scrollTop - el.clientHeight < 40 &&
      channelsQuery.hasNextPage &&
      !channelsQuery.isFetchingNextPage
    ) {
      void channelsQuery.fetchNextPage();
    }
  };

  return (
    <Select
      disabled={disabled}
      value={value || undefined}
      loading={channelsQuery.isLoading || channelsQuery.isFetchingNextPage}
      onChange={(v: string) => {
        setSearch("");
        setDebouncedSearch("");
        onChange?.(v);
      }}
      onSearch={(v: string) => setSearch(v)}
      onPopupScroll={handlePopupScroll}
      placeholder={placeholder}
      showSearch
      filterOption={false}
      listHeight={360}
      listItemHeight={54}
      options={options.map((o) => ({
        value: o.value,
        label: o.label,
        deviceName: o.deviceName,
        online: o.online,
        deviceOnline: o.deviceOnline,
        disabled: requireOnlineDevice ? !o.deviceOnline : false,
      }))}
      labelRender={({ value: v }) =>
        selectedOption && selectedOption.value === v
          ? selectedOption.label
          : String(v ?? "")
      }
      optionRender={(o) => (
        <div className="flex flex-col py-1">
          <span className="font-medium text-gray-900">{o.label}</span>
          <span className="text-xs text-gray-400">
            {String(o.data.deviceName || "")}
            {!o.data.deviceOnline || !o.data.online ? ` · ${t("offline")}` : ""}
          </span>
        </div>
      )}
    />
  );
}
