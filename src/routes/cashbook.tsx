import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntriesTable } from "@/components/app/EntriesTable";
import { Field, PageHeader, PrintHeader } from "@/components/app/inputs";
import { CASH, chequeLines, chequeVault, entryFunds, fundLedger, fundList, liveBanks, liveEntries, markChequeLine, useData, type ChequeStatus, type Entry } from "@/lib/db";
import { fmtDate, fmtPKR, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/cashbook")({
  head: () => ({
    meta: [
      { title: "Cash Book — Mussa Enterprises" },
      { name: "description", content: "Day book, cash in hand, bank balance, cheques in hand, pending cheques and day-end cash tally." },
      { property: "og:title", content: "Cash Book — Mussa Enterprises" },
      { property: "og:description", content: "Day book, cash in hand, bank balance, pending cheques and day-end cash tally." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CashBook,
});

function CashBook() {
  const d = useData();
  const [from, setFrom] = useState(todayISO());
  const [to, setTo] = useState(todayISO());
  const [counted, setCounted] = useState("");
  const [view, setView] = useState<"cash" | "total">("cash");
  const all = liveEntries(d);

  const cashInHand = fundLedger(d, CASH).closing;
  const bank = fundList(d).filter((f) => f.id !== CASH).reduce((s, f) => s + f.closing, 0);
  const vaultInHand = useMemo(() => chequeVault(d).filter((c) => c.status === "in_hand" || c.status === "held"), [d]);
  const chequesInHandTotal = vaultInHand.reduce((s, c) => s + c.amount, 0);
  const pendingLines = useMemo(() => chequeLines(d, all).filter((c) => c.state === "pending"), [d, all]);

  const cashView = useMemo(() => {
    const l = fundLedger(d, CASH, from, to);
    const inT = l.rows.filter((m) => m.delta > 0).reduce((s, m) => s + m.delta, 0);
    const outT = -l.rows.filter((m) => m.delta < 0).reduce((s, m) => s + m.delta, 0);
    return { opening: l.opening, rows: l.rows.map((m) => m.e), inT, outT, closing: l.opening + inT - outT };
  }, [d, from, to]);

  const totalFundsView = useMemo(() => {
    const bankIds = liveBanks(d).map((b) => b.id);
    const cashBefore = fundLedger(d, CASH, from, to).opening;
    const banksBefore = bankIds.reduce((s, id) => s + fundLedger(d, id, from, to).opening, 0);
    const allVault = chequeVault(d);
    const chequesBefore = allVault
      .filter((c) => (!from || c.date < from) && (c.status === "in_hand" || c.status === "held"))
      .reduce((s, c) => s + c.amount, 0);

    const opening = cashBefore + banksBefore + chequesBefore;
    let inT = 0;
    let outT = 0;
    const matchedEntries: Entry[] = [];

    for (const e of all) {
      if ((from && e.date < from) || (to && e.date > to)) continue;
      if (e.chequeStatus === "bounced") continue;
      if (e.type === "transfer") continue;

      let delta = 0;
      const isIncoming = e.type === "inward" || (e.type === "sale" && e.payMode === "net");
      const isOutgoing = e.type === "outward" || e.type === "expense" || e.type === "salary" || e.type === "advance" || (e.type === "purchase" && e.payMode === "net");

      if (e.type === "capital") {
        delta += entryFunds(e).filter((m) => m.state === "cleared").reduce((s, m) => s + m.delta, 0);
      } else if (isIncoming) {
        if (e.usesPaymentPanel) {
          delta += (e.cashAmount ?? 0);
          delta += (e.bankLines ?? []).reduce((s, l) => s + l.amount, 0);
          delta += (e.depositCheques ?? []).filter((c) => c.status === "cleared").reduce((s, c) => s + c.amount, 0);
          for (const c of e.tpCheques ?? []) {
            if (!c.settled) delta += c.amount;
          }
        } else if (!e.method || e.method === "cash" || e.method === "online") {
          delta += Math.max(0, e.amount - (e.tpAmount ?? 0));
        } else if (e.method === "cheque") {
          if (e.bankId && e.chequeStatus === "cleared") {
            delta += Math.max(0, e.amount - (e.tpAmount ?? 0));
          } else if (!e.bankId && !e.reference?.startsWith("settled:")) {
            delta += Math.max(0, e.amount - (e.tpAmount ?? 0));
          }
        }
      } else if (isOutgoing) {
        if (e.usesPaymentPanel) {
          delta -= (e.cashAmount ?? 0);
          delta -= (e.bankLines ?? []).reduce((s, l) => s + l.amount, 0);
          delta -= (e.issuedCheques ?? []).filter((c) => c.status === "cleared").reduce((s, c) => s + c.amount, 0);
          for (const id of e.forwardIds ?? []) {
            const vc = allVault.find((x) => x.id === id);
            if (vc) delta -= vc.amount;
          }
        } else if (!e.method || e.method === "cash" || e.method === "online") {
          delta -= Math.max(0, e.amount - (e.tpAmount ?? 0));
        } else if (e.method === "cheque" && e.chequeStatus === "cleared") {
          delta -= Math.max(0, e.amount - (e.tpAmount ?? 0));
        }
      }

      if (delta !== 0) {
        if (delta > 0) inT += delta;
        else outT += -delta;
        matchedEntries.push(e);
      }
    }

    matchedEntries.sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo - b.voucherNo);
    return { opening, rows: matchedEntries, inT, outT, closing: opening + inT - outT };
  }, [d, all, from, to]);

  const activeStats = view === "cash" ? cashView : totalFundsView;
  const diff = counted ? Number(counted.replace(/,/g, "")) - cashInHand : 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Cash Book" subtitle="Rokar · day book, wallets & cheques" actions={<Button onClick={() => window.print()}><Printer /> Print / PDF</Button>} />
      <PrintHeader title="Cash Book" sub={`${view === "cash" ? "Pure Cash (Rokar)" : "Total Funds (Cash + Banks + Cheques in Hand)"} · ${fmtDate(from)} to ${fmtDate(to)}`} />

      <div className="no-print grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-card p-4">
          <div className="text-xs uppercase text-muted-foreground">Cash in Hand</div>
          <div className="num mt-2 text-2xl font-semibold">{fmtPKR(cashInHand)}</div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-xs uppercase text-muted-foreground">All Banks (cleared)</div>
          <div className="num mt-2 text-2xl font-semibold">{fmtPKR(bank)}</div>
          <Link to="/banks" className="text-xs text-primary hover:underline">Bank statements →</Link>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-xs uppercase text-muted-foreground">Cheques in Hand ({vaultInHand.length})</div>
          <div className="num mt-2 text-2xl font-semibold text-primary">{fmtPKR(chequesInHandTotal)}</div>
          <Link to="/cheques-in-hand" className="text-xs text-primary hover:underline">Open vault →</Link>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-xs uppercase text-muted-foreground">Cheques Status ({pendingLines.length} pending)</div>
          <div className="num mt-2 text-2xl font-semibold text-warning">{fmtPKR(pendingLines.reduce((s, c) => s + c.amount, 0))}</div>
          <Link to="/" className="text-xs text-primary hover:underline">Clearing queue →</Link>
        </div>
      </div>

      <div className="no-print rounded-lg border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Day-End Cash Tally</h2>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Cash counted in drawer (Rs)"><Input className="num w-56 text-right" value={counted} onChange={(e) => setCounted(e.target.value.replace(/[^0-9.,]/g, ""))} /></Field>
          <div className="text-sm">System: <span className="num font-semibold">{fmtPKR(cashInHand)}</span></div>
          {counted && (
            <div className={cn("rounded-md px-3 py-2 text-sm font-semibold", diff === 0 ? "bg-success-soft text-success" : "bg-danger-soft text-destructive")}>
              {diff === 0 ? "Tallied — no difference" : diff < 0 ? `Shortage ${fmtPKR(-diff)}` : `Excess ${fmtPKR(diff)}`}
            </div>
          )}
        </div>
      </div>

      {pendingLines.length > 0 && (
        <div className="no-print rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Pending Cheques</h2>
          <ul className="divide-y text-sm">
            {pendingLines.map((c, idx) => (
              <li key={`${c.entry.id}-${c.lineId ?? idx}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>V-{c.entry.voucherNo} · {fmtDate(c.entry.date)} · {d.accounts.find((a) => a.id === c.entry.accountId)?.name ?? c.entry.particulars} · Chq #{c.chequeNo || "—"} ({c.bankLabel})</span>
                <span className="flex items-center gap-2">
                  <span className="num font-medium">{fmtPKR(c.amount)}</span>
                  {(["cleared", "bounced"] as ChequeStatus[]).map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant={s === "cleared" ? "success" : "outline"}
                      onClick={() => {
                        if (c.field) markChequeLine(c.entry.id, c.lineId ?? "", c.field, s);
                        else markChequeLine(c.entry.id, "", "tpCheques", s);
                      }}
                    >
                      {s === "cleared" ? "Cleared" : "Bounced"}
                    </Button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <div className="inline-flex rounded-lg border bg-muted p-1">
          <button
            type="button"
            onClick={() => setView("cash")}
            className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition", view === "cash" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            Pure Cash (Rokar)
          </button>
          <button
            type="button"
            onClick={() => setView("total")}
            className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition", view === "total" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            Total Funds In/Out (Cash + Banks + Cheques)
          </button>
        </div>
      </div>

      {view === "total" && (
        <p className="text-xs text-muted-foreground">
          Combines Cash, cleared Banks, and Cheques in Hand. Internal contra transfers and depositing/cashing previously held cheques are excluded to avoid double-counting.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-4 print:grid-cols-4">
        {[["Opening", activeStats.opening, ""], ["Total In", activeStats.inT, "text-success"], ["Total Out", activeStats.outT, "text-destructive"], ["Closing", activeStats.closing, ""]].map(([l, v, c]) => (
          <div key={l as string} className="rounded-lg border bg-card p-3 print:p-2"><div className="text-xs uppercase text-muted-foreground">{l}</div><div className={cn("num mt-1 text-lg font-semibold print:text-sm", c as string)}>{fmtPKR(v as number)}</div></div>
        ))}
      </div>
      <EntriesTable entries={activeStats.rows} emptyText={view === "cash" ? "No cash movement in this period" : "No net fund movement in this period"} />
    </div>
  );
}
