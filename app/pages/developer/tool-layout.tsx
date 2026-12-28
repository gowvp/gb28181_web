import { BookOpen, ChevronLeft, Film, KeyRound, Video } from "lucide-react";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { buttonVariants } from "~/components/ui/button";

export const toolPanel =
  "min-w-0 rounded-xl border border-border bg-card p-4 text-card-foreground shadow-none";
export const toolButton = buttonVariants({ variant: "outline", size: "sm" });
export const toolPrimary = buttonVariants({ size: "sm" });
export const toolSoft = buttonVariants({ variant: "secondary", size: "sm" });

export function ToolPage({
  title,
  status,
  children,
}: {
  title: string;
  status?: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation("common");
  // Match the transparent route shell of monitoring, push and pull pages.
  // HomeLayout owns the background; only individual cards paint a surface.
  return (
    <main className="min-h-full bg-transparent p-4 text-foreground sm:p-6">
      <div className="mx-auto max-w-[960px]">
        <header className="mb-4 flex min-h-9 flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={t("back")}
            title={t("back")}
            className={buttonVariants({
              variant: "ghost",
              size: "icon",
              className: "size-8",
            })}
            onClick={() => {
              if (
                typeof window.history.state?.idx === "number" &&
                window.history.state.idx > 0
              )
                navigate(-1);
              else navigate("/desktop", { replace: true });
            }}
          >
            <ChevronLeft className="size-5 shrink-0" aria-hidden="true" />
          </button>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {status && <div className="ml-auto">{status}</div>}
        </header>
        {children}
      </div>
    </main>
  );
}

const toolIcons = { book: BookOpen, camera: Video, key: KeyRound, movie: Film };

export function ToolArt({
  kind,
  className = "size-5 shrink-0 text-muted-foreground",
}: {
  kind: keyof typeof toolIcons;
  className?: string;
}) {
  const Icon = toolIcons[kind];
  return <Icon aria-hidden="true" className={className} strokeWidth={1.75} />;
}
