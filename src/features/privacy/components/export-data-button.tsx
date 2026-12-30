"use client";

import { Download } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useOnlineStatus } from "@/lib/use-online-status";

function extractFilename(disposition: string | null): string {
  const match = disposition ? /filename="([^"]+)"/.exec(disposition) : null;
  return match?.[1] ?? "nidly-export.json";
}

/**
 * Triggers a non-cached JSON download of the caller's household from
 * /api/export (decision 096). Uses fetch + Blob so errors show a toast instead
 * of navigating a standalone PWA away from the screen.
 */
export function ExportDataButton(): ReactNode {
  const [isDownloading, setIsDownloading] = useState(false);
  const isOnline = useOnlineStatus();

  async function handleExport(): Promise<void> {
    setIsDownloading(true);
    try {
      const response = await fetch("/api/export", {
        method: "GET",
        cache: "no-store",
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        toast.error(
          body?.error ??
            "No hemos podido exportar tus datos. Inténtalo otra vez.",
        );
        return;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = extractFilename(
        response.headers.get("content-disposition"),
      );
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Datos descargados.");
    } catch {
      toast.error("No hay conexión. Inténtalo de nuevo.");
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      disabled={!isOnline || isDownloading}
      onClick={() => void handleExport()}
      className="h-12 w-full text-base"
    >
      <Download aria-hidden className="size-5" />
      {isDownloading
        ? "Preparando descarga…"
        : "Exportar datos de mi familia (JSON)"}
    </Button>
  );
}
