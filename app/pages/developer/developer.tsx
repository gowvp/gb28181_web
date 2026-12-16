import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BookOpen, Copy, Plus, RefreshCw, ShieldOff } from "lucide-react";
import { useState } from "react";
import { Button, Tag } from "antd";
import type { TableProps } from "antd";
import dayjs from "dayjs";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { TableQuery } from "~/components/xui/table-query";
import {
  FindAPITokens,
  CreateAPIToken,
  RevokeAPIToken,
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

export default function DeveloperView() {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);

  const onCreate = async () => {
    if (!name.trim()) return;
    try {
      const res = await CreateAPIToken(name.trim());
      const tok = res.data?.data?.token;
      if (tok) {
        setCreatedToken(tok);
        setName("");
        qc.invalidateQueries({ queryKey: [findAPITokensKey] });
      } else {
        toast.error(t("token_create_failed"));
      }
    } catch (err) {
      toast.error(String((err as Error)?.message ?? err));
    }
  };

  const onRevoke = async (id: number) => {
    await RevokeAPIToken(id);
    qc.invalidateQueries({ queryKey: [findAPITokensKey] });
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success(t("api_docs_copied"));
  };

  // TableQuery 的 fetchFn 约定：返回信封 {data:{items,total}}
  const fetchTokens = async () => {
    const res = await FindAPITokens();
    const items = res.data?.data?.items ?? [];
    return { data: { items, total: items.length } };
  };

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
    {
      title: t("token_status"),
      dataIndex: "revoked",
      key: "revoked",
      render: (revoked: boolean) =>
        revoked ? (
          <Tag>{t("token_status_revoked")}</Tag>
        ) : (
          <Tag color="green">{t("token_status_active")}</Tag>
        ),
    },
    { title: t("token_call_count"), dataIndex: "call_count", key: "call_count" },
    {
      title: t("token_last_used"),
      dataIndex: "last_used_at",
      key: "last_used_at",
      render: (v: string | null) =>
        v ? dayjs(v).format("YYYY-MM-DD HH:mm:ss") : t("token_never_used"),
    },
    {
      title: t("token_created_at"),
      dataIndex: "created_at",
      key: "created_at",
      render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm:ss"),
    },
    {
      title: t("token_action"),
      key: "action",
      render: (_: unknown, record: APITokenItem) =>
        record.revoked ? null : (
          <Button size="small" danger icon={<ShieldOff />} onClick={() => onRevoke(record.id)}>
            {t("token_revoke")}
          </Button>
        ),
    },
  ];

  return (
    <div className="bg-transparent p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex items-center gap-2">
          <Button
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
        <div className="text-[13px] leading-6 text-slate-500">
          {t("developer_intro")}
        </div>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle className="text-[15px]">
              {t("developer_docs_title")}
            </CardTitle>
            <Button size="small" icon={<BookOpen />} onClick={() => navigate("/api-docs")}>
              {t("developer_docs_open")}
            </Button>
          </CardHeader>
          <CardContent className="text-[12.5px] text-slate-500">
            {t("developer_docs_desc")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-[15px]">
              {t("token_list_title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                placeholder={t("token_name_placeholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="max-w-xs"
              />
              <Button type="primary" icon={<Plus />} onClick={onCreate}>
                {t("token_create")}
              </Button>
              <Button
                icon={<RefreshCw />}
                onClick={() => qc.invalidateQueries({ queryKey: [findAPITokensKey] })}
              >
                {t("token_refresh")}
              </Button>
            </div>
            {createdToken ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[12.5px] text-amber-900">
                <div className="mb-1">{t("token_created")}</div>
                <div className="flex items-center gap-2">
                  <code className="break-all font-mono text-[12px]">
                    {createdToken}
                  </code>
                  <Button size="small" icon={<Copy />} onClick={() => copy(createdToken)} />
                </div>
              </div>
            ) : null}
            {/* 上游 glass 表格卡片 + TableQuery（XTable 移动端安全） */}
            <div className="w-full overflow-hidden rounded-[20px]" style={GLASS_CARD_STYLE}>
              <TableQuery
                queryKey={findAPITokensKey}
                fetchFn={fetchTokens}
                columns={columns}
                defaultFilters={{ page: 1, size: 50 }}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
