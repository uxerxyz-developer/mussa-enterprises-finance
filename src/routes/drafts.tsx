import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/app/inputs";
import { EntryForm } from "@/components/app/EntryForm";
import { PinActionDialog } from "@/components/app/PinActionDialog";
import { toast } from "@/lib/toast";
import { draftEntries, postDraft, useData, ENTRY_TYPES, type Entry } from "@/lib/db";
import { fmtDate, fmtPKR } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/drafts")({
  head: () => ({
    meta: [
      { title: "Drafts — Mussa Enterprises Cash Book" },
      { name: "description", content: "Vouchers saved as drafts, pending posting to the ledgers." },
      { property: "og:title", content: "Drafts — Mussa Enterprises Cash Book" },
      { property: "og:description", content: "Vouchers saved as drafts, pending posting to the ledgers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Drafts,
});

const BAR: Record<string, string> = { sale: "border-l-sale", purchase: "border-l-purchase", inward: "border-l-success", outward: "border-l-destructive" };

function Drafts() {
  const d = useData();
  const drafts = useMemo(() => draftEntries(d).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [d]);
  const total = drafts.reduce((s, e) => s + e.amount, 0);
  const [pendingPin, setPendingPin] = useState<Entry | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  return (
    <div>
      <PageHeader title="Drafts" subtitle={`${drafts.length} pending · ${fmtPKR(total)}`} />
      <div className="space-y-2">
        {drafts.length === 0 && <p className="py-10 text-center text-muted-foreground">No drafts right now.</p>}
        {drafts.map((e) => {
          const party = d.accounts.find((a) => a.id === e.accountId)?.name;
          return (
            <div key={e.id} className={cn("flex items-center justify-between gap-3 rounded-lg border border-l-[5px] border-dashed bg-card p-3 shadow-sm", BAR[e.type] ?? "border-l-primary")}>
              <Link to="/voucher/$id" params={{ id: e.id }} className="min-w-0 flex-1">
                <div className="truncate font-semibold">{party ?? ENTRY_TYPES[e.type].label}</div>
                <div className="select-text truncate text-xs text-muted-foreground">V-{e.voucherNo} · {e.type === "inward" ? "Received" : e.type === "outward" ? "Issued" : ENTRY_TYPES[e.type].label} · {fmtDate(e.date)}</div>
              </Link>
              <div className="flex shrink-0 items-center gap-1">
                <span className="num mr-1 text-sm font-semibold">{fmtPKR(e.amount)}</span>
                <Button variant="ghost" size="icon" title="Edit · PIN required" aria-label={`Edit voucher V-${e.voucherNo}`} onClick={() => setPendingPin(e)}><Pencil /></Button>
                <Button size="sm" onClick={() => {
                  const r = postDraft(e.id);
                  if (r.ok) toast.success(`V-${e.voucherNo} posted to ledgers`); else toast.error(r.error);
                }}>Post to Ledgers</Button>
              </div>
            </div>
          );
        })}
      </div>
      <PinActionDialog action={pendingPin ? "edit" : null} onClose={() => setPendingPin(null)} onVerified={() => { setEditing(pendingPin); setPendingPin(null); }} />
      <Dialog open={!!editing} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader><DialogTitle>Edit Draft V-{editing?.voucherNo}</DialogTitle></DialogHeader>
          {editing && <EntryForm key={editing.id} initial={editing} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
