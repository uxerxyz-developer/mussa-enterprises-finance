import { useState, type ReactNode, type ComponentType } from "react";
import { Banknote, ChevronDown, Landmark, Receipt, Plus, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/inputs";
import { BankNameInput } from "@/components/app/BankNameInput";
import { cn } from "@/lib/utils";
import type { Bank, BankLine, DepositCheque, TPCheque } from "@/lib/db";

export interface IncomingPaymentValue {
  cashAmount: number;
  bankLines: BankLine[];
  tpCheques: TPCheque[];
  /** Always empty from this panel now — kept only so EntryForm's payload shape is unchanged. Depositing
   *  or cashing a kept-in-hand cheque is a separate action taken later from Cheques in Hand. */
  depositCheques: DepositCheque[];
}

export const emptyIncomingPayment = (): IncomingPaymentValue => ({ cashAmount: 0, bankLines: [], tpCheques: [], depositCheques: [] });

export const incomingTotal = (v: IncomingPaymentValue) =>
  (v.cashAmount || 0) + v.bankLines.reduce((s, l) => s + (l.amount || 0), 0) + v.tpCheques.reduce((s, c) => s + (c.amount || 0), 0) + v.depositCheques.reduce((s, c) => s + (c.amount || 0), 0);

type ChequeRow = { id: string; bank: string; chequeNo: string; date: string; drawer: string; amount: number };
let rid = 0;
const newId = () => `l${Date.now()}_${rid++}`;

const toRows = (tp: TPCheque[]): ChequeRow[] => tp.map((c): ChequeRow => ({ id: c.id, bank: c.bank, chequeNo: c.chequeNo, date: c.date, drawer: c.drawer ?? "", amount: c.amount }));
const fromRows = (rows: ChequeRow[]): TPCheque[] => rows.map((r) => ({ id: r.id, bank: r.bank, chequeNo: r.chequeNo, date: r.date, drawer: r.drawer || undefined, amount: r.amount }));

type Sec = "cash" | "bank" | "cheque";
const SEC_ICON: Record<Sec, ComponentType<{ className?: string }>> = { cash: Banknote, bank: Landmark, cheque: Receipt };
function Section({ sec, expanded, setExpanded, title, summary, children }: { sec: Sec; expanded: Sec | null; setExpanded: (s: Sec | null) => void; title: string; summary: string; children: ReactNode }) {
  const isOpen = expanded === sec;
  const Icon = SEC_ICON[sec];
  return (
    <div className={cn("overflow-hidden rounded-lg border border-received/30 bg-received-soft transition-shadow", isOpen && "border-received/60 shadow-md")}>
      <button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => setExpanded(isOpen ? null : sec)}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card"><Icon className="h-4 w-4 text-received" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold leading-tight">{title}</span>
          {summary && <span className="block truncate text-xs leading-tight text-muted-foreground">{summary}</span>}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
      </button>
      {isOpen && <div className="space-y-2 border-t border-received/20 bg-card px-3 py-3">{children}</div>}
    </div>
  );
}

/** Receive Payment / net-paid Sale: cash, several of our own bank/online lines, and cheques — every
 *  cheque received here is simply kept in hand (party ledger only, exactly like `tpCheques` always
 *  worked). Depositing or cashing one later is a separate action, from the Cheques in Hand page. */
