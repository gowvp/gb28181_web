import { queryOptions } from "@tanstack/react-query";
import { GetMediaInfo, getMediaInfoKey } from "~/service/api/channel/channel";

// 每次 Play 都有独立会话，即使主子码流使用同一通道 ID。
export function mediaInfoQuery(channelId: string, session: number | null) {
  return queryOptions({
    queryKey: [getMediaInfoKey, channelId, session],
    queryFn: ({ signal }) => GetMediaInfo(channelId, signal),
    enabled: !!channelId && session !== null,
    // Play 可能先于媒体轨道就绪返回，短暂重试，不持续轮询。
    retry: (failureCount, error) => {
      const status = (error as { response?: { status?: number } }).response?.status;
      return failureCount < 4 && status !== 401 && status !== 403;
    },
    retryDelay: (attempt) => Math.min(500 * 2 ** attempt, 2000),
    refetchOnWindowFocus: false,
  });
}
