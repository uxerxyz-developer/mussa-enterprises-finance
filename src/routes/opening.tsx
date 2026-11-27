import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect, PageHeader } from "@/components/app/inputs";
import { BankNameInput } from "@/components/app/BankNameInput";
import {
  accountTypeLabel, addMaterial, applyOpeningOwnerDesk, facilityOutstanding,
  liveAccounts, liveBanks, openingCapital, removeMaterial, saveOpening, useData,
  type BankFacility, type Data, type FixedAsset, type OpeningItem, type OpeningOwnerDesk,
} from "@/lib/db";
import { fmtPKR, titleCase, todayISO } from "@/lib/format";

export const Route = createFileRoute("/opening")({
  head: () => ({
    meta: [
      { title: "Opening Balances — Mussa Enterprises" },
      { name: "description", content: "Opening setup: cash, bank, party, stock and loan balances on your cut-off date, with calculated opening capital." },
      { property: "og:title", content: "Opening Balances — Mussa Enterprises" },
      { property: "og:description", content: "Set opening cash, banks, parties, stock and liabilities; capital = assets − liabilities." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OpeningPage,
});

const num = (v: string) => Number(String(v).replace(/,/g, "")) || 0;
type Side = "dr" | "cr";

interface StockRow {
  rowId: string;
  materialId?: string | undefined;
  name: string;
  kg: string;
  value: string;
}

function OpeningPage() {
  const d = useData();
  const navigate = useNavigate();
  const o = d.opening;
  const [date, setDate] = useState(o?.date ?? todayISO());
  const [cash, setCash] = useState(o?.cash ? String(o.cash) : "");
  const [banks, setBanks] = useState(liveBanks(d).map((b) => ({ id: b.id as string | undefined, name: b.name, accountNo: b.accountNo ?? "", amount: b.openingBalance ? String(b.openingBalance) : "" })));
  const parties = liveAccounts(d).filter((a) => a.type !== "worker");
  const [party, setParty] = useState<Record<string, { amount: string; side: Side }>>(() => Object.fromEntries(parties.map((a) => [a.id, { amount: a.openingBalance ? String(Math.abs(a.openingBalance)) : "", side: a.openingBalance < 0 ? "cr" : "dr" }])));
  const [equity, setEquity] = useState<string[]>(parties.filter((a) => a.equity).map((a) => a.id));

  const [stockRows, setStockRows] = useState<StockRow[]>(() =>
    d.materials.map((m) => {
      const s = o?.stock.find((x) => x.materialId === m.id);
      return {
        rowId: m.id,
        materialId: m.id,
        name: m.name,
        kg: s?.kg ? String(s.kg) : "",
        value: s?.value ? String(s.value) : "",
      };
    }),
  );
  const [removedMaterialIds, setRemovedMaterialIds] = useState<string[]>([]);

  const [others, setOthers] = useState<(Omit<OpeningItem, "amount"> & { amount: string })[]>((o?.others ?? []).map((x) => ({ ...x, amount: String(x.amount) })));

  const [assets, setAssets] = useState(() => (d.fixedAssets ?? []).filter((x) => x.opening && !x.deletedAt).map((x) => ({ id: x.id as string | undefined, name: x.name, category: x.category, value: String(x.currentValue) })));
  const [vehicles, setVehicles] = useState(() => (d.leasedVehicles ?? []).filter((x) => x.opening && !x.deletedAt).map((v) => ({ id: v.id as string | undefined, name: v.name, regNo: v.regNo ?? "", totalValue: String(v.totalValue), downPayment: String(v.downPayment), monthlyEmi: String(v.monthlyEmi), totalInstalments: String(v.totalInstalments), paid: String(v.instalments.filter((i) => i.notes === "Opening balance").length), bankId: v.bankId ?? "" })));
  const [loans, setLoans] = useState(() => (d.bankFacilities ?? []).filter((x) => x.opening && !x.deletedAt).map((f) => ({ id: f.id as string | undefined, bankId: f.bankId, title: f.title, facilityType: f.facilityType, totalAmount: String(f.totalAmount), outstanding: String(facilityOutstanding(f)) })));
  const savedBanks = liveBanks(d);

  const buildOwnerDesk = (): OpeningOwnerDesk => ({
    assets: assets.filter((a) => a.name.trim() && num(a.value)).map((a) => ({ id: a.id, name: a.name.trim(), category: a.category, value: num(a.value) })),
    vehicles: vehicles.filter((v) => v.name.trim() && num(v.totalValue)).map((v) => ({ id: v.id, name: v.name.trim(), regNo: v.regNo.trim() || undefined, totalValue: num(v.totalValue), downPayment: num(v.downPayment), monthlyEmi: num(v.monthlyEmi), totalInstalments: Math.floor(num(v.totalInstalments)), paid: Math.floor(num(v.paid)), bankId: v.bankId || undefined })),
    loans: loans.filter((l) => l.bankId && num(l.totalAmount)).map((l) => ({ id: l.id, bankId: l.bankId, title: l.title.trim() || "Bank loan", facilityType: l.facilityType, totalAmount: num(l.totalAmount), outstanding: num(l.outstanding) })),
  });

  const buildPreviewData = () => {
    const opening = {
      date,
      cash: num(cash),
      completed: true,
      stock: stockRows
        .filter((r) => num(r.kg) || num(r.value))
        .map((r) => ({ materialId: r.materialId ?? r.rowId, kg: num(r.kg), value: num(r.value) })),
      others: others.filter((x) => x.name.trim() && num(x.amount)).map((x) => ({ ...x, name: x.name.trim(), amount: num(x.amount) })),
    };
    const partyOpenings = Object.fromEntries(Object.entries(party).map(([id, p]) => [id, equity.includes(id) ? 0 : p.side === "cr" ? -num(p.amount) : num(p.amount)]));
    const bankList = banks.map((b) => ({ id: b.id, name: b.name, accountNo: b.accountNo || undefined, openingBalance: num(b.amount) }));
    return { opening, partyOpenings, bankList };
  };

  const preview = useMemo(() => {
    const { opening, partyOpenings, bankList } = buildPreviewData();
    const draft: Data = structuredClone({
      ...d,
      opening,
      accounts: d.accounts.map((a) => ({ ...a, openingBalance: partyOpenings[a.id] ?? a.openingBalance, equity: equity.includes(a.id) || undefined })),
      banks: bankList.map((b, i) => ({ ...b, id: b.id ?? `new-${i}`, createdAt: "" })),
    });
    applyOpeningOwnerDesk(draft, date, buildOwnerDesk());
    return openingCapital(draft);
  }, [d, date, cash, banks, party, equity, stockRows, others, assets, vehicles, loans]); // eslint-disable-line react-hooks/exhaustive-deps

  const addStockRow = () => {
    setStockRows((prev) => [
      ...prev,
      { rowId: `new-mat-${crypto.randomUUID()}`, name: "", kg: "", value: "" },
    ]);
  };

  const removeStockRow = (row: StockRow) => {
    setStockRows((prev) => prev.filter((x) => x.rowId !== row.rowId));
    if (row.materialId) {
      setRemovedMaterialIds((prev) => (prev.includes(row.materialId!) ? prev : [...prev, row.materialId!]));
    }
  };

  const save = () => {
    for (const matId of removedMaterialIds) {
      removeMaterial(matId);
    }

    const resolvedStock: { materialId: string; kg: number; value: number }[] = [];
    for (const row of stockRows) {
      const trimmedName = row.name.trim();
      let matId = row.materialId;
      if (!matId && trimmedName) {
        const created = addMaterial(titleCase(trimmedName));
        matId = created.id;
      }
      if (matId && (num(row.kg) || num(row.value))) {
        resolvedStock.push({ materialId: matId, kg: num(row.kg), value: num(row.value) });
      }
    }

    const { partyOpenings, bankList } = buildPreviewData();
    const opening = {
      date,
      cash: num(cash),
      completed: true,
      stock: resolvedStock,
      others: others.filter((x) => x.name.trim() && num(x.amount)).map((x) => ({ ...x, name: x.name.trim(), amount: num(x.amount) })),
    };

    saveOpening(opening, partyOpenings, equity, bankList, buildOwnerDesk());
    toast.success("Opening balances saved");
    navigate({ to: "/" });
  };

  const sideLabel = (type: string, side: Side) => side === "dr" ? (type === "supplier" ? "Advance paid to supplier" : "Receivable") : (type === "buyer" ? "Advance from customer" : "Payable");

  return (
    <div className="space-y-6 pb-10">
      <PageHeader title="Opening Balances" subtitle="Balances on your cut-off date. Capital is calculated as assets − liabilities." actions={<Button onClick={save}>Save Opening Setup</Button>} />

      <section className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
        <Field label="Cut-off date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Cash in hand (Rs)"><Input className="num text-right" inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} /></Field>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Bank accounts</h2><Button size="sm" variant="outline" onClick={() => setBanks([...banks, { id: undefined, name: "", accountNo: "", amount: "" }])}><Plus /> Add bank</Button></div>
        {banks.length === 0 && <p className="text-sm text-muted-foreground">No bank accounts yet.</p>}
        <div className="grid gap-2">
          {banks.map((b, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_8rem] gap-2">
              <BankNameInput value={b.name} onChange={(v) => setBanks(banks.map((x, j) => j === i ? { ...x, name: v } : x))} />
              <Input placeholder="Account no." value={b.accountNo} onChange={(e) => setBanks(banks.map((x, j) => j === i ? { ...x, accountNo: e.target.value } : x))} />
              <Input className="num text-right" placeholder="Balance" value={b.amount} onChange={(e) => setBanks(banks.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} />
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-1 font-semibold">Buyers & suppliers</h2>
        <p className="mb-3 text-xs text-muted-foreground">Tick "Owner capital" for any account that is really your own capital (e.g. "My Capital"). It will be shown as equity, never as a payable.</p>
        {parties.length === 0 && <p className="text-sm text-muted-foreground">No accounts yet.</p>}
        <div className="grid gap-2">
          {parties.map((a) => {
            const p = party[a.id] ?? { amount: "", side: "dr" as Side };
            const isEq = equity.includes(a.id);
            return (
              <div key={a.id} className="grid items-center gap-2 sm:grid-cols-[1fr_8rem_14rem_auto]">
                <div><span className="font-medium">{a.name}</span> <span className="text-xs text-muted-foreground">{accountTypeLabel(d, a.type)}</span></div>
                <Input disabled={isEq} className="num text-right" placeholder="0" value={p.amount} onChange={(e) => setParty({ ...party, [a.id]: { ...p, amount: e.target.value } })} />
                <NativeSelect disabled={isEq} value={p.side} onChange={(e) => setParty({ ...party, [a.id]: { ...p, side: e.target.value as Side } })}>
                  <option value="">Select Balance Type…</option>
                  <option value="dr">{sideLabel(a.type, "dr")}</option>
                  <option value="cr">{sideLabel(a.type, "cr")}</option>
                </NativeSelect>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={isEq} onChange={(e) => setEquity(e.target.checked ? [...equity, a.id] : equity.filter((x) => x !== a.id))} /> Owner capital</label>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">Opening stock</h2>
          <Button type="button" size="sm" variant="outline" onClick={addStockRow}>
            <Plus /> Add Material
          </Button>
        </div>
        {stockRows.length === 0 && <p className="text-sm text-muted-foreground">No materials yet. Click + Add Material to add stock items.</p>}
        <div className="grid gap-2">
          {stockRows.map((row) => (
            <div key={row.rowId} className="grid grid-cols-[1fr_7rem_8rem_auto] items-center gap-2 sm:grid-cols-[1fr_8rem_9rem_auto]">
              {row.materialId ? (
                <span className="font-medium">{row.name}</span>
              ) : (
                <Input
                  placeholder="Material name (e.g. Copper)"
                  value={row.name}
                  onChange={(e) => setStockRows((prev) => prev.map((x) => x.rowId === row.rowId ? { ...x, name: titleCase(e.target.value) } : x))}
                />
              )}
              <Input
                className="num text-right"
                inputMode="decimal"
                placeholder="Qty (kg)"
                value={row.kg}
                onChange={(e) => setStockRows((prev) => prev.map((x) => x.rowId === row.rowId ? { ...x, kg: e.target.value } : x))}
              />
              <Input
                className="num text-right"
                inputMode="decimal"
                placeholder="Value (Rs)"
                value={row.value}
                onChange={(e) => setStockRows((prev) => prev.map((x) => x.rowId === row.rowId ? { ...x, value: e.target.value } : x))}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Delete ${row.name || "material"}`}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => removeStockRow(row)}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <div className="mb-1 flex items-center justify-between gap-2"><h2 className="font-semibold">Fixed assets (machinery, property, equipment)</h2><Button size="sm" variant="outline" onClick={() => setAssets([...assets, { id: undefined, name: "", category: "machinery", value: "" }])}><Plus /> Add</Button></div>
        <p className="mb-3 text-xs text-muted-foreground">Goes straight to Owner Desk. No cash or bank is moved.</p>
        <div className="grid gap-2">
          {assets.map((a, i) => (
            <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_9rem_9rem_auto]">
              <Input className="col-span-2 sm:col-span-1" placeholder="Asset name" value={a.name} onChange={(e) => setAssets(assets.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
              <NativeSelect value={a.category} onChange={(e) => setAssets(assets.map((x, j) => j === i ? { ...x, category: e.target.value as FixedAsset["category"] } : x))}>
                <option value="">Select Category…</option>
                <option value="machinery">Machinery</option><option value="property">Property</option><option value="equipment">Equipment</option><option value="vehicle">Vehicle (owned)</option><option value="other">Other</option>
              </NativeSelect>
              <Input className="num text-right" inputMode="decimal" placeholder="Value (Rs)" value={a.value} onChange={(e) => setAssets(assets.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
              <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => setAssets(assets.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <div className="mb-1 flex items-center justify-between gap-2"><h2 className="font-semibold">Leased vehicles</h2><Button size="sm" variant="outline" onClick={() => setVehicles([...vehicles, { id: undefined, name: "", regNo: "", totalValue: "", downPayment: "", monthlyEmi: "", totalInstalments: "36", paid: "0", bankId: savedBanks[0]?.id ?? "" }])}><Plus /> Add</Button></div>
        <p className="mb-3 text-xs text-muted-foreground">Remaining lease amount is counted as a liability.</p>
        <div className="grid gap-3">
          {vehicles.map((v, i) => {
            const up = (k: keyof typeof v, val: string) => setVehicles(vehicles.map((x, j) => j === i ? { ...x, [k]: val } : x));
            const left = Math.max(0, num(v.totalValue) - num(v.downPayment) - Math.floor(num(v.paid)) * num(v.monthlyEmi));
            return (
              <div key={i} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4">
                <Field label="Vehicle"><Input value={v.name} onChange={(e) => up("name", e.target.value)} /></Field>
                <Field label="Reg no."><Input value={v.regNo} onChange={(e) => up("regNo", e.target.value)} /></Field>
                <Field label="Lease bank">
                  <NativeSelect value={v.bankId} onChange={(e) => up("bankId", e.target.value)}>
                    <option value="">Select Bank…</option>
                    {savedBanks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Total value"><Input className="num text-right" inputMode="decimal" value={v.totalValue} onChange={(e) => up("totalValue", e.target.value)} /></Field>
                <Field label="Down payment"><Input className="num text-right" inputMode="decimal" value={v.downPayment} onChange={(e) => up("downPayment", e.target.value)} /></Field>
                <Field label="Monthly EMI"><Input className="num text-right" inputMode="decimal" value={v.monthlyEmi} onChange={(e) => up("monthlyEmi", e.target.value)} /></Field>
                <Field label="Total instalments"><Input className="num text-right" inputMode="numeric" value={v.totalInstalments} onChange={(e) => up("totalInstalments", e.target.value)} /></Field>
                <Field label="Already paid"><Input className="num text-right" inputMode="numeric" value={v.paid} onChange={(e) => up("paid", e.target.value)} /></Field>
                <div className="flex items-center justify-between sm:col-span-4"><span className="text-xs text-muted-foreground">Remaining: <span className="num font-medium text-foreground">{fmtPKR(left)}</span></span><Button size="sm" variant="ghost" onClick={() => setVehicles(vehicles.filter((_, j) => j !== i))}><Trash2 /> Remove</Button></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <div className="mb-1 flex items-center justify-between gap-2"><h2 className="font-semibold">Bank loans & facilities</h2><Button size="sm" variant="outline" disabled={savedBanks.length === 0} onClick={() => setLoans([...loans, { id: undefined, bankId: savedBanks[0]?.id ?? "", title: "", facilityType: "term_loan", totalAmount: "", outstanding: "" }])}><Plus /> Add</Button></div>
        <p className="mb-3 text-xs text-muted-foreground">{savedBanks.length === 0 ? "Save your bank accounts first, then add loans." : "Outstanding amount is counted as a liability."}</p>
        <div className="grid gap-2">
          {loans.map((l, i) => {
            const up = (k: keyof typeof l, val: string) => setLoans(loans.map((x, j) => j === i ? { ...x, [k]: val } : x));
            return (
              <div key={i} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_1fr_10rem_8rem_8rem_auto] sm:items-end">
                <Field label="Bank">
                  <NativeSelect value={l.bankId} onChange={(e) => up("bankId", e.target.value)}>
                    <option value="">Select Bank…</option>
                    {savedBanks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Title"><Input placeholder="e.g. Machinery loan" value={l.title} onChange={(e) => up("title", e.target.value)} /></Field>
                <Field label="Type">
                  <NativeSelect value={l.facilityType} onChange={(e) => up("facilityType", e.target.value as BankFacility["facilityType"])}>
                    <option value="">Select Type…</option>
                    <option value="term_loan">Term loan</option>
                    <option value="running_finance">Running finance</option>
                    <option value="leasing">Leasing</option>
                  </NativeSelect>
                </Field>
                <Field label="Total loan"><Input className="num text-right" inputMode="decimal" value={l.totalAmount} onChange={(e) => up("totalAmount", e.target.value)} /></Field>
                <Field label="Outstanding"><Input className="num text-right" inputMode="decimal" value={l.outstanding} onChange={(e) => up("outstanding", e.target.value)} /></Field>
                <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => setLoans(loans.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Other assets / liabilities</h2><Button size="sm" variant="outline" onClick={() => setOthers([...others, { id: crypto.randomUUID(), name: "", kind: "liability", amount: "" }])}><Plus /> Add</Button></div>
        {others.length === 0 && <p className="text-sm text-muted-foreground">e.g. loan given to someone (asset) or private loan taken (liability).</p>}
        <div className="grid gap-2">
          {others.map((x, i) => (
            <div key={x.id} className="grid grid-cols-[1fr_9rem_8rem_auto] gap-2">
              <Input placeholder="Description" value={x.name} onChange={(e) => setOthers(others.map((y, j) => j === i ? { ...y, name: e.target.value } : y))} />
              <NativeSelect value={x.kind} onChange={(e) => setOthers(others.map((y, j) => j === i ? { ...y, kind: e.target.value as "asset" | "liability" } : y))}>
                <option value="">Select Kind…</option>
                <option value="asset">Asset</option>
                <option value="liability">Liability</option>
              </NativeSelect>
              <Input className="num text-right" placeholder="Amount" value={x.amount} onChange={(e) => setOthers(others.map((y, j) => j === i ? { ...y, amount: e.target.value } : y))} />
              <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => setOthers(others.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-3 font-semibold">Opening capital check</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          {([["Cash in hand", preview.cash], ["Banks", preview.banks], ["Receivables", preview.receivable], ["Supplier advances", preview.supplierAdvance], ["Stock value", preview.stock], ["Fixed assets", preview.fixedAssets], ["Other assets", preview.otherAssets]] as const).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="num text-right">{fmtPKR(v)}</dd></Fragment>)}
          <dt className="border-t pt-1 font-semibold">Total assets</dt><dd className="num border-t pt-1 text-right font-semibold">{fmtPKR(preview.assets)}</dd>
          {([["Payables", preview.payable], ["Customer advances", preview.customerAdvance], ["Leased vehicles remaining", preview.leaseLiab], ["Bank loans outstanding", preview.loanLiab], ["Other liabilities", preview.otherLiab]] as const).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="num text-right">{fmtPKR(v)}</dd></Fragment>)}
          <dt className="border-t pt-1 font-semibold">Total liabilities</dt><dd className="num border-t pt-1 text-right font-semibold">{fmtPKR(preview.liabilities)}</dd>
          <dt className="mt-2 text-base font-bold">Opening capital (equity)</dt><dd className="num mt-2 text-right text-base font-bold">{fmtPKR(preview.capital)}</dd>
        </dl>
      </section>
      <div className="flex justify-end"><Button onClick={save}>Save Opening Setup</Button></div>
    </div>
  );
}
