/**
 * API 文档数据：owl 平台 HTTP 接口分类与精简示例。
 * 路径为同源相对路径（与 Web 界面同 Origin）；示例中 <TOKEN> 为登录令牌，<ID> 为资源 ID。
 * 内部 ZLM/AI 回调（/webhook/*、/ai/*）不在用户文档范围，故不收录。
 */

export type ApiMethod = "GET" | "POST" | "PUT" | "DELETE";

export type ApiExample = { curl: string; python: string; go: string };

export type ApiEndpoint = {
  method: ApiMethod;
  path: string;
  desc: { zh: string; en: string };
  params?: { zh: string; en: string };
  example?: ApiExample;
};

export type ApiCategory = {
  key: string;
  name: { zh: string; en: string };
  endpoints: ApiEndpoint[];
};

export const API_CATEGORIES: ApiCategory[] = [
  {
    key: "system",
    name: { zh: "系统 / 健康 / 版本", en: "System / Health / Version" },
    endpoints: [
      { method: "GET", path: "/api_tokens", desc: { zh: "令牌列表（items、total）", en: "API tokens (items, total)" } },
      { method: "POST", path: "/api_tokens", desc: { zh: "创建令牌（返回 id、name、token）", en: "Create token (id, name, token)" } },
      { method: "POST", path: "/api_tokens/<ID>/revoke", desc: { zh: "作废令牌", en: "Revoke token" } },
      { method: "DELETE", path: "/api_tokens/<ID>", desc: { zh: "删除已作废令牌", en: "Delete revoked token" } },
      { method: "GET", path: "/health", desc: { zh: "健康检查", en: "Health check" } },
      { method: "GET", path: "/app/version/check", desc: { zh: "检查新版本", en: "Check new version" } },
      { method: "POST", path: "/app/upgrade", desc: { zh: "升级应用", en: "Upgrade app" } },
      { method: "GET", path: "/init", desc: { zh: "初始化状态", en: "Initialization status" } },
      { method: "POST", path: "/init", desc: { zh: "写入初始化配置", en: "Write initialization config" } },
    ],
  },
  {
    key: "auth",
    name: { zh: "认证 / 用户", en: "Auth / Users" },
    endpoints: [
      {
        method: "POST", path: "/login", desc: { zh: "登录（RSA 加密凭证）", en: "Login (RSA-encrypted credentials)" },
        params: { zh: "body: 用户名 + RSA 加密密码", en: "body: username + RSA-encrypted password" },
        example: {
          curl: "curl -X POST '/login' -H 'Content-Type: application/json' -d '{\"username\":\"admin\",\"password\":\"<RSA加密>\"}'",
          python: "requests.post(URL + '/login', json={'username': 'admin', 'password': '<rsa>'})",
          go: "body, _ := json.Marshal(map[string]string{'username': 'admin', 'password': '<rsa>'})",
        },
      },
      { method: "GET", path: "/login/key", desc: { zh: "获取 RSA 公钥（登录前调用）", en: "Get RSA public key (before login)" } },
      { method: "PUT", path: "/users", desc: { zh: "修改登录凭证", en: "Update login credentials" } },
      { method: "GET", path: "/ws", desc: { zh: "WebSocket 通知（设备上下线/报警等）", en: "WebSocket notifications (device online/offline, alarms)" } },
    ],
  },
  {
    key: "devices",
    name: { zh: "设备管理", en: "Devices" },
    endpoints: [
      { method: "GET", path: "/devices", desc: { zh: "设备列表（分页）", en: "Device list (paged)" }, params: { zh: "page/size/key", en: "page/size/key" } },
      { method: "GET", path: "/devices/<ID>", desc: { zh: "设备详情", en: "Device detail" } },
      {
        method: "POST", path: "/devices", desc: { zh: "添加设备（type 区分 GB28181/ONVIF/RTMP/RTSP）", en: "Add device (type: GB28181/ONVIF/RTMP/RTSP)" },
        example: {
          curl: "curl -X POST '/devices' -H 'Authorization: Bearer <TOKEN>' -H 'Content-Type: application/json' -d '{\"device_id\":\"32010200001320000001\",\"name\":\"NVR1\",\"type\":\"GB28181\"}'",
          python: "requests.post(URL + '/devices', json={'device_id': '3201...', 'name': 'NVR1', 'type': 'GB28181'}, headers=H)",
          go: "body, _ := json.Marshal(map[string]string{'device_id': '3201...', 'name': 'NVR1', 'type': 'GB28181'})",
        },
      },
      { method: "PUT", path: "/devices/<ID>", desc: { zh: "修改设备", en: "Update device" } },
      { method: "DELETE", path: "/devices/<ID>", desc: { zh: "删除设备", en: "Delete device" } },
      { method: "GET", path: "/devices/channels", desc: { zh: "设备与通道列表", en: "Devices with channels" } },
      { method: "POST", path: "/devices/<ID>/catalog", desc: { zh: "目录查询（GB28181 Catalog）", en: "Catalog query (GB28181)" }, params: { zh: "设备需在线且为 GB28181，否则 400", en: "device must be online GB28181, else 400" } },
      { method: "GET", path: "/onvif/discover", desc: { zh: "ONVIF 设备发现", en: "ONVIF device discovery" } },
    ],
  },
  {
    key: "channels",
    name: { zh: "通道管理", en: "Channels" },
    endpoints: [
      { method: "GET", path: "/channels", desc: { zh: "通道列表（分页）", en: "Channel list (paged)" }, params: { zh: "page/size/key/did", en: "page/size/key/did" } },
      { method: "POST", path: "/channels", desc: { zh: "添加通道（RTMP/RTSP）", en: "Add channel (RTMP/RTSP)" } },
      { method: "PUT", path: "/channels/<ID>", desc: { zh: "修改通道", en: "Update channel" } },
      { method: "DELETE", path: "/channels/<ID>", desc: { zh: "删除通道（RTMP/RTSP）", en: "Delete channel (RTMP/RTSP)" } },
      { method: "POST", path: "/channels/<ID>/snapshot", desc: { zh: "图像抓拍", en: "Snapshot" } },
      { method: "GET", path: "/channels/<ID>/snapshot", desc: { zh: "获取抓拍图", en: "Get snapshot image" } },
      { method: "POST", path: "/channels/<ID>/zones", desc: { zh: "添加检测区域", en: "Add detection zone" } },
      { method: "GET", path: "/channels/<ID>/zones", desc: { zh: "区域列表", en: "Zone list" } },
      { method: "DELETE", path: "/channels/<ID>/zones/<NAME>", desc: { zh: "删除区域", en: "Delete zone" } },
      { method: "POST", path: "/channels/<ID>/ai/enable", desc: { zh: "启用 AI 检测", en: "Enable AI detection" } },
      { method: "POST", path: "/channels/<ID>/ai/disable", desc: { zh: "禁用 AI 检测", en: "Disable AI detection" } },
      {
        method: "POST", path: "/channels/<ID>/record_mode", desc: { zh: "设置录像模式", en: "Set record mode" },
        params: { zh: "body: mode=always/ai/none", en: "body: mode=always/ai/none" },
        example: {
          curl: "curl -X POST '/channels/<ID>/record_mode' -H 'Authorization: Bearer <TOKEN>' -H 'Content-Type: application/json' -d '{\"mode\":\"none\"}'",
          python: "requests.post(URL + f'/channels/{cid}/record_mode', json={'mode': 'none'}, headers=H)",
          go: "body, _ := json.Marshal(map[string]string{'mode': 'none'})",
        },
      },
      { method: "GET", path: "/channels/<ID>/media_info", desc: { zh: "流详细信息（编码/分辨率等）", en: "Stream info (codec/resolution)" }, params: { zh: "需先 play 建立活动流，否则 400", en: "requires active stream (call play first), else 400" } },
      { method: "POST", path: "/gb28181/snapshot", desc: { zh: "上传国标快照（需鉴权，JPEG）", en: "Upload GB snapshot (authenticated JPEG)" } },
    ],
  },
  {
    key: "play",
    name: { zh: "实时播放", en: "Live Play" },
    endpoints: [
      {
        method: "POST",
        path: "/channels/<ID>/play",
        desc: { zh: "播放（返回各协议地址）", en: "Play (returns addresses per protocol)" },
        params: {
          zh: "query（可选）streamnumber: 0=主码流 1=子码流，省略沿用上次选择",
          en: "query (optional) streamnumber: 0=main stream 1=sub stream; omit to keep previous choice",
        },
      },
      { method: "POST", path: "/channels/<ID>/stop", desc: { zh: "停止播放（幂等）", en: "Stop play (idempotent)" } },
    ],
  },
  {
    key: "ptz",
    name: { zh: "云台 PTZ", en: "PTZ" },
    endpoints: [
      {
        method: "POST", path: "/channels/<ID>/ptz/control", desc: { zh: "云台控制", en: "PTZ control" },
        params: { zh: "body: 命令/速度等", en: "body: command/speed etc." },
        example: {
          curl: "curl -X POST '/channels/<ID>/ptz/control' -H 'Authorization: Bearer <TOKEN>' -H 'Content-Type: application/json' -d '{\"command\":\"up\",\"speed\":50}'",
          python: "requests.post(URL + f'/channels/{cid}/ptz/control', json={'command': 'up', 'speed': 50}, headers=H)",
          go: "body, _ := json.Marshal(map[string]any{'command': 'up', 'speed': 50})",
        },
      },
      { method: "GET", path: "/channels/<ID>/ptz/presets", desc: { zh: "预置位列表", en: "Preset list" }, params: { zh: "设备需支持云台；查询可能超时", en: "device must support PTZ; query may time out" } },
      { method: "POST", path: "/channels/<ID>/ptz/advanced", desc: { zh: "扩展 PTZ（精准控制等）", en: "Advanced PTZ (precise control)" } },
    ],
  },
  {
    key: "device-record",
    name: { zh: "设备录像调取（GB28181）", en: "Device Record Retrieval (GB28181)" },
    endpoints: [
      {
        method: "POST", path: "/channels/<ID>/records", desc: { zh: "录像目录查询（RecordInfo）", en: "Record directory query (RecordInfo)" },
        params: { zh: "body: start_at/end_at 秒或毫秒（旧 start/end 已弃用）, type=time/event", en: "body: start_at/end_at Unix seconds or milliseconds, type=time/event" },
        example: {
          curl: "curl -X POST '/channels/<ID>/records' -H 'Authorization: Bearer <TOKEN>' -H 'Content-Type: application/json' -d '{\"start_at\":1797000000,\"end_at\":1797086400,\"type\":\"time\"}'",
          python: "requests.post(URL + f'/channels/{cid}/records', json={'start_at': 1797000000, 'end_at': 1797086400, 'type': 'time'}, headers=H)",
          go: `body, _ := json.Marshal(map[string]any{"start_at": 1797000000, "end_at": 1797086400, "type": "time"})`,
        },
      },
      { method: "GET", path: "/channels/<ID>/records/progress", desc: { zh: "录像目录查询进度（sn 来自查询响应）", en: "Record query progress (sn from the query response)" }, params: { zh: "query: sn（必填）；仅返回属于该通道的进度，查询结束 10 分钟后过期", en: "query: sn (required); only progress owned by this channel, expires 10 min after the query ends" } },
      { method: "GET", path: "/channels/<ID>/record-calendar", desc: { zh: "某月有录像的日期（日历蓝点）", en: "Days with recordings in a month (calendar dots)" }, params: { zh: "query: month=YYYY-MM", en: "query: month=YYYY-MM" } },
      {
        method: "POST", path: "/channels/<ID>/playback", desc: { zh: "录像回放（Playback INVITE）", en: "Record playback (Playback INVITE)" },
        params: { zh: "body: start_at/end_at 秒或毫秒（旧 start_time/end_time 已弃用）", en: "body: start_at/end_at Unix seconds or milliseconds" },
        example: {
          curl: "curl -X POST '/channels/<ID>/playback' -H 'Authorization: Bearer <TOKEN>' -H 'Content-Type: application/json' -d '{\"start_at\":1797000000,\"end_at\":1797003600}'",
          python: "requests.post(URL + f'/channels/{cid}/playback', json={'start_at': 1797000000, 'end_at': 1797003600}, headers=H)",
          go: `body, _ := json.Marshal(map[string]int64{"start_at": 1797000000, "end_at": 1797003600})`,
        },
      },
      {
        method: "POST", path: "/channels/<ID>/download", desc: { zh: "录像下载（ZLM 录制归档）", en: "Record download (ZLM recording archive)" },
        params: { zh: "body: start_at/end_at 秒或毫秒（旧 start_time/end_time 已弃用）", en: "body: start_at/end_at Unix seconds or milliseconds" },
        example: {
          curl: "curl -X POST '/channels/<ID>/download' -H 'Authorization: Bearer <TOKEN>' -H 'Content-Type: application/json' -d '{\"start_at\":1797000000,\"end_at\":1797003600}'",
          python: "requests.post(URL + f'/channels/{cid}/download', json={'start_at': 1797000000, 'end_at': 1797003600}, headers=H)",
          go: `body, _ := json.Marshal(map[string]int64{"start_at": 1797000000, "end_at": 1797003600})`,
        },
      },
      { method: "GET", path: "/channels/<ID>/download", desc: { zh: "下载任务状态", en: "Download task status" } },
      { method: "GET", path: "/channels/<ID>/download/files", desc: { zh: "已归档下载文件列表", en: "Archived download files" } },
      { method: "GET", path: "/channels/<ID>/download/files/<NAME>", desc: { zh: "下载录像文件（支持 Range）", en: "Download record file (Range supported)" } },
    ],
  },
  {
    key: "alarms",
    name: { zh: "报警事件（GB28181）", en: "Alarm Events (GB28181)" },
    endpoints: [
      { method: "GET", path: "/alarms", desc: { zh: "报警事件列表（分页+过滤）", en: "Alarm event list (paged+filtered)" }, params: { zh: "page/size/device_id/alarm_method/alarm_priority/start_at/end_at", en: "page/size/device_id/alarm_method/alarm_priority/start_at/end_at" } },
      { method: "GET", path: "/alarms/<ID>", desc: { zh: "报警事件详情", en: "Alarm event detail" } },
    ],
  },
  {
    key: "ai-events",
    name: { zh: "AI 事件", en: "AI Events" },
    endpoints: [
      { method: "GET", path: "/events", desc: { zh: "AI 检测事件列表", en: "AI detection event list" }, params: { zh: "page/size/cid/label/start_at/end_at", en: "page/size/cid/label/start_at/end_at" } },
      { method: "GET", path: "/events/<ID>", desc: { zh: "事件详情", en: "Event detail" } },
      { method: "PUT", path: "/events/<ID>", desc: { zh: "更新事件", en: "Update event" } },
      { method: "DELETE", path: "/events/<ID>", desc: { zh: "删除事件", en: "Delete event" } },
      { method: "GET", path: "/events/image/<PATH>", desc: { zh: "事件抓拍图", en: "Event snapshot image" } },
    ],
  },
  {
    key: "media",
    name: { zh: "流媒体 / 平台录像", en: "Media / Platform Recordings" },
    endpoints: [
      { method: "GET", path: "/recordings/timeline", desc: { zh: "平台录像时间轴", en: "Recording timeline" }, params: { zh: "cid、start_at、end_at", en: "cid, start_at, end_at" } },
      { method: "GET", path: "/recordings/channels/<ID>/index.m3u8", desc: { zh: "平台录像播放列表", en: "Recording playlist" }, params: { zh: "start_at、end_at", en: "start_at, end_at" } },
      { method: "GET", path: "/recordings", params: { zh: "start_at、end_at（可选，旧 start_ms/end_ms 已弃用）", en: "start_at, end_at (optional)" }, desc: { zh: "平台录像列表", en: "Platform recording list" } },
      { method: "GET", path: "/static/recordings-video/<PATH>", desc: { zh: "平台录像视频文件", en: "Platform recording video file" } },
      { method: "GET", path: "/static/recordings/<PATH>", desc: { zh: "平台录像静态资源", en: "Platform recording static asset" } },
      { method: "GET", path: "/media_servers", desc: { zh: "流媒体服务器列表", en: "Media server list" } },
      { method: "PUT", path: "/media_servers/<ID>", desc: { zh: "修改流媒体服务器", en: "Update media server" } },
      { method: "GET", path: "/proxy/sms/<PATH>", desc: { zh: "流媒体代理（播放地址经此转发）", en: "Media proxy (play addresses relayed)" } },
    ],
  },
  {
    key: "config",
    name: { zh: "配置", en: "Config" },
    endpoints: [
      { method: "GET", path: "/configs/info", desc: { zh: "平台配置信息", en: "Platform config info" } },
      { method: "PUT", path: "/configs/info/sip", desc: { zh: "修改 SIP 配置", en: "Update SIP config" } },
    ],
  },
  {
    key: "onvif-server",
    name: { zh: "ONVIF 服务端", en: "ONVIF Server" },
    endpoints: [
      { method: "GET", path: "/onvif/device_service", desc: { zh: "ONVIF 设备服务（作为 ONVIF 网关）", en: "ONVIF device service (as ONVIF gateway)" } },
      { method: "GET", path: "/onvif/media_service", desc: { zh: "ONVIF 媒体服务", en: "ONVIF media service" } },
      { method: "GET", path: "/onvif/profiles", desc: { zh: "ONVIF 配置集", en: "ONVIF profiles" } },
    ],
  },
];

/** 通用示例生成器：无显式 example 的接口按 method+path 模板生成三语言精简示例 */
export function genericExample(ep: ApiEndpoint): ApiExample {
  const m = ep.method;
  const url = ep.path;
  return {
    curl: m === "GET"
      ? "curl -H 'Authorization: Bearer <TOKEN>' '" + url + "'"
      : "curl -X " + m + " -H 'Authorization: Bearer <TOKEN>' -H 'Content-Type: application/json' '" + url + "'",
    python: "requests." + m.toLowerCase() + "(URL + '" + url + "', headers=H)",
    go: "req, _ := http.NewRequest('" + m + "', URL + '" + url + "', nil)\nreq.Header.Set('Authorization', 'Bearer <TOKEN>')",
  };
}
