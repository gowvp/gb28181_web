import { useQuery } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { service } from "~/service/config/http";
import { ToolPage, toolPanel } from "./tool-layout";

type MCPInfo = {
  mcp_url: string;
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
  const installURL = data && new URL("/install/mcp", data.mcp_url).href;
  const prompt = installURL && label(
    `请读取 ${installURL} 并按说明安装 Owl MCP，向我索取 API Token。`,
    `Read ${installURL} and follow the instructions to install Owl MCP. Ask me for an API token.`,
  );
  const config = data && JSON.stringify({
    mcpServers: {
      owl: {
        type: "http",
        url: data.mcp_url,
        headers: { Authorization: data.authorization },
      },
    },
  }, null, 2);

  return (
    <ToolPage title="MCP">
      {isLoading && <p className="text-sm text-muted-foreground">{label("加载中…", "Loading…")}</p>}
      {isError && (
        <section className={toolPanel}>
          <p className="text-sm text-destructive">{label("无法读取 MCP 配置", "Unable to load MCP settings")}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => void refetch()}>{label("重试", "Retry")}</Button>
        </section>
      )}
      {prompt && config && (
        <div className="space-y-3">
        <section className={toolPanel}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{label("添加 MCP 的提示词", "MCP setup prompt")}</h2>
            <Button variant="outline" size="sm" onClick={() => void copy(prompt)}><Copy size={14} aria-hidden="true" />{label("复制提示词", "Copy prompt")}</Button>
          </div>
          <pre className="select-all whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 p-4 text-sm leading-7">{prompt}</pre>
        </section>
        <section className={toolPanel}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{label("客户端配置", "Client configuration")}</h2>
            <Button variant="outline" size="sm" onClick={() => void copy(config)}><Copy size={14} aria-hidden="true" />{label("复制配置", "Copy configuration")}</Button>
          </div>
          <pre className="select-all overflow-auto rounded-md border border-border bg-muted/40 p-3 text-sm leading-6"><code>{config}</code></pre>
        </section>
        </div>
      )}
    </ToolPage>
  );
}
