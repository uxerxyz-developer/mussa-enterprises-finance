import { useSyncExternalStore } from "react";
import { norm } from "./format";

export type AccountType = "buyer" | "supplier" | "worker" | string;
export type EntryType = "inward" | "outward" | "sale" | "purchase" | "salary" | "advance" | "expense" | "capital" | "transfer";
export type PayMethod = "cash" | "cheque" | "online";
export type ChequeStatus = "pending" | "cleared" | "bounced";

export interface UtilityMeter {
  id: string;
  label: string;          // e.g. "Main Shed Meter", "Office Meter", "Tube-well"
  meterNumber: string;    // Consumer #, Reference #, or Meter #
  utilityType: "electricity" | "gas" | "water";
  provider: "LESCO" | "SNGPL" | "WASA" | "Other";
  scope: "factory" | "personal";
  active: boolean;
  createdAt: string;
}

export interface Account {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  phone: string;
  address: string;
  openingBalance: number;
  title?: string | undefined;
  fixedWages?: number | undefined;
  idCard?: string | undefined;
  /** Owner capital / equity holder — not a party; excluded from receivables and payables. */
  equity?: boolean | undefined;
  createdAt: string;
  deletedAt?: string | undefined;
}

export interface Bank {
  id: string;
  name: string;
  accountNo?: string | undefined;
  openingBalance: number;
  createdAt: string;
  deletedAt?: string | undefined;
}

export interface OpeningItem { id: string; name: string; kind: "asset" | "liability"; amount: number }
export interface Opening {
  date: string;
  cash: number;
  stock: { materialId: string; kg: number; value: number }[];
  others: OpeningItem[];
  completed?: boolean | undefined;
}

export interface Entry {
  id: string;
  voucherNo: number;
  type: EntryType;
  date: string;
  accountId?: string | undefined;
  amount: number;
  method?: PayMethod | undefined;
  chequeNo?: string | undefined;
  bank?: string | undefined;
  /** Bank fund this payment moves through (online / cheque). For transfers: source fund ("cash" or bank id). */
  bankId?: string | undefined;
  /** Transfers only: destination fund ("cash" or bank id). */
  toBankId?: string | undefined;
  reference?: string | undefined;
  chequeStatus?: ChequeStatus | undefined;
  particulars: string;
  categoryId?: string | undefined;
  remarks?: string | undefined;
  materialId?: string | undefined;
  weightKg?: number | undefined;
  rate?: number | undefined;
  /** "net" = settled sale/purchase: recorded in the ledger but never moves party balance or funds. "advance" is legacy (paired with a linked cash voucher). */
  payMode?: "credit" | "advance" | "net" | undefined;
  receivedBy?: string | undefined;
  linkedId?: string | undefined;
  /** Payment Received: third-party cheques taken into hand (vault). They never touch own bank/cash. */
  tpCheques?: TPCheque[] | undefined;
  /** Payment Issued: ids of in-hand third-party cheques forwarded (endorsed) to this party. */
  forwardIds?: string[] | undefined;
  /** Portion of `amount` settled by third-party cheques; only `amount - tpAmount` moves own funds. */
  tpAmount?: number | undefined;
  /** Saved as draft: no effect on any ledger, balance, report or vault until posted. */
  draft?: boolean | undefined;
  /** Set by the new Receive/Issue panel on every voucher it saves. */
  usesPaymentPanel?: true | undefined;
  /** Cash portion of a multi-line voucher. */
  cashAmount?: number | undefined;
  /** Own bank/online lines (received into, or paid out of, each bank) — one voucher, several banks. */
  bankLines?: BankLine[] | undefined;
  /** Third-party cheques deposited straight to one of our own banks. */
  depositCheques?: DepositCheque[] | undefined;
  /** Our own fresh cheques written out to a party. */
  issuedCheques?: IssuedCheque[] | undefined;
  /** "business" = Factory OpEx (in P&L); "personal" = Owner Drawings (excluded from P&L). Missing = business. */
  expenseScope?: "business" | "personal" | undefined;
  /** Optional free-text payee for expenses, without needing a party account. */
  paidToName?: string | undefined;
  /** Linked utility meter ID when recording utility bill expenses. */
  meterId?: string | undefined;
  /** Linked vehicle ID (leased vehicle or vehicle fixed asset) for fuel/maintenance expenses. */
  vehicleId?: string | undefined;
  /** Vehicle expense sub-type: fuel or maintenance/repair. */
  vehicleExpenseType?: "fuel" | "maintenance" | undefined;
  /** Optional odometer reading in KM at time of fuel/maintenance entry. */
  odometerKm?: number | undefined;
  createdAt: string;
  updatedAt?: string | undefined;
  deletedAt?: string | undefined;
}

export interface TPCheque {
  id: string; chequeNo: string; bank: string; drawer?: string | undefined; date: string; amount: number;
  /** Set once this kept-in-hand cheque is settled from the vault, independent of the voucher it came from. */
  settled?: { kind: "deposit" | "cash"; bankId?: string | undefined; status: ChequeStatus } | undefined;
}
export interface BankLine { id: string; bankId: string; amount: number; reference?: string | undefined }
export interface DepositCheque extends TPCheque { depositBankId: string; status: ChequeStatus }
export interface IssuedCheque { id: string; chequeNo: string; bankId: string; date: string; amount: number; status: ChequeStatus }

/** Manual production run: converts one material (e.g. Scrap) into another (e.g. Billet) by weight. */
export interface Production {
  id: string;
  date: string;
  fromMaterialId: string;
  toMaterialId: string;
  bars: number;
  barWeightKg: number;
  totalKg: number;
  note: string;
  createdAt: string;
  deletedAt?: string | undefined;
  shift?: string | undefined;
  samples?: number[] | undefined;
  inputKg?: number | undefined;
  slagKg?: number | undefined;
  wasteKg?: number | undefined;
  kwh?: number | undefined;
  directCost?: number | undefined;
  cost?: number | undefined;
  costPerKg?: number | undefined;
  varianceKg?: number | undefined;
}

/** Monthly electricity bill; its effective rate (amount ÷ units) prices heat energy. */
export interface HeatBill {
  id: string;
  period: string;
  amount: number;
  units: number;
  createdAt: string;
  deletedAt?: string | undefined;
}

export interface Named {
  id: string;
  name: string;
  selectable?: boolean;
}

export interface LoanRepayment {
  id: string;
  date: string;
  amount: number;
  note: string;
  createdAt: string;
  deletedAt?: string | undefined;
}

export interface Loan {
  id: string;
  direction: "given" | "taken";
  person: string;
  contact: string;
  date: string;
  amount: number;
  particulars: string;
  repayments: LoanRepayment[];
  createdAt: string;
  updatedAt?: string | undefined;
  deletedAt?: string | undefined;
}

/* ---------- Owner Desk: fixed assets, leased vehicles, bank facilities ---------- */
export interface FixedAsset {
  id: string; name: string;
  category: "machinery" | "vehicle" | "property" | "equipment" | "other";
  scope: "factory" | "personal";
  regNo?: string | undefined;
  purchaseDate: string; purchasePrice: number; currentValue: number; opening?: boolean | undefined;
  paidFromFundId?: string | undefined;
  status: "active" | "sold" | "scrapped";
  saleDate?: string | undefined; salePrice?: number | undefined; receivedInFundId?: string | undefined;
  notes?: string | undefined; createdAt: string; updatedAt?: string | undefined; deletedAt?: string | undefined;
}
export interface VehicleInstalment { id: string; date: string; amount: number; bankId?: string | undefined; notes?: string | undefined; createdAt: string }
export interface LeasedVehicle {
  id: string; name: string; regNo?: string | undefined; scope: "factory" | "personal";
  totalValue: number; downPayment: number; monthlyEmi: number; totalInstalments: number; startDate: string;
  bankId?: string | undefined; instalments: VehicleInstalment[]; opening?: boolean | undefined;
  status: "active" | "graduated" | "terminated";
  notes?: string | undefined; createdAt: string; updatedAt?: string | undefined; deletedAt?: string | undefined;
}
export interface BankFacilityRepayment { id: string; date: string; amount: number; bankId?: string | undefined; notes?: string | undefined; createdAt: string }
export interface BankFacility {
  id: string; bankId: string; title: string;
  facilityType: "term_loan" | "running_finance" | "leasing";
  totalAmount: number; markupRate?: number | undefined; startDate: string; endDate?: string | undefined; monthlyPayment?: number | undefined;
  repayments: BankFacilityRepayment[]; status: "active" | "closed"; opening?: boolean | undefined;
  notes?: string | undefined; createdAt: string; updatedAt?: string | undefined; deletedAt?: string | undefined;
}

export interface LogItem {
  id: string;
  action: "delete" | "edit";
  kind: "account" | "entry";
  refId: string;
  label: string;
  at: string;
  before?: Account | Entry | undefined;
  childIds?: string[] | undefined;
  restoredAt?: string | undefined;
}