export function IncomingPaymentPanel({ value, onChange, banks }: { value: IncomingPaymentValue; onChange: (v: IncomingPaymentValue) => void; banks: Bank[] }) {
  const rows = toRows(value.tpCheques);
  const [expanded, setExpanded] = useState<"cash" | "bank" | "cheque" | null>(null);
  const cashActive = value.cashAmount > 0 || expanded === "cash";
  const bankActive = value.bankLines.length > 0 || expanded === "bank";
  const chequeActive = rows.length > 0 || expanded === "cheque";

  const toggle = (sec: "cash" | "bank" | "cheque") => {
    const active = sec === "cash" ? cashActive : sec === "bank" ? bankActive : chequeActive;
    if (active) {
      // Turning a section off clears it.
      if (sec === "cash") onChange({ ...value, cashAmount: 0 });
      if (sec === "bank") onChange({ ...value, bankLines: [] });
      if (sec === "cheque") onChange({ ...value, tpCheques: [] });
      if (expanded === sec) setExpanded(null);
    } else {
      setExpanded(sec);
      if (sec === "bank" && value.bankLines.length === 0) onChange({ ...value, bankLines: [{ id: newId(), bankId: "", amount: 0 }] });
      if (sec === "cheque" && rows.length === 0) onChange({ ...value, tpCheques: fromRows([{ id: newId(), bank: "", chequeNo: "", date: new Date().toISOString().slice(0, 10), drawer: "", amount: 0 }]) });
    }
  };

  const total = incomingTotal(value);
  const chip = (sec: "cash" | "bank" | "cheque", label: string, active: boolean) => (
    <button type="button" onClick={() => toggle(sec)} className={cn("shrink-0 rounded-full border-2 px-3 py-1 text-sm font-semibold", active ? "border-primary bg-primary text-primary-foreground" : "border-dashed text-muted-foreground")}>{label}</button>
  );

  const setRows = (next: ChequeRow[]) => onChange({ ...value, tpCheques: fromRows(next) });
  const setRow = (id: string, patch: Partial<ChequeRow>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const setBankLine = (id: string, patch: Partial<BankLine>) => onChange({ ...value, bankLines: value.bankLines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

  return (
    <div className="space-y-2">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {chip("cash", "Cash", cashActive)}
        {chip("bank", "Bank / Online", bankActive)}
        {chip("cheque", "Cheque / Cheques", chequeActive)}
      </div>

      {cashActive && (
        <Section sec="cash" expanded={expanded} setExpanded={setExpanded} title="Cash" summary={value.cashAmount ? `Rs ${value.cashAmount.toLocaleString("en-PK")}` : ""}>
          <Input inputMode="decimal" placeholder="Amount" className="num" autoFocus value={value.cashAmount ? String(value.cashAmount) : ""}
            onChange={(e) => onChange({ ...value, cashAmount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
        </Section>
      )}

      {bankActive && (
        <Section sec="bank" expanded={expanded} setExpanded={setExpanded} title="Bank / Online" summary={value.bankLines.length ? `${value.bankLines.length} transfer(s) · Rs ${value.bankLines.reduce((s, l) => s + (l.amount || 0), 0).toLocaleString("en-PK")}` : ""}>
          {value.bankLines.map((l) => (
            <div key={l.id} className="flex min-w-0 items-center gap-2">
              <NativeSelect className="min-w-0 flex-1" value={l.bankId} onChange={(e) => setBankLine(l.id, { bankId: e.target.value })}>
                <option value="">Select bank…</option>
                {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </NativeSelect>
              <Input inputMode="decimal" placeholder="Amount" className="num min-w-0 w-32 shrink-0" value={l.amount ? String(l.amount) : ""}
                onChange={(e) => setBankLine(l.id, { amount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
              <button type="button" aria-label="Remove line" className="shrink-0 rounded-md border border-destructive/25 bg-destructive/10 p-1 text-destructive" onClick={() => onChange({ ...value, bankLines: value.bankLines.filter((x) => x.id !== l.id) })}><Minus className="h-4 w-4" /></button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => onChange({ ...value, bankLines: [...value.bankLines, { id: newId(), bankId: "", amount: 0 }] })}><Plus className="mr-1 h-3.5 w-3.5" />Add Transfer</Button>
        </Section>
      )}

      {chequeActive && (
        <Section sec="cheque" expanded={expanded} setExpanded={setExpanded} title="Cheque / Cheques" summary={rows.length ? `${rows.length} cheque(s) · Rs ${rows.reduce((s, r) => s + (r.amount || 0), 0).toLocaleString("en-PK")}` : ""}>
          {rows.map((r, i) => (
            <div key={r.id} className="min-w-0 space-y-2 rounded-md bg-secondary/40 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Cheque {i + 1}</span>
                <button type="button" aria-label="Remove cheque" className="rounded-md border border-destructive/25 bg-destructive/10 p-1 text-destructive" onClick={() => setRows(rows.filter((x) => x.id !== r.id))}><Minus className="h-3.5 w-3.5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <BankNameInput className="min-w-0" placeholder="Bank *" value={r.bank} onChange={(v) => setRow(r.id, { bank: v })} />
                <Input placeholder="Cheque #" className="num min-w-0" value={r.chequeNo} onChange={(e) => setRow(r.id, { chequeNo: e.target.value })} />
                <Input type="date" className="min-w-0" value={r.date} onChange={(e) => setRow(r.id, { date: e.target.value })} />
                <Input inputMode="decimal" placeholder="Amount *" className="num min-w-0 text-right" value={r.amount ? String(r.amount) : ""} onChange={(e) => setRow(r.id, { amount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
                <Input placeholder="Drawer (optional)" className="col-span-2 min-w-0" value={r.drawer} onChange={(e) => setRow(r.id, { drawer: e.target.value })} />
              </div>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setRows([...rows, { id: newId(), bank: "", chequeNo: "", date: new Date().toISOString().slice(0, 10), drawer: "", amount: 0 }])}><Plus className="mr-1 h-3.5 w-3.5" />Add Cheque</Button>
        </Section>
      )}

      <div className="flex items-center justify-between rounded-lg bg-secondary/60 px-3 py-2 text-sm font-semibold">
        <span>Total</span>
        <span className="num">Rs {total.toLocaleString("en-PK")}</span>
      </div>
    </div>
  );
}
