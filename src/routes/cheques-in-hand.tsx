import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, Banknote, Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect, PageHeader } from "@/components/app/inputs";
import { EntryForm } from "@/components/app/EntryForm";
import { toast } from "@/lib/toast";
import { chequeVault, liveBanks, settleVaultCheque, useData, type VaultCheque } from "@/lib/db";
import { fmtDate, fmtPKR } from "@/lib/format";

export const Route = createFileRoute("/cheques-in-hand")({
  head: () => ({
    meta: [
      { title: "Cheques in Hand — Mussa Enterprises Cash Book" },
      { name: "description", content: "Third-party cheques currently held — deposit, cash, or forward each one." },
      { property: "og:title", content: "Cheques in Hand — Mussa Enterprises Cash Book" },
      { property: "og:description", content: "Third-party cheques currently held — deposit, cash, or forward each one." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChequesInHand,
});

function ChequesInHand() {
  const d = useData();
  const banks = useMemo(() => [...liveBanks(d)].sort((a, b) => a.name.localeCompare(b.name)), [d]);
  // "Cheques in hand" means physically still here — a settled (deposited/cashed) or forwarded cheque has
  // left, and is tracked from Cheque Status instead. A held (draft-reserved) one is still here, so it
  // still counts in the total, until the draft it's attached to actually proceeds.
  const vault = useMemo(() => chequeVault(d).filter((c) => c.status === "in_hand" || c.status === "held"), [d]);
  const total = vault.reduce((s, c) => s + c.amount, 0);
  const [open, setOpen] = useState<VaultCheque | null>(null);
  const [depositBankId, setDepositBankId] = useState("");
  const [forwardCheque, setForwardCheque] = useState<VaultCheque | null>(null);

  const partyName = (id?: string) => d.accounts.find((a) => a.id === id)?.name ?? "—";

  const openDetail = (c: VaultCheque) => { setOpen(c); setDepositBankId(""); };

  const doDeposit = () => {
    if (!open || !depositBankId) return;
    settleVaultCheque(open.id, "deposit", depositBankId);
    toast.success(`Cheque #${open.chequeNo || ""} sent for deposit — see Cheque Status to clear or bounce it`);
    setOpen(null);
  };
  const doCash = () => {
    if (!open) return;
    settleVaultCheque(open.id, "cash");
    toast.success(`Cheque #${open.chequeNo || ""} marked for cashing — see Cheque Status to clear or bounce it`);
    setOpen(null);
  };
  const doForward = () => {
    if (!open) return;
    setForwardCheque(open);
    setOpen(null);
  };

  return (
    <div>
      <PageHeader title="Cheques in Hand" subtitle={`${vault.length} cheque(s) · ${fmtPKR(total)}`} />
      <div className="mb-3 rounded-lg border bg-card p-3 text-sm">
        Total in hand: <b className="num">{fmtPKR(total)}</b> <span className="text-xs text-muted-foreground">· posted to the party's account only, not part of your own bank or cash balance. Once deposited, cashed, or forwarded, a cheque moves off this page.</span>
      </div>
      <div className="space-y-2">
        {vault.length === 0 && <p className="py-10 text-center text-muted-foreground">No cheques in hand right now.</p>}
        {vault.map((c) => (
          <button key={c.id} type="button" onClick={() => openDetail(c)} className="flex w-full items-center justify-between gap-3 rounded-lg border bg-card p-3 text-left shadow-sm transition-colors hover:bg-secondary/40">
            <div className="min-w-0">
              <div className="truncate font-semibold">{c.bank}{c.chequeNo ? ` #${c.chequeNo}` : ""}</div>
              <div className="truncate text-xs text-muted-foreground">{fmtDate(c.date)} · from {partyName(c.fromAccountId)}{c.drawer ? ` · ${c.drawer}` : ""}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="num text-sm font-semibold">{fmtPKR(c.amount)}</div>
              {c.status === "held" && <span className="text-[10px] font-medium uppercase text-warning">Reserved (Draft)</span>}
            </div>
          </button>
        ))}
      </div>

      <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{open?.bank}{open?.chequeNo ? ` #${open.chequeNo}` : ""}</DialogTitle></DialogHeader>
          {open && (
            <div className="space-y-4">
              <dl className="divide-y rounded-lg border bg-surface text-sm">
                {([["Party", partyName(open.fromAccountId)], ["Date", fmtDate(open.date)], ["Drawer", open.drawer || "—"], ["Amount", fmtPKR(open.amount)]] as const).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-3 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
                ))}
              </dl>

              {open.status === "held" && <p className="text-sm text-muted-foreground">This cheque is attached to a draft voucher. Post or edit that draft to free it up before deciding what to do with it here.</p>}

              {open.status === "in_hand" && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <NativeSelect className="min-w-0 flex-1" value={depositBankId} onChange={(e) => setDepositBankId(e.target.value)}>
                        <option value="">Select bank…</option>
                        {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </NativeSelect>
                      <Button type="button" className="shrink-0" disabled={!depositBankId} onClick={doDeposit}><Landmark className="mr-1.5 h-4 w-4" />Deposit</Button>
                    </div>
                  </div>
                  <Button type="button" variant="outline" className="w-full" onClick={doCash}><Banknote className="mr-1.5 h-4 w-4" />Cash it</Button>
                  <Button type="button" variant="outline" className="w-full" onClick={doForward}><ArrowRight className="mr-1.5 h-4 w-4" />Forward to a party</Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!forwardCheque} onOpenChange={(o) => { if (!o) setForwardCheque(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader><DialogTitle>Issue Payment</DialogTitle></DialogHeader>
          {forwardCheque && <EntryForm defaultType="outward" defaultForwardIds={[forwardCheque.id]} onSaved={() => setForwardCheque(null)} onCancel={() => setForwardCheque(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
