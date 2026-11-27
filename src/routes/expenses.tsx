import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, Factory, Gauge, History, Pencil, Plus, Printer, Trash2, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EntriesTable } from "@/components/app/EntriesTable";
import { Field, NativeSelect, PageHeader, PrintHeader } from "@/components/app/inputs";
import {
  addEntry, addNamed, addUtilityMeter, activeSystemVehicles, deleteUtilityMeter,
  fundBalance, fundName, getExpenseScope, liveAccounts, liveBanks, liveEntries, liveUtilityMeters,
  notBounced, removeNamed, renameNamed, useData,
  type Data, type Named, type UtilityMeter,
} from "@/lib/db";
import { fmtDate, fmtPKR, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FilterBar, emptyFilters, exportEntriesCSV, filterEntries } from "./entries";
import { usePageSearch } from "@/lib/page-search";

export const Route = createFileRoute("/expenses")({
  head: () => ({
    meta: [
      { title: "Expenses — Mussa Enterprises Cash Book" },
      { name: "description", content: "Factory operating expenses, owner drawings and worker wages." },
      { property: "og:title", content: "Expenses — Mussa Enterprises Cash Book" },
      { property: "og:description", content: "Factory operating expenses, owner drawings and worker wages." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExpensesPage,
});

type ScopeFilter = "all" | "business" | "personal";
type Kind = "business" | "personal" | "payroll";

function resolveUtilityType(catName: string): UtilityMeter["utilityType"] | null {
  const n = catName.trim().toLowerCase();
  if (n === "electricity bill" || n === "lesco bill" || n.includes("electricity")) return "electricity";
  if (n === "gas bill" || n.includes("gas")) return "gas";
  if (n === "water bill" || n.includes("water")) return "water";
  return null;
}

function resolveVehicleCategory(catName: string): "fuel" | "maintenance" | null {
  const n = catName.trim().toLowerCase();
  if (n === "vehicle fuel" || n === "fuel") return "fuel";
  if (n === "vehicle maintenance / repair" || n.includes("vehicle maintenance")) return "maintenance";
  return null;
}

function NamedList({ title, items }: { title: string; items: Named[] }) {
  const [name, setName] = useState("");
  return (
    <div className="rounded-lg border bg-card p-4">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { addNamed("categories", name.trim()); setName(""); } }}>
        <Input list="expense-categories" value={name} onChange={(e) => setName(titleCase(e.target.value))} placeholder="Search or add category…" />
        <datalist id="expense-categories">{items.map((item) => <option key={item.id} value={item.name} />)}</datalist>
        <Button type="submit" size="icon"><Plus /></Button>
      </form>
      <ul className="max-h-64 divide-y overflow-auto text-sm">
        {items.map((c) => (
          <li key={c.id} className="flex items-center justify-between py-1.5">
            {c.name}
            <span className="flex gap-1">
              <button type="button" className="p-1 text-muted-foreground hover:text-primary" onClick={() => { const n = prompt("Rename", c.name); if (n?.trim()) renameNamed("categories", c.id, titleCase(n.trim())); }}><Pencil className="h-3.5 w-3.5" /></button>
              <button type="button" className="p-1 text-muted-foreground hover:text-destructive" onClick={() => confirm(`Remove "${c.name}"?`) && removeNamed("categories", c.id)}><Trash2 className="h-3.5 w-3.5" /></button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FilterTab({ active, onClick, icon, label, total }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; total: string }) {
  return (
    <button type="button" onClick={onClick}
      className={cn("flex min-w-0 flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition", active ? "border-primary bg-primary/10" : "bg-card hover:bg-muted/50")}>
      <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground">{icon}<span className="truncate">{label}</span></span>
      <span className="num w-full truncate text-sm font-semibold text-foreground sm:text-base">{total}</span>
    </button>
  );
}

function KindBtn({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick}
      className={cn("min-h-9 rounded-md px-2 py-1.5 text-xs font-medium transition", active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
      {label}
    </button>
  );
}

export function ExpenseForm({ d, categories, onDone }: { d: Data; categories: Named[]; onDone: () => void }) {
  const [kind, setKind] = useState<Kind>("business");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [paidToName, setPaidToName] = useState("");
  const [remarks, setRemarks] = useState("");
  const [fund, setFund] = useState("cash");
  const [workerId, setWorkerId] = useState("");
  const [wageKind, setWageKind] = useState<"salary" | "advance">("salary");

  // Multi-meter state
  const [meterId, setMeterId] = useState("");
  const [meterDialogOpen, setMeterDialogOpen] = useState(false);
  const [newMeterLabel, setNewMeterLabel] = useState("");
  const [newMeterNumber, setNewMeterNumber] = useState("");
  const [newMeterProvider, setNewMeterProvider] = useState<UtilityMeter["provider"]>("LESCO");

  // Vehicle fuel / maintenance state
  const [vehicleId, setVehicleId] = useState("");
  const [vehicleExpenseType, setVehicleExpenseType] = useState<"fuel" | "maintenance">("fuel");
  const [odometerKm, setOdometerKm] = useState("");

  const [hideZeroBanks, setHideZeroBanks] = useState(false);
  const banks = useMemo(() => {
    return [...liveBanks(d)].sort((a, b) => {
      const az = fundBalance(d, a.id) === 0 ? 1 : 0;
      const bz = fundBalance(d, b.id) === 0 ? 1 : 0;
      if (az !== bz) return az - bz;
      return a.name.localeCompare(b.name);
    });
  }, [d]);
  const selectableBanks = useMemo(
    () => banks.filter((b) => b.id === fund || !hideZeroBanks || fundBalance(d, b.id) !== 0),
    [banks, d, fund, hideZeroBanks],
  );
  const workers = liveAccounts(d).filter((a) => a.type === "worker");
  const amt = parseFloat(amount) || 0;

  const selectedCat = categories.find((c) => c.id === categoryId);
  const utilityType = kind !== "payroll" && selectedCat ? resolveUtilityType(selectedCat.name) : null;
  const vehicleKind = kind !== "payroll" && selectedCat ? resolveVehicleCategory(selectedCat.name) : null;
  const meterScope: "factory" | "personal" = kind === "personal" ? "personal" : "factory";

  const availableMeters = useMemo(() => {
    if (!utilityType) return [];
    return liveUtilityMeters(d).filter((m) => m.utilityType === utilityType && m.scope === meterScope);
  }, [d, utilityType, meterScope]);

  const systemVehicles = useMemo(() => activeSystemVehicles(d), [d]);

  const openQuickMeterDialog = () => {
    if (!utilityType) return;
    setNewMeterLabel("");
    setNewMeterNumber("");
    setNewMeterProvider(utilityType === "electricity" ? "LESCO" : utilityType === "gas" ? "SNGPL" : "WASA");
    setMeterDialogOpen(true);
  };

  const saveQuickMeter = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!utilityType) return;
    if (!newMeterLabel.trim() || !newMeterNumber.trim()) {
      toast.error("Please enter both meter label and meter number.");
      return;
    }
    const created = addUtilityMeter({
      label: newMeterLabel.trim(),
      meterNumber: newMeterNumber.trim(),
      utilityType,
      provider: newMeterProvider,
      scope: meterScope,
    });
    setMeterId(created.id);
    setMeterDialogOpen(false);
    toast.success(`Registered ${created.label}`);
  };

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (amt <= 0) { toast.error("Please enter a valid amount"); return; }
    if (kind === "payroll") {
      if (!workerId) { toast.error("Please select the worker"); return; }
    } else {
      if (!categoryId) { toast.error("Please select a category"); return; }
      if (utilityType && !meterId) { toast.error("Please select the utility meter"); return; }
      if (vehicleKind && !vehicleId) { toast.error("Please select the vehicle"); return; }
    }

    const bank = banks.find((b) => b.id === fund);
    const pay = bank ? { method: "online" as const, bankId: bank.id, bank: bank.name } : { method: "cash" as const };

    if (kind === "payroll") {
      addEntry({
        type: wageKind,
        date,
        amount: amt,
        accountId: workerId,
        particulars: wageKind === "advance" ? "Advance" : "Salary",
        remarks: remarks.trim() || undefined,
        ...pay,
      });
    } else {
      const cat = selectedCat?.name;
      const meter = utilityType ? availableMeters.find((m) => m.id === meterId) : undefined;
      const vehicle = vehicleKind ? systemVehicles.find((v) => v.id === vehicleId) : undefined;
      const odo = Number(odometerKm.replace(/,/g, "")) || 0;

      const defaultPart = meter
        ? `${cat ?? "Utility Bill"} · ${meter.label} (${meter.meterNumber})`
        : vehicle
          ? `${vehicleExpenseType === "maintenance" ? "Vehicle Maintenance" : "Vehicle Fuel"} · ${vehicle.label}${odo > 0 ? ` · ${odo.toLocaleString("en-PK")} km` : ""}`
          : kind === "personal"
            ? cat ? `Owner Drawings · ${cat}` : "Owner Drawings"
            : paidToName.trim() || cat || "Expense";

      addEntry({
        type: "expense",
        date,
        amount: amt,
        particulars: defaultPart,
        categoryId,
        paidToName: !utilityType && !vehicleKind ? paidToName.trim() || undefined : undefined,
        remarks: remarks.trim() || undefined,
        expenseScope: kind === "personal" ? "personal" : undefined,
        meterId: utilityType ? meterId : undefined,
        vehicleId: vehicleKind ? vehicleId : undefined,
        vehicleExpenseType: vehicleKind ? vehicleExpenseType : undefined,
        odometerKm: vehicleKind && odo > 0 ? odo : undefined,
        ...pay,
      });
    }
    toast.success("Saved");
    onDone();
  };

  return (
    <>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>

          <Field label="Scope">
            <div className="grid w-full grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              <KindBtn active={kind === "business"} onClick={() => { setKind("business"); setMeterId(""); }} label="Factory OpEx" />
              <KindBtn active={kind === "personal"} onClick={() => { setKind("personal"); setMeterId(""); }} label="Owner Drawings" />
              <KindBtn active={kind === "payroll"} onClick={() => { setKind("payroll"); setMeterId(""); setVehicleId(""); }} label="Worker" />
            </div>
          </Field>

          {kind === "payroll" ? (
            <>
              <Field label="Pay To (Worker) *">
                <NativeSelect value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
                  <option value="">Select worker…</option>
                  {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Payment Type">
                <NativeSelect value={wageKind} onChange={(e) => setWageKind(e.target.value as "salary" | "advance")}>
                  <option value="">Select payment type…</option>
                  <option value="salary">Salary</option>
                  <option value="advance">Advance</option>
                </NativeSelect>
              </Field>
              <Field label="Pay From">
                <div className="space-y-1.5">
                  <NativeSelect value={fund} onChange={(e) => setFund(e.target.value)}>
                    <option value="">Select source…</option>
                    <option value="cash">Cash in Hand — Rs {fundBalance(d, "cash").toLocaleString("en-PK")}</option>
                    {selectableBanks.map((b) => {
                      const bal = fundBalance(d, b.id);
                      return (
                        <option key={b.id} value={b.id} className={bal === 0 ? "text-muted-foreground" : undefined}>
                          {b.name} — Rs {bal.toLocaleString("en-PK")}
                        </option>
                      );
                    })}
                  </NativeSelect>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                    <input type="checkbox" checked={hideZeroBanks} onChange={(e) => setHideZeroBanks(e.target.checked)} className="rounded border-input" />
                    Hide 0 balance banks
                  </label>
                </div>
              </Field>
              <Field label="Amount (Rs) *">
                <Input inputMode="decimal" className="num text-right" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" />
              </Field>
            </>
          ) : (
            <>
              <Field label="Category *" className="sm:col-span-2">
                <NativeSelect
                  value={categoryId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setCategoryId(nextId);
                    setMeterId("");
                    const found = categories.find((c) => c.id === nextId);
                    const vk = found ? resolveVehicleCategory(found.name) : null;
                    if (vk) setVehicleExpenseType(vk);
                  }}
                >
                  <option value="">Select category…</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </NativeSelect>
              </Field>

              {utilityType && (
                <div className="sm:col-span-2">
                  <Field label="Meter *">
                    <div className="flex gap-2">
                      <NativeSelect value={meterId} onChange={(e) => setMeterId(e.target.value)}>
                        <option value="">Select Meter…</option>
                        {availableMeters.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} ({m.meterNumber}) · {m.provider}
                          </option>
                        ))}
                      </NativeSelect>
                      <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={openQuickMeterDialog}>
                        <Plus className="mr-1 h-3.5 w-3.5" /> Register New Meter
                      </Button>
                    </div>
                  </Field>
                </div>
              )}

              {vehicleKind ? (
                <>
                  <Field label="Vehicle *">
                    <NativeSelect value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                      <option value="">Select Vehicle…</option>
                      {systemVehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} ({v.scope === "factory" ? "Factory" : "Personal"})
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Field label="Type">
                    <NativeSelect value={vehicleExpenseType} onChange={(e) => setVehicleExpenseType(e.target.value as "fuel" | "maintenance")}>
                      <option value="">Select Type…</option>
                      <option value="fuel">Fuel</option>
                      <option value="maintenance">Maintenance / Repair</option>
                    </NativeSelect>
                  </Field>
                  <Field label="Odometer / KM Reading (optional)">
                    <Input
                      inputMode="numeric"
                      className="num text-right"
                      value={odometerKm}
                      onChange={(e) => setOdometerKm(e.target.value.replace(/[^\d]/g, ""))}
                      placeholder="e.g. 84520"
                    />
                  </Field>
                </>
              ) : (
                !utilityType && (
                  <div className="sm:col-span-2">
                    <Field label="Pay To (optional)">
                      <Input value={paidToName} onChange={(e) => setPaidToName(titleCase(e.target.value))} placeholder="e.g. Hardware Store / Vendor" />
                    </Field>
                  </div>
                )
              )}

              <Field label="Pay From">
                <div className="space-y-1.5">
                  <NativeSelect value={fund} onChange={(e) => setFund(e.target.value)}>
                    <option value="">Select source…</option>
                    <option value="cash">Cash in Hand — Rs {fundBalance(d, "cash").toLocaleString("en-PK")}</option>
                    {selectableBanks.map((b) => {
                      const bal = fundBalance(d, b.id);
                      return (
                        <option key={b.id} value={b.id} className={bal === 0 ? "text-muted-foreground" : undefined}>
                          {b.name} — Rs {bal.toLocaleString("en-PK")}
                        </option>
                      );
                    })}
                  </NativeSelect>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                    <input type="checkbox" checked={hideZeroBanks} onChange={(e) => setHideZeroBanks(e.target.checked)} className="rounded border-input" />
                    Hide 0 balance banks
                  </label>
                </div>
              </Field>

              <Field label="Amount (Rs) *">
                <Input inputMode="decimal" className="num text-right" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" />
              </Field>
            </>
          )}

          <div className="sm:col-span-2">
            <Field label="Remarks / Note (optional)">
              <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={kind === "personal" ? "e.g. Home utility / School fee" : "Add note…"} />
            </Field>
          </div>
        </div>

        <Button type="submit" className="w-full">Save</Button>
      </form>

      <Dialog open={meterDialogOpen} onOpenChange={setMeterDialogOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Register New {utilityType === "electricity" ? "Electricity" : utilityType === "gas" ? "Gas" : "Water"} Meter ({meterScope === "factory" ? "Factory" : "Personal"})</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveQuickMeter} className="space-y-3">
            <Field label="Meter Label *">
              <Input value={newMeterLabel} onChange={(e) => setNewMeterLabel(titleCase(e.target.value))} placeholder="e.g. Main Shed Meter" />
            </Field>
            <Field label="Meter / Consumer / Reference # *">
              <Input value={newMeterNumber} onChange={(e) => setNewMeterNumber(e.target.value)} placeholder="e.g. 24-11234-5678901" className="num" />
            </Field>
            <Field label="Provider">
              <NativeSelect value={newMeterProvider} onChange={(e) => setNewMeterProvider(e.target.value as UtilityMeter["provider"])}>
                <option value="">Select Provider…</option>
                <option value="LESCO">LESCO</option>
                <option value="SNGPL">SNGPL</option>
                <option value="WASA">WASA</option>
                <option value="Other">Other</option>
              </NativeSelect>
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setMeterDialogOpen(false)}>Cancel</Button>
              <Button type="submit">Save Meter</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function MeterHistoryModal({ open, onOpenChange, d }: { open: boolean; onOpenChange: (v: boolean) => void; d: Data }) {
  const [selectedMeterId, setSelectedMeterId] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [addingMeter, setAddingMeter] = useState(false);
  const [mLabel, setMLabel] = useState("");
  const [mNumber, setMNumber] = useState("");
  const [mType, setMType] = useState<UtilityMeter["utilityType"]>("electricity");
  const [mProvider, setMProvider] = useState<UtilityMeter["provider"]>("LESCO");
  const [mScope, setMScope] = useState<UtilityMeter["scope"]>("factory");

  const allMeters = d.utilityMeters ?? [];
  const activeMeters = liveUtilityMeters(d);
  const meterMap = useMemo(() => new Map(allMeters.map((m) => [m.id, m])), [allMeters]);

  const meterEntries = useMemo(() => {
    return liveEntries(d)
      .filter((e) => e.type === "expense" && !!e.meterId && notBounced(e))
      .filter((e) => (!selectedMeterId || e.meterId === selectedMeterId) && (!selectedMonth || e.date.startsWith(selectedMonth)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.voucherNo - a.voucherNo);
  }, [d, selectedMeterId, selectedMonth]);

  const monthlyTotals = useMemo(() => {
    const map = new Map<string, { label: string; meterNumber: string; provider: string; scope: string; total: number; count: number }>();
    for (const e of meterEntries) {
      if (!e.meterId) continue;
      const m = meterMap.get(e.meterId);
      const cur = map.get(e.meterId) ?? {
        label: m?.label ?? "Unknown Meter",
        meterNumber: m?.meterNumber ?? "—",
        provider: m?.provider ?? "—",
        scope: m?.scope ?? "factory",
        total: 0,
        count: 0,
      };
      cur.total += e.amount;
      cur.count += 1;
      map.set(e.meterId, cur);
    }
    return [...map.entries()];
  }, [meterEntries, meterMap]);

  const handleRegister = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!mLabel.trim() || !mNumber.trim()) {
      toast.error("Please provide meter label and number.");
      return;
    }
    addUtilityMeter({ label: mLabel.trim(), meterNumber: mNumber.trim(), utilityType: mType, provider: mProvider, scope: mScope });
    setMLabel("");
    setMNumber("");
    setAddingMeter(false);
    toast.success("Meter registered");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gauge className="h-5 w-5 text-primary" /> Meter History / Trail
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-muted/40 p-3">
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <Field label="Filter by Meter">
                <NativeSelect value={selectedMeterId} onChange={(e) => setSelectedMeterId(e.target.value)}>
                  <option value="">All Registered Meters</option>
                  {allMeters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.meterNumber}) · {m.scope === "factory" ? "Factory" : "Personal"}{!m.active ? " [Archived]" : ""}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Month (optional)">
                <Input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} />
              </Field>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setAddingMeter((v) => !v)}>
              <Plus className="mr-1 h-4 w-4" /> {addingMeter ? "Close" : "Register Meter"}
            </Button>
          </div>

          {addingMeter && (
            <form onSubmit={handleRegister} className="grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-5">
              <Field label="Meter Label *">
                <Input value={mLabel} onChange={(e) => setMLabel(titleCase(e.target.value))} placeholder="e.g. Main Shed Meter" />
              </Field>
              <Field label="Meter / Ref # *">
                <Input value={mNumber} onChange={(e) => setMNumber(e.target.value)} placeholder="e.g. 24-11234-567" className="num" />
              </Field>
              <Field label="Utility Type">
                <NativeSelect value={mType} onChange={(e) => {
                  const v = e.target.value as UtilityMeter["utilityType"];
                  setMType(v);
                  setMProvider(v === "electricity" ? "LESCO" : v === "gas" ? "SNGPL" : "WASA");
                }}>
                  <option value="">Select Type…</option>
                  <option value="electricity">Electricity</option>
                  <option value="gas">Gas</option>
                  <option value="water">Water</option>
                </NativeSelect>
              </Field>
              <Field label="Provider">
                <NativeSelect value={mProvider} onChange={(e) => setMProvider(e.target.value as UtilityMeter["provider"])}>
                  <option value="">Select Provider…</option>
                  <option value="LESCO">LESCO</option>
                  <option value="SNGPL">SNGPL</option>
                  <option value="WASA">WASA</option>
                  <option value="Other">Other</option>
                </NativeSelect>
              </Field>
              <Field label="Scope">
                <div className="flex gap-2">
                  <NativeSelect value={mScope} onChange={(e) => setMScope(e.target.value as UtilityMeter["scope"])}>
                    <option value="">Select Scope…</option>
                    <option value="factory">Factory</option>
                    <option value="personal">Personal</option>
                  </NativeSelect>
                  <Button type="submit" size="sm" className="h-9 shrink-0">Add</Button>
                </div>
              </Field>
            </form>
          )}

          {activeMeters.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {activeMeters.map((m) => {
                const stat = monthlyTotals.find(([id]) => id === m.id)?.[1];
                return (
                  <div key={m.id} className="flex items-start justify-between gap-2 rounded-lg border bg-card p-3 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-foreground">{m.label}</div>
                      <div className="num truncate text-muted-foreground">{m.meterNumber} · {m.provider}</div>
                      <div className="mt-1 text-muted-foreground">
                        {m.scope === "factory" ? "Factory" : "Personal"} · <span className="num font-semibold text-foreground">{fmtPKR(stat?.total ?? 0)}</span> ({stat?.count ?? 0} bills)
                      </div>
                    </div>
                    <button
                      type="button"
                      title="Archive meter"
                      className="p-1 text-muted-foreground hover:text-destructive"
                      onClick={() => { if (confirm(`Archive meter "${m.label}"? Historical bills remain preserved.`)) deleteUtilityMeter(m.id); }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Meter Label</th>
                  <th className="px-3 py-2.5">Meter #</th>
                  <th className="px-3 py-2.5">Provider</th>
                  <th className="px-3 py-2.5 text-right">Amount Paid</th>
                  <th className="px-3 py-2.5">Paid From</th>
                  <th className="px-3 py-2.5">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {meterEntries.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                      No utility meter payments recorded for this selection.
                    </td>
                  </tr>
                )}
                {meterEntries.map((e) => {
                  const m = e.meterId ? meterMap.get(e.meterId) : undefined;
                  const paidFrom = !e.method || e.method === "cash" ? "Cash in Hand" : e.bankId ? fundName(d, e.bankId) : e.bank || "Bank";
                  return (
                    <tr key={e.id} className="border-t">
                      <td className="whitespace-nowrap px-3 py-2">{fmtDate(e.date)}</td>
                      <td className="px-3 py-2 font-medium">{m?.label ?? "—"}</td>
                      <td className="num whitespace-nowrap px-3 py-2 text-muted-foreground">{m?.meterNumber ?? "—"}</td>
                      <td className="px-3 py-2">{m?.provider ?? "—"}</td>
                      <td className="num whitespace-nowrap px-3 py-2 text-right font-semibold text-destructive">{fmtPKR(e.amount)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs">{paidFrom}</td>
                      <td className="max-w-xs truncate px-3 py-2 text-xs text-muted-foreground">{e.remarks || e.particulars}</td>
                    </tr>
                  );
                })}
              </tbody>
              {meterEntries.length > 0 && (
                <tfoot>
                  <tr className="border-t bg-muted/40 font-semibold">
                    <td colSpan={4} className="px-3 py-2 text-right text-xs uppercase text-muted-foreground">Total Paid</td>
                    <td className="num px-3 py-2 text-right text-destructive">
                      {fmtPKR(meterEntries.reduce((s, x) => s + x.amount, 0))}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ExpensesPage() {
  const d = useData();
  const [f, setF] = useState(emptyFilters);
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [showForm, setShowForm] = useState(false);
  const [showMeterHistory, setShowMeterHistory] = useState(false);
  const pq = usePageSearch();
  const categories = d.categories.filter((c) => c.selectable !== false);

  const expenseEntries = useMemo(() => liveEntries(d).filter((e) => e.type === "expense"), [d]);
  const scoped = useMemo(() => (scope === "all" ? expenseEntries : expenseEntries.filter((e) => getExpenseScope(e) === scope)), [expenseEntries, scope]);
  const list = useMemo(() => filterEntries(d, scoped, { ...f, q: pq }).sort((a, b) => b.date.localeCompare(a.date)), [d, scoped, f, pq]);
  const totals = useMemo(() => {
    let business = 0, personal = 0;
    for (const e of expenseEntries.filter(notBounced)) { if (getExpenseScope(e) === "personal") personal += e.amount; else business += e.amount; }
    return { business, personal, all: business + personal };
  }, [expenseEntries]);
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    list.filter(notBounced).forEach((e) => {
      const k = getExpenseScope(e) === "personal" ? "Owner Drawings" : d.categories.find((c) => c.id === e.categoryId)?.name ?? "Uncategorised";
      m.set(k, (m.get(k) ?? 0) + e.amount);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [d, list]);
  const total = list.filter(notBounced).reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Expenses" subtitle={`Total ${fmtPKR(total)}`} actions={<>
        <Button onClick={() => setShowForm(true)}><Plus /> New Expense</Button>
        <Button variant="outline" onClick={() => setShowMeterHistory(true)}><History /> Meter History / Trail</Button>
        <Button variant="outline" onClick={() => exportEntriesCSV(d, list, "expenses.csv")}><Download /> Excel</Button>
        <Button variant="outline" onClick={() => window.print()}><Printer /> Print / PDF</Button>
      </>} />
      <PrintHeader title="Expense Report" />
      <div className="no-print grid w-full grid-cols-3 gap-2">
        <FilterTab active={scope === "all"} onClick={() => setScope("all")} icon={<Wallet className="h-4 w-4" />} label="All" total={fmtPKR(totals.all, false)} />
        <FilterTab active={scope === "business"} onClick={() => setScope("business")} icon={<Factory className="h-4 w-4" />} label="Factory OpEx" total={fmtPKR(totals.business, false)} />
        <FilterTab active={scope === "personal"} onClick={() => setScope("personal")} icon={<Users className="h-4 w-4" />} label="Owner Drawings" total={fmtPKR(totals.personal, false)} />
      </div>
      <div className="no-print grid gap-4 md:grid-cols-2">
        <NamedList title="Categories" items={categories} />
        <div className="rounded-lg border bg-card p-4">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Summary</h3>
          <ul className="max-h-72 divide-y overflow-auto text-sm">
            {byCat.length === 0 && <li className="py-4 text-center text-muted-foreground">No expenses</li>}
            {byCat.map(([k, v]) => <li key={k} className="flex justify-between py-1.5"><span>{k}</span><span className="num font-medium">{fmtPKR(v, false)}</span></li>)}
          </ul>
        </div>
      </div>
      <FilterBar f={f} setF={setF} />
      <EntriesTable entries={list} emptyText="No expenses match these filters" />

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>New Expense</DialogTitle></DialogHeader>
          {showForm && <ExpenseForm d={d} categories={categories} onDone={() => setShowForm(false)} />}
        </DialogContent>
      </Dialog>

      <MeterHistoryModal open={showMeterHistory} onOpenChange={setShowMeterHistory} d={d} />
    </div>
  );
}
