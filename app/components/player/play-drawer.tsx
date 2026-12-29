import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { ChevronDown, Copy, Loader2 } from "lucide-react";
import * as React from "react";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Player, { type PlayerRef } from "~/components/player/player";
import { AspectRatio } from "~/components/ui/aspect-ratio";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "~/components/ui/drawer";
import { Input } from "~/components/ui/input";
import { Tooltip } from "antd";
import { copy2Clipboard } from "~/components/util/copy";
import { PTZPanel } from "~/components/ptz-control/ptz-panel";
import { usePlayerLayout } from "~/hooks/use-player-layout";
import DeviceDetailView, {
  type DeviceDetailViewRef,
} from "~/pages/channels/device";
import { Play, StopPlay } from "~/service/api/channel/channel";
import { ErrorHandle } from "~/service/config/error";

export interface PlayDrawerRef {
  open: (item: any, options?: { hideSidebar?: boolean }) => void;
}

const PROTOCOLS_EXPANDED_KEY = "player_protocols_expanded";

// 播放区与菜单区各自保留同高顶隙，使圆角下方仍能看出左右分区。
const DRAWER_TOP_GAP = 17;
// 每次播放请求独立标识，防止同一通道切流或重新打开时复用旧媒体信息。
let nextPlayRequest = 0;

// 旧版国标通道可能没有协议字段，仍然允许选择码流。
function isGB28181Channel(type?: string) {
  return !type || type === "GB28181";
}

