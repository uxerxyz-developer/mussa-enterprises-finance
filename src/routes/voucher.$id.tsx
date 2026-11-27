import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Printer, Share2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { shareElementAsImage } from "@/lib/share-pdf";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/app/inputs";
import { useData, liveEntries, signedForAccount, balanceClass, bouncedLinesAmount, entryState, fundName, paymentLines, ENTRY_TYPES, METHODS } from "@/lib/db";
import { amountInWords, fmtDate, fmtPKR, fmtTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/voucher/$id")({
  head: () => ({
    meta: [
      { title: "Voucher — Mussa Enterprises Cash Book" },
      { name: "description", content: "Printable payment / receipt voucher." },
      { property: "og:title", content: "Voucher — Mussa Enterprises Cash Book" },
      { property: "og:description", content: "Printable payment / receipt voucher." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VoucherPage,
});

function Row({ label, value }: { label: string; value?: string | undefined }) {
  if (!value) return null;
  return (
    <div className="grid grid-cols-3 border-b py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="col-span-2 font-medium">{value}</span>
    </div>
  );
}

/** Payment details as a small table — one row per cash/bank/cheque line. A legacy voucher always has
 *  exactly one row (as before); a multi-line voucher can have several, each with its own status. */
function PaymentTable({ rows, numberLabel = "Cheque #" }: { rows: { no?: string | undefined; label: string; amount: number; state: "cleared" | "pending" | "bounced" }[]; numberLabel?: string }) {
  const multi = rows.length > 1;
  const anyNo = rows.some((r) => r.no);
  const anyNotCleared = rows.some((r) => r.state !== "cleared");
  const effective = rows.filter((r) => r.state !== "bounced").reduce((t, r) => t + r.amount, 0);
  return (
    <div className="border-b py-2 text-sm">
      <table className="w-full border text-left">
        <thead className="bg-surface text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            {anyNo && <th className="px-2 py-1.5 font-medium">{numberLabel}</th>}
            <th className="px-2 py-1.5 font-medium">Detail</th>
            {anyNotCleared && <th className="px-2 py-1.5 font-medium">Status</th>}
            {multi && <th className="px-2 py-1.5 text-right font-medium">Amount</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {anyNo && <td className="num px-2 py-1.5 font-medium">{r.no || "—"}</td>}
              <td className={cn("px-2 py-1.5 font-medium", r.state === "bounced" && "text-destructive line-through")}>{r.label}</td>
              {anyNotCleared && <td className="px-2 py-1.5">
                {r.state === "bounced" ? <span className="font-semibold uppercase text-destructive">Bounced</span> : r.state === "pending" ? <span className="text-muted-foreground">Pending</span> : null}
              </td>}
              {multi && <td className={cn("num px-2 py-1.5 text-right font-medium", r.state === "bounced" && "text-destructive line-through")}>{fmtPKR(r.amount)}</td>}
            </tr>
          ))}
        </tbody>
        {multi && (
          <tfoot>
            <tr className="border-t-2 font-semibold">
              <td colSpan={(anyNo ? 1 : 0) + 1 + (anyNotCleared ? 1 : 0)} className="px-2 py-1.5">Total{anyNotCleared ? " (effective)" : ""}</td>
              <td className="num px-2 py-1.5 text-right">{fmtPKR(effective)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function VoucherPage() {
  const { id } = Route.useParams();
  const d = useData();
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const e = d.entries.find((x) => x.id === id);
  if (!e) return <div className="py-20 text-center text-muted-foreground">Voucher not found. <Link to="/entries" className="text-primary hover:underline">Back</Link></div>;
  const a = d.accounts.find((x) => x.id === e.accountId);
  const previousBalance = a ? liveEntries(d).filter((x) => x.accountId === a.id && (x.date < e.date || (x.date === e.date && x.voucherNo < e.voucherNo))).reduce((balance, x) => balance + signedForAccount(x), a.openingBalance) : 0;
  const paymentNumber = e.method === "cheque" ? e.chequeNo : e.method === "online" ? e.reference : undefined;
  const bankDetails = e.type === "transfer" ? `${fundName(d, e.bankId ?? "cash")} → ${fundName(d, e.toBankId ?? "cash")}${e.reference ? ` — ${e.reference}` : ""}` : [e.bankId ? fundName(d, e.bankId) : e.bank?.trim(), paymentNumber?.trim()].filter(Boolean).join(" — ");
  // Legacy (non-panel) vouchers: exactly the original one-row-if-any behaviour, unchanged.
  const legacyPayBank = (e.bankId ? fundName(d, e.bankId) : e.bank?.trim()) || "";
  const legacyPayRows = !e.usesPaymentPanel && e.type !== "transfer" && (legacyPayBank || paymentNumber?.trim())
    ? [{ no: paymentNumber?.trim(), label: legacyPayBank, amount: e.amount, state: entryState(e) }] : [];
  // New-panel vouchers: every cash/bank/cheque line, each with its own status.
  const panelPayRows = e.usesPaymentPanel && e.type !== "transfer" ? paymentLines(d, e).map((l) => ({ no: l.chequeNo, label: l.label, amount: l.amount, state: l.state })) : [];
  const payRows = e.usesPaymentPanel ? panelPayRows : legacyPayRows;
  const bounced = e.usesPaymentPanel ? bouncedLinesAmount(e) : e.chequeStatus === "bounced" ? e.amount : 0;
  const bouncedCount = e.usesPaymentPanel ? payRows.filter((r) => r.state === "bounced").length : e.chequeStatus === "bounced" ? 1 : 0;
  const meta = ENTRY_TYPES[e.type];
  const title = meta.flow === "in" ? "Receipt Voucher" : meta.flow === "out" ? "Payment Voucher" : `${meta.label} Voucher`;

  const share = async () => {
    if (!ref.current) return;
    setBusy(true);
    try {
      const r = await shareElementAsImage(ref.current, `Voucher-V-${e.voucherNo}.png`, `${title} V-${e.voucherNo}`);
      if (r === "downloaded") toast.success("Voucher image downloaded");
    } catch { toast.error("Could not create image"); }
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="no-print mb-4 flex justify-end gap-2">
        <Button variant="outline" onClick={share} disabled={busy}><Share2 /> {busy ? "Preparing…" : "Share"}</Button>
        <Button onClick={() => window.print()}><Printer /> Print / PDF</Button>
      </div>
      <div ref={ref} className="print-area rounded-lg border bg-card p-8">
        <PrintHeader always title={title} sub={`V-${e.voucherNo}`} />
        {bounced > 0 && (
          <div className="mb-3 rounded bg-danger-soft px-3 py-1.5 text-sm font-medium text-destructive">
            {!e.usesPaymentPanel
              ? "Cheque BOUNCED — this voucher has no effect on the party balance."
              : `${bouncedCount} of ${payRows.length} cheque${payRows.length > 1 ? "s" : ""} bounced — Rs ${bounced.toLocaleString("en-PK")} excluded from the total.`}
          </div>
        )}
        {e.deletedAt && <div className="mb-3 rounded bg-danger-soft px-3 py-1.5 text-sm text-destructive">This voucher has been deleted.</div>}
        <Row label="Date / Time" value={`${fmtDate(e.date)} · ${fmtTime(e.createdAt)}`} />
        <Row label={meta.flow === "in" ? "Received From" : meta.flow === "out" ? "Paid To" : "Account"} value={a ? `${a.name} (${a.code})` : undefined} />
        <Row label="Category" value={d.categories.find((c) => c.id === e.categoryId)?.name} />
        <Row label="Particulars" value={e.particulars} />
        <Row label={e.type === "purchase" ? "Purchase Type" : "Sale Type"} value={e.type === "sale" || e.type === "purchase" ? e.payMode === "advance" || e.payMode === "net" ? (e.type === "purchase" ? "Net Purchase" : "Net Sale") : (e.type === "purchase" ? "Credit Purchase" : "Credit Sale") : undefined} />
        <Row label="Remarks" value={e.remarks} />
        {!e.usesPaymentPanel && <Row label="Payment Method" value={e.method ? METHODS[e.method] : undefined} />}
        {!e.usesPaymentPanel && (() => { const cs = e.type === "inward" ? e.tpCheques ?? [] : (e.forwardIds ?? []).map((id) => d.entries.flatMap((x) => x.tpCheques ?? []).find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c); return cs.length ? <Row label={e.type === "inward" ? "Third-party Cheques" : "Forwarded Cheques"} value={cs.map((c) => `${c.bank}${c.chequeNo ? ` #${c.chequeNo}` : ""} Rs ${c.amount.toLocaleString("en-PK")}`).join(", ") + (e.tpAmount && e.amount > e.tpAmount ? ` · Own funds Rs ${(e.amount - e.tpAmount).toLocaleString("en-PK")}` : "")} /> : null; })()}
        {e.draft && <Row label="Status" value="DRAFT — not posted" />}
        {e.type === "transfer" ? <Row label="Transfer" value={bankDetails || undefined} /> : payRows.length > 0 && <PaymentTable rows={payRows} numberLabel={!e.usesPaymentPanel && e.method !== "cheque" ? "Ref #" : "Cheque #"} />}
        {a && (() => {
          const eff = signedForAccount(e);
          const cur = previousBalance + eff;
          const bt = (b: number) => `${fmtPKR(Math.abs(b))} · ${balanceClass(a, b)}${b > 0 ? " (Dr)" : b < 0 ? " (Cr)" : ""}`;
          const effText = e.deletedAt ? "Deleted — no effect" : !e.usesPaymentPanel && e.chequeStatus === "bounced" ? "Cheque bounced — balance unchanged" : eff === 0 ? "No change to balance" : `${eff > 0 ? "+" : "−"} ${fmtPKR(Math.abs(eff))}`;
          return <>
            <Row label="Previous Balance" value={bt(previousBalance)} />
            <Row label="This Voucher" value={effText} />
            <div className="grid grid-cols-3 border-b py-2 text-sm font-semibold"><span>Current Balance</span><span className="col-span-2">{bt(e.deletedAt ? previousBalance : cur)}</span></div>
          </>;
        })()}
        <div className="mt-6 rounded-md bg-surface p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-sm uppercase tracking-wide text-muted-foreground">Amount</span>
            <span className={bounced > 0 && !e.usesPaymentPanel ? "num text-2xl font-bold text-destructive line-through" : "num text-2xl font-bold"}>{fmtPKR(e.amount)}</span>
          </div>
          {bounced > 0 && <div className="mt-1 text-right text-xs font-semibold uppercase text-destructive">{e.usesPaymentPanel ? `Rs ${bounced.toLocaleString("en-PK")} Bounced` : "Cheque Bounced"}</div>}
          <div className="mt-1 text-right text-sm italic">{amountInWords(e.amount)}</div>
        </div>
        <div data-share-hide className="print-sign mt-20 grid grid-cols-3 gap-6 text-center text-xs">
          <span className="border-t pt-1">Prepared By</span>
          <span className="border-t pt-1">Received By</span>
          <span className="border-t pt-1">Authorized Signature</span>
        </div>
        <p data-share-show style={{ display: "none" }} className="mt-6 text-center text-sm italic">Thank you for doing business with Mussa Enterprises!</p>
      </div>
    </div>
  );
}