export interface Data {
  accounts: Account[];
  entries: Entry[];
  categories: Named[];
  categoryChoicesMigrated?: boolean;
  accountTypes: Named[];
  loans: Loan[];
  banks: Bank[];
  utilityMeters: UtilityMeter[];
  fixedAssets?: FixedAsset[] | undefined;
  leasedVehicles?: LeasedVehicle[] | undefined;
  bankFacilities?: BankFacility[] | undefined;
  opening?: Opening | undefined;
  materials: Named[];
  production: Production[];
  bills: HeatBill[];
  log: LogItem[];
  seq: number;
  voucherSeq: number;
  company: { name: string; address: string; phone: string };
  auth?: { username: string; hash: string; mode?: "password" | "pin"; pinLength?: number; recoveryEmail?: string; recoveryPhone?: string } | undefined;
}

export const ENTRY_TYPES: Record<EntryType, { label: string; action?: string; cash: boolean; party: boolean; flow: "in" | "out" | "none" }> = {
  inward: { label: "Payment Received", action: "Receive Payment", cash: true, party: true, flow: "in" },
  outward: { label: "Payment Issued", action: "Issue Payment", cash: true, party: true, flow: "out" },
  sale: { label: "Sale", cash: false, party: true, flow: "none" },
  purchase: { label: "Purchase", cash: false, party: true, flow: "none" },
  salary: { label: "Salary", cash: true, party: true, flow: "out" },
  advance: { label: "Advance", cash: true, party: true, flow: "out" },
  expense: { label: "Expense", cash: true, party: false, flow: "out" },
  capital: { label: "Capital Introduced", cash: true, party: false, flow: "in" },
  transfer: { label: "Internal Transfer", cash: false, party: false, flow: "none" },
};

export const METHODS: Record<PayMethod, string> = { cash: "Cash", cheque: "Cheque", online: "Online Transfer" };
export const ACCOUNT_TYPES: Record<AccountType, string> = {
  buyer: "Buyer",
  supplier: "Supplier",
  worker: "Worker",
};

const KEY = "cashbook-data-v1";
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now());

function empty(): Data {
  const n = (name: string, id: string): Named => ({ id, name });
  return {
    accounts: [],
    entries: [],
    categories: [
      ["cat-salary", "Salary"],
      ["cat-advance", "Advance"],
      ["cat-elec", "Electricity Bill"],
      ["cat-gas", "Gas Bill"],
      ["cat-water", "Water Bill"],
      ["cat-vfuel", "Vehicle Fuel"],
      ["cat-vmaint", "Vehicle Maintenance / Repair"],
      ["cat-grocery", "Grocery"],
    ].map(([id, name]) => n(name!, id!)),
    categoryChoicesMigrated: true,
    accountTypes: [],
    loans: [],
    banks: [],
    utilityMeters: [],
    fixedAssets: [],
    leasedVehicles: [],
    bankFacilities: [],
    materials: [
      { id: "mat-scrap", name: "Scrap" },
      { id: "mat-boora", name: "Boora" },
      { id: "mat-billet", name: "Billet" },
    ],
    production: [],
    bills: [],
    log: [],
    seq: 1,
    voucherSeq: 1,
    company: { name: "", address: "", phone: "" },
  };
}

let data: Data = empty();
let loaded = false;
let past: Data[] = [];
let future: Data[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const CASH = "cash";
export const UNASSIGNED_BANK = "bank-unassigned";

/** Additive, idempotent upgrade of older data: fills defaults and links legacy bank names to bank records. Never deletes. */
export function migrate(d: Data, newId: () => string = uid) {
  d.banks = d.banks ?? [];
  d.accountTypes = d.accountTypes ?? [];
  d.loans = d.loans ?? [];
  d.utilityMeters ??= [];
  d.fixedAssets = d.fixedAssets ?? [];
  d.leasedVehicles = d.leasedVehicles ?? [];
  d.bankFacilities = d.bankFacilities ?? [];
  d.production = d.production ?? [];
  d.bills = d.bills ?? [];
  let changed = false;
  for (const e of d.entries) {
    if (e.type === "transfer" || !e.method || e.method === "cash" || e.bankId) continue;
    const name = e.bank?.trim();
    let b = name ? d.banks.find((x) => norm(x.name) === norm(name)) : d.banks.find((x) => x.id === UNASSIGNED_BANK);
    if (!b) {
      b = { id: name ? newId() : UNASSIGNED_BANK, name: name || "Unassigned Bank", openingBalance: 0, createdAt: new Date().toISOString() };
      d.banks.push(b);
    }
    e.bankId = b.id;
    changed = true;
  }
  return changed;
}

function persist() {
  localStorage.setItem(KEY, JSON.stringify(data));
}

/** Wipes every record, login, snapshot and draft on this device. Theme is kept. */
export function resetAllData() {
  Object.keys(localStorage).filter((k) => k.startsWith("cashbook-") && k !== "cashbook-theme").forEach((k) => localStorage.removeItem(k));
  sessionStorage.clear();
  data = empty();
  past = [];
  future = [];
  emit();
}

export function loadData() {
  if (loaded) return;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const incoming = JSON.parse(raw) as Partial<Data> & { tags?: Named[] };
      const base = empty();
      data = {
        ...base,
        ...incoming,
        accountTypes: incoming.accountTypes ?? [],
        loans: incoming.loans ?? [],
        utilityMeters: incoming.utilityMeters ?? [],
        materials: incoming.materials ?? base.materials,
        production: incoming.production ?? [],
        bills: incoming.bills ?? [],
      } as Data;
      data.accounts = (incoming.accounts ?? []).map((a) => ({ ...a, type: a.type === "customer" || a.type === "other" ? "buyer" : a.type }));
      data.entries = (incoming.entries ?? []).map((e) => { const { tagId: _legacyTag, ...entry } = e as Entry & { tagId?: string }; return entry; });
      if (migrate(data)) persist();
      const wanted = ["Salary", "Advance", "Electricity Bill", "Gas Bill", "Water Bill", "Vehicle Fuel", "Vehicle Maintenance / Repair", "Grocery"];
      const existing = new Set(data.categories.map((c) => norm(c.name)));
      wanted.forEach((name) => { if (!existing.has(norm(name))) data.categories.push({ id: uid(), name, selectable: true }); });
      if (!incoming.categoryChoicesMigrated) {
        data.categories = data.categories.map((category) => ({ ...category, selectable: wanted.some((name) => norm(name) === norm(category.name)) }));
        data.categoryChoicesMigrated = true;
        persist();
      }
    }
  } catch {
    /* ignore corrupt data */
  }
  loaded = true;
  emit();
}

function commit(mut: (d: Data) => void, undoable = true) {
  if (undoable) {
    past.push(data);
    if (past.length > 60) past.shift();
    future = [];
  }
  const next = structuredClone(data);
  mut(next);
  data = next;
  persist();
  emit();
}

export function undo() {
  const p = past.pop();
  if (!p) return false;
  future.push(data);
  data = p;
  persist();
  emit();
  return true;
}
export function redo() {
  const f = future.pop();
  if (!f) return false;
  past.push(data);
  data = f;
  persist();
  emit();
  return true;
}

export function useData() {
  return useSyncExternalStore(subscribe, () => data, () => data);
}
export function useLoaded() {
  return useSyncExternalStore(subscribe, () => loaded, () => false);
}
export const getData = () => data;

/* ---------- auth ---------- */
export async function hashPw(pw: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("cb::" + pw));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export async function setupAuth(username: string, pin: string, companyName: string, recoveryEmail = "", recoveryPhone = "", mode: "pin" | "password" = "pin") {
  const hash = await hashPw(pin);
  commit((d) => {
    d.auth = { username, hash, mode, ...(mode === "pin" ? { pinLength: pin.length } : {}), recoveryEmail, recoveryPhone };
    if (companyName) d.company.name = companyName;
  }, false);
}
export async function checkPw(pw: string, username?: string) {
  if (!data.auth) return false;
  if (username !== undefined && norm(username) !== norm(data.auth.username)) return false;
  return (await hashPw(pw)) === data.auth.hash;
}
export function updateCompany(c: Data["company"]) {
  commit((d) => {
    d.company = c;
  }, false);
}
export function updateRecovery(recoveryEmail: string, recoveryPhone: string) {
  commit((d) => { if (d.auth) Object.assign(d.auth, { recoveryEmail, recoveryPhone }); }, false);
}
export function matchesRecovery(value: string) {
  const n = norm(value);
  return !!n && !!data.auth && (n === norm(data.auth.recoveryEmail ?? "") || n === norm(data.auth.recoveryPhone ?? ""));
}

