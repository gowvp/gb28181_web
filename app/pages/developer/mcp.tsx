import { useQuery } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { service } from "~/service/config/http";
import { ToolPage, toolPanel } from "./tool-layout";

type MCPInfo = {
  mcp_url: string;
  api_base_url: string;
  openapi_index: string;
  authorization: string;
};

async function copyText(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  try {
    area.select();
    if (!document.execCommand("copy")) throw new Error("copy failed");
  } finally {
    area.remove();
  }
}

export default function MCPView() {
  const { i18n } = useTranslation();
  const label = (zh: string, en: string) => i18n.language.startsWith("zh") ? zh : en;
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["owl-mcp-info"],
    queryFn: async () => (await service.get<MCPInfo>("/mcp/info")).data,
    retry: false,
  });

  const copy = async (text: string) => {
    try {
      await copyText(text);
      toast.success(label("已复制", "Copied"));
    } catch {
      toast.error(label("复制失败，请手动复制", "Copy failed; copy manually"));
    }
  };
  const config = data && JSON.stringify({
    mcpServers: {
      owl: {
        type: "http",
        url: data.mcp_url,
        headers: { Authorization: data.authorization },
      },
    },
  }, null, 2);
  const rows = data ? [
    { name: "MCP URL", value: data.mcp_url },
    { name: label("REST API 地址", "REST API URL"), value: data.api_base_url },
    { name: label("OpenAPI 文档", "OpenAPI documents"), value: data.openapi_index },
  ] : [];

  return (
    <ToolPage title="MCP">
      {isLoading && <p className="text-sm text-muted-foreground">{label("加载中…", "Loading…")}</p>}
      {isError && (
        <section className={toolPanel}>
          <p className="text-sm text-destructive">{label("无法读取 MCP 配置", "Unable to load MCP settings")}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => void refetch()}>{label("重试", "Retry")}</Button>
        </section>
      )}
      {data && config && (
        <div className="space-y-3">
          <section className={toolPanel}>
            <h2 className="mb-4 text-base font-semibold">{label("服务器地址", "Server addresses")}</h2>
            <div className="space-y-3">
              {rows.map((row) => (
                <div key={row.name}>
                  <label className="mb-1 block text-sm font-medium">{row.name}</label>
                  <div className="flex min-w-0 items-center gap-2">
                    <code className="min-w-0 flex-1 select-all break-all rounded-md border border-border bg-background px-3 py-2 text-sm">{row.value}</code>
                    <Button variant="outline" size="sm" onClick={() => void copy(row.value)} aria-label={label("复制 ", "Copy ") + row.name}><Copy size={14} aria-hidden="true" />{label("复制", "Copy")}</Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className={toolPanel}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{label("客户端配置", "Client configuration")}</h2>
              <Button variant="outline" size="sm" onClick={() => void copy(config)}><Copy size={14} aria-hidden="true" />{label("复制配置", "Copy configuration")}</Button>
            </div>
            <pre className="overflow-auto rounded-md border border-border bg-muted/40 p-3 text-sm leading-6"><code>{config}</code></pre>
            <p className="mt-2 text-xs text-muted-foreground">{label("将 <OWL_API_TOKEN> 替换为开发者选项中的 API Token。", "Replace <OWL_API_TOKEN> with an API token from Developer options.")}</p>
          </section>
        </div>
      )}
    </ToolPage>
  );
}
