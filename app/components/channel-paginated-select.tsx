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
};

export type ChannelPaginatedSelectProps = {
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  /** 离线通道是否禁用选择（设备录像页只允许选在线通道） */
  disableOffline?: boolean;
};

function toOption(
  ch: ChannelItem,
  deviceNames: Map<string, string>,
): ChannelOption {
  return {
    value: ch.id,
    label: ch.name || ch.channel_id || ch.id,
    deviceName: deviceNames.get(ch.did) || "",
    online: ch.is_online,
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
  disableOffline,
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

  // 通道接口不带设备名称，按设备 ID 映射名称；只取设备基础信息（不含通道列表）
  const { data: devicesData } = useQuery({
    queryKey: [findDevicesKey, { page: 1, size: 500 }],
    queryFn: () => FindDevices({ page: 1, size: 500 }),
    staleTime: 30_000,
  });
  const deviceNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const dev of devicesData?.data?.items || []) {
      map.set(dev.id, dev.ext?.name || dev.name || dev.device_id);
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
        out.push(toOption(ch, deviceNames));
      }
    }
    return out;
  }, [channelsQuery.data, deviceNames]);

  // 已选通道可能不在当前分页结果中（例如直接打开带 cid 的链接）；按 id 精确查询一次用于显示名称
  const selectedInOptions = useMemo(
    () => !!value && options.some((o) => o.value === value),
    [options, value],
  );
  const { data: selectedChannel } = useQuery({
    queryKey: ["channelPaginatedSelectSelected", value],
    queryFn: async () => {
      if (!value) return null;
      const res = await FindChannels({ page: 1, size: PAGE_SIZE, key: value });
      return res.data?.items?.find((ch) => ch.id === value) || null;
    },
    enabled: !!value && !selectedInOptions,
    staleTime: 30_000,
  });

  const selectedOption = useMemo(() => {
    const fromList = options.find((o) => o.value === value);
    if (fromList) return fromList;
    return selectedChannel ? toOption(selectedChannel, deviceNames) : null;
  }, [options, selectedChannel, deviceNames, value]);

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
        disabled: disableOffline ? !o.online : false,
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
            {!o.data.online ? ` · ${t("offline")}` : ""}
          </span>
        </div>
      )}
    />
  );
}
