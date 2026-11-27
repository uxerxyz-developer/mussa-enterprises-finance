import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowDownRight, Building2, Car, FileText, Fuel, Landmark, Plus, Trash2, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect, PageHeader } from "@/components/app/inputs";
import {
  CASH, useData, liveBanks, liveFixedAssets, liveLeasedVehicles, liveBankFacilities, fundList,
  liveEntries, notBounced, fundName, vehicleOutstanding,
  addFixedAsset, sellFixedAsset, deleteFixedAsset, addLeasedVehicle, payVehicleInstalment, deleteLeasedVehicle,
  addBankFacility, payBankFacility, deleteBankFacility,
  type FixedAsset, type LeasedVehicle, type BankFacility, type Data,
} from "@/lib/db";
import { fmtDate, fmtPKR, titleCase, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/owner-desk")({
  head: () => ({
    meta: [
      { title: "Owner Desk — Mussa Enterprises" },
      { name: "description", content: "Fixed assets, leased vehicles and bank loans, kept apart from daily factory entries." },
      { property: "og:title", content: "Owner Desk — Mussa Enterprises" },
      { property: "og:description", content: "Fixed assets, leased vehicles and bank loans, kept apart from daily factory entries." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OwnerDeskPage,
});

type Tab = "vehicles" | "assets" | "loans";
type Fund = { id: string; name: string };
const num = (s: string) => Math.max(0, parseFloat(s.replace(/,/g, "")) || 0);
const sumOf = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);

function OwnerDeskPage() {
  const d = useData();
  const [tab, setTab] = useState<Tab>("vehicles");
  const [adding, setAdding] = useState(false);
  const vehicles = liveLeasedVehicles(d);
  const assets = liveFixedAssets(d);
  const facilities = liveBankFacilities(d);
  const funds: Fund[] = fundList(d).map((f) => ({ id: f.id, name: f.name }));
  const banks: Fund[] = liveBanks(d).map((b) => ({ id: b.id, name: b.name }));

  const active = assets.filter((a) => a.status === "active");
  const factory = active.filter((a) => a.scope === "factory").reduce((s, a) => s + a.currentValue, 0);
  const personal = active.filter((a) => a.scope === "personal").reduce((s, a) => s + a.currentValue, 0);
  const emiLeft = vehicles.filter((v) => v.status === "active").reduce((s, v) => s + Math.max(0, v.monthlyEmi * v.totalInstalments - sumOf(v.instalments)), 0);
  const borrowed = facilities.reduce((s, f) => s + f.totalAmount, 0);
  const repaid = facilities.reduce((s, f) => s + sumOf(f.repayments), 0);

  const stats: Record<Tab, [string, string][]> = {
    vehicles: [["Active leases", String(vehicles.filter((v) => v.status === "active").length)], ["Fully paid", String(vehicles.filter((v) => v.status === "graduated").length)], ["EMI remaining", fmtPKR(emiLeft)]],
    assets: [["Factory assets", fmtPKR(factory)], ["Personal assets", fmtPKR(personal)], ["Total value", fmtPKR(factory + personal)]],
    loans: [["Outstanding", fmtPKR(Math.max(0, borrowed - repaid))], ["Repaid", fmtPKR(repaid)], ["Total borrowed", fmtPKR(borrowed)]],
  };
  const addLabel = { vehicles: "Add Vehicle", assets: "Add Asset", loans: "Add Loan" }[tab];

  return (
    <div>
      <PageHeader title="Owner Desk" subtitle="Assets, leases and bank loans — kept out of factory profit" actions={<Button onClick={() => setAdding(true)}><Plus /> {addLabel}</Button>} />
      <div className="mb-3 grid grid-cols-3 gap-2">
        <TabBtn active={tab === "vehicles"} onClick={() => setTab("vehicles")} icon={<Car className="h-4 w-4" />} label="Leased Vehicles" />
        <TabBtn active={tab === "assets"} onClick={() => setTab("assets")} icon={<Building2 className="h-4 w-4" />} label="Fixed Assets" />
        <TabBtn active={tab === "loans"} onClick={() => setTab("loans")} icon={<Landmark className="h-4 w-4" />} label="Bank Loans" />
      </div>
      <div className="mb-4 grid grid-cols-3 gap-2">
        {stats[tab].map(([l, v]) => <div key={l} className="min-w-0 rounded-xl border bg-card p-3"><p className="truncate text-[11px] text-muted-foreground">{l}</p><p className="num truncate text-sm font-semibold sm:text-base">{v}</p></div>)}
      </div>
      {tab === "vehicles" && <VehiclesPanel d={d} vehicles={vehicles} funds={funds} />}
      {tab === "assets" && <AssetsPanel d={d} assets={assets} funds={funds} />}
      {tab === "loans" && <LoansPanel facilities={facilities} funds={funds} />}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{addLabel}</DialogTitle></DialogHeader>
          {tab === "vehicles" && <AddVehicleForm funds={funds} onDone={() => setAdding(false)} />}
          {tab === "assets" && <AddAssetForm funds={funds} onDone={() => setAdding(false)} />}
          {tab === "loans" && <AddLoanForm banks={banks} onDone={() => setAdding(false)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TabBtn({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex min-w-0 flex-col items-center gap-1 rounded-xl border p-2.5 text-center transition sm:flex-row sm:justify-center", active ? "border-primary bg-primary/10 text-foreground" : "bg-card text-muted-foreground hover:bg-muted/50")}>
      {icon}<span className="truncate text-xs font-medium sm:text-sm">{label}</span>
    </button>
  );
}
function FundSelect({ funds, value, onChange, label }: { funds: Fund[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <Field label={label}>
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Select Source…</option>
        {funds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </NativeSelect>
    </Field>
  );
}
function Empty({ text }: { text: string }) { return <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">{text}</div>; }
function Bar({ pct }: { pct: number }) { return <div className="my-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, pct)}%` }} /></div>; }
function confirmDelete(name: string, run: () => void) { if (confirm(`Remove ${name}? Payments already recorded stay in your cash book.`)) run(); }

function VehicleExpenseLogDialog({ vehicle, d, onClose }: { vehicle: { id: string; name: string; regNo?: string | undefined; scope: "factory" | "personal" } | null; d: Data; onClose: () => void }) {
  const logs = useMemo(() => {
    if (!vehicle) return [];
    return liveEntries(d)
      .filter((e) => e.type === "expense" && e.vehicleId === vehicle.id && notBounced(e))
      .sort((a, b) => b.date.localeCompare(a.date) || b.voucherNo - a.voucherNo);
  }, [d, vehicle]);

  const { fuelTotal, maintTotal } = useMemo(() => {
    let fuel = 0, maint = 0;
    for (const e of logs) {
      const catName = d.categories.find((c) => c.id === e.categoryId)?.name.toLowerCase() ?? "";
      const isMaint = e.vehicleExpenseType === "maintenance" || catName.includes("maintenance");
      if (isMaint) maint += e.amount;
      else fuel += e.amount;
    }
    return { fuelTotal: fuel, maintTotal: maint };
  }, [logs, d.categories]);

  return (
    <Dialog open={!!vehicle} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Fuel className="h-5 w-5 text-primary" />
            Vehicle Log — {vehicle?.name}{vehicle?.regNo ? ` (${vehicle.regNo})` : ""}
          </DialogTitle>
        </DialogHeader>
        {vehicle && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border bg-card p-3">
                <p className="text-[11px] uppercase text-muted-foreground">Total Fuel</p>
                <p className="num text-base font-semibold text-foreground">{fmtPKR(fuelTotal)}</p>
              </div>
              <div className="rounded-lg border bg-card p-3">
                <p className="text-[11px] uppercase text-muted-foreground">Total Maintenance</p>
                <p className="num text-base font-semibold text-foreground">{fmtPKR(maintTotal)}</p>
              </div>
              <div className="rounded-lg border bg-card p-3">
                <p className="text-[11px] uppercase text-muted-foreground">Combined Spend</p>
                <p className="num text-base font-semibold text-destructive">{fmtPKR(fuelTotal + maintTotal)}</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5 text-right">Odometer KM</th>
                    <th className="px-3 py-2.5">Source</th>
                    <th className="px-3 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                        No fuel or maintenance expenses logged for this vehicle yet.
                      </td>
                    </tr>
                  )}
                  {logs.map((e) => {
                    const catName = d.categories.find((c) => c.id === e.categoryId)?.name.toLowerCase() ?? "";
                    const isMaint = e.vehicleExpenseType === "maintenance" || catName.includes("maintenance");
                    const source = !e.method || e.method === "cash" ? "Cash in Hand" : e.bankId ? fundName(d, e.bankId) : e.bank || "Bank";
                    return (
                      <tr key={e.id} className="border-t">
                        <td className="whitespace-nowrap px-3 py-2">{fmtDate(e.date)}</td>
                        <td className="px-3 py-2 font-medium">{isMaint ? "Maintenance / Repair" : "Fuel"}</td>
                        <td className="num whitespace-nowrap px-3 py-2 text-right font-semibold">{fmtPKR(e.amount)}</td>
                        <td className="num whitespace-nowrap px-3 py-2 text-right text-muted-foreground">
                          {e.odometerKm ? `${e.odometerKm.toLocaleString("en-PK")} km` : "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs">{source}</td>
                        <td className="max-w-xs truncate px-3 py-2 text-xs text-muted-foreground">{e.remarks || e.particulars}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function VehicleStatementDialog({ vehicle, d, onClose }: { vehicle: LeasedVehicle | null; d: Data; onClose: () => void }) {
  if (!vehicle) return null;
  const remainingPrincipal = vehicleOutstanding(vehicle);
  const totalInstallmentsPaid = sumOf(vehicle.instalments);

  return (
    <Dialog open={!!vehicle} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Repayment Statement — {vehicle.name}{vehicle.regNo ? ` (${vehicle.regNo})` : ""}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded-lg border bg-card p-2.5">
              <p className="text-[11px] uppercase text-muted-foreground">Total Value</p>
              <p className="num text-sm font-semibold">{fmtPKR(vehicle.totalValue)}</p>
            </div>
            <div className="rounded-lg border bg-card p-2.5">
              <p className="text-[11px] uppercase text-muted-foreground">Down Payment</p>
              <p className="num text-sm font-semibold">{fmtPKR(vehicle.downPayment)}</p>
            </div>
            <div className="rounded-lg border bg-card p-2.5">
              <p className="text-[11px] uppercase text-muted-foreground">Monthly EMI</p>
              <p className="num text-sm font-semibold">{fmtPKR(vehicle.monthlyEmi)}</p>
            </div>
            <div className="rounded-lg border bg-card p-2.5">
              <p className="text-[11px] uppercase text-muted-foreground">Instalments</p>
              <p className="num text-sm font-semibold">{vehicle.instalments.length} / {vehicle.totalInstalments} Paid</p>
            </div>
            <div className="col-span-2 rounded-lg border bg-card p-2.5 sm:col-span-1">
              <p className="text-[11px] uppercase text-muted-foreground">Remaining Balance</p>
              <p className="num text-sm font-semibold text-destructive">{fmtPKR(remainingPrincipal)}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-12 px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5 text-right">Amount (Rs)</th>
                  <th className="px-3 py-2.5">Paid From</th>
                  <th className="px-3 py-2.5">Notes / Cheque Ref</th>
                </tr>
              </thead>
              <tbody>
                {vehicle.instalments.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                      No EMI instalments recorded yet.
                    </td>
                  </tr>
                )}
                {vehicle.instalments.map((inst, idx) => {
                  const source = !inst.bankId ? "—" : inst.bankId === CASH ? "Cash in Hand" : fundName(d, inst.bankId);
                  return (
                    <tr key={inst.id} className="border-t">
                      <td className="num px-3 py-2 text-muted-foreground">{idx + 1}</td>
                      <td className="whitespace-nowrap px-3 py-2">{fmtDate(inst.date)}</td>
                      <td className="num whitespace-nowrap px-3 py-2 text-right font-semibold">{fmtPKR(inst.amount)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs">{source}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{inst.notes || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
              {vehicle.instalments.length > 0 && (
                <tfoot>
                  <tr className="border-t bg-muted/40 font-semibold">
                    <td colSpan={2} className="px-3 py-2 text-right text-xs uppercase text-muted-foreground">Total Instalments Paid</td>
                    <td className="num px-3 py-2 text-right">{fmtPKR(totalInstallmentsPaid)}</td>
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

function VehiclesPanel({ d, vehicles, funds }: { d: Data; vehicles: LeasedVehicle[]; funds: Fund[] }) {
  const [pay, setPay] = useState<LeasedVehicle>();
  const [statementVehicleId, setStatementVehicleId] = useState<string | null>(null);
  const [logVehicle, setLogVehicle] = useState<{ id: string; name: string; regNo?: string | undefined; scope: "factory" | "personal" } | null>(null);

  if (!vehicles.length) return <Empty text="No leased vehicles yet. Tap Add Vehicle to start." />;
  const sorted = [...vehicles].sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1));
  const statementVehicle = statementVehicleId ? vehicles.find((v) => v.id === statementVehicleId) ?? null : null;

  return (
    <>
      <ul className="space-y-2">
        {sorted.map((v) => {
          const done = v.status === "graduated";
          return (
            <li key={v.id} className="rounded-xl border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{v.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {v.regNo ? `${v.regNo} · ` : ""}{v.scope === "factory" ? "Factory" : "Personal"} · EMI {fmtPKR(v.monthlyEmi)}
                  </p>
                </div>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium", done ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                  {done ? "Owned" : "On lease"}
                </span>
              </div>
              <Bar pct={(v.instalments.length / Math.max(1, v.totalInstalments)) * 100} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {v.instalments.length}/{v.totalInstalments} paid · {Math.max(0, v.totalInstalments - v.instalments.length)} left
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setStatementVehicleId(v.id)}>
                    <FileText /> View Statement / History
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setLogVehicle({ id: v.id, name: v.name, regNo: v.regNo, scope: v.scope })}>
                    <Fuel /> Vehicle Log
                  </Button>
                  {!done && (
                    <Button size="sm" variant="outline" onClick={() => setPay(v)}>
                      <ArrowDownRight /> Pay EMI
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => confirmDelete(v.name, () => deleteLeasedVehicle(v.id))}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog open={!!pay} onOpenChange={(o) => !o && setPay(undefined)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Pay EMI — {pay?.name}</DialogTitle></DialogHeader>
          {pay && (
            <PayForm
              funds={funds}
              initial={pay.monthlyEmi}
              defaultFund={pay.bankId && funds.some((f) => f.id === pay.bankId) ? pay.bankId : funds[0]?.id ?? CASH}
              showNotes
              notesLabel="Notes / Reference / Cheque No (optional)"
              notesPlaceholder="e.g. Chq #441920 or IBFT Ref"
              onPay={(date, amount, fund, notes) => {
                payVehicleInstalment(pay.id, { date, amount, fund, notes });
                setPay(undefined);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <VehicleStatementDialog vehicle={statementVehicle} d={d} onClose={() => setStatementVehicleId(null)} />
      <VehicleExpenseLogDialog vehicle={logVehicle} d={d} onClose={() => setLogVehicle(null)} />
    </>
  );
}

function AddVehicleForm({ funds, onDone }: { funds: Fund[]; onDone: () => void }) {
  const [f, setF] = useState({ name: "", regNo: "", scope: "factory" as LeasedVehicle["scope"], totalValue: "", downPayment: "", monthlyEmi: "", totalInstalments: "36", startDate: todayISO(), fund: funds[0]?.id ?? CASH, record: true });
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  const ok = f.name.trim() && num(f.monthlyEmi) > 0 && parseInt(f.totalInstalments) > 0;
  return (
    <div className="space-y-2.5">
      <Field label="Vehicle name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Toyota Hilux" /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Registration no."><Input value={f.regNo} onChange={(e) => set("regNo", e.target.value)} placeholder="e.g. LEA-1234" /></Field>
        <Field label="Used for">
          <NativeSelect value={f.scope} onChange={(e) => set("scope", e.target.value)}>
            <option value="">Select Scope…</option>
            <option value="factory">Factory</option>
            <option value="personal">Personal</option>
          </NativeSelect>
        </Field>
        <Field label="Total value"><Input inputMode="decimal" className="num text-right" value={f.totalValue} onChange={(e) => set("totalValue", e.target.value)} /></Field>
        <Field label="Down payment"><Input inputMode="decimal" className="num text-right" value={f.downPayment} onChange={(e) => set("downPayment", e.target.value)} /></Field>
        <Field label="Monthly EMI"><Input inputMode="decimal" className="num text-right" value={f.monthlyEmi} onChange={(e) => set("monthlyEmi", e.target.value)} /></Field>
        <Field label="Total instalments"><Input inputMode="numeric" className="num text-right" value={f.totalInstalments} onChange={(e) => set("totalInstalments", e.target.value)} /></Field>
      </div>
      <Field label="Start date"><Input type="date" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.record} onChange={(e) => set("record", e.target.checked)} /> Down payment paid from my cash/bank now</label>
      {f.record && <FundSelect funds={funds} value={f.fund} onChange={(v) => set("fund", v)} label="Paid from" />}
      <Button className="w-full" disabled={!ok} onClick={() => { addLeasedVehicle({ name: f.name, regNo: f.regNo, scope: f.scope, totalValue: num(f.totalValue), downPayment: num(f.downPayment), monthlyEmi: num(f.monthlyEmi), totalInstalments: parseInt(f.totalInstalments), startDate: f.startDate, fund: f.fund, recordDownPayment: f.record }); onDone(); }}>Save Vehicle</Button>
    </div>
  );
}

function AssetsPanel({ d, assets, funds }: { d: Data; assets: FixedAsset[]; funds: Fund[] }) {
  const [sell, setSell] = useState<FixedAsset>();
  const [logVehicle, setLogVehicle] = useState<{ id: string; name: string; regNo?: string | undefined; scope: "factory" | "personal" } | null>(null);

  if (!assets.length) return <Empty text="No fixed assets yet. Tap Add Asset to start." />;
  return (
    <>
      <ul className="space-y-2">
        {assets.map((a) => (
          <li key={a.id} className="rounded-xl border bg-card p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{a.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {titleCase(a.category)}{a.regNo ? ` · ${a.regNo}` : ""} · {a.scope === "factory" ? "Factory" : "Personal"} · bought {fmtDate(a.purchaseDate)}
                </p>
              </div>
              <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium", a.status === "active" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                {a.status === "active" ? "Owned" : `Sold ${fmtPKR(a.salePrice ?? 0)}`}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="num text-sm font-semibold">{fmtPKR(a.currentValue)}</p>
              <div className="flex flex-wrap gap-1.5">
                {a.category === "vehicle" && (
                  <Button size="sm" variant="outline" onClick={() => setLogVehicle({ id: a.id, name: a.name, regNo: a.regNo, scope: a.scope })}>
                    <Fuel /> Vehicle Log
                  </Button>
                )}
                {a.status === "active" && <Button size="sm" variant="outline" onClick={() => setSell(a)}><TrendingUp /> Sell</Button>}
                <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => confirmDelete(a.name, () => deleteFixedAsset(a.id))}><Trash2 /></Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={!!sell} onOpenChange={(o) => !o && setSell(undefined)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Sell — {sell?.name}</DialogTitle></DialogHeader>
          {sell && <PayForm funds={funds} initial={sell.currentValue} amountLabel="Sale price" fundLabel="Money received in" button="Confirm Sale" onPay={(saleDate, salePrice, fund) => { sellFixedAsset(sell.id, { saleDate, salePrice, fund }); setSell(undefined); }} />}
        </DialogContent>
      </Dialog>
      <VehicleExpenseLogDialog vehicle={logVehicle} d={d} onClose={() => setLogVehicle(null)} />
    </>
  );
}
function AddAssetForm({ funds, onDone }: { funds: Fund[]; onDone: () => void }) {
  const [f, setF] = useState({ name: "", regNo: "", category: "machinery" as FixedAsset["category"], scope: "factory" as FixedAsset["scope"], price: "", date: todayISO(), fund: funds[0]?.id ?? CASH, record: true });
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  return (
    <div className="space-y-2.5">
      <Field label="Asset name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Generator 500 kVA" /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Type">
          <NativeSelect value={f.category} onChange={(e) => set("category", e.target.value)}>
            <option value="">Select Type…</option>
            <option value="machinery">Machinery</option>
            <option value="vehicle">Vehicle</option>
            <option value="property">Property</option>
            <option value="equipment">Equipment</option>
            <option value="other">Other</option>
          </NativeSelect>
        </Field>
        <Field label="Belongs to">
          <NativeSelect value={f.scope} onChange={(e) => set("scope", e.target.value)}>
            <option value="">Select Scope…</option>
            <option value="factory">Factory</option>
            <option value="personal">Personal</option>
          </NativeSelect>
        </Field>
        {f.category === "vehicle" && (
          <div className="col-span-2">
            <Field label="Registration no. (optional)"><Input value={f.regNo} onChange={(e) => set("regNo", e.target.value)} placeholder="e.g. LEC-9876" /></Field>
          </div>
        )}
        <Field label="Purchase price"><Input inputMode="decimal" className="num text-right" value={f.price} onChange={(e) => set("price", e.target.value)} /></Field>
        <Field label="Purchase date"><Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.record} onChange={(e) => set("record", e.target.checked)} /> Paid from my cash/bank now (untick for assets I already own)</label>
      {f.record && <FundSelect funds={funds} value={f.fund} onChange={(v) => set("fund", v)} label="Paid from" />}
      <Button className="w-full" disabled={!f.name.trim() || num(f.price) <= 0} onClick={() => { addFixedAsset({ name: f.name, regNo: f.category === "vehicle" ? f.regNo : undefined, category: f.category, scope: f.scope, purchaseDate: f.date, purchasePrice: num(f.price), fund: f.fund, recordPayment: f.record }); onDone(); }}>Save Asset</Button>
    </div>
  );
}

function LoansPanel({ facilities, funds }: { facilities: BankFacility[]; funds: Fund[] }) {
  const [pay, setPay] = useState<BankFacility>();
  if (!facilities.length) return <Empty text="No bank loans yet. Tap Add Loan to start." />;
  return (
    <>
      <ul className="space-y-2">
        {facilities.map((f) => {
          const paid = sumOf(f.repayments);
          return (
            <li key={f.id} className="rounded-xl border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{f.title}</p><p className="truncate text-xs text-muted-foreground">{titleCase(f.facilityType.replace("_", " "))} · from {fmtDate(f.startDate)}</p></div>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium", f.status === "active" ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary")}>{f.status === "active" ? "Running" : "Closed"}</span>
              </div>
              <Bar pct={(paid / Math.max(1, f.totalAmount)) * 100} />
              <div className="flex items-center justify-between gap-2">
                <span className="num text-xs text-muted-foreground">Paid {fmtPKR(paid)} · Left {fmtPKR(Math.max(0, f.totalAmount - paid))}</span>
                <div className="flex gap-1.5">
                  {f.status === "active" && <Button size="sm" variant="outline" onClick={() => setPay(f)}><ArrowDownRight /> Pay</Button>}
                  <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => confirmDelete(f.title, () => deleteBankFacility(f.id))}><Trash2 /></Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <Dialog open={!!pay} onOpenChange={(o) => !o && setPay(undefined)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Repayment — {pay?.title}</DialogTitle></DialogHeader>
          {pay && <PayForm funds={funds} initial={pay.monthlyPayment ?? 0} defaultFund={pay.bankId} showNotes onPay={(date, amount, fund, notes) => { payBankFacility(pay.id, { date, amount, fund, notes }); setPay(undefined); }} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
function AddLoanForm({ banks, onDone }: { banks: Fund[]; onDone: () => void }) {
  const [f, setF] = useState({ title: "", bankId: banks[0]?.id ?? "", type: "term_loan" as BankFacility["facilityType"], amount: "", monthly: "", date: todayISO(), record: true });
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  if (!banks.length) return <p className="text-sm text-muted-foreground">Add a bank first in Cash & Banks, then come back here.</p>;
  return (
    <div className="space-y-2.5">
      <Field label="Loan name / purpose"><Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Machinery term loan" /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Bank">
          <NativeSelect value={f.bankId} onChange={(e) => set("bankId", e.target.value)}>
            <option value="">Select Bank…</option>
            {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Type">
          <NativeSelect value={f.type} onChange={(e) => set("type", e.target.value)}>
            <option value="">Select Type…</option>
            <option value="term_loan">Term Loan</option>
            <option value="running_finance">Running Finance</option>
            <option value="leasing">Leasing</option>
          </NativeSelect>
        </Field>
        <Field label="Loan amount"><Input inputMode="decimal" className="num text-right" value={f.amount} onChange={(e) => set("amount", e.target.value)} /></Field>
        <Field label="Monthly payment"><Input inputMode="decimal" className="num text-right" value={f.monthly} onChange={(e) => set("monthly", e.target.value)} /></Field>
      </div>
      <Field label="Start date"><Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.record} onChange={(e) => set("record", e.target.checked)} /> Loan money arrived in this bank now (untick for old loans)</label>
      <Button className="w-full" disabled={!f.title.trim() || num(f.amount) <= 0 || !f.bankId} onClick={() => { addBankFacility({ title: f.title, bankId: f.bankId, facilityType: f.type, totalAmount: num(f.amount), monthlyPayment: num(f.monthly) || undefined, startDate: f.date, recordDrawdown: f.record }); onDone(); }}>Save Loan</Button>
    </div>
  );
}

function PayForm({
  funds, initial, onPay, defaultFund, amountLabel = "Amount", fundLabel = "Payment Source", button = "Pay", showNotes = false, notesLabel = "Notes / Reference (optional)", notesPlaceholder = "Optional note or reference",
}: {
  funds: Fund[]; initial: number; onPay: (date: string, amount: number, fund: string, notes?: string) => void; defaultFund?: string; amountLabel?: string; fundLabel?: string; button?: string; showNotes?: boolean; notesLabel?: string; notesPlaceholder?: string;
}) {
  const [amount, setAmount] = useState(initial ? String(initial) : "");
  const [date, setDate] = useState(todayISO());
  const [fund, setFund] = useState(defaultFund ?? funds[0]?.id ?? CASH);
  const [notes, setNotes] = useState("");
  const n = num(amount);
  return (
    <div className="space-y-2.5">
      <Field label={amountLabel}><Input inputMode="decimal" className="num text-right" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <FundSelect funds={funds} value={fund} onChange={setFund} label={fundLabel} />
      {showNotes && (
        <Field label={notesLabel}>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={notesPlaceholder} />
        </Field>
      )}
      <Button className="w-full" disabled={n <= 0 || !fund} onClick={() => onPay(date, n, fund, notes.trim() || undefined)}>{button} {fmtPKR(n)}</Button>
    </div>
  );
}
