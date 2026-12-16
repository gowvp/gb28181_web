import { Outlet } from "react-router";
import { Bell, BookOpen, Cctv, Home, MonitorUp, Waypoints } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import VersionUpdateModal, {
  isVersionIgnored,
} from "~/components/version/version_update_modal";
import logger from "~/lib/logger";
import { getUserInfo } from "~/service/api/user/user";
import type { CheckVersionResponse } from "~/service/api/version/state";
import { checkVersion } from "~/service/api/version/version";
import { TopMenu } from "./top_menu";

const VERSION_CHECKED_KEY = "GOWVP_VERSION_CHECKED_SESSION";

// 菜单数据（从app_sidebar.tsx复制）
function useNavigationData() {
  const { t } = useTranslation("common");

  const userInfo = getUserInfo();
  return {
    user: {
      name: userInfo?.username || t("app_name"),
      email: t("app_title"),
      avatar: "./assets/imgs/bg.avif",
    },
    projects: [
      {
        name: t("quick_desktop"),
        url: "/desktop",
        icon: Home,
      },
      {
        name: t("gb_channel"),
        url: "/nchannels",
        icon: Cctv,
        // /channels, /devices, /playback, /zones, /device-recording 都属于通道管理下的子路由，应激活此菜单项
        activePaths: [
          "/nchannels",
          "/channels",
          "/devices",
          "/playback",
          "/zones",
          "/gb/sip",
          "/device-recording",
          "/device-recording/detail",
        ],
      },
      {
        name: t("alerts"),
        url: "/alerts",
        icon: Bell,
      },
      {
        name: t("api_docs"),
        url: "/api-docs",
        icon: BookOpen,
      },
      {
        name: t("rtmp_stream"),
        url: "/rtmps",
        icon: MonitorUp,
      },
      {
        name: t("rtsp_proxy"),
        url: "/rtsps",
        icon: Waypoints,
      },
    ],
  };
}

export default function Page() {
  const navigationData = useNavigationData();
  const [versionInfo, setVersionInfo] = useState<CheckVersionResponse | null>(
    null,
  );
  // 防止竞态条件：确保组件卸载后不再更新状态
  const isMountedRef = useRef(true);

  // 每次登录仅检查一次版本（使用 sessionStorage）
  useEffect(() => {
    isMountedRef.current = true;

    const hasChecked = sessionStorage.getItem(VERSION_CHECKED_KEY);
    if (hasChecked) {
      return;
    }

    const checkForUpdates = async () => {
      try {
        const result = await checkVersion();

        // 组件已卸载时不更新状态
        if (!isMountedRef.current) {
          logger.info("版本检查完成，但组件已卸载，跳过状态更新");
          return;
        }

        logger.info("版本检查结果:", result);

        // 请求成功后才标记为已检查
        sessionStorage.setItem(VERSION_CHECKED_KEY, "true");

        // 如果有新版本且该版本未被忽略，则显示更新弹窗
        if (result.has_new_version && !isVersionIgnored(result.new_version)) {
          setVersionInfo(result);
        }
      } catch (error) {
        // 版本检查失败不做任何提示，静默处理
        // 注意：失败时不标记 sessionStorage，下次会重试
        logger.error("版本检查失败:", error);
      }
    };

    checkForUpdates();

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  return (
    <div
      className="flex flex-col h-screen overflow-hidden"
      style={{
        background:
          "linear-gradient(135deg, #f5f5f7 0%, #e8e8ed 50%, #f0f0f2 100%)",
      }}
    >
      {/* 顶部导航菜单 */}
      <TopMenu
        items={navigationData.projects}
        user={navigationData.user}
      />

      {/* 主内容区域 */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <div
          className="min-w-0 flex-1 flex flex-col h-full overflow-hidden"
          style={{ background: "transparent" }}
        >
          {/* 子页面容器 - 80%宽度居中，小屏幕全宽 */}
          {/* <div className="w-full max-w-none sm:w-4/5 sm:mx-auto px-4 sm:px-6 lg:px-4"> */}
          <div className="w-full max-w-none flex-1 h-full min-h-0 px-1 lg:px-16 overflow-auto">
            <Outlet />
          </div>
        </div>
      </div>

      {/* 全局版本更新弹窗 */}
      {versionInfo && (
        <VersionUpdateModal
          versionInfo={versionInfo}
          onClose={() => setVersionInfo(null)}
        />
      )}
    </div>
  );
}
