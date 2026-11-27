import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { Printer, TrendingUp, Wallet, Building2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, PageHeader, PrintHeader } from "@/components/app/inputs";
import { accountBalance, balanceClass, CASH, fundLedger, fundList, liveAccounts, liveEntries, notBounced, useData, ENTRY_TYPES, ACCOUNT_TYPES, type EntryType } from "@/lib/db";
import { fmtDate, fmtPKR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { factoryProfitAndLoss, balanceSheet, ownerDrawingsSummary } from "@/lib/analytics";

export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Mussa Enterprises Cash Book" },
      { name: "description", content: "Factory P&L, balance sheet, net worth, owner drawings, receivables and payables." },
      { property: "og:title", content: "Reports — Mussa Enterprises Cash Book" },
      { property: "og:description", content: "Factory P&L, balance sheet, net worth, owner drawings, receivables and payables." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reports,
});

type Tab = "overview" | "pnl" | "balance" | "drawings";

function Reports() {
  const d = useData();
  const [tab, setTab] = useState<Tab>("overview");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const entries = liveEntries(d).filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
  const totals = useMemo(() => {
    const m = {} as Record<EntryType, number>;
    (Object.keys(ENTRY_TYPES) as EntryType[]).forEach((k) => (m[k] = 0));
    entries.filter(notBounced).forEach((e) => (m[e.type] += e.amount));
    return m;
  }, [entries]);
  const accs = liveAccounts(d).map((a) => ({ a, b: accountBalance(d, a.id) }));
  const workers = accs.filter((x) => x.a.type === "worker").map(({ a }) => ({
    a,
    salary: entries.filter((e) => e.accountId === a.id && e.type === "salary" && notBounced(e)).reduce((s, e) => s + e.amount, 0),
    advance: entries.filter((e) => e.accountId === a.id && e.type === "advance" && notBounced(e)).reduce((s, e) => s + e.amount, 0),
  }));
  const cls = (c: string) => accs.filter((x) => x.a.type !== "worker" && balanceClass(x.a, x.b) === c).sort((x, y) => Math.abs(y.b) - Math.abs(x.b));
  const rec = cls("Receivable");
  const pay = accs.filter((x) => !x.a.equity && balanceClass(x.a, x.b) === "Payable").sort((x, y) => x.b - y.b);
  const supAdv = cls("Supplier Advance");
  const custAdv = cls("Customer Advance");
  const funds = useMemo(() => {
    return fundList(d).filter((f) => {
      if (f.id === CASH) return true;
      if (f.closing !== 0 || f.pending !== 0) return true;
      const periodLedger = fundLedger(d, f.id, from, to);
      return periodLedger.rows.length > 0;
    });
  }, [d, from, to]);

  const Table = ({ title, rows, tone }: { title: string; rows: typeof rec; tone: string }) => (
    <div className="rounded-lg border bg-card">
      <h3 className="border-b px-4 py-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      <table className="w-full text-sm">
        <tbody>
          {rows.length === 0 && <tr><td className="px-4 py-6 text-center text-muted-foreground">None</td></tr>}
          {rows.map(({ a, b }) => (
            <tr key={a.id} className="border-t first:border-t-0">
              <td className="px-4 py-2"><Link to="/ledger/$id" params={{ id: a.id }} className="hover:text-primary">{a.name}</Link> <span className="num text-xs text-muted-foreground">{a.code}</span></td>
              <td className={cn("num px-4 py-2 text-right font-medium", tone)}>{fmtPKR(Math.abs(b), false)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t bg-surface font-semibold"><td className="px-4 py-2">Total</td><td className="num px-4 py-2 text-right">{fmtPKR(rows.reduce((s, x) => s + Math.abs(x.b), 0), false)}</td></tr></tfoot>
      </table>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" actions={<Button onClick={() => window.print()}><Printer /> Print / PDF</Button>} />
      <PrintHeader title="Business Summary" sub={from || to ? `${fmtDate(from) || "Start"} to ${fmtDate(to) || "Today"}` : "All dates"} />
      <div className="no-print flex flex-wrap items-end gap-3">
        <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <div className="no-print grid grid-cols-2 gap-2 md:grid-cols-4">
        {([["overview", "Overview", Wallet], ["pnl", "Factory P&L", TrendingUp], ["balance", "Balance Sheet", Building2], ["drawings", "Owner Drawings", Users]] as const).map(([k, label, Icon]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn("flex min-w-0 items-center justify-center gap-2 rounded-lg border p-2.5 text-sm font-medium transition", tab === k ? "border-primary bg-primary/10 text-primary" : "bg-card text-muted-foreground hover:bg-muted")}>
            <Icon className="h-4 w-4 shrink-0" /><span className="truncate">{label}</span>
          </button>
        ))}
      </div>
      {tab === "pnl" && <PnLTab d={d} from={from} to={to} />}
      {tab === "balance" && <BalanceTab d={d} />}
      {tab === "drawings" && <DrawingsTab d={d} from={from} to={to} />}
      {tab === "overview" && <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7 print:grid-cols-4">
        {(Object.keys(ENTRY_TYPES) as EntryType[]).map((k, i, all) => (
          <div key={k} className={cn("rounded-lg border bg-card p-3 print:p-2", all.length % 2 === 1 && i === all.length - 1 && "col-span-2 sm:col-span-1 print:col-span-1")}>
            <div className="text-xs uppercase text-muted-foreground">{ENTRY_TYPES[k].label}</div>
            <div className="num mt-1 font-semibold">{fmtPKR(totals[k], false)}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2 print:gap-3">
        <Table title="Receivables (Dr)" rows={rec} tone="text-success" />
        <Table title="Payables (Cr)" rows={pay} tone="text-destructive" />
        <Table title="Supplier Advances (Dr)" rows={supAdv} tone="text-success" />
        <Table title="Customer Advances (Cr)" rows={custAdv} tone="text-destructive" />
      </div>
      <div className="rounded-lg border bg-card">
        <h3 className="border-b px-4 py-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Cash & Bank Balances (cleared)</h3>
        <table className="w-full text-sm"><tbody>
          {funds.map((f) => <tr key={f.id} className="border-t first:border-t-0"><td className="px-4 py-2">{f.name}</td><td className="num px-4 py-2 text-right">{fmtPKR(f.closing, false)}{f.pending ? <span className="ml-2 text-xs text-warning">(pending {fmtPKR(f.pending, false)})</span> : null}</td></tr>)}
        </tbody></table>
      </div>
      <div className="rounded-lg border bg-card">
        <h3 className="border-b px-4 py-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Workers — Salary & Advance</h3>
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs uppercase text-muted-foreground"><tr><th className="px-4 py-2">Worker</th><th className="px-4 py-2 text-right">Salary Paid</th><th className="px-4 py-2 text-right">Advance</th><th className="px-4 py-2 text-right">Total</th></tr></thead>
          <tbody>
            {workers.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">No worker accounts ({ACCOUNT_TYPES["worker"]} type)</td></tr>}
            {workers.map((w) => (
              <tr key={w.a.id} className="border-t">
                <td className="px-4 py-2"><Link to="/ledger/$id" params={{ id: w.a.id }} className="hover:text-primary">{w.a.name}</Link> <span className="num text-xs text-muted-foreground">{w.a.code}</span></td>
                <td className="num px-4 py-2 text-right">{fmtPKR(w.salary, false)}</td>
                <td className="num px-4 py-2 text-right">{fmtPKR(w.advance, false)}</td>
                <td className="num px-4 py-2 text-right font-medium">{fmtPKR(w.salary + w.advance, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>}
    </div>
  );
}

type D = ReturnType<typeof useData>;
const Row = ({ l, v, strong, tone }: { l: string; v: number; strong?: boolean; tone?: string }) => (
  <div className={cn("flex justify-between gap-3 py-1.5 text-sm", strong && "border-t pt-2 font-semibold")}><span className="min-w-0">{l}</span><span className={cn("num shrink-0", tone)}>{fmtPKR(v)}</span></div>
);
const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="rounded-lg border bg-card"><h3 className="border-b px-4 py-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3><div className="px-4 py-2">{children}</div></div>
);
const signTone = (n: number) => (n >= 0 ? "text-success" : "text-destructive");

function PnLTab({ d, from, to }: { d: D; from: string; to: string }) {
  const p = useMemo(() => factoryProfitAndLoss(d, from || undefined, to || undefined), [d, from, to]);
  return (
    <Card title="Factory Profit & Loss">
      <Row l="Sales Revenue" v={p.revenue} />
      <Row l="Raw Material Purchases" v={-p.purchases} />
      <Row l="Factory Expenses" v={-p.factoryOpex} />
      <Row l="Worker Salaries" v={-p.salaries} />
      <Row l="Total Factory Costs" v={-p.factoryCosts} strong />
      <Row l="Operating Profit" v={p.operatingProfit} strong tone={signTone(p.operatingProfit)} />
      <Row l="Owner Drawings (Zati Kharcha)" v={-p.drawings} />
      <Row l="Net Retained in Business" v={p.retained} strong tone={signTone(p.retained)} />
      <p className="py-2 text-xs text-muted-foreground">Worker advances, asset purchases, lease and loan payments are not counted as factory costs.</p>
    </Card>
  );
}

function BalanceTab({ d }: { d: D }) {
  const b = useMemo(() => balanceSheet(d), [d]);
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <Card title="Assets">
          <Row l="Cash & Bank (cleared)" v={b.assets.funds} />
          <Row l="Receivables" v={b.assets.receivable} />
          <Row l="Supplier Advances" v={b.assets.supplierAdvance} />
          <Row l="Worker Advances" v={b.assets.workerAdvance} />
          <Row l="Stock Value" v={b.assets.stockValue} />
          <Row l="Fixed Assets" v={b.assets.fixedAssetsValue} />
          <Row l="Total Assets" v={b.assets.total} strong />
        </Card>
        <Card title="Liabilities">
          <Row l="Payables" v={b.liabilities.payable} />
          <Row l="Customer Advances" v={b.liabilities.customerAdvance} />
          <Row l="Salary Payable" v={b.liabilities.salaryPayable} />
          <Row l="Leased Vehicles Outstanding" v={b.liabilities.leaseOutstanding} />
          <Row l="Bank Loans Outstanding" v={b.liabilities.loanOutstanding} />
          <Row l="Total Liabilities" v={b.liabilities.total} strong />
        </Card>
      </div>
      <div className="flex justify-between rounded-lg border bg-card p-4 text-lg font-semibold"><span>Net Worth</span><span className={cn("num", signTone(b.netWorth))}>{fmtPKR(b.netWorth)}</span></div>
    </div>
  );
}

function DrawingsTab({ d, from, to }: { d: D; from: string; to: string }) {
  const s = useMemo(() => ownerDrawingsSummary(d, from || undefined, to || undefined), [d, from, to]);
  return (
    <div className="space-y-6">
      <div className="flex justify-between rounded-lg border bg-card p-4 text-lg font-semibold"><span>Total Drawings</span><span className="num">{fmtPKR(s.total)}</span></div>
      <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
        <Card title="By Month">{s.byMonth.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">None</p> : s.byMonth.map((m) => <Row key={m.month} l={m.label} v={m.amount} />)}</Card>
        <Card title="By Category">{s.byCategory.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">None</p> : s.byCategory.map((c) => <Row key={c.id} l={c.name} v={c.amount} />)}</Card>
      </div>
    </div>
  );
}
