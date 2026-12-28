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
  const prompt = data && label(
    `请在当前 AI 客户端中添加名为 owl 的 MCP 服务，保留已有配置。

传输协议：Streamable HTTP
URL：${data.mcp_url}
请求头：Authorization: ${data.authorization}

请提示我安全填入开发者选项中创建的 API Token。完成配置后，验证 MCP initialize 并调用 get_api_docs 读取接口文档。后续调用 Owl REST API 时使用同一 Token。`,
    `Add an MCP server named owl to the current AI client, preserving existing configuration.

Transport: Streamable HTTP
URL: ${data.mcp_url}
Header: Authorization: ${data.authorization}

Prompt me to securely enter an API token created in Developer options. Verify MCP initialize and call get_api_docs to read API documentation. Use the same token for subsequent Owl REST API requests.`,
  );

  return (
    <ToolPage title="MCP">
      {isLoading && <p className="text-sm text-muted-foreground">{label("加载中…", "Loading…")}</p>}
      {isError && (
        <section className={toolPanel}>
          <p className="text-sm text-destructive">{label("无法读取 MCP 配置", "Unable to load MCP settings")}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => void refetch()}>{label("重试", "Retry")}</Button>
        </section>
      )}
      {prompt && (
        <section className={toolPanel}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{label("添加 MCP 的提示词", "MCP setup prompt")}</h2>
            <Button variant="outline" size="sm" onClick={() => void copy(prompt)}><Copy size={14} aria-hidden="true" />{label("复制提示词", "Copy prompt")}</Button>
          </div>
          <pre className="select-all whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 p-4 text-sm leading-7">{prompt}</pre>
        </section>
      )}
    </ToolPage>
  );
}
