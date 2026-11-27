import { useState, type ReactNode, type ComponentType } from "react";
import { Banknote, ChevronDown, Landmark, PenLine, Plus, SendHorizontal, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/inputs";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Bank, BankLine, IssuedCheque, VaultCheque } from "@/lib/db";

export interface OutgoingPaymentValue {
  cashAmount: number;
  bankLines: BankLine[];
  forwardIds: string[];
  issuedCheques: IssuedCheque[];
}

export const emptyOutgoingPayment = (): OutgoingPaymentValue => ({ cashAmount: 0, bankLines: [], forwardIds: [], issuedCheques: [] });

export const outgoingTotal = (v: OutgoingPaymentValue, vault: VaultCheque[]) =>
  (v.cashAmount || 0) + v.bankLines.reduce((s, l) => s + (l.amount || 0), 0)
  + vault.filter((c) => v.forwardIds.includes(c.id)).reduce((s, c) => s + c.amount, 0)
  + v.issuedCheques.reduce((s, c) => s + (c.amount || 0), 0);

let rid = 0;
const newId = () => `l${Date.now()}_${rid++}`;

type Sec = "cash" | "bank" | "forward" | "issue";
const SEC_ICON: Record<Sec, ComponentType<{ className?: string }>> = { cash: Banknote, bank: Landmark, forward: SendHorizontal, issue: PenLine };
function Section({ sec, expanded, setExpanded, title, summary, children }: { sec: Sec; expanded: Sec | null; setExpanded: (s: Sec | null) => void; title: string; summary: string; children: ReactNode }) {
  const isOpen = expanded === sec;
  const Icon = SEC_ICON[sec];
  return (
    <div className={cn("overflow-hidden rounded-lg border border-paid/30 bg-paid-soft transition-shadow", isOpen && "border-paid/60 shadow-md")}>
      <button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left" onClick={() => setExpanded(isOpen ? null : sec)}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card"><Icon className="h-4 w-4 text-paid" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold leading-tight">{title}</span>
          {summary && <span className="block truncate text-xs leading-tight text-muted-foreground">{summary}</span>}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
      </button>
      {isOpen && <div className="space-y-2 border-t border-paid/20 bg-card px-3 py-3">{children}</div>}
    </div>
  );
}

/** Issue Payment / net-paid Purchase: cash, several of our own bank/online lines, cheques forwarded from
 *  the vault (unchanged from before), and fresh cheques we write ourselves — each with its own status. */
export function OutgoingPaymentPanel({ value, onChange, banks, vault, partyName, balanceOf }: {
  value: OutgoingPaymentValue; onChange: (v: OutgoingPaymentValue) => void; banks: Bank[]; vault: VaultCheque[]; partyName: (id?: string) => string; balanceOf: (bankId: string) => number;
}) {
  const [hideZeroBanks, setHideZeroBanks] = useState(false);
  const bankBal = (b: Bank) => balanceOf(b.id);
  const bankOption = (b: Bank) => `${b.name} — Rs ${bankBal(b).toLocaleString("en-PK")}`;
  const orderedBanks = [...banks].sort((a, b) => {
    const az = bankBal(a) === 0 ? 1 : 0;
    const bz = bankBal(b) === 0 ? 1 : 0;
    if (az !== bz) return az - bz;
    return a.name.localeCompare(b.name);
  });
  const selectableBanks = (selectedId?: string) =>
    orderedBanks.filter((b) => b.id === selectedId || !hideZeroBanks || bankBal(b) !== 0);
  const [expanded, setExpanded] = useState<"cash" | "bank" | "forward" | "issue" | null>(() => (value.forwardIds.length > 0 ? "forward" : null));
  const cashActive = value.cashAmount > 0 || expanded === "cash";
  const bankActive = value.bankLines.length > 0 || expanded === "bank";
  const forwardActive = value.forwardIds.length > 0 || expanded === "forward";
  const issueActive = value.issuedCheques.length > 0 || expanded === "issue";

  const toggle = (sec: "cash" | "bank" | "forward" | "issue") => {
    const active = sec === "cash" ? cashActive : sec === "bank" ? bankActive : sec === "forward" ? forwardActive : issueActive;
    if (active) {
      if (sec === "cash") onChange({ ...value, cashAmount: 0 });
      if (sec === "bank") onChange({ ...value, bankLines: [] });
      if (sec === "forward") onChange({ ...value, forwardIds: [] });
      if (sec === "issue") onChange({ ...value, issuedCheques: [] });
      if (expanded === sec) setExpanded(null);
    } else {
      setExpanded(sec);
      if (sec === "bank" && value.bankLines.length === 0) onChange({ ...value, bankLines: [{ id: newId(), bankId: "", amount: 0 }] });
      if (sec === "issue" && value.issuedCheques.length === 0) onChange({ ...value, issuedCheques: [{ id: newId(), chequeNo: "", bankId: "", date: new Date().toISOString().slice(0, 10), amount: 0, status: "pending" }] });
    }
  };

  const total = outgoingTotal(value, vault);
  const forwardTotal = vault.filter((c) => value.forwardIds.includes(c.id)).reduce((s, c) => s + c.amount, 0);
  const chip = (sec: "cash" | "bank" | "forward" | "issue", label: string, active: boolean) => (
    <button type="button" onClick={() => toggle(sec)} className={cn("shrink-0 rounded-full border-2 px-3 py-1 text-sm font-semibold", active ? "border-primary bg-primary text-primary-foreground" : "border-dashed text-muted-foreground")}>{label}</button>
  );

  const setBankLine = (id: string, patch: Partial<BankLine>) => onChange({ ...value, bankLines: value.bankLines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const setIssued = (id: string, patch: Partial<IssuedCheque>) => onChange({ ...value, issuedCheques: value.issuedCheques.map((c) => (c.id === id ? { ...c, ...patch } : c)) });

  return (
    <div className="space-y-2">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {chip("cash", "Cash", cashActive)}
        {chip("bank", "Bank / Online", bankActive)}
        {chip("forward", "Forward from Hand", forwardActive)}
        {chip("issue", "Write New Cheque", issueActive)}
      </div>

      {cashActive && (
        <Section sec="cash" expanded={expanded} setExpanded={setExpanded} title="Cash" summary={value.cashAmount ? `Rs ${value.cashAmount.toLocaleString("en-PK")}` : ""}>
          <Input inputMode="decimal" placeholder="Amount" className="num" autoFocus value={value.cashAmount ? String(value.cashAmount) : ""}
            onChange={(e) => onChange({ ...value, cashAmount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
        </Section>
      )}

      {bankActive && (
        <Section sec="bank" expanded={expanded} setExpanded={setExpanded} title="Bank / Online" summary={value.bankLines.length ? `${value.bankLines.length} transfer(s) · Rs ${value.bankLines.reduce((s, l) => s + (l.amount || 0), 0).toLocaleString("en-PK")}` : ""}>
          <div className="flex items-center justify-end">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={hideZeroBanks} onChange={(e) => setHideZeroBanks(e.target.checked)} className="rounded border-input" />
              Hide 0 balance banks
            </label>
          </div>
          {value.bankLines.map((l) => (
            <div key={l.id} className="flex min-w-0 items-center gap-2">
              <NativeSelect className={cn("min-w-0 flex-1", l.bankId && bankBal(banks.find((x) => x.id === l.bankId)!) === 0 && "opacity-75")} value={l.bankId} onChange={(e) => setBankLine(l.id, { bankId: e.target.value })}>
                <option value="">Select bank…</option>
                {selectableBanks(l.bankId).map((b) => <option key={b.id} value={b.id} className={bankBal(b) === 0 ? "text-muted-foreground" : undefined}>{bankOption(b)}</option>)}
              </NativeSelect>
              <Input inputMode="decimal" placeholder="Amount" className="num min-w-0 w-32 shrink-0" value={l.amount ? String(l.amount) : ""}
                onChange={(e) => setBankLine(l.id, { amount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
              <button type="button" aria-label="Remove line" className="shrink-0 rounded-md border border-destructive/25 bg-destructive/10 p-1 text-destructive" onClick={() => onChange({ ...value, bankLines: value.bankLines.filter((x) => x.id !== l.id) })}><Minus className="h-4 w-4" /></button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => onChange({ ...value, bankLines: [...value.bankLines, { id: newId(), bankId: "", amount: 0 }] })}><Plus className="mr-1 h-3.5 w-3.5" />Add Transfer</Button>
        </Section>
      )}

      {forwardActive && (
        <Section sec="forward" expanded={expanded} setExpanded={setExpanded} title="Forward from Hand" summary={value.forwardIds.length ? `${value.forwardIds.length} cheque(s) · Rs ${forwardTotal.toLocaleString("en-PK")}` : ""}>
          {vault.length === 0 ? <p className="text-xs text-muted-foreground">No cheques in hand to forward.</p> : (
            <div className="min-w-0 overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[660px] text-sm">
                <thead className="bg-secondary/60 text-xs uppercase text-muted-foreground">
                  <tr><th className="w-8 p-2"></th><th className="p-2 text-left">Bank</th><th className="p-2 text-left">Cheque #</th><th className="p-2 text-left">Date</th><th className="p-2 text-left">Party</th><th className="p-2 text-right">Amount</th></tr>
                </thead>
                <tbody className="max-h-56">
                  {vault.map((c) => {
                    const held = c.status === "held";
                    const checked = value.forwardIds.includes(c.id);
                    const toggleRow = () => { if (held) return; onChange({ ...value, forwardIds: checked ? value.forwardIds.filter((x) => x !== c.id) : [...value.forwardIds, c.id] }); };
                    return (
                      <tr key={c.id} onClick={toggleRow} className={cn("border-t", held ? "opacity-50" : "cursor-pointer hover:bg-secondary/40", checked && !held && "bg-primary/5")}>
                        <td className="p-2"><input type="checkbox" tabIndex={-1} disabled={held} checked={checked} readOnly className="pointer-events-none" /></td>
                        <td className="min-w-0 truncate p-2">{c.bank}</td>
                        <td className="p-2">{c.chequeNo || "—"}</td>
                        <td className="whitespace-nowrap p-2">{fmtDate(c.date)}</td>
                        <td className="min-w-0 truncate p-2">{held ? `Reserved in a draft` : partyName(c.fromAccountId)}</td>
                        <td className="num p-2 text-right font-semibold">Rs {c.amount.toLocaleString("en-PK")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}

      {issueActive && (
        <Section sec="issue" expanded={expanded} setExpanded={setExpanded} title="Write New Cheque" summary={value.issuedCheques.length ? `${value.issuedCheques.length} cheque(s) · Rs ${value.issuedCheques.reduce((s, c) => s + (c.amount || 0), 0).toLocaleString("en-PK")}` : ""}>
          <div className="flex items-center justify-end">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={hideZeroBanks} onChange={(e) => setHideZeroBanks(e.target.checked)} className="rounded border-input" />
              Hide 0 balance banks
            </label>
          </div>
          {value.issuedCheques.map((c, i) => (
            <div key={c.id} className="min-w-0 space-y-2 rounded-md bg-secondary/40 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Cheque {i + 1}</span>
                <button type="button" aria-label="Remove cheque" className="rounded-md border border-destructive/25 bg-destructive/10 p-1 text-destructive" onClick={() => onChange({ ...value, issuedCheques: value.issuedCheques.filter((x) => x.id !== c.id) })}><Minus className="h-3.5 w-3.5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NativeSelect className={cn("min-w-0", c.bankId && bankBal(banks.find((x) => x.id === c.bankId)!) === 0 && "opacity-75")} value={c.bankId} onChange={(e) => setIssued(c.id, { bankId: e.target.value })}>
                  <option value="">Select bank…</option>
                  {selectableBanks(c.bankId).map((b) => <option key={b.id} value={b.id} className={bankBal(b) === 0 ? "text-muted-foreground" : undefined}>{bankOption(b)}</option>)}
                </NativeSelect>
                <Input placeholder="Cheque #" className="num min-w-0" value={c.chequeNo} onChange={(e) => setIssued(c.id, { chequeNo: e.target.value })} />
                <Input type="date" className="min-w-0" value={c.date} onChange={(e) => setIssued(c.id, { date: e.target.value })} />
                <Input inputMode="decimal" placeholder="Amount *" className="num min-w-0 text-right" value={c.amount ? String(c.amount) : ""} onChange={(e) => setIssued(c.id, { amount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
              </div>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => onChange({ ...value, issuedCheques: [...value.issuedCheques, { id: newId(), chequeNo: "", bankId: "", date: new Date().toISOString().slice(0, 10), amount: 0, status: "pending" }] })}><Plus className="mr-1 h-3.5 w-3.5" />Add Cheque</Button>
        </Section>
      )}

      <div className="flex items-center justify-between rounded-lg bg-secondary/60 px-3 py-2 text-sm font-semibold">
        <span>Total</span>
        <span className="num">Rs {total.toLocaleString("en-PK")}</span>
      </div>
    </div>
  );
}
