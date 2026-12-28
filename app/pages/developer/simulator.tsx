import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Button, ConfigProvider, Form, Input, Modal, Popconfirm, Select } from "antd";
import { Check, ChevronLeft, Film, Layers3, Power, LoaderCircle, Plus, Radio, Terminal, Upload, Video } from "lucide-react";
import { service } from "~/service/config/http";

type ProtocolVersion = "2022" | "2016" | "2011";
type Config = { Version: ProtocolVersion; Server: string; Platform: string; Device: string; Password: string };
type EditableConfig = Pick<Config, "Device" | "Password">;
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
};
type ChannelEdit = { Event: "ADD" | "UPDATE"; ID?: string; Name?: string };

// 统一提取接口错误信息，让轮询和手动操作显示相同的提示。
function message(err: unknown) {
  return (err as { response?: { data?: { msg?: string } } })?.response?.data?.msg ||
    (err instanceof Error ? err.message : String(err));
}

// 只调整模拟器里的表单和弹窗，避免影响其他开发者工具。
const simulatorTheme = {
  token: {
    colorPrimary: "#0066cc",
    borderRadius: 10,
    borderRadiusLG: 20,
    controlHeight: 40,
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif",
  },
  components: {
    Form: { itemMarginBottom: 16 },
    Input: { colorBorder: "#d7dce4", colorTextDisabled: "#555d69" },
    Button: { borderRadius: 20 },
  },
};

