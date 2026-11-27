import { liveEntries, liveAccounts, notBounced, fundAmount, ENTRY_TYPES, getExpenseScope, partyTotals, liveFixedAssets, liveLeasedVehicles, liveBankFacilities, fundList, totalStockValue, type Data, type Entry } from "./db";

/** Analytics series derived from entries — no business logic changes, pure read-only aggregation. */

export type MonthPoint = { key: string; label: string; sales: number; purchases: number; expenses: number; drawings: number; net: number };
export type CategoryPoint = { id: string; name: string; total: number };
export type PartyPoint = { id: string; name: string; type: string; receivable: number; payable: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthKey(iso: string) { return iso.slice(0, 7); }

/** Signed money flow for the monthly trend: in = +, out = −, credit sales/purchases and transfers = 0. */
function signedFlow(e: Entry): number {
  if (!notBounced(e)) return 0;
  const t = ENTRY_TYPES[e.type];
  if (e.type === "sale" || e.type === "purchase") {
    // credit trade moves no money; net (settled) trade moves it via its method
    if (e.payMode === "net" && e.method) return e.type === "sale" ? e.amount : -e.amount;
    return 0;
  }
  if (t.flow === "in") return fundAmount(e);
  if (t.flow === "out") return -fundAmount(e);
  return 0;
}

/** Last N calendar months (including the current one) of sales / purchases / expenses / net flow. */
export function monthlyTrend(d: Data, months = 6): MonthPoint[] {
  const now = new Date();
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`);
  }
  const points: MonthPoint[] = keys.map((k) => ({ key: k, label: MONTHS[Number(k.slice(5)) - 1] ?? "", sales: 0, purchases: 0, expenses: 0, drawings: 0, net: 0 }));
  const byKey = new Map(points.map((p) => [p.key, p]));
  for (const e of liveEntries(d)) {
    const p = byKey.get(monthKey(e.date));
    if (!p) continue;
    if (e.type === "sale" && notBounced(e)) p.sales += e.amount;
    if (e.type === "purchase" && notBounced(e)) p.purchases += e.amount;
    if (e.type === "expense" && notBounced(e)) { if (getExpenseScope(e) === "personal") p.drawings += e.amount; else p.expenses += e.amount; }
    if (e.type === "salary" && notBounced(e)) p.expenses += e.amount;
    p.net += signedFlow(e);
  }
  return points;
}

/** Expense breakdown by category (expense entries only; uncategorised grouped under "General"). */
export function expenseBreakdown(d: Data, limit = 6): CategoryPoint[] {
  const map = new Map<string, number>();
  for (const e of liveEntries(d)) {
    if (e.type !== "expense" || !notBounced(e)) continue;
    if (getExpenseScope(e) === "personal") continue;
    const catId = e.categoryId ?? "__general__";
    map.set(catId, (map.get(catId) ?? 0) + e.amount);
  }
  const catName = (id: string) => id === "__general__" ? "General" : (d.categories?.find((c) => c.id === id)?.name ?? "General");
  return [...map.entries()]
    .map(([id, total]) => ({ id, name: catName(id), total }))
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

/** Top parties by outstanding balance (receivable or payable), excluding equity accounts. */
export function topParties(d: Data, limit = 5): PartyPoint[] {
  const out: PartyPoint[] = [];
  for (const a of liveAccounts(d)) {
    if (a.equity) continue;
    let receivable = 0, payable = 0;
    for (const e of liveEntries(d)) {
      if (e.accountId !== a.id || !notBounced(e)) continue;
      if (e.type === "sale") receivable += e.amount;
      else if (e.type === "purchase") payable += e.amount;
      else if (e.type === "inward") receivable -= e.amount;
      else if (e.type === "outward") payable -= e.amount;
    }
    const net = receivable - payable;
    if (net > 0) out.push({ id: a.id, name: a.name, type: a.type, receivable: net, payable: 0 });
    else if (net < 0) out.push({ id: a.id, name: a.name, type: a.type, receivable: 0, payable: -net });
  }
  return out.sort((a, b) => Math.max(b.receivable, b.payable) - Math.max(a.receivable, a.payable)).slice(0, limit);
}

/* ---------- Part 3: financial reports (read-only) ---------- */
const inRange = (date: string, from?: string, to?: string) => (!from || date >= from) && (!to || date <= to);

/** Factory P&L: owner drawings, advances and Owner Desk capital moves are excluded from operating costs. */
export function factoryProfitAndLoss(d: Data, from?: string, to?: string) {
  let revenue = 0, purchases = 0, factoryOpex = 0, salaries = 0, drawings = 0;
  for (const e of liveEntries(d)) {
    if (!notBounced(e) || !inRange(e.date, from, to)) continue;
    if (e.type === "sale") revenue += e.amount;
    else if (e.type === "purchase") purchases += e.amount;
    else if (e.type === "salary") salaries += e.amount;
    else if (e.type === "expense") { if (getExpenseScope(e) === "personal") drawings += e.amount; else factoryOpex += e.amount; }
  }
  const factoryCosts = purchases + factoryOpex + salaries;
  const operatingProfit = revenue - factoryCosts;
  return { revenue, purchases, factoryOpex, salaries, factoryCosts, operatingProfit, drawings, retained: operatingProfit - drawings };
}

export function balanceSheet(d: Data) {
  const funds = fundList(d).reduce((s, f) => s + f.closing, 0);
  const p = partyTotals(d);
  const stockValue = totalStockValue(d);
  const fixedAssetsValue = liveFixedAssets(d).filter((a) => a.status === "active").reduce((s, a) => s + a.currentValue, 0);
  const totalAssets = funds + p.receivable + p.supplierAdvance + p.workerAdvance + stockValue + fixedAssetsValue;
  const leaseOutstanding = liveLeasedVehicles(d).filter((v) => v.status === "active")
    .reduce((s, v) => s + Math.max(0, v.totalValue - v.downPayment - v.instalments.reduce((x, i) => x + i.amount, 0)), 0);
  const loanOutstanding = liveBankFacilities(d).filter((f) => f.status === "active")
    .reduce((s, f) => s + Math.max(0, f.totalAmount - f.repayments.reduce((x, r) => x + r.amount, 0)), 0);
  // partyTotals.payable already includes salaryPayable; subtract to avoid double counting.
  const tradePayable = p.payable - p.salaryPayable;
  const totalLiabilities = tradePayable + p.customerAdvance + p.salaryPayable + leaseOutstanding + loanOutstanding;
  return {
    assets: { funds, receivable: p.receivable, supplierAdvance: p.supplierAdvance, workerAdvance: p.workerAdvance, stockValue, fixedAssetsValue, total: totalAssets },
    liabilities: { payable: tradePayable, customerAdvance: p.customerAdvance, salaryPayable: p.salaryPayable, leaseOutstanding, loanOutstanding, total: totalLiabilities },
    netWorth: totalAssets - totalLiabilities,
  };
}

export function ownerDrawingsSummary(d: Data, from?: string, to?: string) {
  let total = 0;
  const byMonth = new Map<string, number>(), byCategory = new Map<string, number>();
  for (const e of liveEntries(d)) {
    if (e.type !== "expense" || !notBounced(e) || getExpenseScope(e) !== "personal" || !inRange(e.date, from, to)) continue;
    total += e.amount;
    byMonth.set(e.date.slice(0, 7), (byMonth.get(e.date.slice(0, 7)) ?? 0) + e.amount);
    const c = e.categoryId ?? "__general__";
    byCategory.set(c, (byCategory.get(c) ?? 0) + e.amount);
  }
  return {
    total,
    byMonth: [...byMonth].sort((a, b) => b[0].localeCompare(a[0])).map(([month, amount]) => ({ month, label: `${MONTHS[Number(month.slice(5)) - 1] ?? ""} ${month.slice(0, 4)}`, amount })),
    byCategory: [...byCategory].sort((a, b) => b[1] - a[1]).map(([id, amount]) => ({ id, amount, name: d.categories?.find((c) => c.id === id)?.name ?? "Owner Drawings" })),
  };
}
