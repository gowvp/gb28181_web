import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BookOpen, Copy, Plus, RefreshCw, ShieldOff } from "lucide-react";
import { useState } from "react";
import { Button, Table, Tag } from "antd";
import type { TableProps } from "antd";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import {
  FindAPITokens,
  CreateAPIToken,
  RevokeAPIToken,
  findAPITokensKey,
} from "~/service/api/apitoken/apitoken";
import type { APITokenItem } from "~/service/api/apitoken/state";
import { toast } from "sonner";
import dayjs from "dayjs";

export default function DeveloperView() {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: [findAPITokensKey],
    queryFn: () => FindAPITokens(),
  });
  // axios 响应 → 信封 {code,data,msg} → data.items（三层）
  const items = data?.data?.data?.items ?? [];

  const onCreate = async () => {
    if (!name.trim()) return;
    try {
      const res = await CreateAPIToken(name.trim());
      const tok = res.data?.data?.token;
      if (tok) {
        setCreatedToken(tok);
        setName("");
        refetch();
      } else {
        toast.error(t("token_create_failed"));
      }
    } catch (err) {
      toast.error(String((err as Error)?.message ?? err));
    }
  };

  const onRevoke = async (id: number) => {
    await RevokeAPIToken(id);
    refetch();
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success(t("api_docs_copied"));
  };

  // 上游 detail 页同款 antd Table：移动端 scroll、Tag 徽章、small 尺寸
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
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-[15px]">
              {t("developer_docs_title")}
            </CardTitle>
            <Button
              size="small"
              icon={<BookOpen />}
              onClick={() => navigate("/api-docs")}
            >
              {t("developer_docs_open")}
            </Button>
          </CardHeader>
          <CardContent className="text-[12.5px] text-slate-500">
            {t("developer_docs_desc")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-[15px]">
              {t("token_list_title")}
            </CardTitle>
            <Button
              size="small"
              icon={<RefreshCw />}
              onClick={() => refetch()}
            >
              {t("token_refresh")}
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 overflow-hidden">
            <div className="flex flex-wrap gap-2">
              <Input
                placeholder={t("token_name_placeholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="max-w-xs"
              />
              <Button type="primary" icon={<Plus />} onClick={onCreate}>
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
                    size="small"
                    icon={<Copy />}
                    onClick={() => copy(createdToken)}
                  />
                </div>
              </div>
            ) : null}
            {/* 上游 containment 写法：overflow-hidden 外壳裁剪表格溢出，表内横向滚动 */}
            <div className="w-full overflow-hidden">
              <Table<APITokenItem>
                columns={columns}
                dataSource={items}
                rowKey="id"
                size="small"
                loading={isLoading}
                pagination={false}
                scroll={{ x: "max-content" }}
                locale={{ emptyText: t("token_empty") }}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
