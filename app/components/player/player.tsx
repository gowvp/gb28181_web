import type React from "react";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTranslation } from "react-i18next";
import logger from "~/lib/logger";
import { toastError } from "../xui/toast";
import WebRTCPlayer, { type WebRTCPlayerRef } from "./webrtc-player";

export type PlayerRef = {
  play: (link: string) => void;
  destroy: () => void;
};

interface PlayerProps {
  ref: React.RefObject<PlayerRef | null>;
  link?: string;
  /** 非 WebRTC 原生地址（ws-flv/rtsp/flv），桌面端 webrtc 失败时回退 libmpv 用 */
  nativeUrl?: string;
  /** 通道 ID（预留：codec 探测等） */
  channelId?: string;
}

// 为什么: WebRTC 是项目唯一保留的播放通道(低延迟+浏览器原生硬解),
// 其他协议仅作地址复制用, 不再内嵌播放器逻辑, 保持组件薄。
function isWebRTCLink(link: string): boolean {
  return /^webrtc:/i.test(link);
}

function Player({ ref, link, nativeUrl, channelId }: PlayerProps) {
  const webrtcRef = useRef<WebRTCPlayerRef>(null);
  const currentLinkRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState(false);
  const { t } = useTranslation("common");
  // 延迟显示加载动画，快速连接时避免闪烁
  const [showSpinner, setShowSpinner] = useState(false);
  const spinnerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (loading) {
      spinnerTimerRef.current = setTimeout(() => setShowSpinner(true), 1000);
    } else {
      if (spinnerTimerRef.current) {
        clearTimeout(spinnerTimerRef.current);
        spinnerTimerRef.current = null;
      }
      setShowSpinner(false);
    }
    return () => {
      if (spinnerTimerRef.current) {
        clearTimeout(spinnerTimerRef.current);
      }
    };
  }, [loading]);

  const play = useCallback((link: string) => {
    logger.info("Player ~ play ~ link:", link);
    if (!isWebRTCLink(link)) {
      toastError("当前仅支持 WebRTC 播放", {
        description: "其他协议请点击按钮复制地址, 用外部播放器观看",
      });
      return;
    }
    setLoading(true);
    setHint(false);
    currentLinkRef.current = link;
    webrtcRef.current?.play(link).catch((e) => {
      logger.error("Player ~ play failed:", e);
    });
  }, []);

  // link prop 变化时自动播放（声明式播放入口）：调用方的命令式 play() 可能在本组件
  // 挂载前执行（ref 尚为 null，可选链静默吞掉调用），link prop 是可靠的播放触发时机，
  // 覆盖首挂载场景；后续重播仍走命令式 play()。
  useEffect(() => {
    if (link) play(link);
  }, [link, play]);

  const destroy = useCallback(() => {
    logger.info("Player ~ destroy");
    currentLinkRef.current = null;
    setLoading(false);
    webrtcRef.current?.destroy();
  }, []);

  /** WebRTC track 到达后关闭加载动画 */
  const handleTrackReady = useCallback(() => {
    setLoading(false);
  }, []);

  /** WebRTC 协商失败：桌面端回退 libmpv 原生播放（H265 等 webrtc 载不了的编码），
   *  浏览器端显示引导遮罩（H265 浏览器 WebRTC 播不了，请用桌面端） */
  const handlePlayFailed = useCallback(() => {
    setLoading(false);
    const bridge = (window as unknown as { owlNativePlayer?: {
      play: (id: string, url: string) => Promise<unknown>;
    }}).owlNativePlayer;
    if (bridge && nativeUrl) {
      bridge
        .play("player-" + Math.random().toString(36).slice(2), nativeUrl)
        .then(() => setHint(false))
        .catch(() => setHint(true));
      return;
    }
    setHint(true);
  }, [nativeUrl]);

  useImperativeHandle(ref, () => ({ play, destroy }), [play, destroy]);

  return (
    <div className="min-w-full min-h-full rounded-lg bg-black relative">
      <div className="absolute inset-0">
        <WebRTCPlayer ref={webrtcRef} onTrackReady={handleTrackReady} onPlayFailed={handlePlayFailed} />
      </div>
      {showSpinner && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-lg z-10">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="w-8 h-8 text-white animate-spin" />
            <span className="text-white/80 text-sm">正在连接...</span>
          </div>
        </div>
      )}
      {hint && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 rounded-lg z-20 p-4">
          <div className="max-w-sm text-center text-[13px] leading-6 text-white/90">
            {t("player_play_failed_hint")}
          </div>
        </div>
      )}
    </div>
  );
}

export default Player;
