import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Tag, Button as AntdButton, Checkbox, Modal } from "antd";
import type { TableProps } from "antd";
import { Button } from "~/components/ui/button";
import dayjs from "dayjs";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { TableQuery } from "~/components/xui/table-query";
import { API_CATEGORIES } from "~/pages/api-docs/api-docs.data";
import { scopeOfClass, SCOPE_CLASSES } from "~/pages/api-docs/scope";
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
  const [scopes, setScopes] = useState<string[]>(["read"]);
  const [modalOpen, setModalOpen] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const isMobile = typeof window !== "undefined" && window.innerWidth < 768;

  const { data, isLoading, isError, error } = useQuery({
    queryKey: [findAPITokensKey],
    queryFn: async () => {
      const res = await FindAPITokens();
      if (res.data?.code && res.data.code !== 0) {
        throw new Error(res.data.msg || "query failed");
      }
      const items = res.data?.data?.items ?? [];
      return { data: { items, total: items.length } };
    },
  });
  const items: APITokenItem[] = data?.data?.items ?? [];
  const listError = isError
    ? (error as { response?: { data?: { msg?: string } } })?.response?.data?.msg ||
      (error as Error)?.message ||
      t("token_list_load_failed")
    : "";

  const refresh = () => qc.invalidateQueries({ queryKey: [findAPITokensKey] });

  const onCreate = async () => {
    if (!name.trim()) return;
    try {
      const res = await CreateAPIToken(name.trim(), scopes);
      if (res.data?.code && res.data.code !== 0) {
        throw new Error(res.data.msg || t("token_create_failed"));
      }
      const tok = res.data?.data?.token;
      // 仅在后端确认创建成功（返回明文）后才展示新令牌
      if (tok) {
        setCreatedToken(tok);
        setName("");
        setModalOpen(false);
        refresh();
      } else {
        toast.error(t("token_create_failed"));
      }
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { msg?: string } } })?.response?.data?.msg ||
          (err as Error)?.message ||
          t("token_create_failed"),
      );
    }
  };

  const errMsg = (err: unknown) =>
    (err as { response?: { data?: { msg?: string } } })?.response?.data?.msg ||
    (err as Error)?.message ||
    t("token_action_failed");

  const onRevoke = async (id: number) => {
    try {
      const res = await RevokeAPIToken(id);
      if (res.data?.code && res.data.code !== 0) {
        throw new Error(res.data.msg || t("token_revoke_failed"));
      }
      toast.success(t("token_revoke_ok"));
      refresh();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const onDelete = async (id: number) => {
    try {
      const res = await DeleteAPIToken(id);
      if (res.data?.code && res.data.code !== 0) {
        throw new Error(res.data.msg || t("token_delete_failed"));
      }
      toast.success(t("token_delete_ok"));
      refresh();
    } catch (err) {
      toast.error(errMsg(err));
    }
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
    {
      title: t("token_scopes_title"),
      dataIndex: "scopes",
      key: "scopes",
      render: (sc: string[]) =>
        sc.length === 0 ? (
          <Tag color="orange">{t("token_class_legacy")}</Tag>
        ) : (
          sc.map((s) => (
            <Tag key={s}>{t("token_class_" + s)}</Tag>
          ))
        ),
    },
    { title: t("token_call_count"), dataIndex: "call_count", key: "call_count" },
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
  const mobileList = listError ? (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
    >
      {listError}
    </div>
  ) : (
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
              {it.revoked ? (
                <Tag>{t("token_status_revoked")}</Tag>
              ) : (
                <Tag color="green">{t("token_status_active")}</Tag>
              )}
            </div>
            {actionCell(it)}
          </div>
          <div className="mt-1 break-all font-mono text-[11px] text-slate-500">
            {it.token_masked}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
            <span>
              {t("token_call_count")} {it.call_count}
            </span>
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

  const allEndpoints = API_CATEGORIES.flatMap((c) => c.endpoints);
  const coverageGroups = [
    {
      key: "read",
      label: t("token_class_read"),
      items: allEndpoints.filter((e) => scopeOfClass(e.method, e.path) === "read"),
    },
    {
      key: "create",
      label: t("token_sub_create"),
      items: allEndpoints.filter(
        (e) => scopeOfClass(e.method, e.path) === "write" && e.method === "POST",
      ),
    },
    {
      key: "update",
      label: t("token_sub_update"),
      items: allEndpoints.filter(
        (e) => scopeOfClass(e.method, e.path) === "write" && e.method === "PUT",
      ),
    },
    {
      key: "delete",
      label: t("token_class_delete"),
      items: allEndpoints.filter((e) => scopeOfClass(e.method, e.path) === "delete"),
    },
    {
      key: "action",
      label: t("token_class_action"),
      items: allEndpoints.filter((e) => scopeOfClass(e.method, e.path) === "action"),
    },
  ];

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
        <div className="text-[13px] leading-6 text-slate-500">
          {t("developer_intro")}
        </div>

        {/* 文档卡片 */}
        <Card>
          <div className="flex items-center justify-between gap-2 p-4 pb-2">
            <span className="text-[15px] font-semibold text-slate-700">
              {t("developer_docs_title")}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/api-docs")}
            >
              {t("developer_docs_open")}
            </Button>
          </div>
          <CardContent className="px-4 pb-4 text-[12.5px] text-slate-500">
            {t("developer_docs_desc")}
          </CardContent>
        </Card>

        {/* 令牌管理 */}
        <Card>
          <div className="p-4 pb-2 text-[15px] font-semibold text-slate-700">
            {t("token_list_title")}
          </div>
          <CardContent className="space-y-3 px-4 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <AntdButton
                type="primary"
                size="small"
                onClick={() => setModalOpen(true)}
              >
                {t("token_create")}
              </AntdButton>
              <details className="w-full">
                <summary className="cursor-pointer text-[12px] text-blue-600">
                  {t("token_scope_coverage")}
                </summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {SCOPE_CLASSES.map((cls) => (
                    <div
                      key={cls}
                      className="rounded-lg border border-slate-200/60 bg-white/60 p-2"
                    >
                      <div className="mb-1 text-[12px] font-semibold text-slate-600">
                        {t("token_class_" + cls)}
                      </div>
                      <ul className="space-y-0.5">
                        {API_CATEGORIES.flatMap((cat) =>
                          cat.endpoints
                            .filter((e) => scopeOfClass(e.method, e.path) === cls)
                            .map((e) => (
                              <li
                                key={e.method + e.path}
                                className="text-[11px] text-slate-500"
                              >
                                <span className="font-mono">{e.method}</span> {e.path}
                              </li>
                            )),
                        )}
                      </ul>
                    </div>
                  ))}
                </div>
              </details>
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
            <Modal
              open={modalOpen}
              title={t("token_create_modal_title")}
              okText={t("token_confirm")}
              cancelText={t("token_cancel")}
              onOk={onCreate}
              onCancel={() => setModalOpen(false)}
            >
              <div className="space-y-3">
                <Input
                  placeholder={t("token_name_placeholder")}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Checkbox.Group
                  value={scopes}
                  onChange={(vals) => setScopes(vals as string[])}
                  options={[
                    { label: t("token_class_read"), value: "read" },
                    { label: t("token_class_write"), value: "write" },
                    { label: t("token_class_delete"), value: "delete" },
                    { label: t("token_class_action"), value: "action" },
                  ]}
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  {coverageGroups.map((g) => (
                    <div
                      key={g.key}
                      className="rounded-lg border border-slate-200/60 bg-white/60 p-2"
                    >
                      <div className="mb-1 text-[12px] font-semibold text-slate-600">
                        {g.label}
                      </div>
                      <ul className="max-h-40 space-y-0.5 overflow-y-auto">
                        {g.items.map((e) => (
                          <li
                            key={e.method + e.path}
                            className="text-[11px] text-slate-500"
                          >
                            <span className="font-mono">{e.method}</span> {e.path}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </Modal>
            {isMobile ? (
              mobileList
            ) : (
              <div
                className="w-full overflow-hidden rounded-[20px]"
                style={GLASS_CARD_STYLE}
              >
                <TableQuery
                  queryKey={findAPITokensKey}
                  fetchFn={async () => {
                    const res = await FindAPITokens();
                    if (res.data?.code && res.data.code !== 0) {
                      throw new Error(res.data.msg || t("token_list_load_failed"));
                    }
                    const its = res.data?.data?.items ?? [];
                    return { data: { items: its, total: its.length } };
                  }}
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
