import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { flashEntry } from "@/lib/row-flash";
import { toast } from "@/lib/toast";
import { fieldError } from "@/lib/field-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PK_BANKS } from "@/lib/banks";
import { AccountSearch, Field, NativeSelect, TitleInput } from "./inputs";
import { useNamePrompt } from "./NameDialog";
import {
  addEntry, addNamed, addMaterial, addBank, liveBanks, updateEntry, findDuplicate, getData, useData,
  addUtilityMeter, liveUtilityMeters, activeSystemVehicles,
  ENTRY_TYPES, METHODS, chequeVault, fundBalance, postDraft,
  type TPCheque, type Entry, type EntryType, type PayMethod, type UtilityMeter,
} from "@/lib/db";
import { todayISO, amountInWords, fmtTon } from "@/lib/format";
import { cn } from "@/lib/utils";
import { playSound } from "@/lib/sounds";
import { ConfirmSave, type ConfirmRow } from "./ConfirmSave";
import { IncomingPaymentPanel, emptyIncomingPayment, incomingTotal, type IncomingPaymentValue } from "./IncomingPaymentPanel";
import { OutgoingPaymentPanel, emptyOutgoingPayment, outgoingTotal, type OutgoingPaymentValue } from "./OutgoingPaymentPanel";

const DRAFT = "cashbook-entry-draft";
const TYPE_ORDER: EntryType[] = ["inward", "outward", "sale", "purchase", "salary", "advance", "expense"];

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

