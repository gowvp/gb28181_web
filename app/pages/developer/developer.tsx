import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BookOpen, Copy, Plus, RefreshCw, ShieldOff } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { FindAPITokens, CreateAPIToken, RevokeAPIToken, findAPITokensKey } from "~/service/api/apitoken/apitoken";
import { toast } from "sonner";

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
      // axios 响应 → {code,data,msg} 信封 → 令牌在 data.data.token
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

  return (
    <div className="bg-transparent p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate("/")}
          />
          <span className="text-base font-semibold text-gray-900">
            {t("developer_title")}
          </span>
        </div>
        <div className="text-[13px] leading-6 text-slate-500">{t("developer_intro")}</div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-[15px]">{t("developer_docs_title")}</CardTitle>
            <Button size="sm" onClick={() => navigate("/api-docs")}>
              <BookOpen className="mr-1 h-4 w-4" />
              {t("developer_docs_open")}
            </Button>
          </CardHeader>
          <CardContent className="text-[12.5px] text-slate-500">
            {t("developer_docs_desc")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-[15px]">{t("token_list_title")}</CardTitle>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              <RefreshCw className="mr-1 h-4 w-4" />
              {t("token_refresh")}
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input
                placeholder={t("token_name_placeholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="max-w-xs"
              />
              <Button onClick={onCreate}>
                <Plus className="mr-1 h-4 w-4" />
                {t("token_create")}
              </Button>
            </div>
            {createdToken ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[12.5px] text-amber-900">
                <div className="mb-1">{t("token_created")}</div>
                <div className="flex items-center gap-2">
                  <code className="break-all font-mono text-[12px]">{createdToken}</code>
                  <Button size="sm" variant="outline" onClick={() => copy(createdToken)}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ) : null}
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b text-left text-slate-500">
                    <th className="py-2 pr-3 font-medium">{t("token_name")}</th>
                    <th className="py-2 pr-3 font-medium">Token</th>
                    <th className="py-2 pr-3 font-medium">{t("token_status")}</th>
                    <th className="py-2 pr-3 font-medium">{t("token_call_count")}</th>
                    <th className="py-2 pr-3 font-medium">{t("token_last_used")}</th>
                    <th className="py-2 pr-3 font-medium">{t("token_created_at")}</th>
                    <th className="py-2 font-medium">{t("token_action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 && !isLoading ? (
                    <tr>
                      <td colSpan={7} className="py-4 text-center text-slate-400">
                        {t("token_empty")}
                      </td>
                    </tr>
                  ) : null}
                  {items.map((it) => (
                    <tr key={it.id} className="border-b border-slate-100">
                      <td className="py-2 pr-3">{it.name}</td>
                      <td className="py-2 pr-3 font-mono text-[11.5px] text-slate-500">{it.token_masked}</td>
                      <td className="py-2 pr-3">
                        <Badge variant={it.revoked ? "secondary" : "default"}>
                          {it.revoked ? t("token_status_revoked") : t("token_status_active")}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3">{it.call_count}</td>
                      <td className="py-2 pr-3 text-slate-500">
                        {it.last_used_at ? it.last_used_at : t("token_never_used")}
                      </td>
                      <td className="py-2 pr-3 text-slate-500">{it.created_at}</td>
                      <td className="py-2">
                        {it.revoked ? null : (
                          <Button size="sm" variant="outline" onClick={() => onRevoke(it.id)}>
                            <ShieldOff className="mr-1 h-3.5 w-3.5" />
                            {t("token_revoke")}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
