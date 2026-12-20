import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GlassButton } from "~/components/ui/glass-button";
import { cn } from "~/lib/utils";

export function AlarmRefreshButton({
  fetching,
  onRefresh,
}: {
  fetching: boolean;
  onRefresh: () => Promise<unknown>;
}) {
  const { t } = useTranslation("common");
  const [refreshing, setRefreshing] = useState(false);
  const busy = fetching || refreshing;

  async function handleRefresh() {
    if (busy) return;
    setRefreshing(true);
    // Keep a quick response visible instead of flashing for a single frame.
    try {
      await Promise.allSettled([
        onRefresh(),
        new Promise<void>((resolve) => setTimeout(resolve, 450)),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <GlassButton
      type="button"
      className="shrink-0"
      aria-busy={busy}
      disabled={busy}
      onClick={() => void handleRefresh()}
    >
      <RefreshCw aria-hidden="true" className={cn(busy && "motion-safe:animate-spin")} />
      {t("refresh")}
    </GlassButton>
  );
}