export function EntryForm({ initial, onSaved, onCancel, defaultType = "inward", defaultAccountId, defaultForwardIds, typeChoices }: { initial?: Entry; onSaved?: (e?: Entry) => void; onCancel?: () => void; defaultType?: EntryType; defaultAccountId?: string; defaultForwardIds?: string[]; typeChoices?: EntryType[] }) {
  const d = useData();
  const [type, setType] = useState<EntryType>(initial?.type ?? defaultType);
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [accountId, setAccountId] = useState(initial?.accountId ?? defaultAccountId);
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [method, setMethod] = useState<PayMethod>(initial?.method ?? "cash");
  const [chequeNo, setChequeNo] = useState(initial?.chequeNo ?? "");
  const [bank, setBank] = useState(initial?.bank ?? "");
  const [reference, setReference] = useState(initial?.reference ?? "");
  const [bankId, setBankId] = useState(initial?.bankId ?? "");
  const [particulars, setParticulars] = useState(initial?.particulars ?? "");
  const [remarks, setRemarks] = useState(initial?.remarks ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [expenseScope, setExpenseScope] = useState<"business" | "personal">(initial?.expenseScope === "personal" ? "personal" : "business");
  const [meterId, setMeterId] = useState(initial?.meterId ?? "");
  const [vehicleId, setVehicleId] = useState(initial?.vehicleId ?? "");
  const [vehicleExpenseType, setVehicleExpenseType] = useState<"fuel" | "maintenance">(initial?.vehicleExpenseType ?? "fuel");
  const [odometerKm, setOdometerKm] = useState(initial?.odometerKm ? String(initial.odometerKm) : "");

  // Quick register meter dialog state
  const [meterModalOpen, setMeterModalOpen] = useState(false);
  const [newMeterLabel, setNewMeterLabel] = useState("");
  const [newMeterNumber, setNewMeterNumber] = useState("");
  const [newMeterProvider, setNewMeterProvider] = useState<UtilityMeter["provider"]>("LESCO");

  const [formKey, setFormKey] = useState(0);
  const [materialId, setMaterialId] = useState(initial?.materialId ?? "");
  const [weight, setWeight] = useState(initial?.weightKg ? String(initial.weightKg) : "");
  const [rate, setRate] = useState(initial?.rate ? String(initial.rate) : "");
  const [payMode, setPayMode] = useState<"credit" | "advance" | "net" | "">(initial?.payMode ?? "");
  const [receivedBy, setReceivedBy] = useState(initial?.receivedBy ?? "");

  const isMultiLineInitial = !!initial?.usesPaymentPanel;
  const [incoming, setIncoming] = useState<IncomingPaymentValue>(() => initial
    ? { cashAmount: initial.cashAmount ?? 0, bankLines: initial.bankLines ?? [], tpCheques: isMultiLineInitial ? initial.tpCheques ?? [] : [], depositCheques: initial.depositCheques ?? [] }
    : emptyIncomingPayment());
  const [outgoing, setOutgoing] = useState<OutgoingPaymentValue>(() => initial
    ? { cashAmount: initial.cashAmount ?? 0, bankLines: initial.bankLines ?? [], forwardIds: isMultiLineInitial ? initial.forwardIds ?? [] : [], issuedCheques: initial.issuedCheques ?? [] }
    : { ...emptyOutgoingPayment(), forwardIds: defaultForwardIds ?? [] });

  const meta = ENTRY_TYPES[type];
  const [tpRows, setTpRows] = useState<TPCheque[]>(initial?.tpCheques ?? []);
  const [fwdIds, setFwdIds] = useState<string[]>(initial?.forwardIds ?? []);
  const vaultAll = chequeVault(d, initial?.id);
  const [hideZeroBanks, setHideZeroBanks] = useState(false);
  const isOutgoingFlow = ENTRY_TYPES[type].flow === "out" || (type === "purchase" && payMode === "net");
  const sortedBanks = [...liveBanks(d)].sort((a, b) => {
    if (isOutgoingFlow) {
      const az = fundBalance(d, a.id) === 0 ? 1 : 0;
      const bz = fundBalance(d, b.id) === 0 ? 1 : 0;
      if (az !== bz) return az - bz;
    }
    return a.name.localeCompare(b.name);
  });
  const vault = vaultAll.filter((c) => c.status === "in_hand" || fwdIds.includes(c.id));
  const tpTotal = type === "inward" ? tpRows.reduce((s, c) => s + (c.amount || 0), 0) : type === "outward" ? vault.filter((c) => fwdIds.includes(c.id)).reduce((s, c) => s + c.amount, 0) : 0;
  const addTpRow = () => setTpRows((r) => [...r, { id: crypto.randomUUID(), chequeNo: "", bank: "", drawer: "", date: todayISO(), amount: 0 }]);
  const setTp = (id: string, patch: Partial<TPCheque>) => setTpRows((r) => r.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const names = useNamePrompt();
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (initial) return;
    try {
      const raw = localStorage.getItem(DRAFT);
      if (!raw) return;
      const dr = JSON.parse(raw);
      if (!dr.amount && !dr.particulars && !dr.accountId) return;
      setDraft(dr);
    } catch { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const restoreDraft = () => {
    const dr = draft; if (!dr) return;
    setType(dr["type"] as EntryType); setDate(dr["date"] ?? todayISO()); setAccountId(dr["accountId"]); setAmount(dr["amount"] ?? ""); setParticulars(dr["particulars"] ?? ""); setMethod((dr["method"] as PayMethod) ?? "cash"); setChequeNo(dr["chequeNo"] ?? ""); setBank(dr["bank"] ?? ""); setReference(dr["reference"] ?? ""); setBankId(dr["bankId"] ?? ""); setCategoryId(dr["categoryId"] ?? ""); setFormKey((k) => k + 1);
    setRemarks(dr["remarks"] ?? ""); setMaterialId(dr["materialId"] ?? ""); setWeight(dr["weight"] ?? ""); setRate(dr["rate"] ?? ""); setPayMode(dr["payMode"] === "net" || dr["payMode"] === "advance" ? "net" : dr["payMode"] === "credit" ? "credit" : ""); setReceivedBy(dr["receivedBy"] ?? "");
    if (dr["meterId"]) setMeterId(dr["meterId"]);
    if (dr["vehicleId"]) setVehicleId(dr["vehicleId"]);
    setDraft(null);
  };
  const discardDraft = () => { localStorage.removeItem(DRAFT); setDraft(null); };

  useEffect(() => {
    if (initial) return;
    const t = setTimeout(() => {
      if (amount || particulars || accountId || remarks || weight || rate) localStorage.setItem(DRAFT, JSON.stringify({ type, date, accountId, amount, particulars, remarks, materialId, weight, rate, payMode, receivedBy, method, chequeNo, bank, bankId, reference, categoryId, meterId, vehicleId }));
      else localStorage.removeItem(DRAFT);
    }, 1500);
    return () => clearTimeout(t);
  }, [initial, type, date, accountId, amount, particulars, remarks, materialId, weight, rate, payMode, receivedBy, method, chequeNo, bank, bankId, reference, categoryId, meterId, vehicleId]);

  useEffect(() => {
    if (initial) return;
    const h = (e: BeforeUnloadEvent) => { if (amount) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [initial, amount]);

  const trade = type === "sale" || type === "purchase";
  const wKg = Number(weight.replace(/,/g, "")) || 0;
  const rt = Number(rate.replace(/,/g, "")) || 0;
  const autoAmt = trade && wKg > 0 && rt > 0;
  const incomingNew = (type === "inward" || (type === "sale" && payMode === "net")) && (!initial || isMultiLineInitial);
  const incomingAuto = incomingNew && type === "inward";
  const outgoingNew = (type === "outward" || (type === "purchase" && payMode === "net")) && (!initial || isMultiLineInitial);
  const outgoingAuto = outgoingNew && type === "outward";
  const newPanel = incomingNew || outgoingNew;
  const amt = autoAmt ? Math.round(wKg * rt * 100) / 100 : incomingAuto ? incomingTotal(incoming) : outgoingAuto ? outgoingTotal(outgoing, vaultAll) : Number(amount.replace(/,/g, ""));
  const ownAmt = Math.max(0, amt - tpTotal);
  const showPay = !newPanel && ((meta.cash && !(tpTotal > 0 && ownAmt === 0)) || (trade && payMode === "net"));

  // Category detection for Utility Meter and Vehicle Fuel / Maintenance
  const selectedCategory = d.categories.find((c) => c.id === categoryId);
  const utilityType = type === "expense" && selectedCategory ? resolveUtilityType(selectedCategory.name) : null;
  const vehicleKind = type === "expense" && selectedCategory ? resolveVehicleCategory(selectedCategory.name) : null;
  const meterScope: "factory" | "personal" = expenseScope === "personal" ? "personal" : "factory";
  const filteredMeters = utilityType
    ? liveUtilityMeters(d).filter((m) => m.utilityType === utilityType && m.scope === meterScope)
    : [];
  const systemVehicles = activeSystemVehicles(d);

  // Flexible Net Sale / Purchase live payment breakdown
  const paidNow = incomingNew ? incomingTotal(incoming) : outgoingNew ? outgoingTotal(outgoing, vaultAll) : 0;
  const paymentSourcesSummary = (() => {
    if (incomingNew) {
      const parts: string[] = [];
      if (incoming.cashAmount > 0) parts.push("Cash");
      for (const l of incoming.bankLines) {
        if (l.amount > 0 && l.bankId) parts.push(d.banks.find((b) => b.id === l.bankId)?.name ?? "Bank");
      }
      if (incoming.tpCheques.length > 0) parts.push("Cheque");
      return parts.length ? Array.from(new Set(parts)).join(", ") : "Cash/Bank";
    }
    if (outgoingNew) {
      const parts: string[] = [];
      if (outgoing.cashAmount > 0) parts.push("Cash");
      for (const l of outgoing.bankLines) {
        if (l.amount > 0 && l.bankId) parts.push(d.banks.find((b) => b.id === l.bankId)?.name ?? "Bank");
      }
      if (outgoing.forwardIds.length > 0) parts.push("Forwarded Cheque");
      if (outgoing.issuedCheques.length > 0) parts.push("Cheque");
      return parts.length ? Array.from(new Set(parts)).join(", ") : "Cash/Bank";
    }
    return "Cash/Bank";
  })();

  const openMeterModal = () => {
    if (!utilityType) return;
    setNewMeterLabel("");
    setNewMeterNumber("");
    setNewMeterProvider(utilityType === "electricity" ? "LESCO" : utilityType === "gas" ? "SNGPL" : "WASA");
    setMeterModalOpen(true);
  };

  const handleSaveNewMeter = (e: React.FormEvent) => {
    e.preventDefault();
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
    setMeterModalOpen(false);
    toast.success(`Registered ${created.label}`);
  };

  const reset = () => {
    setAccountId(defaultAccountId); setAmount(""); setChequeNo(""); setBank(""); setReference(""); setParticulars(""); setWeight(""); setRate(""); setReceivedBy(""); setPayMode("");
    setRemarks(""); setMeterId(""); setVehicleId(""); setOdometerKm(""); setTpRows([]); setFwdIds([]); setIncoming(emptyIncomingPayment()); setOutgoing(emptyOutgoingPayment());
    setFormKey((k) => k + 1);
  };

  const handleCancel = () => {
    const dirty = !initial && !!(amount || particulars || accountId || remarks || weight || rate || tpRows.length || fwdIds.length || incomingTotal(incoming) > 0 || outgoingTotal(outgoing, vaultAll) > 0);
    if (dirty && !confirm("Discard this entry? Nothing you've entered will be saved.")) return;
    onCancel?.();
  };

  const submit = (ev?: React.FormEvent, mode?: "draft" | "post") => {
    ev?.preventDefault();
    const asDraft = mode === "draft";
    const tpOn = (type === "inward" && !incomingNew) || (type === "outward" && !outgoingNew);
    if (tpOn && type === "inward" && tpRows.some((c) => !c.amount || c.amount <= 0 || !c.bank.trim())) { toast.error("Please enter bank and amount for every cheque."); return; }
    if (tpOn && tpTotal > amt + 0.001) { fieldError("f-amount", `Cheques (Rs ${tpTotal.toLocaleString("en-PK")}) exceed the total amount`); return; }

    if (incomingNew) {
      if (incomingAuto && incomingTotal(incoming) <= 0) {
        fieldError("f-amount", "Please add at least one payment — cash, bank/online, or a cheque");
        return;
      }
      if (incoming.bankLines.some((l) => !l.bankId || !l.amount)) {
        toast.error("Please select a bank and amount for every transfer line.");
        return;
      }
      if (incoming.tpCheques.some((c) => !c.amount || !c.bank.trim()) || incoming.depositCheques.some((c) => !c.amount || !c.bank.trim() || !c.depositBankId)) {
        toast.error("Please complete every cheque (bank, amount, and where it's deposited if not kept in hand).");
        return;
      }
    }

    if (outgoingNew) {
      if (outgoingAuto && outgoingTotal(outgoing, vaultAll) <= 0) {
        fieldError("f-amount", "Please add at least one payment — cash, bank/online, a cheque to forward, or a new cheque");
        return;
      }
      if (outgoing.bankLines.some((l) => !l.bankId || !l.amount)) {
        toast.error("Please select a bank and amount for every transfer line.");
        return;
      }
      if (outgoing.issuedCheques.some((c) => !c.amount || !c.chequeNo.trim() || !c.bankId)) {
        toast.error("Please complete every new cheque (bank, cheque #, and amount).");
        return;
      }
    }

    if (meta.party && !accountId) { fieldError("f-account", type === "salary" || type === "advance" ? "Please select the worker" : "Please select an account"); return; }
    if (type === "expense" && utilityType && !meterId) { fieldError("f-meter", "Please select the utility meter"); return; }
    if (type === "expense" && vehicleKind && !vehicleId) { fieldError("f-vehicle", "Please select the vehicle"); return; }
    if (trade && !materialId) { fieldError("f-material", "Please select the material"); return; }
    if (!amt || amt <= 0) { fieldError(trade && !wKg ? "f-weight" : trade && !rt ? "f-rate" : "f-amount", "Please enter weight and rate, or a valid amount"); return; }
    if (showPay && method !== "cash" && !bankId) { fieldError("f-bank", "Please select the bank account"); return; }
    if (trade && !initial && !payMode) { fieldError("f-saletype", `Please select the ${type === "purchase" ? "purchase" : "sale"} type`); return; }

    const bankName = d.banks.find((b) => b.id === bankId)?.name ?? bank;
    const matName = d.materials.find((m) => m.id === materialId)?.name ?? "";
    const tradeText = trade && wKg ? `${matName} ${fmtTon(wKg)}${rt ? ` @ Rs ${rt}/kg` : ""}` : matName;

    const selectedMeter = utilityType && meterId ? liveUtilityMeters(d).find((m) => m.id === meterId) : undefined;
    const selectedVehicle = vehicleKind && vehicleId ? systemVehicles.find((v) => v.id === vehicleId) : undefined;
    const odoVal = Number(odometerKm.replace(/,/g, "")) || 0;

    const isFlexibleTradeNet = trade && payMode === "net" && (incomingNew || outgoingNew);
    const effectiveTradePayMode = isFlexibleTradeNet
      ? (Math.abs(paidNow - amt) <= 0.001 ? "net" : "credit")
      : (trade ? payMode || undefined : undefined);

    const defaultExpenseParticulars = selectedMeter
      ? `${selectedCategory?.name ?? "Utility Bill"} · ${selectedMeter.label} (${selectedMeter.meterNumber})`
      : selectedVehicle
        ? `${vehicleExpenseType === "maintenance" ? "Vehicle Maintenance" : "Vehicle Fuel"} · ${selectedVehicle.label}${odoVal > 0 ? ` · ${odoVal.toLocaleString("en-PK")} km` : ""}`
        : selectedCategory?.name ?? "Expense";

    const payload = {
      type, date, amount: amt,
      particulars: trade ? tradeText || ENTRY_TYPES[type].label : particulars.trim() || (type === "expense" ? defaultExpenseParticulars : ENTRY_TYPES[type].label),
      remarks: trade ? remarks.trim() || undefined : undefined,
      accountId: meta.party || type === "expense" ? accountId : undefined,
      method: showPay ? method : undefined,
      chequeNo: showPay && method === "cheque" ? chequeNo : undefined,
      bank: meta.cash && method !== "cash" ? bankName : undefined,
      ...(type === "transfer" ? {} : { bankId: showPay && method !== "cash" ? bankId : undefined }),
      reference: showPay && method === "online" ? reference : undefined,
      chequeStatus: showPay && meta.cash && method === "cheque" ? initial?.chequeStatus ?? "pending" : undefined,
      categoryId: type === "expense" ? categoryId : undefined,
      expenseScope: type === "expense" ? expenseScope : undefined,
      meterId: type === "expense" && utilityType ? meterId || undefined : undefined,
      vehicleId: type === "expense" && vehicleKind ? vehicleId || undefined : undefined,
      vehicleExpenseType: type === "expense" && vehicleKind ? vehicleExpenseType : undefined,
      odometerKm: type === "expense" && vehicleKind && odoVal > 0 ? odoVal : undefined,
      materialId: trade ? materialId : undefined,
      weightKg: trade && wKg ? wKg : undefined,
      rate: trade && rt ? rt : undefined,
      payMode: effectiveTradePayMode,
      receivedBy: showPay && meta.cash && method === "cash" && receivedBy.trim() ? receivedBy.trim() : undefined,
      tpCheques: incomingNew ? (incoming.tpCheques.length ? incoming.tpCheques : undefined) : type === "inward" && tpRows.length ? tpRows.map((c) => ({ ...c, bank: c.bank.trim(), chequeNo: c.chequeNo.trim(), drawer: c.drawer?.trim() || undefined })) : undefined,
      forwardIds: outgoingNew ? (outgoing.forwardIds.length ? outgoing.forwardIds : undefined) : type === "outward" && fwdIds.length ? fwdIds : undefined,
      tpAmount: incomingNew ? undefined : tpOn && tpTotal > 0 ? tpTotal : undefined,
      cashAmount: !isFlexibleTradeNet && incomingNew && incoming.cashAmount > 0 ? incoming.cashAmount : !isFlexibleTradeNet && outgoingNew && outgoing.cashAmount > 0 ? outgoing.cashAmount : undefined,
      bankLines: !isFlexibleTradeNet && incomingNew && incoming.bankLines.length ? incoming.bankLines : !isFlexibleTradeNet && outgoingNew && outgoing.bankLines.length ? outgoing.bankLines : undefined,
      depositCheques: !isFlexibleTradeNet && incomingNew && incoming.depositCheques.length ? incoming.depositCheques : undefined,
      issuedCheques: !isFlexibleTradeNet && outgoingNew && outgoing.issuedCheques.length ? outgoing.issuedCheques : undefined,
      usesPaymentPanel: !isFlexibleTradeNet && (incomingNew || outgoingNew) ? true : undefined,
      draft: initial ? initial.draft : asDraft || undefined,
    } as const;

    const dup = findDuplicate(getData(), payload, initial?.id);
    if (dup && !confirm(`A similar entry (V-${dup.voucherNo}) already exists for the same account, amount and date. Save anyway?`)) return;

    const save = () => {
      if (initial) {
        updateEntry(initial.id, payload);
        if (mode === "post" && initial.draft) {
          const r = postDraft(initial.id);
          if (r.ok) toast.success(`Voucher V-${initial.voucherNo} posted to ledgers`);
          else toast.error(`${r.error} — changes saved, still a draft`);
        } else {
          toast.success(`Voucher V-${initial.voucherNo} updated`);
        }
        onSaved?.();
      } else {
        const e = addEntry(payload);
        flashEntry(e.id);
        if (isFlexibleTradeNet && paidNow > 0 && Math.abs(paidNow - amt) > 0.001) {
          const p = addEntry({
            type: type === "sale" ? "inward" : "outward",
            date,
            amount: paidNow,
            accountId,
            particulars: `${paidNow < amt ? "Partial payment" : "Payment + Advance"} for V-${e.voucherNo} · ${tradeText}`,
            linkedId: e.id,
            usesPaymentPanel: true,
            ...(incomingNew ? {
              cashAmount: incoming.cashAmount > 0 ? incoming.cashAmount : undefined,
              bankLines: incoming.bankLines.length ? incoming.bankLines : undefined,
              tpCheques: incoming.tpCheques.length ? incoming.tpCheques : undefined,
              depositCheques: incoming.depositCheques.length ? incoming.depositCheques : undefined,
            } : {
              cashAmount: outgoing.cashAmount > 0 ? outgoing.cashAmount : undefined,
              bankLines: outgoing.bankLines.length ? outgoing.bankLines : undefined,
              forwardIds: outgoing.forwardIds.length ? outgoing.forwardIds : undefined,
              issuedCheques: outgoing.issuedCheques.length ? outgoing.issuedCheques : undefined,
            }),
            draft: asDraft || undefined,
          });
          toast.success(asDraft ? `Draft saved · V-${e.voucherNo}` : `Saved · V-${e.voucherNo} + payment V-${p.voucherNo}`);
        } else if (trade && payMode === "advance") {
          const p = addEntry({
            type: type === "sale" ? "inward" : "outward", date, amount: amt, accountId,
            particulars: `Advance for V-${e.voucherNo} · ${tradeText}`, method,
            chequeNo: method === "cheque" ? chequeNo : undefined,
            bank: method !== "cash" ? bankName : undefined,
            bankId: method !== "cash" ? bankId : undefined,
            reference: method === "online" ? reference : undefined,
            chequeStatus: method === "cheque" ? "pending" : undefined,
            receivedBy: method === "cash" && receivedBy.trim() ? receivedBy.trim() : undefined,
            linkedId: e.id,
          });
          toast.success(`Saved · V-${e.voucherNo} + payment V-${p.voucherNo}`);
        } else {
          toast.success(asDraft ? `Draft saved · V-${e.voucherNo} (not posted)` : `Saved · Voucher V-${e.voucherNo}`);
        }
        playSound("saved");
        reset();
        localStorage.removeItem(DRAFT);
        onSaved?.(e);
      }
    };

    const acc = d.accounts.find((a) => a.id === accountId)?.name;
    const rows: ConfirmRow[] = [
      ["Type", meta.label], ["Date", date], ["Account", acc],
      ["Meter", selectedMeter ? `${selectedMeter.label} (${selectedMeter.meterNumber})` : undefined],
      ["Vehicle", selectedVehicle ? `${selectedVehicle.label}${odoVal > 0 ? ` · ${odoVal} km` : ""}` : undefined],
      ["Material", trade ? matName : undefined],
      ["Weight / Rate", trade && wKg ? `${fmtTon(wKg)}${rt ? ` @ Rs ${rt}/kg` : ""}` : undefined],
      ["Amount", `Rs ${amt.toLocaleString("en-PK")}`],
      ["In words", amountInWords(amt)],
      [type === "purchase" ? "Purchase Type" : "Sale Type", trade && payMode ? `${payMode === "credit" ? "Credit" : "Net"} ${type === "purchase" ? "Purchase" : "Sale"}` : undefined],
      [type === "inward" ? "Cheques Received" : "Forwarded Cheques", !newPanel && tpTotal > 0 ? `Rs ${tpTotal.toLocaleString("en-PK")} (${type === "inward" ? tpRows.length : fwdIds.length} cheque(s), party account only)` : undefined],
      ["Remaining balance", !newPanel && tpTotal > 0 && ownAmt > 0 ? `Rs ${ownAmt.toLocaleString("en-PK")}` : undefined],
      ["Payment", incomingNew ? (paidNow === 0 ? "Rs 0 (Full Credit)" : [
        incoming.cashAmount > 0 ? `Cash Rs ${incoming.cashAmount.toLocaleString("en-PK")}` : null,
        ...incoming.bankLines.map((l) => `${d.banks.find((b) => b.id === l.bankId)?.name ?? "Bank"} Rs ${l.amount.toLocaleString("en-PK")}`),
        incoming.tpCheques.length ? `${incoming.tpCheques.length} cheque(s) kept in hand, Rs ${incoming.tpCheques.reduce((s, c) => s + c.amount, 0).toLocaleString("en-PK")}` : null,
        incoming.depositCheques.length ? `${incoming.depositCheques.length} cheque(s) deposited, Rs ${incoming.depositCheques.reduce((s, c) => s + c.amount, 0).toLocaleString("en-PK")}` : null,
      ].filter(Boolean).join(" · ")) : outgoingNew ? (paidNow === 0 ? "Rs 0 (Full Credit)" : [
        outgoing.cashAmount > 0 ? `Cash Rs ${outgoing.cashAmount.toLocaleString("en-PK")}` : null,
        ...outgoing.bankLines.map((l) => `${d.banks.find((b) => b.id === l.bankId)?.name ?? "Bank"} Rs ${l.amount.toLocaleString("en-PK")}`),
        outgoing.forwardIds.length ? `${outgoing.forwardIds.length} cheque(s) forwarded from hand, Rs ${vaultAll.filter((c) => outgoing.forwardIds.includes(c.id)).reduce((s, c) => s + c.amount, 0).toLocaleString("en-PK")}` : null,
        outgoing.issuedCheques.length ? `${outgoing.issuedCheques.length} new cheque(s) written, Rs ${outgoing.issuedCheques.reduce((s, c) => s + c.amount, 0).toLocaleString("en-PK")}` : null,
      ].filter(Boolean).join(" · ")) : undefined],
      ["Status", asDraft ? "Draft (no ledger effect until posted)" : mode === "post" ? "Posting to ledgers now" : undefined],
      ["Method", showPay ? `${METHODS[method] ?? method}${method !== "cash" && bankName ? ` · ${bankName}` : ""}` : undefined],
      ["Particulars", payload.particulars], ["Remarks", payload.remarks],
    ];
    const confirmLabel = asDraft ? "Confirm & Save Draft" : mode === "post" ? "Confirm & Post" : initial ? "Confirm & Update" : "Confirm & Save";
    setPending({ rows, save, confirmLabel });
  };
  const [pending, setPending] = useState<{ rows: ConfirmRow[]; save: () => void; confirmLabel: string } | null>(null);

  const cap = (s: string) => s.trim().replace(/(^|\s)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
  const addCat = async () => {
    const name = await names.ask("New category", "e.g. Electricity Bill");
    if (name) {
      const created = addNamed("categories", cap(name));
      setCategoryId(created.id);
      const vk = resolveVehicleCategory(created.name);
      if (vk) setVehicleExpenseType(vk);
    }
  };

  return (
    <form onSubmit={submit} data-entry-form className="w-full min-w-0 space-y-4">
      {names.node}
      {draft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          <span className="font-medium">Unsaved entry found. Restore it?</span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={discardDraft}>Discard</Button>
            <Button type="button" size="sm" onClick={restoreDraft}>Restore</Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {(typeChoices ? typeChoices : type === "expense" || type === "salary" || type === "advance" ? (["expense", "salary", "advance"] as EntryType[]) : type === "sale" || type === "purchase" ? ([type, type === "sale" ? "purchase" : "sale"] as EntryType[]) : type === "inward" || type === "outward" ? ([type, type === "inward" ? "outward" : "inward"] as EntryType[]) : TYPE_ORDER.filter((t) => t === type)).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => { if (t !== type && !defaultAccountId) setAccountId(undefined); setType(t); setFormKey((k) => k + 1); }}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
              type === t
                ? t === "sale" ? "border-sale bg-sale text-sale-foreground"
                  : t === "purchase" ? "border-purchase bg-purchase text-purchase-foreground"
                  : ENTRY_TYPES[t].flow === "in"
                  ? "border-success bg-success text-success-foreground"
                  : ENTRY_TYPES[t].flow === "out"
                    ? "border-destructive bg-destructive text-destructive-foreground"
                    : "border-primary bg-primary text-primary-foreground"
                : t === "sale" ? "border-sale/40 bg-sale-soft text-sale hover:bg-sale-soft/70"
                  : t === "purchase" ? "border-purchase/40 bg-purchase-soft text-purchase hover:bg-purchase-soft/70"
                  : "bg-card text-muted-foreground hover:bg-secondary",
            )}
          >
            {ENTRY_TYPES[t].action ?? ENTRY_TYPES[t].label}
          </button>
        ))}
      </div>

      {type === "expense" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Scope:</span>
          <div className="inline-flex rounded-lg bg-muted p-1">
            <button
              type="button"
              onClick={() => { setExpenseScope("business"); setMeterId(""); }}
              className={cn("rounded-md px-3 py-1 text-xs font-medium transition", expenseScope === "business" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              Factory OpEx
            </button>
            <button
              type="button"
              onClick={() => { setExpenseScope("personal"); setMeterId(""); }}
              className={cn("rounded-md px-3 py-1 text-xs font-medium transition", expenseScope === "personal" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              Owner Drawings (Personal)
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {meta.party ? (
          <Field id="f-account" label={type === "salary" || type === "advance" ? "Worker" : "Account"} className="col-span-2">
            {type === "sale" ? <AccountSearch key={formKey} id="entry-account" value={accountId} accountType="buyer" onSelect={(a) => setAccountId(a.id)} />
              : type === "purchase" ? <AccountSearch key={formKey} id="entry-account" value={accountId} accountType="supplier" onSelect={(a) => setAccountId(a.id)} />
                : type === "salary" || type === "advance" ? <AccountSearch key={formKey} id="entry-account" value={accountId} accountType="worker" onSelect={(a) => setAccountId(a.id)} />
                  : <AccountSearch key={formKey} id="entry-account" value={accountId} excludeType="worker" onSelect={(a) => setAccountId(a.id)} />}
          </Field>
        ) : (
          <Field label="Category" className="col-span-2">
            <div className="flex gap-2">
              <NativeSelect value={categoryId} onChange={(e) => {
                const chosen = d.categories.find((c) => c.id === e.target.value);
                const name = chosen?.name.toLowerCase();
                if (name === "salary" || name === "advance") {
                  setType(name);
                  if (!defaultAccountId) setAccountId(undefined);
                  setFormKey((k) => k + 1);
                  toast(`Select the worker for this ${name}`);
                  return;
                }
                setCategoryId(e.target.value);
                setMeterId("");
                const vk = chosen ? resolveVehicleCategory(chosen.name) : null;
                if (vk) setVehicleExpenseType(vk);
              }}>
                <option value="">Select category…</option>
                {d.categories.filter((c) => c.selectable !== false).sort((a, b) => {
                  const defaults = ["Salary", "Advance", "Electricity Bill", "Gas Bill", "Water Bill", "Vehicle Fuel", "Vehicle Maintenance / Repair", "Grocery"];
                  const ai = defaults.indexOf(a.name), bi = defaults.indexOf(b.name);
                  return ai < 0 ? bi < 0 ? a.name.localeCompare(b.name) : 1 : bi < 0 ? -1 : ai - bi;
                }).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </NativeSelect>
              <Button type="button" variant="outline" size="sm" className="h-9" onClick={addCat}>+ New</Button>
            </div>
          </Field>
        )}

        {type === "expense" && utilityType && (
          <Field id="f-meter" label="Meter *" className="col-span-2">
            <div className="flex gap-2">
              <NativeSelect value={meterId} onChange={(e) => setMeterId(e.target.value)}>
                <option value="">Select Meter…</option>
                {filteredMeters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.meterNumber}) · {m.provider}
                  </option>
                ))}
              </NativeSelect>
              <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={openMeterModal}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Register New Meter
              </Button>
            </div>
          </Field>
        )}

        {type === "expense" && vehicleKind && (
          <>
            <Field id="f-vehicle" label="Vehicle *" className="col-span-2">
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
                onChange={(e) => setOdometerKm(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="e.g. 84520"
              />
            </Field>
          </>
        )}

        {type === "expense" && !utilityType && !vehicleKind && (
          <Field id="f-paidto" label="Pay To (Account, optional)" className="col-span-2">
            <AccountSearch key={formKey} id="entry-account" value={accountId} excludeType="worker" onSelect={(a) => setAccountId(a.id)} />
          </Field>
        )}

        {trade && (
          <Field id="f-material" label="Material *" className="col-span-2 sm:col-span-1">
            <div className="flex gap-2">
              <NativeSelect value={materialId} onChange={(e) => setMaterialId(e.target.value)}>
                <option value="">Select material…</option>
                {d.materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </NativeSelect>
              <Button type="button" variant="outline" size="sm" className="h-9" onClick={async () => {
                const name = await names.ask("New material", "e.g. Iron");
                if (name) setMaterialId(addMaterial(cap(name)).id);
              }}>+ New</Button>
            </div>
          </Field>
        )}
        {trade && (
          <Field id="f-weight" label="Weight (kg)">
            <Input inputMode="decimal" className="num text-right" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="e.g. 2000" />
            {wKg > 0 && <span className="text-right text-xs text-muted-foreground">= {fmtTon(wKg)}</span>}
          </Field>
        )}
        {trade && (
          <Field id="f-rate" label="Rate (Rs per kg)">
            <Input inputMode="decimal" className="num text-right" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="e.g. 142" />
          </Field>
        )}
        <Field id="f-amount" label={autoAmt || incomingAuto || outgoingAuto ? "Amount (auto)" : "Amount (Rs)"}>
          <Input id="entry-amount" inputMode="decimal" className="num text-right" readOnly={autoAmt || incomingAuto || outgoingAuto} value={autoAmt || incomingAuto || outgoingAuto ? String(amt) : amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="0" />
        </Field>
        {trade && !initial && (
          <Field id="f-saletype" label={type === "purchase" ? "Purchase Type *" : "Sale Type *"}>
            <NativeSelect value={payMode} onChange={(e) => setPayMode(e.target.value as "credit" | "net")}>
              <option value="" disabled>Select {type === "purchase" ? "purchase" : "sale"} type…</option>
              <option value="credit">{type === "purchase" ? "Credit Purchase (payable)" : "Credit Sale (receivable)"}</option>
              <option value="net">{type === "purchase" ? "Net Purchase (flexible payment)" : "Net Sale (flexible payment)"}</option>
            </NativeSelect>
          </Field>
        )}
      </div>

      {amt > 0 && <p className="-mt-2 text-right text-xs text-muted-foreground">{amountInWords(amt)}</p>}

      {showPay && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Field label="Payment Method">
            <NativeSelect value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
              <option value="">Select payment method…</option>
              {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </NativeSelect>
          </Field>
          {method === "cash" && (
            <Field label="Received By">
              <TitleInput value={receivedBy} onValueChange={setReceivedBy} placeholder="Name (optional)" />
            </Field>
          )}
          {method === "cheque" && (
            <Field label="Cheque No. (optional)">
              <Input value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} className="num" />
            </Field>
          )}
          {method !== "cash" && (
            <Field id="f-bank" label={isOutgoingFlow ? "Pay From Bank *" : "Bank Account *"} className="col-span-2">
              <div className="space-y-1.5">
                <div className="flex gap-2">
                  <NativeSelect value={bankId} onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith("pk:")) {
                      const name = v.slice(3);
                      const ex = liveBanks(getData()).find((b) => b.name === name);
                      const b = ex ?? addBank({ name, openingBalance: 0 });
                      setBankId(b.id); setBank(b.name); return;
                    }
                    setBankId(v); setBank(d.banks.find((b) => b.id === v)?.name ?? "");
                  }}>
                    <option value="" disabled>Select bank…</option>
                    {sortedBanks
                      .filter((b) => !isOutgoingFlow || b.id === bankId || !hideZeroBanks || fundBalance(d, b.id) !== 0)
                      .map((b) => {
                        const bal = fundBalance(d, b.id);
                        return (
                          <option key={b.id} value={b.id} className={isOutgoingFlow && bal === 0 ? "text-muted-foreground" : undefined}>
                            {isOutgoingFlow
                              ? `${b.name} — Rs ${bal.toLocaleString("en-PK")}`
                              : `${b.name}${b.accountNo ? ` · ${b.accountNo}` : ""}`}
                          </option>
                        );
                      })}
                    {!isOutgoingFlow && PK_BANKS.filter((n) => !liveBanks(d).some((b) => b.name === n)).map((n) => <option key={n} value={`pk:${n}`}>{n}</option>)}
                  </NativeSelect>
                  <Button type="button" variant="outline" size="sm" className="h-9" onClick={async () => {
                    const name = await names.ask("New bank account", "e.g. Meezan Bank");
                    if (name) { const b = addBank({ name: cap(name), openingBalance: 0 }); setBankId(b.id); setBank(b.name); }
                  }}>+ New</Button>
                </div>
                {isOutgoingFlow && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                    <input type="checkbox" checked={hideZeroBanks} onChange={(e) => setHideZeroBanks(e.target.checked)} className="rounded border-input" />
                    Hide 0 balance banks
                  </label>
                )}
              </div>
            </Field>
          )}
          {method === "online" && (
            <Field label="Transaction Reference (optional)">
              <Input value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
          )}
        </div>
      )}

      {incomingNew && <IncomingPaymentPanel value={incoming} onChange={setIncoming} banks={sortedBanks} />}
      {outgoingNew && <OutgoingPaymentPanel value={outgoing} onChange={setOutgoing} banks={sortedBanks} vault={vaultAll.filter((c) => c.status !== "forwarded" && c.status !== "settled")} partyName={(id) => d.accounts.find((a) => a.id === id)?.name ?? "—"} balanceOf={(id) => fundBalance(d, id)} />}

      {trade && payMode === "net" && (incomingNew || outgoingNew) && amt > 0 && (
        <div
          className={cn(
            "rounded-lg border px-3.5 py-2.5 text-xs font-medium",
            paidNow === 0 && "border-warning/50 bg-warning-soft text-foreground",
            paidNow > 0 && paidNow < amt && "border-primary/40 bg-accent text-foreground",
            Math.abs(paidNow - amt) <= 0.001 && "border-success/50 bg-success-soft text-success",
            paidNow > amt + 0.001 && "border-primary/50 bg-primary/10 text-foreground",
          )}
        >
          {paidNow === 0 && (
            <span>
              Credit Entry — Full amount of <strong className="num">Rs {amt.toLocaleString("en-PK")}</strong> will be added to Party Ledger balance.
            </span>
          )}
          {paidNow > 0 && paidNow < amt - 0.001 && (
            <span>
              Partial Payment — <strong className="num">Rs {paidNow.toLocaleString("en-PK")}</strong> paid via {paymentSourcesSummary}. Remaining balance of{" "}
              <strong className="num">Rs {(amt - paidNow).toLocaleString("en-PK")}</strong> will be added to Party Ledger.
            </span>
          )}
          {Math.abs(paidNow - amt) <= 0.001 && (
            <span>
              Full Payment — Invoice fully cleared via {paymentSourcesSummary}.
            </span>
          )}
          {paidNow > amt + 0.001 && (
            <span>
              Overpayment / Advance — <strong className="num">Rs {paidNow.toLocaleString("en-PK")}</strong> paid via {paymentSourcesSummary}. Excess{" "}
              <strong className="num">Rs {(paidNow - amt).toLocaleString("en-PK")}</strong> will be credited as Advance in Party Ledger.
            </span>
          )}
        </div>
      )}

      {!newPanel && (type === "inward" || type === "outward") && (
        <div className="min-w-0 space-y-2 rounded-lg border border-dashed p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold">{type === "inward" ? "Cheques Received" : "Forward Cheques"}</div>
              <div className="text-xs text-muted-foreground">Posted to party account only. Cash and bank balances are not affected.</div>
            </div>
            {type === "inward" && <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={addTpRow}>+ Add Cheque</Button>}
          </div>
          {type === "inward" && tpRows.map((c, i) => (
            <div key={c.id} className="min-w-0 space-y-2 rounded-md bg-secondary/40 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Cheque {i + 1}</span>
                <button type="button" aria-label="Remove cheque" className="rounded p-1 text-muted-foreground hover:text-destructive" onClick={() => setTpRows((r) => r.filter((x) => x.id !== c.id))}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input list="pk-banks" placeholder="Bank *" value={c.bank} onChange={(e) => setTp(c.id, { bank: e.target.value })} className="min-w-0" />
                <Input placeholder="Cheque #" value={c.chequeNo} onChange={(e) => setTp(c.id, { chequeNo: e.target.value })} className="num min-w-0" />
                <Input type="date" value={c.date} onChange={(e) => setTp(c.id, { date: e.target.value })} className="min-w-0" />
                <Input inputMode="decimal" placeholder="Amount *" className="num min-w-0 text-right" value={c.amount ? String(c.amount) : ""} onChange={(e) => setTp(c.id, { amount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
                <Input placeholder="Drawer (optional)" value={c.drawer ?? ""} onChange={(e) => setTp(c.id, { drawer: e.target.value })} className="col-span-2 min-w-0" />
              </div>
            </div>
          ))}
          {type === "inward" && <datalist id="pk-banks">{PK_BANKS.map((n) => <option key={n} value={n} />)}</datalist>}
          {type === "outward" && (vault.length === 0
            ? <p className="text-xs text-muted-foreground">No cheques in hand to forward.</p>
            : <div className="max-h-56 min-w-0 space-y-1 overflow-y-auto">{vault.map((c) => (
              <label key={c.id} className={cn("flex min-w-0 cursor-pointer items-center gap-2 rounded-md border p-2 text-sm", fwdIds.includes(c.id) && "border-primary bg-primary/10")}>
                <input type="checkbox" className="shrink-0" checked={fwdIds.includes(c.id)} onChange={(e) => setFwdIds((ids) => e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))} />
                <span className="min-w-0 flex-1 truncate">{c.bank}{c.chequeNo ? ` #${c.chequeNo}` : ""}</span>
                <span className="num shrink-0 font-semibold">Rs {c.amount.toLocaleString("en-PK")}</span>
              </label>
            ))}</div>)}
          {tpTotal > 0 && (
            <div className={cn("flex flex-wrap justify-between gap-2 text-xs", tpTotal > amt ? "text-destructive" : "text-muted-foreground")}>
              <span>{type === "inward" ? tpRows.length : fwdIds.length} cheque(s) · <b className="num">Rs {tpTotal.toLocaleString("en-PK")}</b></span>
              {showPay && ownAmt > 0 && <span>Remaining balance paid by {METHODS[method]}: <b className="num">Rs {ownAmt.toLocaleString("en-PK")}</b></span>}
              {!amt && <button type="button" className="underline" onClick={() => setAmount(String(tpTotal))}>Set as Total Amount</button>}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4">
        <Field label={trade ? "Remarks" : "Particulars"}>
          {trade ? <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks (optional)" /> : <TitleInput value={particulars} onValueChange={setParticulars} placeholder="Details / remarks" />}
        </Field>
      </div>

      <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
        {(onCancel || !initial) && (
          <div className="flex gap-2">
            {onCancel && <Button type="button" variant="ghost" className="flex-1 sm:flex-none" onClick={handleCancel}>Cancel</Button>}
            {!initial && <Button type="button" variant="ghost" className="flex-1 sm:flex-none" onClick={reset}>Clear</Button>}
          </div>
        )}
        <div className="flex gap-2">
          {!initial && <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={() => submit(undefined, "draft")}>Save as Draft</Button>}
          {initial?.draft && <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={() => submit(undefined, "post")}>Post to Ledgers</Button>}
          <Button type="submit" className="flex-1 sm:flex-none" variant={type === "sale" ? "sale" : type === "purchase" ? "purchase" : meta.flow === "in" ? "success" : meta.flow === "out" ? "destructive" : "default"}>
            {initial ? (initial.draft ? "Update Draft" : "Update") : "Save & Post"}
          </Button>
        </div>
      </div>

      <Dialog open={meterModalOpen} onOpenChange={setMeterModalOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Register New {utilityType === "electricity" ? "Electricity" : utilityType === "gas" ? "Gas" : "Water"} Meter ({meterScope === "factory" ? "Factory" : "Personal"})</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveNewMeter} className="space-y-3">
            <Field label="Meter Label *">
              <TitleInput value={newMeterLabel} onValueChange={setNewMeterLabel} placeholder="e.g. Main Shed Meter" />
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
              <Button type="button" variant="ghost" onClick={() => setMeterModalOpen(false)}>Cancel</Button>
              <Button type="submit">Save Meter</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmSave open={!!pending} title={initial ? `Update Voucher V-${initial.voucherNo}?` : `Save ${meta.label}?`} rows={pending?.rows ?? []}
        confirmLabel={pending?.confirmLabel ?? "Confirm & Save"}
        onCancel={() => setPending(null)}
        onConfirm={() => { const p = pending; setPending(null); p?.save(); }} />
    </form>
  );
}