/* ---------- utility meters ---------- */
export function addUtilityMeter(meter: Omit<UtilityMeter, "id" | "createdAt" | "active">): UtilityMeter {
  const created: UtilityMeter = {
    ...meter,
    label: meter.label.trim(),
    meterNumber: meter.meterNumber.trim(),
    id: uid(),
    active: true,
    createdAt: new Date().toISOString(),
  };
  commit((d) => {
    d.utilityMeters ??= [];
    d.utilityMeters.push(created);
  });
  return created;
}

export function updateUtilityMeter(id: string, patch: Partial<UtilityMeter>): void {
  commit((d) => {
    d.utilityMeters ??= [];
    const m = d.utilityMeters.find((x) => x.id === id);
    if (m) Object.assign(m, patch);
  });
}

export function deleteUtilityMeter(id: string): void {
  commit((d) => {
    d.utilityMeters ??= [];
    const m = d.utilityMeters.find((x) => x.id === id);
    if (m) m.active = false;
  });
}

export function liveUtilityMeters(d: Data): UtilityMeter[] {
  return (d.utilityMeters ?? []).filter((m) => m.active);
}

/* ---------- vehicles directory helper (Owner Desk leased + owned vehicles) ---------- */
export interface SystemVehicleOption {
  id: string;
  name: string;
  regNo?: string | undefined;
  scope: "factory" | "personal";
  source: "leased" | "asset";
  label: string;
}

export function activeSystemVehicles(d: Data): SystemVehicleOption[] {
  const leased = liveLeasedVehicles(d)
    .filter((v) => v.status === "active" || v.status === "graduated")
    .map((v) => ({
      id: v.id,
      name: v.name,
      regNo: v.regNo,
      scope: v.scope,
      source: "leased" as const,
      label: v.regNo ? `${v.name} - ${v.regNo}` : v.name,
    }));
  const owned = liveFixedAssets(d)
    .filter((a) => a.category === "vehicle" && a.status === "active")
    .map((a) => ({
      id: a.id,
      name: a.name,
      regNo: a.regNo,
      scope: a.scope,
      source: "asset" as const,
      label: a.regNo ? `${a.name} - ${a.regNo}` : a.name,
    }));
  return [...leased, ...owned];
}

/* ---------- accounts ---------- */
export function initials(name: string) {
  const i = name
    .split(/[\s\-_.]+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, "")[0])
    .filter(Boolean)
    .join("")
    .toUpperCase()
    .slice(0, 5);
  return i || "AC";
}
export function previewCode(name: string) {
  return `${initials(name)}01${data.seq}`;
}

export function addAccount(a: Omit<Account, "id" | "code" | "createdAt"> & { createdAt?: string }) {
  const createdAt = a.createdAt ? (a.createdAt.includes("T") ? a.createdAt : `${a.createdAt}T00:00:00.000Z`) : new Date().toISOString();
  const acc: Account = { ...a, id: uid(), code: previewCode(a.name), createdAt };
  commit((d) => {
    d.accounts.push(acc);
    d.seq += 1;
  });
  return acc;
}

export function accountTypeLabel(d: Data, type: AccountType) {
  return ACCOUNT_TYPES[type] ?? d.accountTypes.find((x) => x.id === type)?.name ?? type;
}
export function addAccountType(name: string) {
  const item = { id: `custom-${uid()}`, name };
  commit((d) => { d.accountTypes.push(item); });
  return item;
}

export function updateAccount(id: string, patch: Partial<Account>) {
  commit((d) => {
    const a = d.accounts.find((x) => x.id === id);
    if (!a) return;
    d.log.unshift({ id: uid(), action: "edit", kind: "account", refId: id, label: `${a.code} · ${a.name}`, at: new Date().toISOString(), before: { ...a } });
    Object.assign(a, patch);
  });
}

/* ---------- entries ---------- */
export function addEntry(e: Omit<Entry, "id" | "voucherNo" | "createdAt">) {
  const entry: Entry = { ...e, id: uid(), voucherNo: data.voucherSeq, createdAt: new Date().toISOString() };
  commit((d) => {
    d.entries.push(entry);
    d.voucherSeq += 1;
  });
  return entry;
}
/** Normalize expense scope. Old entries without the field default to "business". */
export function getExpenseScope(e: Entry): "business" | "personal" {
  if (e.type !== "expense") return "business";
  return e.expenseScope === "personal" ? "personal" : "business";
}
export const isFactoryOpex = (e: Entry) => e.type === "expense" && getExpenseScope(e) === "business";
export const isOwnerDrawing = (e: Entry) => e.type === "expense" && getExpenseScope(e) === "personal";

export function updateEntry(id: string, patch: Partial<Entry>) {
  commit((d) => {
    const e = d.entries.find((x) => x.id === id);
    if (!e) return;
    d.log.unshift({ id: uid(), action: "edit", kind: "entry", refId: id, label: entryLabel(d, e), at: new Date().toISOString(), before: { ...e } });
    Object.assign(e, patch, { updatedAt: new Date().toISOString() });
  });
}

function entryLabel(d: Data, e: Entry) {
  const acc = d.accounts.find((a) => a.id === e.accountId);
  return `V-${e.voucherNo} · ${ENTRY_TYPES[e.type].label} · ${acc?.name ?? e.particulars} · Rs ${e.amount.toLocaleString("en-IN")}`;
}

/* ---------- delete / restore ---------- */
export function deleteItems(kind: "account" | "entry", ids: string[]) {
  const now = new Date().toISOString();
  commit((d) => {
    for (const id of ids) {
      if (kind === "entry") {
        const e = d.entries.find((x) => x.id === id && !x.deletedAt);
        if (!e) continue;
        e.deletedAt = now;
        d.log.unshift({ id: uid(), action: "delete", kind, refId: id, label: entryLabel(d, e), at: now, before: { ...e } });
      } else {
        const a = d.accounts.find((x) => x.id === id && !x.deletedAt);
        if (!a) continue;
        a.deletedAt = now;
        const childIds: string[] = [];
        d.entries.forEach((e) => {
          if (e.accountId === id && !e.deletedAt) {
            e.deletedAt = now;
            childIds.push(e.id);
          }
        });
        d.log.unshift({ id: uid(), action: "delete", kind, refId: id, label: `${a.code} · ${a.name}${childIds.length ? ` (+${childIds.length} entries)` : ""}`, at: now, before: { ...a }, childIds });
      }
    }
  });
}

export function restoreLog(logIds: string[]) {
  const now = new Date().toISOString();
  commit((d) => {
    for (const lid of logIds) {
      const l = d.log.find((x) => x.id === lid);
      if (!l || l.restoredAt) continue;
      if (l.action === "delete") {
        const list = l.kind === "account" ? d.accounts : d.entries;
        const item = (list as { id: string; deletedAt?: string }[]).find((x) => x.id === l.refId);
        if (item) delete item.deletedAt;
        l.childIds?.forEach((cid) => {
          const e = d.entries.find((x) => x.id === cid);
          if (e) delete e.deletedAt;
        });
      } else if (l.before) {
        if (l.kind === "account") {
          const i = d.accounts.findIndex((x) => x.id === l.refId);
          if (i >= 0) d.accounts[i] = { ...(l.before as Account), deletedAt: d.accounts[i]!.deletedAt };
        } else {
          const i = d.entries.findIndex((x) => x.id === l.refId);
          if (i >= 0) d.entries[i] = { ...(l.before as Entry), deletedAt: d.entries[i]!.deletedAt };
        }
      }
      l.restoredAt = now;
    }
  });
}

export function purgeLog(logIds: string[]) {
  commit((d) => {
    for (const lid of logIds) {
      const l = d.log.find((x) => x.id === lid);
      if (!l) continue;
      if (l.action === "delete" && !l.restoredAt) {
        if (l.kind === "account") d.accounts = d.accounts.filter((a) => a.id !== l.refId);
        else d.entries = d.entries.filter((e) => e.id !== l.refId);
        if (l.childIds) d.entries = d.entries.filter((e) => !l.childIds!.includes(e.id));
      }
      d.log = d.log.filter((x) => x.id !== lid);
    }
  });
}

/* ---------- categories / tags ---------- */
export function addNamed(kind: "categories", name: string) {
  const existing = data[kind].find((item) => norm(item.name) === norm(name));
  if (existing) {
    if (existing.selectable === false) commit((d) => { const item = d[kind].find((x) => x.id === existing.id); if (item) item.selectable = true; });
    return existing;
  }
  const item = { id: uid(), name, selectable: true };
  commit((d) => {
    d[kind].push(item);
  });
  return item;
}
export function renameNamed(kind: "categories", id: string, name: string) {
  commit((d) => {
    const x = d[kind].find((i) => i.id === id);
    if (x) x.name = name;
  });
}
export function removeNamed(kind: "categories", id: string) {
  commit((d) => {
    d[kind] = d[kind].filter((i) => i.id !== id);
  });
}

