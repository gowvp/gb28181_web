import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Tag, Select, Button as AntdButton } from "antd";
import type { TableProps } from "antd";
import { Button, buttonVariants } from "~/components/ui/button";
import dayjs from "dayjs";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { TableQuery } from "~/components/xui/table-query";
import { XButtonDelete } from "~/components/xui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { PopoverClose } from "@radix-ui/react-popover";
import { CircleAlert } from "lucide-react";
import {
  FindAPITokens,
  CreateAPIToken,
  RevokeAPIToken,
  DeleteAPIToken,
  findAPITokensKey,
} from "~/service/api/apitoken/apitoken";
import type { APITokenItem } from "~/service/api/apitoken/state";
import { toast } from "sonner";

// 上游 glass 表格卡片外壳（rtmp.tsx 同款）
const GLASS_CARD_STYLE: React.CSSProperties = {
  background: "rgba(255,255,255,0.70)",
  backdropFilter: "blur(40px)",
  WebkitBackdropFilter: "blur(40px)",
  border: "1px solid rgba(255,255,255,0.6)",
  boxShadow:
    "0 4px 16px rgba(0,0,0,0.05), inset 0 1px 0 rgba(255,255,255,0.9)",
};

const fmtTime = (v: string | null, never: string) =>
  v ? dayjs(v).format("YYYY-MM-DD HH:mm:ss") : never;

