"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

export function PdfPreviewDialog({
  url,
  onClose,
}: {
  url: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#172033]/85 p-3 sm:p-6">
      <div className="mx-auto flex w-full max-w-[1100px] items-center justify-between bg-white px-4 py-3">
        <div>
          <b className="text-sm">Aperçu du rapport PDF</b>
          <p className="text-xs text-[#687386]">
            Le document n’est pas téléchargé.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer l’aperçu"
          className="grid size-9 place-items-center text-[#536074] hover:bg-[#f1f3f5]"
        >
          <X size={19} />
        </button>
      </div>
      <iframe
        src={url}
        title="Aperçu du rapport PDF"
        className="mx-auto min-h-0 w-full max-w-[1100px] flex-1 border-0 bg-white"
      />
    </div>
  );
}