/* ---------- queries ---------- */
export const liveAccounts = (d: Data) => d.accounts.filter((a) => !a.deletedAt);
export const liveEntries = (d: Data) => d.entries.filter((e) => !e.deletedAt && !e.draft);
export const draftEntries = (d: Data) => d.entries.filter((e) => !e.deletedAt && e.draft);
/** Amount that moves own cash/bank (total minus third-party cheque portion). */
export const fundAmount = (e: Pick<Entry, "amount" | "tpAmount">) => Math.max(0, e.amount - (e.tpAmount ?? 0));

/* ---------- third-party cheques vault ---------- */
export type VaultStatus = "in_hand" | "forwarded" | "held" | "settled";
export interface VaultCheque extends TPCheque { status: VaultStatus; fromEntryId: string; fromAccountId?: string | undefined; toEntryId?: string | undefined; toAccountId?: string | undefined }
/** Legacy single-method inward/net-sale cheque kept in hand (not deposited to an own bank). */
const isLegacyInHandCheque = (e: Entry) =>
  !e.usesPaymentPanel &&
  e.method === "cheque" &&
  !e.bankId &&
  (e.type === "inward" || (e.type === "sale" && e.payMode === "net")) &&
  e.chequeStatus !== "bounced" &&
  e.chequeStatus !== "cleared";

const legacyVaultChequeId = (e: Entry) => `legacy:${e.id}`;

