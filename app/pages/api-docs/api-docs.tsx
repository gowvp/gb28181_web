import { useTranslation } from "react-i18next";
import { useMemo, useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "antd";
import { GlassSearch } from "~/components/ui/glass-search";
import { cn } from "~/lib/utils";
import { API_CATEGORIES, genericExample, type ApiEndpoint } from "./api-docs.data";
import { scopeOfClass } from "./scope";
import { Tag } from "antd";

const METHOD_COLORS: Record<string, string> = {
  GET: "bg-emerald-500/90",
  POST: "bg-blue-500/90",
  PUT: "bg-orange-500/90",
  DELETE: "bg-red-500/90",
};

function ExampleBlock({ lang, code }: { lang: string; code: string }) {
  const { t } = useTranslation("common");
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative rounded-lg bg-slate-900 p-3">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] text-slate-400">{lang}</span>
        <button
          type="button"
          className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
          onClick={() => {
            navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copied ? t("api_docs_copied") : t("api_docs_copy")}
        </button>
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all text-[12px] leading-5 text-slate-100">{code}</pre>
    </div>
  );
}

function EndpointRow({ ep }: { ep: ApiEndpoint }) {
  const { t, i18n } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const lang = i18n.language.startsWith("zh") ? "zh" : "en";
  const ex = ep.example ?? genericExample(ep);
  return (
    <div className="border-b border-slate-200/60 py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold text-white", METHOD_COLORS[ep.method])}>
          {ep.method}
        </span>
        <Tag>{t("token_class_" + scopeOfClass(ep.method, ep.path))}</Tag>
        <code className="font-mono text-[13px] text-slate-800">{ep.path}</code>
        <span className="text-[12px] text-slate-500">{ep.desc[lang]}</span>
        {ep.params ? <span className="text-[11px] text-slate-400">({ep.params[lang]})</span> : null}
        <button
          type="button"
          className="ml-auto text-[12px] text-blue-600 hover:text-blue-700"
          onClick={() => setOpen(!open)}
        >
          {open ? t("api_docs_hide_examples") : t("api_docs_show_examples")}
        </button>
      </div>
      {open ? (
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          <ExampleBlock lang="curl" code={ex.curl} />
          <ExampleBlock lang="python" code={ex.python} />
          <ExampleBlock lang="go" code={ex.go} />
        </div>
      ) : null}
    </div>
  );
}

export default function ApiDocsView() {
  const { t, i18n } = useTranslation("common");
  const navigate = useNavigate();
  const [key, setKey] = useState("");
  const lang = i18n.language.startsWith("zh") ? "zh" : "en";

  const categories = useMemo(() => {
    if (!key) return API_CATEGORIES;
    const k = key.toLowerCase();
    return API_CATEGORIES.map((c) => ({
      ...c,
      endpoints: c.endpoints.filter(
        (e) =>
          e.path.toLowerCase().includes(k) ||
          e.desc[lang].toLowerCase().includes(k) ||
          e.method.toLowerCase() === k,
      ),
    })).filter((c) => c.endpoints.length > 0);
  }, [key, lang]);

  return (
    <div className="bg-transparent p-4 sm:p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-2 flex items-center gap-2">
          <Button
            type="text"
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={() =>
              window.history.length > 1 ? navigate(-1) : navigate("/developer")
            }
          />
          <span className="text-base font-semibold text-gray-900">
            {t("api_docs_title")}
          </span>
        </div>
        <div className="mb-4 rounded-2xl border border-slate-200 bg-white/70 p-4">
          <div className="mb-2 text-[14px] font-semibold text-slate-700">
            {t("api_docs_quickstart_title")}
          </div>
          <ol className="space-y-1.5 text-[12.5px] leading-6 text-slate-600">
            <li><b>1.</b> {t("api_docs_qs_step1")}</li>
            <li><b>2.</b> {t("api_docs_qs_step2")}</li>
            <li><b>3.</b> {t("api_docs_qs_step3")}</li>
          </ol>
          <div className="mt-2 text-[11.5px] leading-5 text-slate-400">
            {t("api_docs_qs_note")}
          </div>
          <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] leading-5 text-amber-800">
            {t("api_docs_qs_upgrade")}
          </div>
        </div>
        <div className="mb-4">
          <GlassSearch value={key} onChange={setKey} onSearch={setKey} onClear={() => setKey("")} />
        </div>
        {categories.map((c) => (
          <div
            key={c.key}
            className="mb-5 rounded-2xl border border-white/60 bg-white/70 p-4 shadow-[0_4px_16px_rgba(0,0,0,0.05)]"
          >
            <div className="mb-2 text-[15px] font-semibold text-slate-700">{c.name[lang]}</div>
            {c.endpoints.map((e) => (
              <EndpointRow key={e.method + e.path} ep={e} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
