"use client";

import { useQueryClient } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { useFloatingMenu } from "@/lib/useFloatingMenu";
import { MESSAGE_TEMPLATES, whatsappLink, type TemplateContext } from "@/lib/messageTemplates";

/** WhatsApp button with ready-made messages; picking one opens WhatsApp and logs it on the lead. */
export default function WhatsAppMenu({ leadId, phone, context }: { leadId: string; phone: string; context: TemplateContext }) {
  const qc = useQueryClient();
  // Fixed-position menu so the lead header card (overflow-hidden) can't clip it
  const { open, setOpen, toggle, ref, btnRef, style } = useFloatingMenu({ width: 224, maxHeight: 420 });

  const templates = MESSAGE_TEMPLATES.filter((t) => t.applies(context));

  function send(key: string) {
    const t = MESSAGE_TEMPLATES.find((m) => m.key === key)!;
    // Open synchronously inside the click so popup blockers allow it
    window.open(whatsappLink(phone, t.build(context)), "_blank", "noopener,noreferrer");
    setOpen(false);
    fetch(`/api/leads/${leadId}/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ template: key }),
    }).then(() => qc.invalidateQueries({ queryKey: ["lead", leadId] })).catch(() => {});
  }

  return (
    <div ref={ref} className="relative">
      <button
        ref={btnRef}
        onClick={toggle}
        title="WhatsApp"
        aria-haspopup="menu"
        aria-expanded={open}
        className="h-8 px-2 rounded-lg border border-emerald-200 flex items-center gap-1 text-emerald-600 hover:bg-emerald-50 transition-colors text-xs font-medium"
      >
        <MessageCircle size={14} />WA
      </button>
      {open && (
        <div
          role="menu"
          style={style}
          className="fixed z-[60] bg-white border border-gray-200 rounded-xl shadow-lg py-1"
        >
          <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Send on WhatsApp</p>
          {templates.map((t) => (
            <button key={t.key} onClick={() => send(t.key)} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-emerald-50">
              {t.label}
            </button>
          ))}
          <div className="border-t border-gray-100 my-1" />
          <a
            href={whatsappLink(phone)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="block px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-50"
          >
            Open chat (blank)
          </a>
        </div>
      )}
    </div>
  );
}