/** Derived from posted vouchers, so delete / undo / restore always keep the vault in sync. `ignoreEntryId` frees cheques held by the voucher being edited. */
export function chequeVault(d: Data, ignoreEntryId?: string): VaultCheque[] {
  const used = new Map<string, { e: Entry; held: boolean }>();
  for (const e of d.entries) if (!e.deletedAt && e.id !== ignoreEntryId && (e.type === "outward" || e.type === "purchase")) for (const id of e.forwardIds ?? []) used.set(id, { e, held: !!e.draft });
  const out: VaultCheque[] = [];
  for (const e of liveEntries(d)) {
    if ((e.type !== "inward" && e.type !== "sale") || e.chequeStatus === "bounced") continue;
    for (const c of e.tpCheques ?? []) {
      const u = used.get(c.id);
      const status: VaultStatus = c.settled ? "settled" : !u ? "in_hand" : u.held ? "held" : "forwarded";
      out.push({ ...c, fromEntryId: e.id, fromAccountId: e.accountId, status, toEntryId: u?.e.id, toAccountId: u?.e.accountId });
    }
    if (isLegacyInHandCheque(e)) {
      const id = legacyVaultChequeId(e);
      const u = used.get(id);
      const settled = e.chequeStatus === "pending" && e.reference?.startsWith("settled:")
        ? (() => {
            const parts = e.reference!.split(":");
            return { kind: (parts[1] === "cash" ? "cash" : "deposit") as "deposit" | "cash", bankId: parts[2] || undefined, status: "pending" as ChequeStatus };
          })()
        : undefined;
      const status: VaultStatus = settled ? "settled" : !u ? "in_hand" : u.held ? "held" : "forwarded";
      out.push({
        id,
        chequeNo: e.chequeNo ?? "",
        bank: e.bank?.trim() || "Cheque",
        drawer: e.receivedBy,
        date: e.date,
        amount: Math.max(0, e.amount - (e.tpAmount ?? 0)),
        settled,
        fromEntryId: e.id,
        fromAccountId: e.accountId,
        status,
        toEntryId: u?.e.id,
        toAccountId: u?.e.accountId,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export function settleVaultCheque(chequeId: string, kind: "deposit" | "cash", bankId?: string) {
  commit((d) => {
    for (const e of d.entries) {
      const c = e.tpCheques?.find((x) => x.id === chequeId);
      if (c) { c.settled = { kind, bankId, status: "pending" }; e.updatedAt = new Date().toISOString(); return; }
      if (isLegacyInHandCheque(e) && legacyVaultChequeId(e) === chequeId) {
        e.chequeStatus = "pending";
        e.reference = `settled:${kind}:${bankId ?? ""}`;
        e.updatedAt = new Date().toISOString();
        return;
      }
    }
  });
}
export interface PaymentLine { label: string; amount: number; state: FundState; chequeNo?: string | undefined; bank?: string | undefined; keptInHand?: boolean | undefined }
export function paymentLines(d: Data, e: Entry): PaymentLine[] {
  const lines: PaymentLine[] = [];
  if (e.cashAmount) lines.push({ label: "Cash", amount: e.cashAmount, state: "cleared" });
  for (const l of e.bankLines ?? []) lines.push({ label: fundName(d, l.bankId), amount: l.amount, state: "cleared" });
  if (!usesMultiLine(e) && e.method) {
    const legacySettled = isLegacyInHandCheque(e) && e.chequeStatus === "pending" && e.reference?.startsWith("settled:");
    const no = e.method === "cheque" ? e.chequeNo?.trim() : e.method === "online" ? e.reference?.trim() : undefined;
    const bank = e.method !== "cash" ? ((e.bankId ? fundName(d, e.bankId) : e.bank?.trim()) || undefined) : undefined;
    if (legacySettled) {
      const parts = e.reference!.split(":");
      const destLabel = parts[1] === "cash" ? "Cash" : fundName(d, parts[2] ?? "");
      lines.push({ label: `${bank || "Cheque"}${no ? ` #${no}` : ""} → ${destLabel}`, amount: fundAmount(e), state: "pending", chequeNo: no, bank });
    } else {
      lines.push({ label: `${METHODS[e.method]}${bank ? ` · ${bank}` : ""}`, amount: fundAmount(e), state: entryState(e), chequeNo: no, bank, keptInHand: isLegacyInHandCheque(e) || undefined });
    }
  }
  for (const c of e.tpCheques ?? []) {
    if (c.settled) lines.push({ label: `${c.bank}${c.chequeNo ? ` #${c.chequeNo}` : ""} → ${c.settled.kind === "cash" ? "Cash" : fundName(d, c.settled.bankId ?? "")}`, amount: c.amount, state: c.settled.status, chequeNo: c.chequeNo, bank: c.bank });
    else lines.push({ label: `${c.bank}${c.chequeNo ? ` #${c.chequeNo}` : ""}`, amount: c.amount, state: "cleared", chequeNo: c.chequeNo, bank: c.bank, keptInHand: true });
  }
  for (const c of e.depositCheques ?? []) lines.push({ label: `${c.bank}${c.chequeNo ? ` #${c.chequeNo}` : ""} → ${fundName(d, c.depositBankId)}`, amount: c.amount, state: c.status, chequeNo: c.chequeNo, bank: c.bank });
  for (const id of e.forwardIds ?? []) {
    const c = chequeVault(d).find((x) => x.id === id);
    if (c) lines.push({ label: `${c.bank}${c.chequeNo ? ` #${c.chequeNo}` : ""} (forwarded)`, amount: c.amount, state: "cleared", chequeNo: c.chequeNo, bank: c.bank });
  }
  for (const c of e.issuedCheques ?? []) lines.push({ label: `${fundName(d, c.bankId)}${c.chequeNo ? ` #${c.chequeNo}` : ""}`, amount: c.amount, state: c.status, chequeNo: c.chequeNo });
  return lines;
}
export function paymentSummaryText(d: Data, e: Entry): string {
  return paymentLines(d, e).map((l) => `${l.label}${l.state === "bounced" ? " (bounced)" : l.state === "pending" ? " (pending)" : ""} Rs ${l.amount.toLocaleString("en-PK")}`).join(", ");
}
export interface ChequeLine { entry: Entry; lineId?: string | undefined; field?: "depositCheques" | "issuedCheques" | "tpCheques" | undefined; chequeNo: string; bankLabel: string; amount: number; incoming: boolean; state: ChequeStatus }
export function chequeLines(d: Data, entries: Entry[]): ChequeLine[] {
  const out: ChequeLine[] = [];
  for (const e of entries) {
    for (const c of e.tpCheques ?? []) if (c.settled) out.push({ entry: e, lineId: c.id, field: "tpCheques", chequeNo: c.chequeNo, bankLabel: c.settled.kind === "cash" ? "Cash" : `${c.bank} → ${fundName(d, c.settled.bankId ?? "")}`, amount: c.amount, incoming: true, state: c.settled.status });
    if (e.usesPaymentPanel) {
      for (const c of e.depositCheques ?? []) out.push({ entry: e, lineId: c.id, field: "depositCheques", chequeNo: c.chequeNo, bankLabel: `${c.bank} → ${fundName(d, c.depositBankId)}`, amount: c.amount, incoming: true, state: c.status });
      for (const c of e.issuedCheques ?? []) out.push({ entry: e, lineId: c.id, field: "issuedCheques", chequeNo: c.chequeNo, bankLabel: fundName(d, c.bankId), amount: c.amount, incoming: false, state: c.status });
    } else if (e.method === "cheque" && (e.type === "inward" || e.type === "outward" || isNetPaid(e))) {
      if (isLegacyInHandCheque(e) && !e.reference?.startsWith("settled:")) continue;
      const settledParts = e.reference?.startsWith("settled:") ? e.reference.split(":") : null;
      const bankLabel = settledParts
        ? (settledParts[1] === "cash" ? "Cash" : `${e.bank?.trim() || "Cheque"} → ${fundName(d, settledParts[2] ?? "")}`)
        : (e.bankId ? fundName(d, e.bankId) : e.bank?.trim() || "—");
      out.push({ entry: e, chequeNo: e.chequeNo ?? "", bankLabel, amount: fundAmount(e), incoming: e.type === "inward" || e.type === "sale", state: e.chequeStatus ?? "pending" });
    }
  }
  return out;
}
export function markChequeLine(entryId: string, lineId: string, field: "depositCheques" | "issuedCheques" | "tpCheques", status: ChequeStatus) {
  commit((d) => {
    const e = d.entries.find((x) => x.id === entryId);
    if (!e) return;
    if (field === "tpCheques") {
      if (!lineId) {
        e.chequeStatus = status;
        if (status === "cleared" || status === "bounced") e.reference = undefined;
        e.updatedAt = new Date().toISOString();
        return;
      }
      const c = e.tpCheques?.find((x) => x.id === lineId);
      if (c?.settled) { c.settled.status = status; e.updatedAt = new Date().toISOString(); }
      return;
    }
    const line = e[field]?.find((c) => c.id === lineId);
    if (line) { line.status = status; e.updatedAt = new Date().toISOString(); }
  });
}
export function postDraft(id: string) {
  const d = data;
  const e = d.entries.find((x) => x.id === id);
  if (!e?.draft) return { ok: false, error: "Draft not found" };
  const free = new Set(chequeVault(d, id).filter((c) => c.status === "in_hand").map((c) => c.id));
  if ((e.forwardIds ?? []).some((c) => !free.has(c))) return { ok: false, error: "A selected cheque is no longer in hand" };
  commit((dd) => { const x = dd.entries.find((y) => y.id === id); if (x) { delete x.draft; x.updatedAt = new Date().toISOString(); } });
  return { ok: true as const };
}

export function bouncedAmount(e: Entry): number {
  return e.usesPaymentPanel ? bouncedLinesAmount(e) : e.chequeStatus === "bounced" ? e.amount : 0;
}
export function isFullyBounced(e: Entry) { const b = bouncedAmount(e); return b > 0 && b >= e.amount; }
export function isPartlyBounced(e: Entry) { const b = bouncedAmount(e); return b > 0 && b < e.amount; }
export function bouncedLinesAmount(e: Entry) {
  return (e.depositCheques ?? []).filter((c) => c.status === "bounced").reduce((s, c) => s + c.amount, 0)
    + (e.issuedCheques ?? []).filter((c) => c.status === "bounced").reduce((s, c) => s + c.amount, 0)
    + (e.tpCheques ?? []).filter((c) => c.settled?.status === "bounced").reduce((s, c) => s + c.amount, 0);
}
export function signedForAccount(e: Entry) {
  if (!e.usesPaymentPanel && e.chequeStatus === "bounced") return 0;
  if ((e.type === "sale" || e.type === "purchase") && e.payMode === "net") return 0;
  const amt = Math.max(0, e.amount - bouncedLinesAmount(e));
  switch (e.type) {
    case "sale":
    case "outward":
    case "salary":
    case "advance":
      return amt;
    case "inward":
    case "purchase":
      return -amt;
    default:
      return 0;
  }
}

export function accountBalance(d: Data, id: string) {
  const a = d.accounts.find((x) => x.id === id);
  let b = a?.openingBalance ?? 0;
  for (const e of d.entries) if (!e.deletedAt && !e.draft && e.accountId === id) b += signedForAccount(e);
  return b;
}

export function cashFlow(e: Entry) {
  return entryFunds(e).filter((m) => m.state !== "bounced").reduce((s, m) => s + m.delta, 0);
}

export const inCashHand = (e: Entry) => e.type !== "transfer" && ENTRY_TYPES[e.type].cash && (e.method === "cash" || !e.method);

/* ---------- funds: cash in hand + each bank ---------- */
export type FundState = "cleared" | "pending" | "bounced";
export const entryState = (e: Entry): FundState => (e.method === "cheque" ? e.chequeStatus ?? "pending" : "cleared");

export const notBounced = (e: Pick<Entry, "chequeStatus">) => e.chequeStatus !== "bounced";
export const isNetPaid = (e: Pick<Entry, "type" | "payMode" | "method" | "usesPaymentPanel">) =>
  (e.type === "sale" || e.type === "purchase") && e.payMode === "net" && (!!e.method || !!e.usesPaymentPanel);

export interface FundMove { fund: string; delta: number; state: FundState }
export const usesMultiLine = (e: Entry) => !!e.usesPaymentPanel || (e.cashAmount ?? 0) > 0 || (e.bankLines?.length ?? 0) > 0 || (e.depositCheques?.length ?? 0) > 0 || (e.issuedCheques?.length ?? 0) > 0;
export function entryFunds(e: Entry): FundMove[] {
  if (e.type === "transfer") return [{ fund: e.bankId ?? CASH, delta: -e.amount, state: "cleared" }, { fund: e.toBankId ?? CASH, delta: e.amount, state: "cleared" }];
  const flow = ENTRY_TYPES[e.type].flow;
  const netPaid = flow === "none" && isNetPaid(e);
  if (flow === "none" && !netPaid) return [];
  const sign = flow === "in" || (netPaid && e.type === "sale") ? 1 : -1;

  const settledMoves: FundMove[] = (e.tpCheques ?? []).filter((c) => c.settled).map((c) => ({
    fund: c.settled!.kind === "cash" ? CASH : c.settled!.bankId || UNASSIGNED_BANK, delta: sign * c.amount, state: c.settled!.status,
  }));
  const legacySettled = isLegacyInHandCheque(e) && e.reference?.startsWith("settled:") ? e.reference.split(":") : null;
  if (legacySettled) {
    settledMoves.push({
      fund: legacySettled[1] === "cash" ? CASH : legacySettled[2] || UNASSIGNED_BANK,
      delta: sign * Math.max(0, e.amount - (e.tpAmount ?? 0)),
      state: e.chequeStatus ?? "pending",
    });
  }

  if (usesMultiLine(e)) {
    const moves: FundMove[] = [...settledMoves];
    if (e.cashAmount) moves.push({ fund: CASH, delta: sign * e.cashAmount, state: "cleared" });
    for (const l of e.bankLines ?? []) moves.push({ fund: l.bankId || UNASSIGNED_BANK, delta: sign * l.amount, state: "cleared" });
    for (const c of e.depositCheques ?? []) moves.push({ fund: c.depositBankId || UNASSIGNED_BANK, delta: sign * c.amount, state: c.status });
    for (const c of e.issuedCheques ?? []) moves.push({ fund: c.bankId || UNASSIGNED_BANK, delta: sign * c.amount, state: c.status });
    return moves;
  }

  if (isLegacyInHandCheque(e)) return settledMoves;

  const a = netPaid ? e.amount : fundAmount(e);
  const fund = !e.method || e.method === "cash" ? CASH : e.bankId ?? UNASSIGNED_BANK;
  return a <= 0 ? settledMoves : [{ fund, delta: sign * a, state: entryState(e) }, ...settledMoves];
}

export const liveBanks = (d: Data) => d.banks.filter((b) => !b.deletedAt);
export function fundName(d: Data, fund: string) {
  return fund === CASH ? "Cash in Hand" : d.banks.find((b) => b.id === fund)?.name ?? "Unassigned Bank";
}
export function fundOpening(d: Data, fund: string) {
  return fund === CASH ? d.opening?.cash ?? 0 : d.banks.find((b) => b.id === fund)?.openingBalance ?? 0;
}

export function fundLedger(d: Data, fund: string, from = "", to = "") {
  const moves = liveEntries(d)
    .flatMap((e) => entryFunds(e).filter((m) => m.fund === fund).map((m) => ({ e, delta: m.delta, state: m.state })))
    .sort((a, b) => a.e.date.localeCompare(b.e.date) || a.e.voucherNo - b.e.voucherNo);
  let bal = fundOpening(d, fund);
  for (const m of moves) if (from && m.e.date < from && m.state === "cleared") bal += m.delta;
  const opening = bal;
  const rows = moves.filter((m) => (!from || m.e.date >= from) && (!to || m.e.date <= to)).map((m) => {
    if (m.state === "cleared") bal += m.delta;
    return { ...m, bal };
  });
  const pending = moves.filter((m) => m.state === "pending").reduce((s, m) => s + m.delta, 0);
  return { opening, rows, closing: bal, pending };
}
export const fundBalance = (d: Data, fund: string) => fundLedger(d, fund).closing;
export function fundList(d: Data) {
  const ids = [CASH, ...liveBanks(d).map((b) => b.id)];
  return ids.map((id) => ({ id, name: fundName(d, id), ...fundLedger(d, id) }));
}

export function addBank(b: Pick<Bank, "name" | "accountNo" | "openingBalance">) {
  const bank: Bank = { ...b, id: uid(), createdAt: new Date().toISOString() };
  commit((d) => { d.banks.push(bank); });
  return bank;
}
export function updateBank(id: string, patch: Partial<Bank>) {
  commit((d) => { const b = d.banks.find((x) => x.id === id); if (b) Object.assign(b, patch); });
}

export function addCapital(input: { date: string; amount: number; fund: string; reference?: string; particulars?: string }) {
  return addEntry({
    type: "capital", date: input.date, amount: input.amount,
    method: input.fund === CASH ? "cash" : "online",
    bankId: input.fund === CASH ? undefined : input.fund,
    bank: input.fund === CASH ? undefined : fundName(data, input.fund),
    reference: input.reference || undefined,
    particulars: input.particulars?.trim() || "Capital introduced by owner",
  });
}
export function addTransfer(input: { date: string; amount: number; from: string; to: string; reference?: string; particulars?: string }) {
  return addEntry({
    type: "transfer", date: input.date, amount: input.amount, method: "online",
    bankId: input.from, toBankId: input.to, reference: input.reference || undefined,
    particulars: input.particulars?.trim() || `Transfer ${fundName(data, input.from)} → ${fundName(data, input.to)}`,
  });
}

/* ---------- party classification ---------- */
export function balanceClass(a: Pick<Account, "type" | "equity">, b: number) {
  if (a.equity) return "Owner Capital";
  if (a.type === "worker") return b > 0 ? "Worker Advance" : b < 0 ? "Salary Payable" : "Settled";
  if (b > 0) return a.type === "supplier" ? "Supplier Advance" : "Receivable";
  if (b < 0) return a.type === "buyer" ? "Customer Advance" : "Payable";
  return "Settled";
}
export function partyTotals(d: Data) {
  const t = { receivable: 0, payable: 0, supplierAdvance: 0, customerAdvance: 0, workerAdvance: 0, salaryPayable: 0 };
  for (const a of liveAccounts(d)) {
    if (a.equity) continue;
    const b = accountBalance(d, a.id);
    if (a.type === "worker") {
      if (b > 0) t.workerAdvance += b;
      if (b < 0) { t.payable -= b; t.salaryPayable -= b; }
      continue;
    }
    if (b > 0) { if (a.type === "supplier") t.supplierAdvance += b; else t.receivable += b; }
    if (b < 0) { if (a.type === "buyer") t.customerAdvance -= b; else t.payable -= b; }
  }
  return t;
}

/* ---------- workers: salary and advance figures ---------- */
export function workerMonth(d: Data, accountId: string, month: string) {
  const fixedWages = d.accounts.find((a) => a.id === accountId)?.fixedWages ?? 0;
  const rows = liveEntries(d).filter((e) => e.accountId === accountId && e.date.startsWith(month));
  const paidSalary = rows.filter((e) => e.type === "salary" && notBounced(e)).reduce((t, e) => t + e.amount, 0);
  const paidAdvance = rows.filter((e) => e.type === "advance" && notBounced(e)).reduce((t, e) => t + e.amount, 0);
  return { fixedWages, paidSalary, paidAdvance, remaining: fixedWages - paidSalary - paidAdvance };
}
export function workerLifetime(d: Data, accountId: string) {
  const rows = liveEntries(d).filter((e) => e.accountId === accountId);
  const salaryPaid = rows.filter((e) => e.type === "salary" && notBounced(e)).reduce((t, e) => t + e.amount, 0);
  const advanceGiven = rows.filter((e) => e.type === "advance" && notBounced(e)).reduce((t, e) => t + e.amount, 0);
  const outstanding = Math.max(0, accountBalance(d, accountId));
  return { salaryPaid, advanceGiven, outstanding };
}
export function workerTotals(d: Data, month: string) {
  let advanceOutstanding = 0, salaryRemaining = 0, count = 0;
  for (const a of liveAccounts(d)) {
    if (a.type !== "worker") continue;
    count++;
    advanceOutstanding += Math.max(0, accountBalance(d, a.id));
    if (a.fixedWages) salaryRemaining += Math.max(0, workerMonth(d, a.id, month).remaining);
  }
  return { advanceOutstanding, salaryRemaining, count };
}
export function workerOutwardEntries(d: Data) {
  const workers = new Set(liveAccounts(d).filter((a) => a.type === "worker").map((a) => a.id));
  return liveEntries(d).filter((e) => e.type === "outward" && !!e.accountId && workers.has(e.accountId));
}
export function convertWorkerOutwardToAdvance() {
  const ids = new Set(workerOutwardEntries(getData()).map((e) => e.id));
  if (!ids.size) return 0;
  commit((d) => { for (const e of d.entries) if (ids.has(e.id)) e.type = "advance"; });
  return ids.size;
}

/* ---------- opening setup ---------- */
export interface OpeningOwnerDesk {
  assets: { id?: string | undefined; name: string; category: FixedAsset["category"]; value: number }[];
  vehicles: { id?: string | undefined; name: string; regNo?: string | undefined; totalValue: number; downPayment: number; monthlyEmi: number; totalInstalments: number; paid: number; bankId?: string | undefined }[];
  loans: { id?: string | undefined; bankId: string; title: string; facilityType: BankFacility["facilityType"]; totalAmount: number; outstanding: number }[];
}
const OPENING_NOTE = "Opening balance";
export function applyOpeningOwnerDesk(d: Data, date: string, od: OpeningOwnerDesk) {
  const now = new Date().toISOString();
  const fa = (d.fixedAssets ??= []), lv = (d.leasedVehicles ??= []), bf = (d.bankFacilities ??= []);
  const keepA = new Set(od.assets.map((x) => x.id).filter(Boolean));
  for (const x of fa) if (x.opening && !x.deletedAt && !keepA.has(x.id)) x.deletedAt = now;
  for (const a of od.assets) {
    const ex = a.id ? fa.find((x) => x.id === a.id) : undefined;
    if (ex) Object.assign(ex, { name: a.name, category: a.category, purchasePrice: a.value, currentValue: a.value, purchaseDate: date, updatedAt: now });
    else fa.push({ id: uid(), name: a.name, category: a.category, scope: "factory", purchaseDate: date, purchasePrice: a.value, currentValue: a.value, status: "active", opening: true, notes: OPENING_NOTE, createdAt: now });
  }
  const keepV = new Set(od.vehicles.map((x) => x.id).filter(Boolean));
  for (const x of lv) if (x.opening && !x.deletedAt && !keepV.has(x.id)) x.deletedAt = now;
  for (const v of od.vehicles) {
    let ex = v.id ? lv.find((x) => x.id === v.id) : undefined;
    if (!ex) { ex = { id: uid(), name: v.name, scope: "factory", totalValue: 0, downPayment: 0, monthlyEmi: 0, totalInstalments: 0, startDate: date, instalments: [], status: "active", opening: true, createdAt: now }; lv.push(ex); }
    Object.assign(ex, { name: v.name, regNo: v.regNo || undefined, totalValue: v.totalValue, downPayment: v.downPayment, monthlyEmi: v.monthlyEmi, totalInstalments: v.totalInstalments, bankId: v.bankId, updatedAt: now });
    ex.instalments = ex.instalments.filter((i) => i.notes !== OPENING_NOTE);
    const paid = Math.min(Math.max(0, Math.floor(v.paid)), v.totalInstalments);
    const hist = Array.from({ length: paid }, () => ({ id: uid(), date, amount: v.monthlyEmi, notes: OPENING_NOTE, createdAt: now }));
    ex.instalments = [...hist, ...ex.instalments];
    ex.status = ex.instalments.length >= ex.totalInstalments && ex.totalInstalments > 0 ? "graduated" : "active";
  }
  const keepL = new Set(od.loans.map((x) => x.id).filter(Boolean));
  for (const x of bf) if (x.opening && !x.deletedAt && !keepL.has(x.id)) x.deletedAt = now;
  for (const l of od.loans) {
    let ex = l.id ? bf.find((x) => x.id === l.id) : undefined;
    if (!ex) { ex = { id: uid(), bankId: l.bankId, title: l.title, facilityType: l.facilityType, totalAmount: 0, startDate: date, repayments: [], status: "active", opening: true, createdAt: now }; bf.push(ex); }
    Object.assign(ex, { bankId: l.bankId, title: l.title, facilityType: l.facilityType, totalAmount: l.totalAmount, updatedAt: now });
    ex.repayments = ex.repayments.filter((r) => r.notes !== OPENING_NOTE);
    const repaid = Math.max(0, l.totalAmount - l.outstanding);
    if (repaid > 0) ex.repayments.unshift({ id: uid(), date, amount: repaid, notes: OPENING_NOTE, createdAt: now });
    ex.status = ex.repayments.reduce((s, r) => s + r.amount, 0) >= ex.totalAmount ? "closed" : "active";
  }
}
export const vehicleOutstanding = (v: LeasedVehicle) => Math.max(0, v.totalValue - v.downPayment - v.instalments.reduce((x, i) => x + i.amount, 0));
export const facilityOutstanding = (f: BankFacility) => Math.max(0, f.totalAmount - f.repayments.reduce((x, r) => x + r.amount, 0));
export function saveOpening(o: Opening, partyOpenings: Record<string, number>, equityIds: string[], banks: { id?: string | undefined; name: string; accountNo?: string | undefined; openingBalance: number }[], ownerDesk?: OpeningOwnerDesk) {
  commit((d) => {
    d.opening = o;
    if (ownerDesk) applyOpeningOwnerDesk(d, o.date, ownerDesk);
    for (const a of d.accounts) {
      if (a.id in partyOpenings) a.openingBalance = partyOpenings[a.id]!;
      a.equity = equityIds.includes(a.id) || undefined;
    }
    for (const b of banks) {
      const ex = b.id ? d.banks.find((x) => x.id === b.id) : undefined;
      if (ex) Object.assign(ex, { name: b.name, accountNo: b.accountNo, openingBalance: b.openingBalance });
      else if (b.name.trim()) d.banks.push({ id: uid(), name: b.name.trim(), accountNo: b.accountNo, openingBalance: b.openingBalance, createdAt: new Date().toISOString() });
    }
  });
}
export function openingCapital(d: Data) {
  const o = d.opening;
  const banks = liveBanks(d).reduce((s, b) => s + b.openingBalance, 0);
  const cash = o?.cash ?? 0;
  let receivable = 0, supplierAdvance = 0, payable = 0, customerAdvance = 0;
  for (const a of liveAccounts(d)) {
    if (a.equity) continue;
    const b = a.openingBalance;
    if (b > 0) { if (a.type === "supplier") supplierAdvance += b; else receivable += b; }
    if (b < 0) { if (a.type === "buyer") customerAdvance -= b; else payable -= b; }
  }
  const stock = (o?.stock ?? []).reduce((s, x) => s + x.value, 0);
  const otherAssets = (o?.others ?? []).filter((x) => x.kind === "asset").reduce((s, x) => s + x.amount, 0);
  const otherLiab = (o?.others ?? []).filter((x) => x.kind === "liability").reduce((s, x) => s + x.amount, 0);
  const fixedAssets = (d.fixedAssets ?? []).filter((x) => x.opening && !x.deletedAt && x.status === "active").reduce((s, x) => s + x.currentValue, 0);
  const leaseLiab = (d.leasedVehicles ?? []).filter((x) => x.opening && !x.deletedAt).reduce((s, v) => s + vehicleOutstanding(v), 0);
  const loanLiab = (d.bankFacilities ?? []).filter((x) => x.opening && !x.deletedAt).reduce((s, f) => s + facilityOutstanding(f), 0);
  const assets = cash + banks + receivable + supplierAdvance + stock + otherAssets + fixedAssets;
  const liabilities = payable + customerAdvance + otherLiab + leaseLiab + loanLiab;
  return { cash, banks, receivable, supplierAdvance, stock, otherAssets, fixedAssets, payable, customerAdvance, otherLiab, leaseLiab, loanLiab, assets, liabilities, capital: assets - liabilities };
}

export function searchAccounts(d: Data, q: string, limit = 8, type?: AccountType) {
  const n = norm(q);
  if (!n) return [];
  const list = liveAccounts(d).filter((a) => !type || a.type === type);
  const starts = list.filter((a) => norm(a.name).startsWith(n) || norm(a.code).startsWith(n));
  const contains = list.filter((a) => !starts.includes(a) && (norm(a.name).includes(n) || norm(a.code).includes(n) || norm(a.phone).includes(n) || norm(a.address).includes(n)));
  return [...starts, ...contains].slice(0, limit);
}

export function findDuplicate(d: Data, e: { accountId?: string | undefined; amount: number; date: string; type: EntryType }, ignoreId?: string) {
  return liveEntries(d).find((x) => x.id !== ignoreId && x.type === e.type && x.accountId === e.accountId && x.amount === e.amount && x.date === e.date);
}

/* ---------- personal loans (isolated from business cash) ---------- */
export const liveLoans = (d: Data) => d.loans.filter((l) => !l.deletedAt);
export const loanPaid = (l: Loan) => l.repayments.filter((r) => !r.deletedAt).reduce((s, r) => s + r.amount, 0);
export const loanRemaining = (l: Loan) => Math.max(0, l.amount - loanPaid(l));
export function addLoan(input: Omit<Loan, "id" | "repayments" | "createdAt">) {
  const loan: Loan = { ...input, id: uid(), repayments: [], createdAt: new Date().toISOString() };
  commit((d) => { d.loans.push(loan); });
  return loan;
}
export function addLoanRepayment(loanId: string, input: Pick<LoanRepayment, "date" | "amount" | "note">) {
  commit((d) => { const l = d.loans.find((x) => x.id === loanId); if (l) { l.repayments.push({ ...input, id: uid(), createdAt: new Date().toISOString() }); l.updatedAt = new Date().toISOString(); } });
}
export function deleteLoan(id: string) {
  commit((d) => { const l = d.loans.find((x) => x.id === id); if (l) l.deletedAt = new Date().toISOString(); });
}

/* ---------- materials & stock ---------- */
export function addMaterial(name: string) {
  const existing = data.materials.find((m) => norm(m.name) === norm(name));
  if (existing) return existing;
  const item = { id: uid(), name: name.trim() };
  commit((d) => { d.materials.push(item); });
  return item;
}
export function removeMaterial(id: string) {
  commit((d) => {
    d.materials = d.materials.filter((m) => m.id !== id);
    if (d.opening?.stock) d.opening.stock = d.opening.stock.filter((s) => s.materialId !== id);
  });
}
export function addProduction(p: Omit<Production, "id" | "createdAt">) {
  commit((d) => { d.production.push({ ...p, id: uid(), createdAt: new Date().toISOString() }); });
}
export function deleteProduction(id: string) {
  commit((d) => { const p = d.production.find((x) => x.id === id); if (p) p.deletedAt = new Date().toISOString(); });
}
export const liveProduction = (d: Data) => d.production.filter((p) => !p.deletedAt);

/* ---------- electricity bills & heat costing ---------- */
export function addBill(b: Pick<HeatBill, "period" | "amount" | "units">) {
  const bill: HeatBill = { ...b, id: uid(), createdAt: new Date().toISOString() };
  commit((d) => { d.bills.push(bill); });
  return bill;
}
export function deleteBill(id: string) {
  commit((d) => { const b = d.bills.find((x) => x.id === id); if (b) b.deletedAt = new Date().toISOString(); });
}
export const liveBills = (d: Data) => d.bills.filter((b) => !b.deletedAt);
export function effectiveRate(d: Data) {
  const latest = [...liveBills(d)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return latest && latest.units > 0 ? latest.amount / latest.units : 0;
}
export function materialAvgCost(d: Data, materialId: string) {
  let qty = 0, val = 0;
  for (const s of d.opening?.stock ?? []) if (s.materialId === materialId) { qty += s.kg; val += s.value; }
  for (const e of liveEntries(d)) if (e.type === "purchase" && e.materialId === materialId && e.weightKg && e.rate) { qty += e.weightKg; val += e.weightKg * e.rate; }
  return qty > 0 ? val / qty : 0;
}
export function stockSummary(d: Data) {
  const rows = new Map<string, { purchased: number; sold: number; produced: number; consumed: number }>();
  const row = (id: string) => { let r = rows.get(id); if (!r) { r = { purchased: 0, sold: 0, produced: 0, consumed: 0 }; rows.set(id, r); } return r; };
  d.materials.forEach((m) => row(m.id));
  for (const s of d.opening?.stock ?? []) row(s.materialId).purchased += s.kg;
  for (const e of liveEntries(d)) {
    if (!e.materialId || !e.weightKg) continue;
    if (e.type === "purchase") row(e.materialId).purchased += e.weightKg;
    if (e.type === "sale") row(e.materialId).sold += e.weightKg;
  }
  for (const p of liveProduction(d)) { row(p.toMaterialId).produced += p.totalKg; row(p.fromMaterialId).consumed += p.inputKg ?? p.totalKg; }
  return [...rows].map(([id, r]) => ({ id, name: d.materials.find((m) => m.id === id)?.name ?? "Unknown", ...r, stock: r.purchased + r.produced - r.sold - r.consumed }));
}

export function totalStockValue(d: Data) {
  return stockSummary(d).reduce((sum, r) => sum + (r.stock > 0 ? r.stock * materialAvgCost(d, r.id) : 0), 0);
}

/* ---------- backup ---------- */
export function exportJSON() {
  return JSON.stringify({ app: "cashbook", version: 1, exportedAt: new Date().toISOString(), data }, null, 2);
}
export function importJSON(text: string) {
  const parsed = JSON.parse(text);
  const incoming: Data = parsed.data ?? parsed;
  if (!Array.isArray(incoming.accounts) || !Array.isArray(incoming.entries)) throw new Error("Invalid backup file");
  commit((d) => {
    Object.assign(d, { ...empty(), ...incoming, accountTypes: incoming.accountTypes ?? [], loans: incoming.loans ?? [], utilityMeters: incoming.utilityMeters ?? [], materials: incoming.materials ?? empty().materials, production: incoming.production ?? [], bills: incoming.bills ?? [], auth: d.auth ?? incoming.auth });
    migrate(d);
  });
}

/* ---------- rolling snapshots (auto-backup) ---------- */
const SNAP = "cashbook-snapshots";
export interface Snapshot { at: string; data: string }
export function getSnapshots(): Snapshot[] {
  try { return JSON.parse(localStorage.getItem(SNAP) || "[]"); } catch { return []; }
}
export function takeSnapshot() {
  if (!loaded) return;
  const list = getSnapshots();
  const json = JSON.stringify(data);
  if (list[0]?.data === json) return;
  list.unshift({ at: new Date().toISOString(), data: json });
  try { localStorage.setItem(SNAP, JSON.stringify(list.slice(0, 10))); } catch { localStorage.setItem(SNAP, JSON.stringify(list.slice(0, 3))); }
}
export function restoreSnapshot(at: string) {
  const s = getSnapshots().find((x) => x.at === at);
  if (!s) return;
  const parsed = JSON.parse(s.data);
  commit((d) => { Object.assign(d, { ...empty(), ...parsed, auth: d.auth }); migrate(d); });
}
export async function changePassword(secret: string, mode: "pin" | "password" = /^\d+$/.test(secret) ? "pin" : "password") {
  const hash = await hashPw(secret);
  commit((d) => { if (d.auth) { d.auth.hash = hash; d.auth.mode = mode; if (mode === "pin") d.auth.pinLength = secret.length; else delete d.auth.pinLength; } }, false);
}
export function rememberPinLength(length: number) {
  commit((d) => { if (d.auth && d.auth.mode !== "password" && !d.auth.pinLength) d.auth.pinLength = length; }, false);
}

/* ---------- Owner Desk actions ---------- */
export const liveFixedAssets = (d: Data) => (d.fixedAssets ?? []).filter((x) => !x.deletedAt);
export const liveLeasedVehicles = (d: Data) => (d.leasedVehicles ?? []).filter((x) => !x.deletedAt);
export const liveBankFacilities = (d: Data) => (d.bankFacilities ?? []).filter((x) => !x.deletedAt);

/** Fund = CASH or a bank id. Owner Desk money moves are plain payments (never "expense"), so factory P&L stays clean. */
function ownerMove(type: "inward" | "outward", fund: string, date: string, amount: number, particulars: string, linkedId: string, reference?: string) {
  if (amount <= 0) return;
  addEntry({
    type,
    date,
    amount,
    particulars,
    linkedId,
    reference: reference?.trim() || undefined,
    method: fund === CASH ? "cash" : "online",
    ...(fund === CASH ? {} : { bankId: fund }),
  });
}

export function addFixedAsset(i: { name: string; regNo?: string | undefined; category: FixedAsset["category"]; scope: FixedAsset["scope"]; purchaseDate: string; purchasePrice: number; fund: string; recordPayment: boolean }) {
  const a: FixedAsset = { id: uid(), name: i.name.trim(), regNo: i.regNo?.trim() || undefined, category: i.category, scope: i.scope, purchaseDate: i.purchaseDate, purchasePrice: i.purchasePrice, currentValue: i.purchasePrice, paidFromFundId: i.recordPayment ? i.fund : undefined, status: "active", createdAt: new Date().toISOString() };
  commit((d) => { (d.fixedAssets ??= []).push(a); });
  if (i.recordPayment) ownerMove("outward", i.fund, a.purchaseDate, a.purchasePrice, `Asset Purchase: ${a.name}`, a.id);
  return a;
}
export function sellFixedAsset(id: string, i: { saleDate: string; salePrice: number; fund: string }) {
  const a = (data.fixedAssets ?? []).find((x) => x.id === id);
  if (!a) return;
  commit((d) => { const x = d.fixedAssets?.find((y) => y.id === id); if (x) Object.assign(x, { status: "sold", saleDate: i.saleDate, salePrice: i.salePrice, receivedInFundId: i.fund, updatedAt: new Date().toISOString() }); });
  ownerMove("inward", i.fund, i.saleDate, i.salePrice, `Asset Sale: ${a.name}`, a.id);
}
export function deleteFixedAsset(id: string) {
  commit((d) => { const x = d.fixedAssets?.find((y) => y.id === id); if (x) x.deletedAt = new Date().toISOString(); });
}

export function addLeasedVehicle(i: { name: string; regNo?: string | undefined; scope: LeasedVehicle["scope"]; totalValue: number; downPayment: number; monthlyEmi: number; totalInstalments: number; startDate: string; fund: string; recordDownPayment: boolean }) {
  const v: LeasedVehicle = { id: uid(), name: i.name.trim(), regNo: i.regNo?.trim() || undefined, scope: i.scope, totalValue: i.totalValue, downPayment: i.downPayment, monthlyEmi: i.monthlyEmi, totalInstalments: i.totalInstalments, startDate: i.startDate, bankId: i.fund, instalments: [], status: "active", createdAt: new Date().toISOString() };
  commit((d) => { (d.leasedVehicles ??= []).push(v); });
  if (i.recordDownPayment) ownerMove("outward", i.fund, v.startDate, v.downPayment, `Vehicle Down Payment: ${v.name}`, v.id);
  return v;
}
/** Paying the final instalment graduates the lease into an owned vehicle. */
export function payVehicleInstalment(id: string, i: { date: string; amount: number; fund: string; notes?: string | undefined }) {
  const v = (data.leasedVehicles ?? []).find((x) => x.id === id);
  if (!v || i.amount <= 0) return;
  const noteTrimmed = i.notes?.trim() || undefined;
  commit((d) => {
    const x = d.leasedVehicles?.find((y) => y.id === id); if (!x) return;
    x.instalments.push({ id: uid(), date: i.date, amount: i.amount, bankId: i.fund, notes: noteTrimmed, createdAt: new Date().toISOString() });
    if (x.instalments.length >= x.totalInstalments) x.status = "graduated";
    x.updatedAt = new Date().toISOString();
  });
  ownerMove("outward", i.fund, i.date, i.amount, `Vehicle EMI: ${v.name}${noteTrimmed ? ` (${noteTrimmed})` : ""}`, v.id, noteTrimmed);
}
export function deleteLeasedVehicle(id: string) {
  commit((d) => { const x = d.leasedVehicles?.find((y) => y.id === id); if (x) x.deletedAt = new Date().toISOString(); });
}

/** Drawdown credits the chosen bank when recorded; repayments debit the chosen fund. */
export function addBankFacility(i: { title: string; bankId: string; facilityType: BankFacility["facilityType"]; totalAmount: number; monthlyPayment?: number | undefined; startDate: string; recordDrawdown: boolean }) {
  const f: BankFacility = { id: uid(), bankId: i.bankId, title: i.title.trim(), facilityType: i.facilityType, totalAmount: i.totalAmount, monthlyPayment: i.monthlyPayment, startDate: i.startDate, repayments: [], status: "active", createdAt: new Date().toISOString() };
  commit((d) => { (d.bankFacilities ??= []).push(f); });
  if (i.recordDrawdown) ownerMove("inward", i.bankId, f.startDate, f.totalAmount, `Bank Loan Received: ${f.title}`, f.id);
  return f;
}
export function payBankFacility(id: string, i: { date: string; amount: number; fund: string; notes?: string | undefined }) {
  const f = (data.bankFacilities ?? []).find((x) => x.id === id);
  if (!f || i.amount <= 0) return;
  const noteTrimmed = i.notes?.trim() || undefined;
  commit((d) => {
    const x = d.bankFacilities?.find((y) => y.id === id); if (!x) return;
    x.repayments.push({ id: uid(), date: i.date, amount: i.amount, bankId: i.fund, notes: noteTrimmed, createdAt: new Date().toISOString() });
    if (x.repayments.reduce((s, r) => s + r.amount, 0) >= x.totalAmount) x.status = "closed";
    x.updatedAt = new Date().toISOString();
  });
  ownerMove("outward", i.fund, i.date, i.amount, `Bank Loan Repayment: ${f.title}${noteTrimmed ? ` (${noteTrimmed})` : ""}`, f.id, noteTrimmed);
}
export function deleteBankFacility(id: string) {
  commit((d) => { const x = d.bankFacilities?.find((y) => y.id === id); if (x) x.deletedAt = new Date().toISOString(); });
}
