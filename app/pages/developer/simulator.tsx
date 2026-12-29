import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ConfigProvider,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio as AntRadio,
  Select,
} from "antd";
import {
  Check,
  Layers3,
  MapPin,
  Settings2,
  Power,
  LoaderCircle,
  Plus,
  Radio,
  Terminal,
  Video,
} from "lucide-react";
import {
  ToolArt,
  ToolPage,
  toolPanel,
  toolPrimary,
  toolSoft,
} from "./tool-layout";
import { buttonVariants } from "~/components/ui/button";
import { service } from "~/service/config/http";

type ProtocolVersion = "2022" | "2016" | "2011";
type SIPTransport = "UDP" | "TCP";
type Config = {
  Transport: SIPTransport;
  Version: ProtocolVersion;
  Server: string;
  Platform: string;
  Device: string;
  Password: string;
};
type EditableConfig = Pick<
  Config,
  "Server" | "Platform" | "Device" | "Password"
> & { Local: boolean };
type Position = {
  longitude: number;
  latitude: number;
  speed: number;
  direction: number;
  altitude: number;
};
type BasicParameters = {
  name: string;
  expiration: number;
  heartbeat_interval: number;
  heartbeat_count: number;
};
type PTZState = {
  channel_id: string;
  pan: number;
  tilt: number;
  zoom: number;
  pan_speed: number;
  tilt_speed: number;
  zoom_speed: number;
  presets?: {
    id: number;
    name: string;
    pan: number;
    tilt: number;
    zoom: number;
  }[];
  cruise?: {
    id: number;
    name: string;
    points: number[];
    speed: number;
    stay_time: number;
  }[];
  home?: { enabled: number; reset_time: number; preset_index: number };
  active_cruise: number;
};
type Subscription = {
  kind: string;
  target: string;
  expires_at: string | number;
};
type Channel = { ID: string; Name: string; Online: boolean };
type Status = {
  Config: Config;
  Channels: Channel[];
  Log: string[];
  Running: boolean;
  Registered: boolean;
  Subscribed: boolean;
  Source: string;
  Streams: number;
  HasPassword: boolean;
  Local: boolean;
  DefaultServer: string;
  DefaultPlatform: string;
  position?: Position;
  basic?: BasicParameters;
  ptz?: PTZState[];
  subscriptions?: Subscription[] | null;
};
type ChannelEdit = { Event: "ADD" | "UPDATE"; ID?: string; Name?: string };

// 统一提取接口错误信息，让轮询和手动操作显示相同的提示。
function message(err: unknown) {
  return (
    (err as { response?: { data?: { msg?: string } } })?.response?.data?.msg ||
    (err instanceof Error ? err.message : String(err))
  );
}

// 保持项目全局 Ant Design 色彩和圆角，只压缩表单纵向间距。
const simulatorTheme = {
  components: {
    Form: { itemMarginBottom: 12 },
    Radio: {
      colorPrimary: "hsl(var(--foreground))",
      colorPrimaryHover: "hsl(var(--foreground))",
      colorPrimaryActive: "hsl(var(--foreground))",
      buttonColor: "hsl(var(--muted-foreground))",
      colorBgContainerDisabled: "hsl(var(--muted))",
      buttonCheckedBgDisabled: "hsl(var(--muted))",
      buttonCheckedColorDisabled: "hsl(var(--muted-foreground))",
    },
    Select: {
      optionSelectedBg: "hsl(var(--secondary))",
      optionActiveBg: "hsl(var(--muted))",
      activeBorderColor: "hsl(var(--ring))",
      activeOutlineColor: "transparent",
    },
  },
};