export default function DeveloperView() {
  const { t, i18n } = useTranslation("common");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [duration, setDuration] = useState<number>();
  const [whitelist, setWhitelist] = useState("");
  const [creating, setCreating] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const isMobile = typeof window !== "undefined" && window.innerWidth < 768;

  const { data, isLoading } = useQuery({
    queryKey: [findAPITokensKey],
    queryFn: FindAPITokens,
  });
  const items: APITokenItem[] = data?.data?.items ?? [];

  const refresh = () => qc.invalidateQueries({ queryKey: [findAPITokensKey] });

  const onCreate = async () => {
    if (!name.trim() || !duration || creating) return;
    setCreating(true);
    try {
      const expiresAt = new Date(Date.now() + duration * 86400000).toISOString();
      const ips = whitelist.split(/[,，;；\s]+/).filter(Boolean);
      const res = await CreateAPIToken(name.trim(), expiresAt, ips);
      const tok = res.data?.token;
      if (tok) {
        setCreatedToken(tok);
        setName("");
        setDuration(undefined);
        setWhitelist("");
        refresh();
      } else {
        toast.error(t("token_create_failed"));
      }
    } catch (err) {
      const response = err as { response?: {data?: {msg?: string}} };
      toast.error(response.response?.data?.msg ?? t("token_create_failed"));
    } finally {
      setCreating(false);
    }
  };

  const onRevoke = async (id: number) => {
    await RevokeAPIToken(id);
    refresh();
  };

  const onDelete = async (id: number) => {
    await DeleteAPIToken(id);
    refresh();
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success(t("api_docs_copied"));
  };

  // 作废二次确认（上游 XButtonDelete 同款 Popover 结构）
  const revokeConfirm = (id: number) => (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
        >
          {t("token_revoke")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-36">
        <div className="grid gap-4">
          <div className="space-y-2">
            <p className="flex items-center text-sm text-muted-foreground">
              <CircleAlert
                className="inline-block pr-2"
                fill="orange"
                color="white"
                size={28}
              />
              {t("token_revoke_confirm")}
            </p>
          </div>
          <div className="grid gap-2">
            <div className="grid grid-cols-2 items-center gap-4">
              <PopoverClose>
                <Button size="sm" variant="outline" className="w-full">
                  {t("token_cancel")}
                </Button>
              </PopoverClose>
              <PopoverClose>
                <Button size="sm" onClick={() => onRevoke(id)}>
                  {t("token_confirm")}
                </Button>
              </PopoverClose>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );

  // 操作列（上游体系）：已作废→XButtonDelete（Popover 二次确认）；有效→作废（Popover 二次确认）
  const actionCell = (record: APITokenItem) =>
    record.revoked ? (
      <XButtonDelete onConfirm={() => onDelete(record.id)} />
    ) : (
      revokeConfirm(record.id)
    );

  const statusTag = (record: APITokenItem) =>
    record.revoked ? <Tag>{t("token_status_revoked")}</Tag> :
    record.expired ? <Tag>{t("token_status_expired")}</Tag> :
    <Tag color="green">{t("token_status_active")}</Tag>;
  const expires = (record: APITokenItem) => fmtTime(record.expires_at, t("token_legacy_no_expiry"));
  const ipList = (record: APITokenItem) => record.ip_whitelist?.length ? record.ip_whitelist.join(", ") : t("token_ip_any");

  const columns: TableProps<APITokenItem>["columns"] = [
    { title: t("token_name"), dataIndex: "name", key: "name" },
    {
      title: "Token",
      dataIndex: "token_masked",
      key: "token_masked",
      render: (v: string) => (
        <span className="font-mono text-[11.5px] text-slate-500">{v}</span>
      ),
    },
    { title: t("token_status"), key: "status", render: (_, record) => statusTag(record) },
    { title: t("token_expires_at"), key: "expires_at", render: (_,record) => expires(record) },
    { title: t("token_ip_whitelist"), key: "ip_whitelist", render: (_,record) => <span className="break-all">{ipList(record)}</span> },
    {
      title: t("token_last_used"),
      dataIndex: "last_used_at",
      key: "last_used_at",
      render: (v: string | null) => fmtTime(v, t("token_never_used")),
    },
    {
      title: t("token_created_at"),
      dataIndex: "created_at",
      key: "created_at",
      render: (v: string) => fmtTime(v, ""),
    },
    {
      title: t("token_action"),
      key: "action",
      render: (_: unknown, r: APITokenItem) => actionCell(r),
    },
  ];

  // 移动端：卡片列表（不溢出、元素可控）；桌面端：TableQuery 表格
  const mobileList = (
    <div className="space-y-2">
      {items.length === 0 && !isLoading ? (
        <div className="py-4 text-center text-[12.5px] text-slate-400">
          {t("token_empty")}
        </div>
      ) : null}
      {items.map((it) => (
        <div
          key={it.id}
          className="rounded-xl border border-slate-200/60 bg-white/70 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[13px] font-medium text-slate-800">
                {it.name}
              </span>
              {statusTag(it)}
            </div>
            {actionCell(it)}
          </div>
          <div className="mt-1 break-all font-mono text-[11px] text-slate-500">
            {it.token_masked}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
            <span>{t("token_expires_at")} {expires(it)}</span>
            <span>{t("token_ip_whitelist")} {ipList(it)}</span>
            <span>
              {t("token_last_used")}{" "}
              {fmtTime(it.last_used_at, t("token_never_used"))}
            </span>
            <span>
              {t("token_created_at")} {fmtTime(it.created_at, "")}
            </span>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="bg-transparent p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        {/* 返回按钮：上游 detail 页同款 antd Button type=text */}
        <div className="flex items-center gap-2">
          <AntdButton
            type="text"
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={() =>
              window.history.length > 1 ? navigate(-1) : navigate("/desktop")
            }
          />
          <span className="text-base font-semibold text-gray-900">
            {t("developer_title")}
          </span>
        </div>

        <Card>
          <div className="flex items-center justify-between gap-2 p-4">
            <span className="text-[15px] font-semibold text-slate-700">
              {t("developer_docs_title")}
            </span>
            <a
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href="https://s.apifox.cn/7b67c918-5f72-4f64-b71d-0593d7427b93"
              target="_blank"
              rel="noreferrer"
            >
              {t("developer_docs_open")}
            </a>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2 p-4">
            <span className="text-[15px] font-semibold text-slate-700">
              {i18n.language.startsWith("zh") ? "国标设备模拟器" : "GB28181 device simulator"}
            </span>
            <Button variant="outline" size="sm" onClick={() => navigate("/developer/simulator")}>
              {i18n.language.startsWith("zh") ? "打开模拟器" : "Open simulator"}
            </Button>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2 p-4">
            <span className="text-[15px] font-semibold text-foreground">MCP</span>
            <Button variant="outline" size="sm" onClick={() => navigate("/developer/mcp")}>
              {i18n.language.startsWith("zh") ? "打开 MCP" : "Open MCP"}
            </Button>
          </div>
        </Card>

        {/* 令牌管理 */}
        <Card>
          <div className="p-4 pb-2 text-[15px] font-semibold text-slate-700">
            {t("token_list_title")}
          </div>
          <CardContent className="space-y-3 px-4 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                placeholder={t("token_name_placeholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="max-w-xs"
              />
              <Select
                aria-label={t("token_expiry")}
                placeholder={t("token_expiry")}
                value={duration}
                onChange={setDuration}
                className="min-w-32"
                options={[1,7,30,90,365].map(days => ({value:days,label:t("token_days",{count:days})}))}
              />
              <Input
                aria-label={t("token_ip_whitelist")}
                placeholder={t("token_ip_placeholder")}
                value={whitelist}
                onChange={(e) => setWhitelist(e.target.value)}
                className="max-w-xs"
              />
              <Button size="sm" disabled={!name.trim() || !duration || creating} onClick={onCreate}>
                {t("token_create")}
              </Button>
            </div>
            {createdToken ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[12.5px] text-amber-900">
                <div className="mb-1">{t("token_created")}</div>
                <div className="flex items-center gap-2">
                  <code className="break-all font-mono text-[12px]">
                    {createdToken}
                  </code>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => copy(createdToken)}
                  >
                    {t("api_docs_copy")}
                  </Button>
                </div>
              </div>
            ) : null}
            {isMobile ? (
              mobileList
            ) : (
              <div
                className="w-full overflow-hidden rounded-[20px]"
                style={GLASS_CARD_STYLE}
              >
                <TableQuery
                  queryKey={findAPITokensKey}
                  fetchFn={FindAPITokens}
                  columns={columns}
                  defaultFilters={{ page: 1, size: 50 }}
                />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
