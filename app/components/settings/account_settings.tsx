import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { Popconfirm } from "antd";
import { useState } from "react";
import { useNavigate } from "react-router";
import { AppleInput } from "~/components/xui/apple_input";
import { toastSuccess, toastWarn } from "~/components/xui/toast";
import {
  getUserInfo,
  logout,
  updateCredentials,
} from "~/service/api/user/user";
import { ErrorHandle } from "~/service/config/error";

/**
 * 账户设置面板
 * 采用与其它弹窗统一的原生表单与 AppleInput 组件结构，
 * 消除 Antd Form.Item 的额外占位，保持视觉层级与边框表现 100% 相同。
 */
export default function AccountSettings({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const [username, setUsername] = useState(() => getUserInfo()?.username || "");
  const [oldPassword, setOldPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const { mutateAsync, isPending } = useMutation({
    mutationFn: updateCredentials,
    onError: ErrorHandle,
    onSuccess: () => {
      toastSuccess(t("settings_credential_ok"));
      logout();
      onClose();
      navigate("/");
    },
  });

  const handleConfirmSubmit = async () => {
    if (!username.trim()) {
      toastWarn(t("settings_account_required"));
      return;
    }
    if (!oldPassword) {
      toastWarn(t("settings_current_required"));
      return;
    }
    if (!password) {
      toastWarn(t("settings_new_required"));
      return;
    }
    if (password !== confirmPassword) {
      toastWarn(t("settings_password_mismatch"));
      return;
    }

    await mutateAsync({
      username: username.trim(),
      old_password: oldPassword,
      password,
    });
  };

  return (
    <div className="max-w-[340px]">
      <form
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
        }}
        className="space-y-3.5"
      >
        <AppleInput
          label={t("settings_username")}
          required
          autoComplete="off"
          value={username}
          onChange={(val) => setUsername(val)}
          placeholder={t("settings_username_new")}
        />

        <AppleInput
          label={t("settings_password_current")}
          type="password"
          required
          fontMono={false}
          autoComplete="new-password"
          value={oldPassword}
          onChange={(val) => setOldPassword(val)}
          placeholder={t("settings_current_placeholder")}
          allowTogglePassword
        />

        <AppleInput
          label={t("settings_password_new")}
          type="password"
          required
          fontMono={false}
          autoComplete="new-password"
          value={password}
          onChange={(val) => setPassword(val)}
          placeholder={t("settings_new_required")}
          allowTogglePassword
        />

        <AppleInput
          label={t("settings_password_confirm")}
          type="password"
          required
          fontMono={false}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(val) => setConfirmPassword(val)}
          placeholder={t("settings_password_repeat")}
          allowTogglePassword
        />

        <div className="pt-2">
          <Popconfirm
            title={t("settings_confirm_update")}
            description={t("settings_confirm_relogin")}
            okText={t("confirm")}
            cancelText={t("cancel")}
            onConfirm={handleConfirmSubmit}
          >
            <button
              type="button"
              disabled={isPending}
              className="apple-btn-capsule px-5 py-2 bg-slate-900 hover:bg-black text-white text-xs font-semibold shadow-2xs cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
            >
              {isPending ? t("settings_saving") : t("save")}
            </button>
          </Popconfirm>
        </div>
      </form>
    </div>
  );
}
