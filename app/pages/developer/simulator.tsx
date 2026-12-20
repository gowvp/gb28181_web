import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Button, Card, Form, Input, Modal, Popconfirm, Space, Tag } from "antd";
import { service } from "~/service/config/http";

type Config = { Server: string; Platform: string; Device: string; Password: string };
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

export default function SimulatorView() {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const label = (zh: string, en: string) => i18n.language.startsWith("zh") ? zh : en;
  const [form] = Form.useForm<Config>();
  const [channelForm] = Form.useForm<Channel>();
  const [status, setStatus] = useState<Status>();
  const [editor, setEditor] = useState<ChannelEdit>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function message(err: unknown) {
    return (err as { response?: { data?: { msg?: string } } })?.response?.data?.msg ||
      (err instanceof Error ? err.message : String(err));
  }

  useEffect(() => {
    if (busy) return;
    let active = true;
    const read = async () => {
      try {
        const { data } = await service.get<Status>("/simulator");
        if (!active) return;
        if (!form.isFieldsTouched()) form.setFieldsValue(data.Config);
        setStatus(data);
      } catch (err) {
        if (active) setError(message(err));
      }
    };
    void read();
    const timer = window.setInterval(read, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [busy, form]);

  function saveConfig(values: Config) {
    const input = { Device: values.Device, Password: form.isFieldTouched("Password") && values.Password ? values.Password : undefined };
    return service.put<Status>("/simulator/config", input);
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

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-5">
      <Button type="text" onClick={() => navigate("/developer")}>
        ← {label("开发者选项", "Developer options")}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{label("国标设备模拟器", "GB28181 device simulator")}</h1>
        <Space>
          <Tag color={status?.Registered ? "green" : "default"}>
            {status?.Registered ? label("已注册", "Registered") : status?.Running ? label("等待注册", "Registering") : label("未注册", "Not registered")}
          </Tag>
          <Tag>{status?.Streams ?? 0} {label("路推流", "streams")}</Tag>
        </Space>
      </div>
      {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Card title={label("平台连接", "SIP connection")}>
          <Form form={form} layout="vertical" disabled={!status || busy || status.Running}
            onFinish={(values) => operate(() => saveConfig(values))}>
            <Form.Item label={label("本机平台地址", "Local platform address")} name="Server"><Input readOnly /></Form.Item>
            <Form.Item label={label("平台国标编号", "Platform ID")} name="Platform"><Input readOnly /></Form.Item>
            <Form.Item label={label("模拟设备编号", "Simulated device ID")} name="Device"
              rules={[{ required: true, pattern: /^[0-9]{20}$/ }]}><Input maxLength={20} /></Form.Item>
            <Form.Item label={label("注册密码", "SIP password")} name="Password"><Input.Password autoComplete="new-password" placeholder={status?.HasPassword ? label("已保存，留空不改", "Saved; leave blank to keep") : undefined} /></Form.Item>
            <Space wrap>
              <Button htmlType="submit">{label("保存配置", "Save settings")}</Button>
              {status?.HasPassword && <Popconfirm title={label("清除已保存的注册密码？", "Clear saved SIP password?")}
                onConfirm={() => operate(() => service.put("/simulator/config", { Device: status.Config.Device, Password: "" }))}>
                <Button type="text" danger>{label("清除密码", "Clear password")}</Button>
              </Popconfirm>}
            </Space>
          </Form>
          <div className="mt-3">
            {status?.Running ? (
              <Button danger disabled={busy} onClick={() => void operate(() => service.post("/simulator/stop"))}>
                {label("注销并停止", "Unregister and stop")}
              </Button>
            ) : (
              <Button type="primary" disabled={busy || !status?.Source || !status.Channels?.length}
                onClick={async () => {
                  try {
                    const values = await form.validateFields();
                    await operate(async () => {
                      await saveConfig(values);
                      return service.post("/simulator/start");
                    });
                  } catch { /* Form displays the validation error. */ }
                }}>
                {label("注册设备", "Register device")}
              </Button>
            )}
          </div>
        </Card>
        <div className="space-y-4">
          <Card title={label("推流视频源", "Video source")}>
            <p className="mb-2 break-all">{status?.Source || label("请上传视频，不提供默认视频。", "Upload a video. No default is provided.")}</p>
            <input type="file" accept="video/mp4,.mp4" aria-label={label("上传 MP4", "Upload MP4")} disabled={!status || busy || status.Running}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const data = new FormData();
                data.append("video", file);
                void operate(() => service.post("/simulator/video", data, { headers: { "Content-Type": undefined }, timeout: 0 }));
              }} />
            <p className="mt-2 text-sm text-slate-500">MP4 · H.264 / H.265 · ≤ 256 MiB</p>
          </Card>
          <Card title={label("模拟通道", "Simulated channels")} extra={<Button disabled={!status || busy} onClick={() => edit({ Event: "ADD" })}>{label("添加通道", "Add channel")}</Button>}>
            {!status?.Channels?.length && <p>{label("暂无通道", "No channels yet")}</p>}
            {status?.Channels?.map((row) => (
              <div key={row.ID} className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
                <div><strong>{row.Name}</strong><p className="font-mono text-xs">{row.ID}</p></div>
                <Space wrap>
                  <Tag color={row.Online ? "green" : "default"}>{row.Online ? label("在线", "Online") : label("离线", "Offline")}</Tag>
                  <Button size="small" disabled={busy} onClick={() => edit({ ...row, Event: "UPDATE" })}>{label("改名", "Rename")}</Button>
                  <Button size="small" disabled={busy} onClick={() => void channel({ ID: row.ID, Event: row.Online ? "OFF" : "ON" })}>{row.Online ? label("下线", "Disable") : label("上线", "Enable")}</Button>
                  <Popconfirm title={label("删除此通道？", "Delete this channel?")} onConfirm={() => channel({ ID: row.ID, Event: "DEL" })}>
                    <Button size="small" danger disabled={busy}>{label("删除", "Delete")}</Button>
                  </Popconfirm>
                </Space>
              </div>
            ))}
          </Card>
          <Card title={label("信令日志", "SIP log")}>
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap text-xs">{status?.Log?.join("\n") || label("暂无信令", "No SIP messages yet")}</pre>
          </Card>
        </div>
      </div>
      <Modal open={Boolean(editor)} title={editor?.Event === "UPDATE" ? label("通道改名", "Rename channel") : label("添加通道", "Add channel")}
        onCancel={() => setEditor(undefined)} onOk={() => channelForm.submit()} confirmLoading={busy}
        okText={label("保存通道", "Save channel")} cancelText={label("取消", "Cancel")}>
        <Form form={channelForm} layout="vertical" onFinish={async (values) => {
          if (editor && await channel({ ...values, Event: editor.Event })) setEditor(undefined);
        }}>
          <Form.Item label={label("国标通道编号", "GB28181 channel ID")} name="ID"
            rules={[{ required: true, pattern: /^[0-9]{20}$/ }]}><Input readOnly={editor?.Event === "UPDATE"} maxLength={20} /></Form.Item>
          <Form.Item label={label("通道名称", "Channel name")} name="Name" rules={[{ required: true }]}><Input maxLength={32} /></Form.Item>
        </Form>
      </Modal>
    </main>
  );
}