// 播放实时视频并展示当前通道的控制项和设备信息。
export default function PlayDrawer({
  ref,
}: {
  ref: React.RefObject<PlayDrawerRef | null>;
}) {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const deviceDetailRef = useRef<DeviceDetailViewRef>(null);
  const [actionBarPortal, setActionBarPortal] = useState<HTMLDivElement | null>(null);
  const [copiedProtocol, setCopiedProtocol] = useState<string | null>(null);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyLinkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showSidebar, setShowSidebar] = useState(true);
  const [currentChannelId, setCurrentChannelId] = useState<string>("");
  const activeChannelId = useRef("");
  const activePlayRequest = useRef(0);
  const [mediaInfoSession, setMediaInfoSession] = useState<number | null>(null);
  const [currentChannelDeviceId, setCurrentChannelDeviceId] = useState<string>("");
  const [currentChannelName, setCurrentChannelName] = useState<string>("");
  const [currentChannelExt, setCurrentChannelExt] = useState<any>(undefined);
  const [currentChannelType, setCurrentChannelType] = useState<string>("");
  const [currentChannelPtztype, setCurrentChannelPtztype] = useState<number>(0);
  const [selectedProtocol, setSelectedProtocol] = useState("WebRTC");
  const [streamNumber, setStreamNumber] = useState<0 | 1>(1);

  React.useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
      if (copyLinkTimeoutRef.current) {
        clearTimeout(copyLinkTimeoutRef.current);
      }
    };
  }, []);
  // 协议选择器收缩/展开状态 - 从 localStorage 读取，默认收缩
  const [protocolsExpanded, setProtocolsExpanded] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem(PROTOCOLS_EXPANDED_KEY) === "true";
    }
    return false;
  });

  // 切换协议展开状态并保存到 localStorage
  const toggleProtocolsExpanded = () => {
    const newValue = !protocolsExpanded;
    setProtocolsExpanded(newValue);
    localStorage.setItem(PROTOCOLS_EXPANDED_KEY, String(newValue));
  };

  // 使用布局计算 Hook（使用固定 footer 高度避免展开/收缩时视频位置变动）
  const layout = usePlayerLayout({
    headerHeight: DRAWER_TOP_GAP,
    fixedFooterHeight: 120, // 固定高度，无论展开收缩都保持视频位置一致
    sidebarWidth:
      showSidebar && typeof window !== "undefined" && window.innerWidth >= 640
        ? 311
        : 0,
  });

  // 播放功能
  // 为什么: WebRTC 端到端延迟最低(300~500ms), H.265 兼容浏览器优先走 WebRTC;
  // 不兼容的浏览器 WebRTCPlayer 内部会弹窗提示, 用户可手动切 FLV 兜底。
  const { mutate: playMutate, data: playData, isPending: playPending } = useMutation({
    // 切流时先停旧流，避免播放器继续使用同一通道的旧流。
    async mutationFn({ id, sn, switching, requestId }: { id: string; sn?: 0 | 1; switching?: boolean; requestId: number }) {
      if (switching) {
        await StopPlay(id);
        if (activeChannelId.current !== id || activePlayRequest.current !== requestId) return;
        playRef.current?.destroy();
        setLink("");
      }
      return Play(id, sn);
    },
    // 只更新正在查看的通道，防止旧请求覆盖新通道的播放地址。
    onSuccess(data, { id, sn, switching, requestId }) {
      if (!data || activeChannelId.current !== id || activePlayRequest.current !== requestId) return;
      const item = data.data.items[0];
      const preferred = item?.webrtc || item?.["ws-flv"] || item?.flv || "";
      setLink(preferred);
      setSelectedProtocol(preferred === item?.webrtc ? "WebRTC" : "WS-FLV");
      playRef.current?.play(preferred);
      if (switching && sn !== undefined) setStreamNumber(sn);
      // Play 返回后再查询；RTSP/FLV/WebRTC 共用当前媒体源。
      if (preferred) setMediaInfoSession(requestId);
    },
    onError: (error) => {
      ErrorHandle(error);
    },
  });

  const clearMediaInfo = useCallback(() => {
    activePlayRequest.current = ++nextPlayRequest;
    setMediaInfoSession(null);
  }, []);
  const startPlay = useCallback((input: { id: string; sn?: 0 | 1; switching?: boolean }) => {
    clearMediaInfo();
    playMutate({ ...input, requestId: activePlayRequest.current });
  }, [clearMediaInfo, playMutate]);

  React.useImperativeHandle(ref, () => ({
    open(item: any, options?: { hideSidebar?: boolean }) {
      console.log("打开播放详情，ID:", item.id);
      activeChannelId.current = item.id;
      setCurrentChannelId(item.id);
      setCurrentChannelDeviceId(item.channel_id || "");
      setCurrentChannelName(item.name || "");
      setCurrentChannelExt(item.ext);
      setCurrentChannelType(item.type || "");
      setCurrentChannelPtztype(item.ptztype ?? 0);

      if (options?.hideSidebar !== undefined) {
        setShowSidebar(!options.hideSidebar);
      } else {
        setShowSidebar(true);
      }

      // RTSP 类型通道需要触发播放请求才能启动拉流代理，无论 is_online 状态
      // 其他类型仅在线时才触发播放
      if (item.type === "RTSP" || item.is_online !== false) {
        const sn = isGB28181Channel(item.type) ? streamNumber : undefined;
        startPlay({ id: item.id, sn });
      } else {
        clearMediaInfo();
      }
      setOpen(true);

      if (item.did && !options?.hideSidebar) {
        setTimeout(() => {
          deviceDetailRef.current?.showDetail(item.did);
        }, 100);
      }
    },
  }));

  const [open, setOpen] = React.useState(false);

  const playRef = useRef<PlayerRef>(null);

  const [link, setLink] = useState("");

  const [selected] = useState(0);

  // 关闭弹窗，并销毁播放器
  const onOpenChange = (v: boolean) => {
    setOpen(v);
    if (!v) {
      activeChannelId.current = "";
      clearMediaInfo();
      playRef.current?.destroy();
    }
  };

  const getStream = () => {
    if (!playData || playPending) {
      return null;
    }
    if (playData && playData.data?.items.length <= selected) {
      return null;
    }
    return playData.data.items[selected];
  };

  /** 通道列表卡片点击：就地切换播放，不重新打开窗口 */
  const handleChannelSwitch = useCallback((channel: any) => {
    activeChannelId.current = channel.id;
    setCurrentChannelId(channel.id);
    setCurrentChannelDeviceId(channel.channel_id || "");
    setCurrentChannelName(channel.name || "");
    setCurrentChannelExt(channel.ext);
    setCurrentChannelType(channel.type || "");
    setCurrentChannelPtztype(channel.ptztype ?? 0);

    if (channel.type === "RTSP" || channel.is_online !== false) {
      const sn = isGB28181Channel(channel.type) ? streamNumber : undefined;
      startPlay({ id: channel.id, sn });
    } else {
      clearMediaInfo();
    }
  }, [clearMediaInfo, startPlay, streamNumber]);

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="h-[85vh] overflow-hidden border-0 shadow-[0_-4px_40px_rgba(0,0,0,0.12)] sm:h-[95vh]">
        <DrawerTitle className="sr-only">{currentChannelName || t("play")}</DrawerTitle>
        <DrawerDescription className="sr-only">{t("play")}</DrawerDescription>
        <div className="flex flex-col sm:flex-row h-full overflow-hidden">
          {/* 播放器内容区域 - 拆为黑底视频区 + 白底 footer，与 HTML 原型对齐 */}
          <div
            className="flex-1 flex flex-col min-w-0 bg-white overflow-y-auto sm:overflow-hidden"
            style={{ paddingTop: DRAWER_TOP_GAP }}
          >
            {/* 视频区域 - 黑底填充剩余空间，视频居中保持宽高比 */}
            <div
              className="flex-1 bg-black flex items-center justify-center min-h-0 overflow-hidden"
              style={{ paddingLeft: layout.containerStyle.paddingLeft, paddingRight: layout.containerStyle.paddingRight }}
            >
              <div style={layout.contentStyle} className="relative group">
                <AspectRatio ratio={16 / 9}>
                  <Player ref={playRef} link={link} />
                </AspectRatio>
              </div>
            </div>

            {/* 底部协议信息 - 白底全宽，独立于视频区域 */}
            <div
              className="w-full bg-white shrink-0"
              style={{ height: "120px", padding: "8px 16px 10px" }}
            >
              {/* 协议标签 - 点击展开/收缩整个底部区域 */}
              <div className="flex items-center min-h-6 mb-1.5">
                <button
                  type="button"
                  className="inline-flex h-6 w-[84px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-black/[0.06] bg-[#f5f5f7] px-2 text-[11px] font-semibold text-[#1d1d1f] transition-transform duration-200 hover:scale-105"
                  onClick={toggleProtocolsExpanded}
                >
                  {selectedProtocol}
                  <span
                    className={`ml-1 transition-transform duration-300 ${
                      protocolsExpanded ? "rotate-180" : "rotate-0"
                    }`}
                  >
                    <ChevronDown className="w-4 h-4" />
                  </span>
                </button>
                {isGB28181Channel(currentChannelType) && (
                  <div className="ml-1.5 inline-flex h-7 shrink-0 items-center rounded-full border border-black/[0.06] bg-[#f5f5f7] p-0.5">
                    {([0, 1] as const).map((sn) => (
                      <button
                        key={sn}
                        type="button"
                        aria-label={sn === 0 ? "主码流" : "子码流"}
                        aria-pressed={streamNumber === sn}
                        disabled={playPending}
                        onClick={() => {
                          if (sn !== streamNumber) {
                            startPlay({ id: currentChannelId, sn, switching: true });
                          }
                        }}
                        className={`h-6 rounded-full px-2.5 text-[11px] font-semibold disabled:cursor-wait ${
                          streamNumber === sn
                            ? "bg-[#1d1d1f] text-white shadow-sm"
                            : "text-[#8e8e93] hover:text-[#1d1d1f]"
                        }`}
                      >
                        {playPending && streamNumber === sn ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : sn === 0 ? "主" : "子"}
                      </button>
                    ))}
                  </div>
                )}
                <div ref={setActionBarPortal} className="ml-2 flex min-w-0 items-center gap-1.5" />
              </div>

              {/* 地址输入框和协议按钮 - 固定高度，通过 opacity 和 visibility 控制显隐 */}
              <div
                className={`transition-all duration-300 ease-in-out ${
                  protocolsExpanded
                    ? "opacity-100 visible"
                    : "opacity-0 invisible"
                }`}
              >
                <div className="relative mb-1.5">
                  <Input
                    className="h-8 w-full rounded-full border-black/[0.05] bg-[#f5f5f7] py-0 pr-9 font-mono text-[11px] md:text-[11px] text-[#6e6e73] shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                    readOnly
                    value={link}
                  />
                  <button
                    type="button"
                    aria-label="复制地址"
                    disabled={!link}
                    className={`absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-full transition-all duration-300 ease-out disabled:pointer-events-none disabled:opacity-40 cursor-pointer ${
                      copiedLink
                        ? "bg-[#1d1d1f] text-white shadow-xs scale-[1.05]"
                        : "text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]"
                    }`}
                    onClick={() => {
                      if (!link) return;
                      copy2Clipboard(link);
                      setCopiedLink(true);
                      if (copyLinkTimeoutRef.current) {
                        clearTimeout(copyLinkTimeoutRef.current);
                      }
                      copyLinkTimeoutRef.current = setTimeout(() => {
                        setCopiedLink(false);
                      }, 1000);
                    }}
                  >
                    {copiedLink ? (
                      <svg
                        className="w-3.5 h-3.5 shrink-0 animate-in zoom-in-75 duration-200"
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <defs>
                          <mask id="copy-check-mask-link">
                            <rect width="16" height="16" fill="white" />
                            <path
                              d="M4.5 8.2L6.8 10.5L11.5 5.5"
                              fill="none"
                              stroke="black"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </mask>
                        </defs>
                        <circle
                          cx="8"
                          cy="8"
                          r="8"
                          fill="white"
                          mask="url(#copy-check-mask-link)"
                        />
                      </svg>
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      name: "WebRTC",
                      addr: getStream()?.webrtc ?? "",
                      copy: false,
                    },
                    {
                      name: "FLV",
                      addr: getStream()?.flv ?? "",
                      copy: false,
                    },
                    {
                      name: "WS-FLV",
                      addr: getStream()?.["ws-flv"] ?? "",
                      copy: false,
                    },
                    {
                      name: "HLS",
                      addr: getStream()?.hls ?? "",
                      copy: true,
                    },
                    {
                      name: "RTMP",
                      addr: getStream()?.rtmp ?? "",
                      copy: true,
                    },
                    {
                      name: "RTSP",
                      addr: getStream()?.rtsp ?? "",
                      copy: true,
                    },
                  ].map((item) => {
                    const buttonElement = (
                      <button
                        key={item.name}
                        type="button"
                        className={`inline-flex h-6 items-center justify-center rounded-full border px-2.5 text-[10px] font-semibold tracking-wide transition-all duration-300 ease-out disabled:pointer-events-none disabled:opacity-50 ${
                          copiedProtocol === item.name
                            ? "bg-[#1d1d1f] border-[#1d1d1f] text-white shadow-[0_2px_8px_rgba(0,0,0,0.25)] scale-[1.02]"
                            : item.addr === link
                            ? "bg-[#1d1d1f] text-white border-[#1d1d1f] hover:bg-[#1d1d1f]/90 hover:text-white shadow-[0_1px_4px_rgba(0,0,0,0.12)]"
                            : "bg-[#f5f5f7] border-black/[0.06] text-[#6e6e73]"
                        }`}
                        disabled={!item.addr}
                        onClick={() => {
                          if (!item.addr) return;

                          if (item.copy === true) {
                            copy2Clipboard(item.addr);
                            setCopiedProtocol(item.name);
                            if (copyTimeoutRef.current) {
                              clearTimeout(copyTimeoutRef.current);
                            }
                            copyTimeoutRef.current = setTimeout(() => {
                              setCopiedProtocol(null);
                            }, 1000);
                            return;
                          }

                          playRef.current?.play(item.addr);
                          setLink(item.addr);
                          setSelectedProtocol(item.name);
                        }}
                      >
                        {item.copy &&
                          (copiedProtocol === item.name ? (
                            <svg
                              className="w-3.5 h-3.5 mr-1 shrink-0 animate-in zoom-in-75 duration-200"
                              viewBox="0 0 16 16"
                              aria-hidden="true"
                            >
                              <defs>
                                <mask id={`copy-check-mask-${item.name}`}>
                                  <rect width="16" height="16" fill="white" />
                                  <path
                                    d="M4.5 8.2L6.8 10.5L11.5 5.5"
                                    fill="none"
                                    stroke="black"
                                    strokeWidth="2.2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </mask>
                              </defs>
                              <circle
                                cx="8"
                                cy="8"
                                r="8"
                                fill="white"
                                mask={`url(#copy-check-mask-${item.name})`}
                              />
                            </svg>
                          ) : (
                            <Copy className="hidden sm:inline w-3.5 h-3.5 mr-1" />
                          ))}
                        {item.name}
                      </button>
                    );

                    return item.copy ? (
                      <Tooltip key={item.name} title="点击复制" mouseEnterDelay={0.15}>
                        {buttonElement}
                      </Tooltip>
                    ) : (
                      buttonElement
                    );
                  })}
                </div>
              </div>

            </div>

            {/* 移动端 PTZ 云台控制 - z-index 最高确保不被遮挡 */}
            {currentChannelId && (
              <div className="sm:hidden pb-4 mt-2 relative z-50">
                <PTZPanel
                  channelId={currentChannelId}
                  deviceType={currentChannelType || undefined}
                  ptztype={currentChannelPtztype}
                />
              </div>
            )}
          </div>

          {/* 设备详情/介绍 - 小屏幕时隐藏 */}
          {showSidebar && (
            <div
              className="hidden sm:block w-[311px] bg-[#f5f5f7] overflow-y-auto overflow-x-hidden border-l border-black/[0.06]"
              style={{ paddingTop: DRAWER_TOP_GAP }}
            >
              <DeviceDetailView
                ref={deviceDetailRef}
                actionBarPortal={actionBarPortal}
                channelId={currentChannelId}
                mediaInfoSession={open ? mediaInfoSession : null}
                mediaInfoPending={open && playPending}
                channelDeviceId={currentChannelDeviceId}
                channelName={currentChannelName}
                channelExt={currentChannelExt}
                channelType={currentChannelType}
                channelPtztype={currentChannelPtztype}
                onZoneSettings={() => {
                  if (!currentChannelId) return;
                  onOpenChange(false);
                  navigate(`/zones?cid=${encodeURIComponent(currentChannelId)}`);
                }}
                onChannelSwitch={handleChannelSwitch}
              />
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