// 将视频、通道和连接状态放在同一页，便于对照信令排查注册问题。
export default function SimulatorView() {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const label = (zh: string, en: string) => i18n.language.startsWith("zh") ? zh : en;
  const [form] = Form.useForm<EditableConfig>();
  const [channelForm] = Form.useForm<Channel>();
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
  const canEditVideo = Boolean(status && !busy && !status.Running);

  useEffect(() => {
    if (busy) return;
    let active = true;
    const read = async () => {
      try {
        const { data } = await service.get<Status>("/simulator");
        if (!active) return;
        if (!unsaved.current) form.setFieldsValue({ Device: data.Config.Device });
        setStatus(data);
      } catch (err) {
        if (active) setError(message(err));
      }
    };
    void read();
    const timer = window.setInterval(read, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [busy, form]);

  async function saveConfig(values: EditableConfig) {
    const input = { Device: values.Device, Password: values.Password || undefined };
    const result = await service.put<Status>("/simulator/config", input);
    form.setFieldValue("Password", "");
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
    if (!file.name.toLowerCase().endsWith(".mp4") || file.size === 0 || file.size > 256 * 2 ** 20) {
      setError(label("请选择不超过 256 MiB 的非空 MP4 视频。", "Choose a non-empty MP4 video up to 256 MiB."));
      return;
    }
    const data = new FormData();
    data.append("video", file);
    setUploading(true);
    try {
      await operate(() => service.post("/simulator/video", data, { headers: { "Content-Type": undefined }, timeout: 0 }));
    } finally {
      setUploading(false);
    }
  }

  const panel = "min-w-0 rounded-[24px] border border-white/90 bg-white/90 p-4 shadow-[0_2px_5px_#25345406,0_10px_30px_#25345409] sm:p-5 contrast-more:border-slate-600 [@media(prefers-reduced-transparency:reduce)]:bg-white";
  const heading = "flex items-center gap-2.5 text-[1.0625rem] font-semibold leading-tight tracking-tight";
  const icon = "size-8 shrink-0 rounded-[10px] p-[7px] text-white shadow-[inset_0_1px_1px_#ffffff50,0_2px_4px_#17255414]";
  const pill = "inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium motion-safe:transition-[background-color,transform] motion-safe:enabled:active:scale-[0.97] enabled:active:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0067c5] disabled:cursor-not-allowed disabled:opacity-50";
  const primary = "bg-[#0066cc] text-white shadow-[0_3px_8px_#0066cc26] enabled:hover:bg-[#005bb9]";
  const secondary = "bg-[#eaf3ff] text-[#005cbf] enabled:hover:bg-[#daeaff]";
  const action = "min-h-9 rounded-full px-2.5 text-xs font-medium motion-safe:transition-colors enabled:hover:bg-slate-100 enabled:active:bg-slate-200 focus-visible:outline-2 focus-visible:outline-[#0067c5] disabled:cursor-not-allowed disabled:opacity-40";
  const connection = !status ? label("正在读取", "Loading") : status.Registered ? label("已注册", "Registered") :
    status.Running ? label("等待注册", "Registering") : label("未注册", "Not registered");
  const prerequisites = !hasVideo && !hasChannel ? label("注册前请上传视频并添加至少 1 个通道。", "Upload a video and add at least one channel to register.") :
    !hasVideo ? label("注册前请上传视频。", "Upload a video to register.") :
      !hasChannel ? label("注册前请添加至少 1 个通道。", "Add at least one channel to register.") : "";

  return (
    <ConfigProvider theme={simulatorTheme}>
      <main className="min-h-full px-4 pb-10 pt-4 text-[#1d1d1f] sm:px-7">
        <div className="mx-auto max-w-6xl">
          <header className="mb-5">
            <button type="button" className={`${pill} -ml-3 mb-2 px-3 text-[#005dae] hover:bg-white/70`} onClick={() => navigate("/developer")}>
              <ChevronLeft size={16} aria-hidden="true" />
              {label("开发者选项", "Developer options")}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-[clamp(1.65rem,4vw,2.25rem)] font-semibold leading-tight tracking-[-0.035em]">{label("国标设备模拟器", "GB28181 device simulator")}</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{label("用自己的视频模拟设备注册和通道推流。", "Use your own video to simulate device registration and streaming.")}</p>
              </div>
              <div role="status" className="inline-flex items-center gap-3 rounded-full border border-white/80 bg-white/70 px-4 py-2.5 text-sm text-slate-600 shadow-sm backdrop-blur-xl backdrop-saturate-150 [@media(prefers-reduced-transparency:reduce)]:bg-white [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none contrast-more:border-slate-700">
                <span className="flex items-center gap-2 font-medium text-slate-800"><span className={`size-2 rounded-full ${status?.Registered ? "bg-emerald-500 ring-4 ring-emerald-100" : status?.Running ? "bg-amber-500 ring-4 ring-amber-100" : "bg-slate-400"}`} aria-hidden="true" />{connection}</span>
                <span className="border-l border-slate-200 pl-3 tabular-nums">{status?.Streams ?? 0} {label("路推流", "streams")}</span>
              </div>
            </div>
          </header>

          {error && <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.4fr)] lg:grid-rows-[auto_auto_1fr]">
            <section className={`${panel} lg:col-start-2 lg:row-start-1`} aria-labelledby="simulator-video-title">
              <div className="mb-3 flex items-center gap-2">
                <h2 id="simulator-video-title" className={heading}><Video className={`${icon} bg-linear-to-b from-[#37c997] to-[#009974]`} aria-hidden="true" />{label("推流视频源", "Video source")}</h2>
                <span className="rounded-full bg-[#edf0f4] px-2 py-1 text-xs font-medium text-slate-700">{label("必填", "Required")}</span>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-dashed border-blue-200 bg-linear-to-br from-[#eef6ff] to-[#f4f5ff] p-4">
                <Film size={22} className="shrink-0 text-[#0066cc]" aria-hidden="true" />
                <div className="min-w-[min(9rem,100%)] flex-1">
                  <p className="break-all text-sm font-medium" aria-live="polite">{status?.Source || label("尚未选择视频", "No video selected")}</p>
                  <p className="mt-1 text-xs text-slate-600">MP4 · H.264 / H.265 · ≤ 256 MiB</p>
                </div>
                <input ref={videoInput} type="file" hidden accept="video/mp4,.mp4" aria-label={label("上传 MP4", "Upload MP4")} disabled={!canEditVideo}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void upload(file);
                  }} />
                <button type="button" className={`${pill} ${hasVideo ? secondary : primary}`} disabled={!canEditVideo} aria-busy={uploading}
                  onClick={() => videoInput.current?.click()}>
                  {uploading ? <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}
                  {uploading ? label("正在上传…", "Uploading…") : hasVideo ? label("更换视频", "Replace video") : label("选择并上传视频", "Choose and upload video")}
                </button>
              </div>
              {status?.Running && <p className="mt-3 text-xs text-slate-600">{label("停止模拟器后可以更换视频。", "Stop the simulator to replace the video.")}</p>}
            </section>

            <section className={`${panel} lg:col-start-2 lg:row-start-2`} aria-labelledby="simulator-channels-title">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="simulator-channels-title" className={heading}><Layers3 className={`${icon} bg-linear-to-b from-[#9984ff] to-[#6651df]`} aria-hidden="true" />{label("模拟通道", "Simulated channels")} <span className="ml-1 text-xs font-medium tabular-nums text-slate-600">{channels.length}/32</span></h2>
                  <p className="mt-1 text-xs text-slate-600">{label("至少需要 1 个通道，最后一个通道不可删除。", "At least one channel is required. The last channel cannot be deleted.")}</p>
                </div>
                <button type="button" className={`${pill} ${secondary}`} disabled={!status || busy || channels.length >= 32} onClick={() => edit({ Event: "ADD" })}>
                  <Plus size={16} aria-hidden="true" />{label("添加通道", "Add channel")}
                </button>
              </div>
              {hasChannel ? (
                <ul className="divide-y divide-slate-200/80 border-t border-slate-200/80">
                  {channels.map((row) => (
                    <li key={row.ID} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 pt-4 pb-3 last:pb-0">
                      <div className="min-w-0 max-w-full"><p className="break-all text-sm font-medium">{row.Name}</p><p className="mt-0.5 break-all font-mono text-xs text-slate-600">{row.ID}</p></div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className={`mr-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${row.Online ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                          {row.Online && <Check size={12} aria-hidden="true" />}{row.Online ? label("在线", "Online") : label("离线", "Offline")}
                        </span>
                        <button type="button" className={action} disabled={busy} onClick={() => edit({ ...row, Event: "UPDATE" })}>{label("改名", "Rename")}</button>
                        <button type="button" className={action} disabled={busy} onClick={() => void channel({ ID: row.ID, Event: row.Online ? "OFF" : "ON" })}>{row.Online ? label("下线", "Disable") : label("上线", "Enable")}</button>
                        <Popconfirm disabled={channels.length <= 1} title={label("删除此通道？", "Delete this channel?")} onConfirm={() => channel({ ID: row.ID, Event: "DEL" })}>
                          <button type="button" className={`${action} text-red-700`} disabled={busy || channels.length <= 1}>{label("删除", "Delete")}</button>
                        </Popconfirm>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-[16px] bg-[#f5f6f8] px-4 py-5 text-sm text-slate-600">{label("暂无通道，请先添加一个。", "No channels yet. Add one to continue.")}</div>
              )}
            </section>

            <section className={`${panel} lg:col-start-1 lg:row-start-1 lg:row-span-3`} aria-labelledby="simulator-connection-title">
              <h2 id="simulator-connection-title" className={`${heading} mb-4`}><Radio className={`${icon} bg-linear-to-b from-[#42acff] to-[#0071ea]`} aria-hidden="true" />{label("平台连接", "SIP connection")}</h2>
              <dl className="mb-4 grid gap-3 rounded-2xl bg-[#f4f6fa] px-4 py-3 text-sm font-medium">
                <div><dt className="text-xs text-slate-600">{label("本机平台地址", "Local platform address")}</dt><dd className="mt-1 break-all font-mono">{status?.Config.Server || "—"}</dd></div>
                <div><dt className="text-xs text-slate-600">{label("平台国标编号", "Platform ID")}</dt><dd className="mt-1 break-all font-mono">{status?.Config.Platform || "—"}</dd></div>
              </dl>
              <Form form={form} layout="vertical" disabled={!status || busy || status.Running}
                onValuesChange={() => { unsaved.current = true; }}
                onFinish={(values) => operate(() => saveConfig(values))}>
                <Form.Item label={label("模拟设备编号", "Simulated device ID")} name="Device"
                  rules={[{ required: true, pattern: /^[0-9]{20}$/ }]}>
                  <Input maxLength={20} inputMode="numeric" autoComplete="off" />
                </Form.Item>
                <Form.Item label={label("国标协议版本", "GB28181 version")} htmlFor="simulator-protocol-version"
                  extra={label("切换立即生效，不改变模拟能力。", "Applies immediately without changing simulator capabilities.")}>
                  <Select<ProtocolVersion> id="simulator-protocol-version" value={status?.Config.Version ?? "2022"}
                    disabled={!status || busy}
                    onChange={(Version) => void operate(() => service.put("/simulator/version", { Version }))}
                    options={[
                      { value: "2022", label: "GB/T 28181-2022" },
                      { value: "2016", label: "GB/T 28181-2016" },
                      { value: "2011", label: "GB/T 28181-2011" },
                    ]} />
                </Form.Item>
                <Form.Item label={label("注册密码", "SIP password")} name="Password">
                  <Input.Password autoComplete="new-password" placeholder={status?.HasPassword ? label("已保存，留空不改", "Saved; leave blank to keep") : undefined} />
                </Form.Item>
                <div className="flex flex-wrap items-center gap-2">
                  <Button htmlType="submit" shape="round">{label("保存配置", "Save settings")}</Button>
                  {status?.HasPassword && <Popconfirm title={label("清除已保存的注册密码？", "Clear saved SIP password?")}
                    onConfirm={() => operate(() => service.put("/simulator/config", { Device: status.Config.Device, Password: "" }))}>
                    <Button type="text" danger>{label("清除密码", "Clear password")}</Button>
                  </Popconfirm>}
                </div>
              </Form>
              <div className="mt-5 border-t border-slate-100 pt-4">
                {!status?.Running && prerequisites && <p id="simulator-prerequisites" className="mb-2 text-center text-xs leading-relaxed text-slate-600">{prerequisites}</p>}
                {status?.Running ? (
                  <button type="button" className={`${pill} w-full bg-red-50 text-red-700 hover:bg-red-100`} disabled={busy} onClick={() => void operate(() => service.post("/simulator/stop"))}>
                    <Power size={16} aria-hidden="true" />{label("注销并停止", "Unregister and stop")}
                  </button>
                ) : (
                  <button type="button" className={`${pill} w-full ${hasVideo && hasChannel ? primary : secondary}`}
                    disabled={busy || !hasVideo || !hasChannel} aria-describedby={prerequisites ? "simulator-prerequisites" : undefined}
                    onClick={async () => {
                      try {
                        const values = await form.validateFields();
                        await operate(async () => {
                          await saveConfig(values);
                          return service.post("/simulator/start");
                        });
                      } catch { /* Form displays the validation error. */ }
                    }}>
                    <Power size={16} aria-hidden="true" />{label("注册设备", "Register device")}
                  </button>
                )}
              </div>
            </section>

            <section className={`${panel} flex flex-col self-stretch lg:col-start-2 lg:row-start-3`} aria-labelledby="simulator-log-title">
              <h2 id="simulator-log-title" className={`${heading} mb-4`}><Terminal className={`${icon} bg-linear-to-b from-[#60687a] to-[#272d39]`} aria-hidden="true" />{label("信令日志", "SIP log")}</h2>
              <pre className="min-h-20 max-h-56 flex-auto overflow-auto whitespace-pre-wrap break-all rounded-2xl bg-[#f4f6fa] p-4 font-mono text-xs leading-5 text-slate-700">{status?.Log?.join("\n") || label("暂无信令", "No SIP messages yet")}</pre>
            </section>
          </div>
        </div>
        <Modal open={Boolean(editor)} title={editor?.Event === "UPDATE" ? label("通道改名", "Rename channel") : label("添加通道", "Add channel")}
          onCancel={() => setEditor(undefined)} onOk={() => channelForm.submit()} confirmLoading={busy}
          okText={label("保存通道", "Save channel")} cancelText={label("取消", "Cancel")}>
          <Form form={channelForm} layout="vertical" onFinish={async (values) => {
            if (editor && await channel({ ...values, Event: editor.Event })) setEditor(undefined);
          }}>
            <Form.Item label={label("国标通道编号", "GB28181 channel ID")} name="ID"
              rules={[{ required: true, pattern: /^[0-9]{20}$/ }]}><Input readOnly={editor?.Event === "UPDATE"} maxLength={20} inputMode="numeric" autoComplete="off" /></Form.Item>
            <Form.Item label={label("通道名称", "Channel name")} name="Name" rules={[{ required: true }]}><Input maxLength={32} /></Form.Item>
          </Form>
        </Modal>
      </main>
    </ConfigProvider>
  );
}
