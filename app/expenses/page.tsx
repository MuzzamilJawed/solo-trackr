"use client";

import { Wallet, Pencil, Plus, PieChart as PieChartIcon, LineChart as LineChartIcon, CreditCard, ClipboardList, Inbox, Download, Trash2, X } from "lucide-react";

import { useState, useEffect, useCallback, useRef } from "react";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import PageHeader from "../components/PageHeader";
import SectionHeader from "../components/SectionHeader";
import { useChartTheme } from "../lib/chartTheme";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import BudgetPanel from "../components/BudgetPanel";
import LoadErrorBanner from "../components/LoadErrorBanner";
import { usePullRefresh } from "../lib/pullRefresh";
import {
  fetchExpenses, addExpense, updateExpense, deleteExpense, migrateLegacyExpenses,
  type Expense,
} from "../lib/expenses";
import { currencySymbol } from "../lib/currency";

const CATEGORIES = ["Food", "Transport", "Entertainment", "Utilities", "Healthcare", "Shopping", "Education", "Other"];
const PERIODS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
] as const;
const PERIOD_LABEL: Record<string, string> = { day: "last day", week: "last 7 days", month: "last month", year: "last year" };
const RS = currencySymbol("PKR");
const pkr = (n: number) => `${RS}${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
const pkrCompact = (n: number) => `${RS}${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n)}`;
const blankForm = () => ({
  description: "",
  amount: "",
  category: "Food",
  date: new Date().toISOString().split("T")[0],
  paymentMethod: "cash" as "cash" | "card" | "transfer" | "other",
  notes: "",
});

export default function ExpensesPage() {
  const { success, error, info } = useToast();
  const confirm = useConfirm();
  const ct = useChartTheme();
  // The add / edit form lives in a sheet so editing never jumps the page.
  const [showForm, setShowForm] = useState(false);
  const [activeSlice, setActiveSlice] = useState<number | null>(null);
  const descRef = useRef<HTMLInputElement>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [formData, setFormData] = useState({
    description: "",
    amount: "",
    category: "Food",
    date: new Date().toISOString().split("T")[0],
    paymentMethod: "cash" as "cash" | "card" | "transfer" | "other",
    notes: "",
  });
  const [filter, setFilter] = useState("all");
  const [timeRange, setTimeRange] = useState("month"); // day, week, month, year
  const [editingId, setEditingId] = useState<string | null>(null);

  const [loadFailed, setLoadFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  // Inline form errors, shown under the field (no toast that hides behind the sheet).
  const [formErrors, setFormErrors] = useState<{ description?: string; amount?: string }>({});

  // Expenses live in the account. The first load after this change also moves any
  // expenses still sitting in this browser's localStorage up to the account.
  const load = useCallback(async () => {
    let res = await fetchExpenses();
    if (!res.failed && res.data.length === 0 && (await migrateLegacyExpenses()) > 0) {
      res = await fetchExpenses();
      if (!res.failed) info(`Moved ${res.data.length} expenses from this device to your account`);
    }
    setLoadFailed(res.failed);
    if (!res.failed) setExpenses(res.data);
    setLoaded(true);
  }, [info]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  usePullRefresh(load);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const amountNum = parseFloat(formData.amount);
    const errs: { description?: string; amount?: string } = {};
    if (!formData.description.trim()) errs.description = "Say what it was for, e.g. Groceries";
    if (!formData.amount) errs.amount = "Enter the amount";
    else if (!Number.isFinite(amountNum) || amountNum <= 0) errs.amount = "Amount must be more than 0";
    if (errs.description || errs.amount) {
      setFormErrors(errs);
      (errs.description ? descRef.current : document.getElementById("exp-amount") as HTMLInputElement | null)?.focus();
      return;
    }

    const input = {
      description: formData.description.trim(),
      amount: amountNum,
      category: formData.category,
      date: formData.date,
      paymentMethod: formData.paymentMethod,
      notes: formData.notes.trim() || undefined,
    };

    setSaving(true);
    const res = editingId ? await updateExpense(editingId, input) : await addExpense(input);
    setSaving(false);
    if (res.error || !res.expense) {
      error(res.error || "Couldn't save the expense");
      return; // keep the form filled so nothing typed is lost
    }
    const saved = res.expense;

    if (editingId) {
      setExpenses(expenses.map((exp) => (exp.id === editingId ? saved : exp)));
      setEditingId(null);
      success(`"${saved.description}" updated`);
    } else {
      setExpenses([saved, ...expenses]);
      success(`Expense added — ${pkr(amountNum)}`);
    }

    setFormData(blankForm());
    setShowForm(false);
  };

  const handleEditExpense = (expense: Expense) => {
    setFormErrors({});
    setEditingId(expense.id);
    setFormData({
      description: expense.description,
      amount: expense.amount.toString(),
      category: expense.category,
      date: expense.date,
      paymentMethod: expense.paymentMethod,
      notes: expense.notes || "",
    });
    setShowForm(true);
  };

  const openAdd = () => {
    setFormErrors({});
    setEditingId(null);
    setFormData(blankForm());
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setFormData(blankForm());
  };

  const handleDeleteExpense = async (id: string) => {
    const removed = expenses.find((exp) => exp.id === id);
    if (!(await confirm({
      title: "Delete this expense?",
      message: removed ? `"${removed.description}" will be removed.` : undefined,
      destructive: true,
    }))) return;
    if (!(await deleteExpense(id))) { error("Couldn't delete that expense"); return; }
    setExpenses(expenses.filter((exp) => exp.id !== id));
    info(`"${removed?.description ?? 'Expense'}" deleted`);
  };

  const getDateRange = () => {
    const now = new Date();
    const start = new Date();

    switch (timeRange) {
      case "day":
        start.setDate(now.getDate() - 1);
        break;
      case "week":
        start.setDate(now.getDate() - 7);
        break;
      case "month":
        start.setMonth(now.getMonth() - 1);
        break;
      case "year":
        start.setFullYear(now.getFullYear() - 1);
        break;
    }

    return start;
  };

  // Expenses in the selected period (all categories) — used for the category
  // counts; the category filter then narrows it for everything else.
  const startDate = getDateRange();
  const periodExpenses = expenses.filter((exp) => new Date(exp.date) >= startDate);
  const filteredExpenses = periodExpenses.filter((exp) => filter === "all" || exp.category === filter);

  const totalExpenses = filteredExpenses.reduce((sum, exp) => sum + exp.amount, 0);
  const avgExpense = filteredExpenses.length > 0 ? totalExpenses / filteredExpenses.length : 0;

  // Prepare data for charts
  const categoryData = CATEGORIES.map((cat) => ({
    name: cat,
    value: filteredExpenses
      .filter((exp) => exp.category === cat)
      .reduce((sum, exp) => sum + exp.amount, 0),
  })).filter((item) => item.value > 0);

  const dailyData: Record<string, number> = {};
  filteredExpenses.forEach((exp) => {
    const date = exp.date;
    dailyData[date] = (dailyData[date] || 0) + exp.amount;
  });

  const lineChartData = Object.entries(dailyData)
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, amount]) => ({
      date: new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      amount,
    }));

  const paymentMethodData = ["cash", "card", "transfer", "other"].map((method) => ({
    name: method.charAt(0).toUpperCase() + method.slice(1),
    value: filteredExpenses
      .filter((exp) => exp.paymentMethod === method)
      .reduce((sum, exp) => sum + exp.amount, 0),
  })).filter((item) => item.value > 0);

  const exportCsv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [["Date", "Description", "Category", "Amount", "Payment method", "Notes"], ...[...filteredExpenses]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(e => [e.date, e.description, e.category, e.amount, e.paymentMethod, e.notes ?? ""])];
    // BOM so Excel reads UTF-8 correctly.
    const blob = new Blob([String.fromCharCode(0xFEFF) + rows.map(r => r.map(q).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expenses-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    success(`Exported ${filteredExpenses.length} expense${filteredExpenses.length === 1 ? "" : "s"}`);
  };


  // Sheet: Escape closes it; the description field gets focus when it opens.
  useEffect(() => {
    if (!showForm) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeForm(); };
    document.addEventListener("keydown", onKey);
    const id = window.setTimeout(() => descRef.current?.focus(), 30);
    return () => { document.removeEventListener("keydown", onKey); window.clearTimeout(id); };
  }, [showForm]);

  const catColor = (cat: string) => ct.series[Math.max(0, CATEGORIES.indexOf(cat)) % ct.series.length];
  const categoryTotal = categoryData.reduce((a, d) => a + d.value, 0);
  const topCategory = categoryData.reduce<{ name: string; value: number } | null>((best, d) => (!best || d.value > best.value ? d : best), null);
  const active = activeSlice != null ? categoryData[activeSlice] : undefined;
  const labelClass = "block text-sm font-medium text-fg-2 mb-1.5";
  const fmtDay = (d: string, year = false) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });
  const sortedExpenses = [...filteredExpenses].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const chartEmpty = (h: number, text: string) => (
    <div className="card-empty flex flex-col items-center justify-center text-center gap-3 px-4" style={{ height: h }}>
      <p className="text-sm text-fg-muted">{text}</p>
      <button type="button" onClick={openAdd} className="btn btn-secondary btn-sm min-h-11 sm:min-h-9"><Plus className="w-4 h-4" aria-hidden /> Add expense</button>
    </div>
  );

  return (
    <div className="min-h-[calc(100dvh_-_var(--tabbar-h,0px))] text-fg">
      <PageHeader
        title="Expenses"
        icon={<Wallet />}
        subtitle=""
        actions={
          // Icon-only on phones so the title keeps its width (same as Portfolio's Add trade).
          <button type="button" onClick={openAdd} className="btn btn-primary min-h-11 min-w-11 px-0 sm:px-4" aria-label="Add expense" title="Add expense">
            <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden /> <span className="hidden sm:inline">Add expense</span>
          </button>
        }
      >
        <div className="segmented" role="group" aria-label="Time period">
          {PERIODS.map((p) => (
            <button key={p.value} type="button" aria-pressed={timeRange === p.value} onClick={() => setTimeRange(p.value)} className="min-h-11 sm:min-h-9">
              {p.label}
            </button>
          ))}
        </div>
      </PageHeader>

      <main className="page-shell mx-auto p-4 sm:p-8 space-y-6 sm:space-y-8">
        {loadFailed && <LoadErrorBanner hasData={expenses.length > 0} what="your expenses" onRetry={load} />}

        {!loaded ? (
          /* First load: placeholders shaped like the page, not "Rs 0" and empty charts. */
          <div className="space-y-4 sm:space-y-6" aria-busy="true" aria-label="Loading expenses">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className={`card p-4 sm:p-6 space-y-3 ${i === 2 ? "col-span-2 sm:col-span-1" : ""}`}>
                  <div className="h-3 w-20 rounded bg-zinc-100 dark:bg-white/5 animate-pulse" />
                  <div className="h-7 w-28 max-w-full rounded-md bg-zinc-100 dark:bg-white/5 animate-pulse" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
              {[0, 1].map((i) => <div key={i} className="card h-[300px] animate-pulse" />)}
            </div>
          </div>
        ) : periodExpenses.length === 0 && !loadFailed ? (
          /* Nothing in this period: one clear call to action instead of four empty charts. */
          <section className="card-empty px-6 py-12 sm:py-16 flex flex-col items-center text-center" aria-label="No expenses">
            <span className="grid place-items-center w-14 h-14 rounded-2xl bg-accent/10 text-accent mb-4">
              <Wallet className="w-7 h-7" strokeWidth={1.75} aria-hidden />
            </span>
            <h2 className="section-title text-fg">No expenses in the {PERIOD_LABEL[timeRange]}</h2>
            <p className="page-subtitle mt-1.5 max-w-sm">
              {expenses.length > 0
                ? `You have ${expenses.length} older expense${expenses.length === 1 ? "" : "s"} — pick a longer period above, or add a new one.`
                : "Add what you spend and see it broken down by category, day and payment method."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={openAdd} className="btn btn-primary btn-lg"><Plus className="w-4 h-4" aria-hidden /> Add expense</button>
              {expenses.length > 0 && timeRange !== "year" && (
                <button type="button" onClick={() => setTimeRange("year")} className="btn btn-secondary btn-lg">Show last year</button>
              )}
            </div>
          </section>
        ) : (<>
        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="card p-4 sm:p-6 min-w-0">
            <p className="eyebrow mb-1">Total spent</p>
            <p className="kpi-value num text-fg truncate" title={pkr(totalExpenses)}>{pkr(totalExpenses)}</p>
            <p className="text-xs text-fg-muted mt-1.5"><span className="num">{filteredExpenses.length}</span> transaction{filteredExpenses.length === 1 ? "" : "s"} · {PERIOD_LABEL[timeRange]}</p>
          </div>
          <div className="card p-4 sm:p-6 min-w-0">
            <p className="eyebrow mb-1">Average</p>
            <p className="kpi-value num text-fg truncate" title={pkr(avgExpense)}>{pkr(avgExpense)}</p>
            <p className="text-xs text-fg-muted mt-1.5">Per transaction</p>
          </div>
          <div className="card p-4 sm:p-6 min-w-0 col-span-2 sm:col-span-1">
            <p className="eyebrow mb-1">Top category</p>
            {topCategory ? (
              <>
                <p className="kpi-value text-fg truncate flex items-center gap-2">
                  <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: catColor(topCategory.name) }} aria-hidden />
                  <span className="truncate">{topCategory.name}</span>
                </p>
                <p className="text-xs text-fg-muted mt-1.5"><span className="num">{pkr(topCategory.value)}</span> · <span className="num">{categoryTotal > 0 ? Math.round((topCategory.value / categoryTotal) * 100) : 0}%</span> of spending</p>
              </>
            ) : <p className="kpi-value num text-fg-subtle">—</p>}
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <section className="card p-4 sm:p-6 min-w-0" aria-label="Spending by category">
            <SectionHeader as="h2" title="By category" icon={<PieChartIcon />} subtitle="PKR, selected period" />
            {categoryData.length === 0 ? chartEmpty(260, "No spending in this period yet.") : (
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-center">
                <div className="relative h-[220px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="50%"
                        innerRadius="60%" outerRadius="90%" paddingAngle={2} stroke="none"
                        onClick={(_: unknown, i: number) => setActiveSlice((cur) => (cur === i ? null : i))}
                      >
                        {categoryData.map((d, i) => (
                          <Cell key={d.name} fill={catColor(d.name)} opacity={activeSlice == null || activeSlice === i ? 1 : 0.35} style={{ cursor: "pointer", transition: "opacity .2s" }} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={ct.tooltip} itemStyle={{ color: ct.tooltip.color }} formatter={(v: unknown) => pkr(Number(v))} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-10">
                    <span className="eyebrow truncate max-w-full">{active ? active.name : "Total"}</span>
                    <span className="num text-base sm:text-lg font-bold text-fg">{pkrCompact(active ? active.value : categoryTotal)}</span>
                  </div>
                </div>
                <ul className="space-y-1 min-w-0">
                  {categoryData.map((d, i) => (
                    <li key={d.name}>
                      <button
                        type="button"
                        onClick={() => setActiveSlice((cur) => (cur === i ? null : i))}
                        aria-pressed={activeSlice === i}
                        className={`w-full min-h-11 flex items-center justify-between gap-2 px-2.5 rounded-xl text-left transition-colors ${activeSlice === i ? "bg-zinc-100 dark:bg-white/[0.06]" : "hover:bg-zinc-50 dark:hover:bg-white/[0.03]"}`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: catColor(d.name) }} aria-hidden />
                          <span className="text-sm font-medium truncate">{d.name}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="num text-sm font-semibold">{pkr(d.value)}</span>
                          <span className="num text-xs text-fg-muted ml-2">{categoryTotal > 0 ? ((d.value / categoryTotal) * 100).toFixed(1) : "0.0"}%</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="card p-4 sm:p-6 min-w-0" aria-label="Daily spending trend">
            <SectionHeader as="h2" title="Daily trend" icon={<LineChartIcon />} subtitle="Spent per day, PKR" />
            {lineChartData.length === 0 ? chartEmpty(240, "Your daily spending will chart here.") : (
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={lineChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                  <XAxis dataKey="date" tick={ct.tick} axisLine={false} tickLine={false} minTickGap={24} />
                  <YAxis tick={ct.tick} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => pkrCompact(Number(v))} />
                  <Tooltip contentStyle={ct.tooltip} itemStyle={{ color: ct.tooltip.color }} labelStyle={{ color: ct.tooltip.color }} formatter={(v: unknown) => [pkr(Number(v)), "Spent"]} />
                  <Line type="monotone" dataKey="amount" stroke={ct.accent} strokeWidth={2.5} dot={{ fill: ct.accent, r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </section>
        </div>

        {/* Expense list */}
        <section className="card p-4 sm:p-6" aria-label="Recent expenses">
          <SectionHeader
            title="Recent expenses"
            icon={<ClipboardList />}
            right={
              <button type="button" onClick={exportCsv} disabled={filteredExpenses.length === 0} className="btn-icon disabled:opacity-40 disabled:pointer-events-none" aria-label="Export these expenses as CSV" title="Export CSV">
                <Download aria-hidden />
              </button>
            }
          />
          {/* Category filter — counts are for the selected period. */}
          {/* Wraps on phones instead of scrolling behind an edge. */}
          <div className="mb-4">
            <div className="segmented flex-wrap" role="group" aria-label="Filter by category">
              <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")} className="min-h-11 sm:min-h-9">
                All <span className="num">{periodExpenses.length}</span>
              </button>
              {CATEGORIES.map((cat) => {
                const count = periodExpenses.filter((exp) => exp.category === cat).length;
                if (count === 0 && filter !== cat) return null;
                return (
                  <button key={cat} type="button" aria-pressed={filter === cat} onClick={() => setFilter(cat)} className="min-h-11 sm:min-h-9">
                    {cat} <span className="num">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="card-empty py-12 px-4 flex flex-col items-center text-center gap-3">
              <Inbox className="w-9 h-9 text-fg-subtle" strokeWidth={1.5} aria-hidden />
              <p className="text-sm text-fg-muted">No expenses in this period.</p>
              <button type="button" onClick={openAdd} className="btn btn-primary btn-lg"><Plus className="w-4 h-4" aria-hidden /> Add expense</button>
            </div>
          ) : (
            <>
              {/* Phones: compact rows */}
              <ul className="sm:hidden divide-y divide-zinc-100 dark:divide-white/5 -mx-1">
                {sortedExpenses.map((exp) => (
                  <li key={exp.id} className="flex items-center gap-2 py-2.5 px-1">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-fg truncate">{exp.description}</p>
                      <p className="text-xs text-fg-muted mt-0.5 truncate">
                        <span className="inline-block w-2 h-2 rounded-sm mr-1.5 align-middle" style={{ background: catColor(exp.category) }} aria-hidden />
                        {exp.category} · {fmtDay(exp.date)} · <span className="capitalize">{exp.paymentMethod}</span>
                      </p>
                    </div>
                    <span className="num text-sm font-semibold shrink-0">{pkr(exp.amount)}</span>
                    <button type="button" onClick={() => handleEditExpense(exp)} className="btn-icon" aria-label={`Edit ${exp.description}`} title="Edit expense"><Pencil aria-hidden /></button>
                    <button type="button" onClick={() => handleDeleteExpense(exp.id)} className="btn-icon hover:!text-red-600 hover:!bg-red-500/10" aria-label={`Delete ${exp.description}`} title="Delete expense"><Trash2 aria-hidden /></button>
                  </li>
                ))}
              </ul>

              <div className="hidden sm:block table-scroll -mx-4 sm:-mx-6">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th>Category</th>
                      <th className="num">Amount</th>
                      <th>Date</th>
                      <th className="hidden md:table-cell">Method</th>
                      <th className="text-right pr-8 lg:pr-4"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedExpenses.map((exp) => (
                      <tr key={exp.id}>
                        <td className="font-medium text-fg">{exp.description}</td>
                        <td>
                          <span className="inline-flex items-center gap-1.5 text-fg-2">
                            <span className="w-2 h-2 rounded-sm" style={{ background: catColor(exp.category) }} aria-hidden />{exp.category}
                          </span>
                        </td>
                        <td className="num font-semibold whitespace-nowrap">{pkr(exp.amount)}</td>
                        <td className="text-fg-muted whitespace-nowrap">{fmtDay(exp.date, true)}</td>
                        <td className="hidden md:table-cell text-fg-muted capitalize">{exp.paymentMethod}</td>
                        <td className="text-right whitespace-nowrap pr-8 lg:pr-4">
                          <div className="inline-flex items-center gap-0.5">
                            <button type="button" onClick={() => handleEditExpense(exp)} className="btn-icon" aria-label={`Edit ${exp.description}`} title="Edit expense"><Pencil aria-hidden /></button>
                            <button type="button" onClick={() => handleDeleteExpense(exp.id)} className="btn-icon hover:!text-red-600 hover:!bg-red-500/10" aria-label={`Delete ${exp.description}`} title="Delete expense"><Trash2 aria-hidden /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
        </>)}

        {loaded && (periodExpenses.length === 0 && !loadFailed ? (
          <BudgetPanel expenses={expenses} categories={CATEGORIES} />
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-start">
          <section className="card p-4 sm:p-6 min-w-0" aria-label="Spending by payment method">
            <SectionHeader as="h2" title="By payment method" icon={<CreditCard />} subtitle="PKR, selected period" />
            {paymentMethodData.length === 0 ? chartEmpty(200, "No payments in this period.") : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={paymentMethodData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                  <XAxis dataKey="name" tick={ct.tick} axisLine={false} tickLine={false} />
                  <YAxis tick={ct.tick} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => pkrCompact(Number(v))} />
                  <Tooltip contentStyle={ct.tooltip} itemStyle={{ color: ct.tooltip.color }} labelStyle={{ color: ct.tooltip.color }} cursor={{ fill: ct.grid }} formatter={(v: unknown) => [pkr(Number(v)), "Spent"]} />
                  <Bar dataKey="value" fill={ct.accent} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </section>

          <BudgetPanel expenses={expenses} categories={CATEGORIES} />
        </div>
        ))}
      </main>

      {/* Add / edit sheet: bottom sheet on phones, centred dialog from sm. */}
      {showForm && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
          <button type="button" aria-label="Close" tabIndex={-1} onClick={closeForm} className="absolute inset-0 bg-black/40 backdrop-blur-[2px] cursor-default" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="expense-form-title"
            className="card-float relative w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-b-none sm:rounded-b-2xl p-4 sm:p-6 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 id="expense-form-title" className="section-title text-fg flex items-center gap-2">
                {editingId ? <Pencil className="w-[18px] h-[18px] text-accent" aria-hidden /> : <Plus className="w-[18px] h-[18px] text-accent" aria-hidden />}
                {editingId ? "Edit expense" : "Add expense"}
              </h2>
              <button type="button" onClick={closeForm} className="btn btn-ghost min-h-11 min-w-11 px-0" aria-label="Close form"><X className="w-5 h-5" aria-hidden /></button>
            </div>
            <form onSubmit={handleAddExpense} className="space-y-4">
              <div>
                <label htmlFor="exp-desc" className={labelClass}>Description</label>
                <input ref={descRef} id="exp-desc" type="text" value={formData.description} onChange={(e) => { setFormData({ ...formData, description: e.target.value }); setFormErrors((f) => ({ ...f, description: undefined })); }} placeholder="e.g. Lunch at café" aria-invalid={!!formErrors.description} aria-describedby={formErrors.description ? "exp-desc-err" : undefined} className={`field ${formErrors.description ? "!border-red-500" : ""}`} />
                {formErrors.description && <p id="exp-desc-err" role="alert" className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">{formErrors.description}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="exp-amount" className={labelClass}>Amount (PKR)</label>
                  <input id="exp-amount" type="number" inputMode="decimal" value={formData.amount} onChange={(e) => { setFormData({ ...formData, amount: e.target.value }); setFormErrors((f) => ({ ...f, amount: undefined })); }} placeholder="0" step="0.01" min="0" aria-invalid={!!formErrors.amount} aria-describedby={formErrors.amount ? "exp-amount-err" : undefined} className={`field num ${formErrors.amount ? "!border-red-500" : ""}`} />
                  {formErrors.amount && <p id="exp-amount-err" role="alert" className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">{formErrors.amount}</p>}
                </div>
                <div>
                  <label htmlFor="exp-date" className={labelClass}>Date</label>
                  <input id="exp-date" type="date" value={formData.date} onChange={(e) => setFormData({ ...formData, date: e.target.value })} className="field" />
                </div>
                <div>
                  <label htmlFor="exp-category" className={labelClass}>Category</label>
                  <select id="exp-category" value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })} className="field">
                    {CATEGORIES.map((cat) => (<option key={cat} value={cat}>{cat}</option>))}
                  </select>
                </div>
                <div>
                  <label htmlFor="exp-method" className={labelClass}>Payment method</label>
                  <select id="exp-method" value={formData.paymentMethod} onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value as "cash" | "card" | "transfer" | "other" })} className="field">
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="transfer">Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="exp-notes" className={labelClass}>Notes (optional)</label>
                <textarea id="exp-notes" value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} placeholder="Add any notes…" className="field py-2.5 resize-none" rows={2} />
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                <button type="button" onClick={closeForm} className="btn btn-secondary btn-lg">Cancel</button>
                <button type="submit" disabled={saving} className="btn btn-primary btn-lg">
                  {saving ? "Saving…" : editingId ? "Save changes" : "Add expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