// 将视频、通道和连接状态放在同一页，便于对照信令排查注册问题。
function PTZDetails({
  state,
  label,
}: {
  state: PTZState;
  label: (zh: string, en: string) => string;
}) {
  return (
    <details className="w-full rounded-md border border-border px-3 py-2 text-xs">
      <summary className="cursor-pointer font-medium text-foreground">
        {label("云台", "PTZ")} · {label("水平", "Pan")} {state.pan} ·{" "}
        {label("垂直", "Tilt")} {state.tilt} · {label("变倍", "Zoom")}{" "}
        {state.zoom}
      </summary>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-muted-foreground sm:grid-cols-3">
        <div>
          {label("水平速度", "Pan speed")}{" "}
          <b className="text-foreground">{state.pan_speed}</b>
        </div>
        <div>
          {label("垂直速度", "Tilt speed")}{" "}
          <b className="text-foreground">{state.tilt_speed}</b>
        </div>
        <div>
          {label("变倍速度", "Zoom speed")}{" "}
          <b className="text-foreground">{state.zoom_speed}</b>
        </div>
        <div>
          {label("巡航", "Cruise")}{" "}
          <b className="text-foreground">{state.active_cruise || "—"}</b>
        </div>
        <div>
          {label("看守位", "Home position")}{" "}
          <b className="text-foreground">
            {state.home?.enabled
              ? state.home.preset_index
              : label("关闭", "Off")}
          </b>
        </div>
        {Boolean(state.home?.enabled) && (
          <div>
            {label("守望时间 (秒)", "Reset time (s)")}{" "}
            <b className="text-foreground">{state.home?.reset_time}</b>
          </div>
        )}
      </dl>
      {!!state.presets?.length && (
        <ul className="mt-2 divide-y divide-border border-t border-border">
          {state.presets.map((preset) => (
            <li key={preset.id} className="flex flex-wrap gap-2 py-1">
              <b>
                {label("预置位", "Preset")} {preset.id} {preset.name}
              </b>
              <span className="text-muted-foreground">
                {preset.pan} / {preset.tilt} / {preset.zoom}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!!state.cruise?.length && (
        <ul className="mt-2 divide-y divide-border border-t border-border">
          {state.cruise.map((route) => (
            <li key={route.id} className="flex flex-wrap gap-2 py-1">
              <b>
                {label("巡航", "Cruise")} {route.id} {route.name}
              </b>
              <span>{route.points?.join(" → ") || "—"}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

export default function SimulatorView() {
  const { i18n } = useTranslation();
  const label = (zh: string, en: string) =>
    i18n.language.startsWith("zh") ? zh : en;
  const [form] = Form.useForm<EditableConfig>();
  const [channelForm] = Form.useForm<Channel>();
  const [positionForm] = Form.useForm<Position>();
  const local = Form.useWatch("Local", form) ?? true;
  const server = Form.useWatch("Server", form);
  const platform = Form.useWatch("Platform", form);
  const externalDraft = useRef<Pick<Config, "Server" | "Platform"> | undefined>(
    undefined,
  );
  const positionDirty = useRef(false);
  const [status, setStatus] = useState<Status>();
  const [editor, setEditor] = useState<ChannelEdit>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const videoInput = useRef<HTMLInputElement>(null);
  const unsaved = useRef(false);

  const channels = status?.Channels ?? [];
  const hasVideo = Boolean(status?.Source);
  const hasChannel = channels.length > 0;
  const sameTarget =
    !!status &&
    local === (status.Local !== false) &&
    server?.trim() === status.Config.Server &&
    platform?.trim() === status.Config.Platform;
  const canEditVideo = Boolean(status && !busy && !status.Running);

  useEffect(() => {
    if (busy) return;
    let active = true;
    const read = async () => {
      try {
        const { data } = await service.get<Status>("/simulator");
        if (!active) return;
        if (!unsaved.current)
          form.setFieldsValue({
            Local: data.Local !== false,
            Server: data.Config.Server,
            Platform: data.Config.Platform,
            Device: data.Config.Device,
          });
        if (!positionDirty.current && data.position)
          positionForm.setFieldsValue(data.position);
        setStatus(data);
      } catch (err) {
        if (active) setError(message(err));
      }
    };
    void read();
    const timer = window.setInterval(read, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [busy, form, positionForm]);

  async function saveConfig(values: EditableConfig) {
    const input = {
      Local: values.Local,
      ...(values.Local
        ? {}
        : { Server: values.Server.trim(), Platform: values.Platform.trim() }),
      Device: values.Device.trim(),
      Password: values.Password || undefined,
    };
    const result = await service.put<Status>("/simulator/config", input);
    form.setFieldsValue({
      Password: "",
      Server: result.data.Config.Server,
      Platform: result.data.Config.Platform,
      Local: result.data.Local !== false,
    });
    unsaved.current = false;
    return result;
  }

  async function operate(action: () => Promise<{ data: Status }>) {
    setBusy(true);
    setError("");
    try {
      const { data } = await action();
      setStatus(data);
      return true;
    } catch (err) {
      setError(message(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const channel = (data: Partial<Channel> & { Event: string }) =>
    operate(() => service.post("/simulator/channel", data));

  function edit(next: ChannelEdit) {
    channelForm.resetFields();
    channelForm.setFieldsValue(next);
    setEditor(next);
  }

  async function upload(file: File) {
    if (!canEditVideo) return;
    if (
      !file.name.toLowerCase().endsWith(".mp4") ||
      file.size === 0 ||
      file.size > 256 * 2 ** 20
    ) {
      setError(
        label(
          "请选择不超过 256 MiB 的非空 MP4 视频。",
          "Choose a non-empty MP4 video up to 256 MiB.",
        ),
      );
      return;
    }
    const data = new FormData();
    data.append("video", file);
    setUploading(true);
    try {
      await operate(() =>
        service.post("/simulator/video", data, {
          headers: { "Content-Type": undefined },
          timeout: 0,
        }),
      );
    } finally {
      setUploading(false);
    }
  }

  const panel = toolPanel;
  const heading =
    "flex items-center gap-2 text-base font-semibold leading-tight tracking-tight";
  const icon = "size-4 shrink-0 text-muted-foreground";
  const primary = toolPrimary;
  const secondary = toolSoft;
  const action = buttonVariants({ variant: "ghost", size: "sm" });
  const connection = !status
    ? label("正在读取", "Loading")
    : status.Registered
      ? label("已注册", "Registered")
      : status.Running
        ? label("等待注册", "Registering")
        : label("未注册", "Not registered");
  const prerequisites =
    !hasVideo && !hasChannel
      ? label(
          "注册前请上传视频并添加至少 1 个通道。",
          "Upload a video and add at least one channel to register.",
        )
      : !hasVideo
        ? label("注册前请上传视频。", "Upload a video to register.")
        : !hasChannel
          ? label(
              "注册前请添加至少 1 个通道。",
              "Add at least one channel to register.",
            )
          : "";

  return (
    <ConfigProvider theme={simulatorTheme}>
      <ToolPage
        title={label("国标设备模拟器", "GB28181 device simulator")}
        status={
          <div
            role="status"
            className="flex items-center gap-3 text-sm text-muted-foreground"
          >
            <span
              className={`flex items-center gap-2 font-semibold ${status?.Registered ? "text-emerald-700 dark:text-emerald-400" : ""}`}
            >
              <span
                className={`size-2 rounded-full ${status?.Registered ? "bg-emerald-500" : status?.Running ? "bg-muted-foreground animate-pulse" : "bg-muted-foreground/50"}`}
                aria-hidden="true"
              />
              {connection}
            </span>
            <span className="border-l border-border pl-4 tabular-nums">
              {status?.Streams ?? 0} {label("路推流", "streams")}
            </span>
          </div>
        }
      >
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <div className="grid items-start gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
          <section
            className={`${panel} flex flex-col`}
            aria-labelledby="simulator-connection-title"
          >
            <h2 id="simulator-connection-title" className={`${heading} mb-4`}>
              <Radio className={icon} aria-hidden="true" />
              {label("平台连接", "SIP connection")}
            </h2>
            <Form
              form={form}
              layout="vertical"
              disabled={!status || busy || status.Running}
              className="flex flex-1 flex-col"
              initialValues={{ Local: true }}
              onValuesChange={(changed, values) => {
                unsaved.current = true;
                if (
                  "Local" in changed ||
                  "Server" in changed ||
                  "Platform" in changed
                )
                  form.setFieldValue("Password", "");
                if ("Local" in changed && status) {
                  if (changed.Local) {
                    externalDraft.current = {
                      Server: values.Server,
                      Platform: values.Platform,
                    };
                    form.setFieldsValue({
                      Server: status.DefaultServer || status.Config.Server,
                      Platform:
                        status.DefaultPlatform || status.Config.Platform,
                    });
                  } else if (externalDraft.current)
                    form.setFieldsValue(externalDraft.current);
                }
              }}
              onFinish={(values) => operate(() => saveConfig(values))}
            >
              <Form.Item
                label={label("注册平台", "Registration platform")}
                name="Local"
              >
                <AntRadio.Group
                  buttonStyle="outline"
                  className="[&_.ant-radio-button-wrapper-checked.ant-radio-button-wrapper-disabled]:!z-10 [&_.ant-radio-button-wrapper-checked.ant-radio-button-wrapper-disabled]:!border-muted-foreground"
                >
                  <AntRadio.Button value={true}>
                    {label("本机", "Local")}
                  </AntRadio.Button>
                  <AntRadio.Button value={false}>
                    {label("外部", "External")}
                  </AntRadio.Button>
                </AntRadio.Group>
              </Form.Item>
              <Form.Item
                label={label("平台地址和端口", "Platform address and port")}
                name="Server"
                rules={[{ required: true }]}
              >
                <Input
                  readOnly={local}
                  placeholder="127.0.0.1:15060"
                  autoComplete="off"
                />
              </Form.Item>
              <Form.Item
                label={label("平台国标编号", "Platform ID")}
                name="Platform"
                rules={[{ required: true, pattern: /^[0-9]{20}$/ }]}
              >
                <Input
                  readOnly={local}
                  maxLength={20}
                  inputMode="numeric"
                  autoComplete="off"
                />
              </Form.Item>
              <Form.Item
                label={label("模拟设备编号", "Simulated device ID")}
                name="Device"
                rules={[{ required: true, pattern: /^[0-9]{20}$/ }]}
              >
                <Input maxLength={20} inputMode="numeric" autoComplete="off" />
              </Form.Item>
              <Form.Item
                label={label("SIP 注册传输", "SIP registration transport")}
                htmlFor="simulator-sip-transport"
              >
                <AntRadio.Group
                  id="simulator-sip-transport"
                  value={status?.Config.Transport ?? "UDP"}
                  disabled={!status || busy || status.Running}
                  buttonStyle="outline"
                  className="[&_.ant-radio-button-wrapper-checked.ant-radio-button-wrapper-disabled]:!z-10 [&_.ant-radio-button-wrapper-checked.ant-radio-button-wrapper-disabled]:!border-muted-foreground"
                  onChange={({ target }) =>
                    void operate(() =>
                      service.put("/simulator/transport", {
                        Transport: target.value as SIPTransport,
                      }),
                    )
                  }
                >
                  <AntRadio.Button value="UDP">UDP</AntRadio.Button>
                  <AntRadio.Button value="TCP">TCP</AntRadio.Button>
                </AntRadio.Group>
              </Form.Item>
              <Form.Item
                label={label("国标协议版本", "GB28181 version")}
                htmlFor="simulator-protocol-version"
              >
                <Select<ProtocolVersion>
                  id="simulator-protocol-version"
                  value={status?.Config.Version ?? "2022"}
                  disabled={!status || busy || status.Running}
                  onChange={(Version) =>
                    void operate(() =>
                      service.put("/simulator/version", { Version }),
                    )
                  }
                  options={[
                    { value: "2022", label: "GB/T 28181-2022" },
                    { value: "2016", label: "GB/T 28181-2016" },
                    { value: "2011", label: "GB/T 28181-2011" },
                  ]}
                />
              </Form.Item>
              <Form.Item
                label={label("注册密码", "SIP password")}
                name="Password"
              >
                <Input.Password
                  autoComplete="new-password"
                  placeholder={
                    status?.HasPassword && sameTarget
                      ? label("已保存，留空不改", "Saved; leave blank to keep")
                      : label("请输入注册密码", "Enter SIP password")
                  }
                />
              </Form.Item>
              {!status?.Running && prerequisites && (
                <p
                  id="simulator-prerequisites"
                  className="mb-3 text-[13px] leading-relaxed text-muted-foreground"
                >
                  {prerequisites}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className={`${primary} flex-1`}
                  disabled={!status || busy || status.Running}
                >
                  {label("保存配置", "Save settings")}
                </button>
                {status?.Running ? (
                  <button
                    type="button"
                    className={`${buttonVariants({ variant: "destructive", size: "sm" })} flex-1`}
                    disabled={busy}
                    onClick={() =>
                      void operate(() => service.post("/simulator/stop"))
                    }
                  >
                    <Power size={16} aria-hidden="true" />
                    {label("注销并停止", "Unregister and stop")}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`${secondary} flex-1`}
                    disabled={!status || busy || !hasVideo || !hasChannel}
                    aria-describedby={
                      prerequisites ? "simulator-prerequisites" : undefined
                    }
                    onClick={async () => {
                      try {
                        const values = await form.validateFields();
                        await operate(async () => {
                          await saveConfig(values);
                          return service.post("/simulator/start");
                        });
                      } catch {
                        /* Form displays the validation error. */
                      }
                    }}
                  >
                    {label("注册设备", "Register device")}
                  </button>
                )}
              </div>
            </Form>
          </section>

          <div className="grid min-w-0 gap-3">
            <section className={panel} aria-labelledby="simulator-video-title">
              <h2 id="simulator-video-title" className={heading}>
                <Video className={icon} aria-hidden="true" />
                {label("推流视频源", "Video source")}
              </h2>
              <input
                ref={videoInput}
                type="file"
                hidden
                accept="video/mp4,.mp4"
                aria-label={label("上传 MP4", "Upload MP4")}
                disabled={!canEditVideo}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void upload(file);
                }}
              />
              <button
                type="button"
                className="mt-3 flex w-full cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border bg-muted/40 p-3 text-left enabled:hover:bg-accent disabled:cursor-not-allowed disabled:opacity-65 focus-visible:ring-1 focus-visible:ring-ring"
                disabled={!canEditVideo}
                aria-busy={uploading}
                onClick={() => videoInput.current?.click()}
              >
                {uploading ? (
                  <LoaderCircle
                    size={20}
                    className="shrink-0 motion-safe:animate-spin text-foreground"
                    aria-hidden="true"
                  />
                ) : (
                  <ToolArt kind="movie" />
                )}
                <span className="min-w-0 flex-1">
                  <b
                    className="block break-all text-sm text-foreground"
                    aria-live="polite"
                  >
                    {uploading
                      ? label("正在上传…", "Uploading…")
                      : status?.Source ||
                        label("选择视频文件", "Choose video file")}
                  </b>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    MP4 · H.264 / H.265 · {label("最大 256 MiB", "Max 256 MiB")}
                  </span>
                  {hasVideo && !uploading && (
                    <span className="mt-1 block text-xs text-foreground">
                      {label("更换视频", "Replace video")}
                    </span>
                  )}
                </span>
              </button>
            </section>

            <section
              className={panel}
              aria-labelledby="simulator-channels-title"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="simulator-channels-title" className={heading}>
                    <Layers3 className={icon} aria-hidden="true" />
                    {label("模拟通道", "Simulated channels")}{" "}
                    <span className="ml-1 text-xs font-medium tabular-nums text-muted-foreground">
                      {channels.length}/32
                    </span>
                  </h2>
                </div>
                <button
                  type="button"
                  className={`${secondary}`}
                  disabled={!status || busy || channels.length >= 32}
                  onClick={() => edit({ Event: "ADD" })}
                >
                  <Plus size={16} aria-hidden="true" />
                  {label("添加通道", "Add channel")}
                </button>
              </div>
              {hasChannel ? (
                <ul className="divide-y divide-border border-t border-border">
                  {channels.map((row) => (
                    <li
                      key={row.ID}
                      className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 py-2 last:pb-0"
                    >
                      <div className="min-w-0 max-w-full">
                        <p className="break-all text-sm font-medium">
                          {row.Name}
                        </p>
                        <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">
                          {row.ID}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`mr-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${row.Online ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}
                        >
                          {row.Online && <Check size={12} aria-hidden="true" />}
                          {row.Online
                            ? label("在线", "Online")
                            : label("离线", "Offline")}
                        </span>
                        <button
                          type="button"
                          className={action}
                          disabled={busy}
                          onClick={() => edit({ ...row, Event: "UPDATE" })}
                        >
                          {label("改名", "Rename")}
                        </button>
                        <button
                          type="button"
                          className={action}
                          disabled={busy}
                          onClick={() =>
                            void channel({
                              ID: row.ID,
                              Event: row.Online ? "OFF" : "ON",
                            })
                          }
                        >
                          {row.Online
                            ? label("下线", "Disable")
                            : label("上线", "Enable")}
                        </button>
                        <Popconfirm
                          disabled={channels.length <= 1}
                          title={label("删除此通道？", "Delete this channel?")}
                          onConfirm={() =>
                            channel({ ID: row.ID, Event: "DEL" })
                          }
                        >
                          <button
                            type="button"
                            className={`${action} text-destructive`}
                            disabled={busy || channels.length <= 1}
                          >
                            {label("删除", "Delete")}
                          </button>
                        </Popconfirm>
                      </div>

                      {status?.ptz?.find(
                        (state) => state.channel_id === row.ID,
                      ) && (
                        <PTZDetails
                          state={
                            status.ptz.find(
                              (state) => state.channel_id === row.ID,
                            )!
                          }
                          label={label}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="py-4 text-sm text-muted-foreground">
                  {label(
                    "暂无通道，添加后可模拟推流。",
                    "No channels yet. Add one to simulate streaming.",
                  )}
                </div>
              )}
            </section>

            {status?.position && (
              <section
                className={panel}
                aria-labelledby="simulator-position-title"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 id="simulator-position-title" className={heading}>
                    <MapPin className={icon} aria-hidden="true" />
                    {label("移动位置", "Mobile position")}
                  </h2>
                  {status.subscriptions !== undefined && (
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-medium ${status.subscriptions?.some((row) => row.kind === "MobilePosition") ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}
                    >
                      {status.subscriptions?.some(
                        (row) => row.kind === "MobilePosition",
                      )
                        ? label("已订阅", "Subscribed")
                        : label("未订阅", "Not subscribed")}
                    </span>
                  )}
                </div>
                <Form
                  form={positionForm}
                  layout="vertical"
                  disabled={busy}
                  onValuesChange={() => {
                    positionDirty.current = true;
                  }}
                  onFinish={(values) =>
                    operate(async () => {
                      const result = await service.put<Status>(
                        "/simulator/position",
                        values,
                      );
                      positionDirty.current = false;
                      if (result.data.position)
                        positionForm.setFieldsValue(result.data.position);
                      return result;
                    })
                  }
                >
                  <div className="grid gap-x-3 sm:grid-cols-2 xl:grid-cols-3">
                    {(
                      [
                        [
                          "longitude",
                          label("经度", "Longitude"),
                          -180,
                          180,
                          0.000001,
                        ],
                        [
                          "latitude",
                          label("纬度", "Latitude"),
                          -90,
                          90,
                          0.000001,
                        ],
                        [
                          "speed",
                          label("速度 (km/h)", "Speed (km/h)"),
                          0,
                          1000,
                          0.1,
                        ],
                        [
                          "direction",
                          label("方向 (°)", "Direction (°)"),
                          0,
                          359.9999,
                          0.1,
                        ],
                        [
                          "altitude",
                          label("海拔 (m)", "Altitude (m)"),
                          -12000,
                          100000,
                          0.1,
                        ],
                      ] as const
                    ).map(([field, title, min, max, step]) => (
                      <Form.Item
                        key={field}
                        name={field}
                        label={title}
                        rules={[{ required: true, type: "number", min, max }]}
                      >
                        <InputNumber
                          min={min}
                          max={max}
                          step={step}
                          className="!w-full"
                        />
                      </Form.Item>
                    ))}
                  </div>
                  <button type="submit" disabled={busy} className={secondary}>
                    {label("更新位置", "Update position")}
                  </button>
                </Form>
              </section>
            )}
            {status?.basic && (
              <section
                className={panel}
                aria-labelledby="simulator-basic-title"
              >
                <h2 id="simulator-basic-title" className={`${heading} mb-3`}>
                  <Settings2 className={icon} aria-hidden="true" />
                  {label("设备参数", "Device parameters")}
                </h2>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(
                    [
                      [
                        label("设备名称", "Device name"),
                        status.basic.name || "—",
                      ],
                      [
                        label("注册有效期 (秒)", "Expires (s)"),
                        status.basic.expiration,
                      ],
                      [
                        label("心跳间隔 (秒)", "Heartbeat (s)"),
                        status.basic.heartbeat_interval,
                      ],
                      [
                        label("心跳次数", "Heartbeat count"),
                        status.basic.heartbeat_count,
                      ],
                    ] as const
                  ).map(([name, value]) => (
                    <div key={name} className="min-w-0">
                      <dt className="text-xs text-muted-foreground">{name}</dt>
                      <dd className="mt-1 break-all text-sm font-medium tabular-nums">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            <section
              className={`${panel} flex flex-col`}
              aria-labelledby="simulator-log-title"
            >
              <h2 id="simulator-log-title" className={`${heading} mb-4`}>
                <Terminal className={icon} aria-hidden="true" />
                {label("信令日志", "SIP log")}
              </h2>
              <pre className="min-h-12 max-h-48 flex-auto overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 font-mono text-xs leading-5 text-muted-foreground">
                {status?.Log?.join("\n") ||
                  label(
                    "暂无信令，注册设备后可在此查看。",
                    "SIP messages will appear here after registration.",
                  )}
              </pre>
            </section>
          </div>
        </div>
        <Modal
          open={Boolean(editor)}
          title={
            editor?.Event === "UPDATE"
              ? label("通道改名", "Rename channel")
              : label("添加通道", "Add channel")
          }
          onCancel={() => setEditor(undefined)}
          onOk={() => channelForm.submit()}
          confirmLoading={busy}
          okText={label("保存通道", "Save channel")}
          cancelText={label("取消", "Cancel")}
        >
          <Form
            form={channelForm}
            layout="vertical"
            onFinish={async (values) => {
              if (editor && (await channel({ ...values, Event: editor.Event })))
                setEditor(undefined);
            }}
          >
            <Form.Item
              label={label("国标通道编号", "GB28181 channel ID")}
              name="ID"
              rules={[{ required: true, pattern: /^[0-9]{20}$/ }]}
            >
              <Input
                readOnly={editor?.Event === "UPDATE"}
                maxLength={20}
                inputMode="numeric"
                autoComplete="off"
              />
            </Form.Item>
            <Form.Item
              label={label("通道名称", "Channel name")}
              name="Name"
              rules={[{ required: true }]}
            >
              <Input maxLength={32} />
            </Form.Item>
          </Form>
        </Modal>
      </ToolPage>
    </ConfigProvider>
  );
}
