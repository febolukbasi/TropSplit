/* ==========================================================
   TropSplit — split group costs
   Everything is saved in this browser (localStorage).
   ========================================================== */
(() => {
  "use strict";
  const C = window.TropCore;

  /* ---------- Settings ---------- */
  const STORAGE_KEY = "tropsplit.v1";
  const TRALLY_URL = "https://febolukbasi.github.io/Trally/";
  const TRAVELTROPIA_URL = "https://febolukbasi.github.io/TravelTropia/";
  const RATES_API = "https://open.er-api.com/v6/latest/";
  const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "BGN", "TRY", "ISK",
    "JPY", "CNY", "HKD", "SGD", "KRW", "THB", "VND", "IDR", "MYR", "PHP", "INR", "AED", "ILS", "EGP", "MAD", "ZAR",
    "CAD", "MXN", "BRL", "ARS", "CLP", "COP", "PEN", "AUD", "NZD"];
  const CATEGORIES = {
    food: ["Food & drinks", "🍽️"], stay: ["Stay", "🛏️"], transport: ["Transport", "🚆"], activities: ["Activities", "🎟️"],
    groceries: ["Groceries", "🛒"], shopping: ["Shopping", "🛍️"], other: ["Other", "📌"],
  };
  const AV_COLORS = ["#2D6A5C", "#C26A4A", "#4E79A7", "#8A6BB8", "#B08A2E", "#3F8F8A", "#B5536F", "#5C7A3A"];

  const $ = (id) => document.getElementById(id);
  // Hosted inside a sandboxed frame (e.g. a claude.ai artifact): no outside fetches, no long share links, theme set by the host
  const FRAMED = (() => { try { return window.top !== window.self; } catch (e) { return true; } })();
  let hostDownloads = null;
  try { if (window.claude && typeof window.claude.use === "function") window.claude.use("downloads").then((d) => { hostDownloads = d; }).catch(() => {}); } catch (e) {}
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const curName = (() => { let dn = null; try { dn = new Intl.DisplayNames(["en"], { type: "currency" }); } catch (e) {} return (c) => { try { return dn ? dn.of(c) : c; } catch (e) { return c; } }; })();

  /* ---------- State ---------- */
  let state = load();
  let filter = "";
  let editing = null;      // expense being edited (or null for new)
  let lastDeleted = null;  // for undo

  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch (e) {}
    if (!s || typeof s !== "object") s = {};
    if (!s.groups || typeof s.groups !== "object") s.groups = {};
    Object.values(s.groups).forEach(normalizeGroup);
    if (!s.groups[s.activeId]) s.activeId = Object.keys(s.groups)[0] || null;
    if (!["auto", "light", "dark"].includes(s.theme)) s.theme = "auto";
    if (!s.rates || typeof s.rates !== "object") s.rates = {};
    return s;
  }
  function normalizeGroup(g) {
    g.id = g.id || uid();
    g.name = String(g.name || "Untitled group").slice(0, 60);
    g.currency = CURRENCIES.includes(g.currency) || /^[A-Z]{3}$/.test(g.currency) ? g.currency : "EUR";
    g.members = Array.isArray(g.members) ? g.members.filter((m) => m && m.id).map((m) => ({ id: String(m.id), name: String(m.name || "?").slice(0, 40) })) : [];
    g.expenses = Array.isArray(g.expenses) ? g.expenses.filter((e) => e && e.id && Number(e.amount) > 0) : [];
    g.created = g.created || Date.now();
    return g;
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { toast("Couldn't save in this browser (storage blocked or full). Use Import / export → Back up."); }
  }
  const group = () => state.groups[state.activeId] || null;
  const member = (g, id) => g.members.find((m) => m.id === id);
  const nameOf = (g, id) => (member(g, id) || { name: "Removed person" }).name;
  const colorOf = (g, id) => AV_COLORS[Math.max(0, g.members.findIndex((m) => m.id === id)) % AV_COLORS.length];
  const avatar = (g, id) => `<span class="av" style="background:${colorOf(g, id)}" aria-hidden="true">${esc((nameOf(g, id).trim()[0] || "?").toUpperCase())}</span>`;

  /* ---------- Money formatting ---------- */
  function money(minor, cur, opts) {
    const v = C.fromMinor(minor, cur);
    try {
      return new Intl.NumberFormat("en", { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", ...(opts || {}) }).format(v);
    } catch (e) { return v.toFixed(C.decimals(cur)) + " " + cur; }
  }
  const moneyAmt = (amount, cur) => money(C.toMinor(amount, cur), cur);
  const plain = (minor, cur) => C.fromMinor(minor, cur).toFixed(C.decimals(cur));

  /* ---------- Theme ---------- */
  const ICONS = {
    auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  };
  const THEME_NAME = { auto: "Match system", light: "Light", dark: "Dark" };
  function applyTheme() {
    if (FRAMED) { $("themeBtn").hidden = true; return; }
    if (state.theme === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = state.theme;
    $("themeBtn").innerHTML = ICONS[state.theme];
    $("themeBtn").title = "Theme: " + THEME_NAME[state.theme];
    $("themeBtn").setAttribute("aria-label", $("themeBtn").title);
  }
  $("themeBtn").addEventListener("click", () => {
    state.theme = { auto: "light", light: "dark", dark: "auto" }[state.theme];
    applyTheme(); save(); toast("Theme: " + THEME_NAME[state.theme]);
  });

  /* ==========================================================
     RENDER
     ========================================================== */
  function render() {
    const g = group();
    $("welcome").hidden = !!g;
    $("groupView").hidden = !g;
    $("groupSwitch").hidden = !g;
    document.querySelectorAll("[data-needs-group]").forEach((b) => { b.disabled = !g; });
    if (!g) { document.title = "TropSplit — split group costs"; return; }
    document.title = `${g.name} · TropSplit`;

    // group switcher
    const groups = Object.values(state.groups).sort((a, b) => b.created - a.created);
    $("groupSelect").innerHTML = groups.map((x) => `<option value="${esc(x.id)}" ${x.id === g.id ? "selected" : ""}>${esc(x.name)}</option>`).join("") +
      `<option value="__new">+ New group…</option>`;

    $("groupName").textContent = g.name;
    const n = g.members.length;
    $("groupMeta").textContent = `${n} ${n === 1 ? "person" : "people"} · amounts settled in ${g.currency} (${curName(g.currency)})`;

    const { byMember, spent } = C.balances(g);
    const nets = {}; Object.keys(byMember).forEach((id) => { nets[id] = byMember[id].net; });
    const payments = C.settle(nets);
    const realExp = g.expenses.filter((e) => e.kind !== "transfer");
    const open = payments.reduce((s, p) => s + p.amount, 0);
    $("stats").innerHTML = [
      ["Total spent", money(spent, g.currency)],
      ["Per person", n ? money(Math.round(spent / n), g.currency) : "—"],
      ["Expenses", String(realExp.length)],
      ["Still to settle", open ? money(open, g.currency) : "All square"],
    ].map(([k, v]) => `<div class="stat"><div class="k">${k}</div><div class="v">${esc(v)}</div></div>`).join("");

    renderExpenses(g);
    renderPeople(g, byMember);
    renderBalances(g, byMember);
    renderSettle(g, payments);
  }

  function renderExpenses(g) {
    const el = $("expenseList");
    if (!g.members.length) {
      el.innerHTML = `<div class="empty"><p>Start by adding the people in this group.</p><button class="btn btn-ghost" type="button" data-act="focus-person">Add people</button></div>`;
      return;
    }
    if (!g.expenses.length) {
      el.innerHTML = `<div class="empty"><p>No expenses yet. Add the first one — a dinner, a ticket, a taxi.</p><button class="btn btn-primary" type="button" data-act="add-expense">+ Add expense</button></div>`;
      return;
    }
    const q = filter.trim().toLowerCase();
    const list = g.expenses
      .filter((e) => !q || [e.title, nameOf(g, e.paidBy), (CATEGORIES[e.category] || [""])[0], e.currency].join(" ").toLowerCase().includes(q))
      .sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.created - a.created);
    if (!list.length) { el.innerHTML = `<div class="empty"><p>Nothing matches “${esc(filter)}”.</p></div>`; return; }
    let html = "", lastDay = null;
    list.forEach((e) => {
      if (e.date !== lastDay) { lastDay = e.date; html += `<div class="day">${esc(fmtDate(e.date))}</div>`; }
      const conv = C.convertedMinor(e, g.currency);
      const foreign = e.currency !== g.currency;
      const amt = `<div class="exp-a">${esc(moneyAmt(e.amount, e.currency))}${foreign ? `<small>≈ ${esc(money(conv, g.currency))}</small>` : ""}</div>`;
      if (e.kind === "transfer") {
        const to = (e.split.members || [])[0];
        html += `<button class="exp" type="button" data-edit="${esc(e.id)}"><span class="exp-ico transfer" aria-hidden="true">⇄</span>
          <span><span class="exp-t" style="display:block">${esc(nameOf(g, e.paidBy))} paid ${esc(nameOf(g, to))}</span><span class="exp-s" style="display:block">Payment</span></span>${amt}</button>`;
      } else {
        const cat = CATEGORIES[e.category] || CATEGORIES.other;
        const ids = Object.keys(C.expenseShares(e, g.currency).shares);
        const forWho = ids.length === g.members.length ? "everyone" : ids.length <= 3 ? ids.map((id) => nameOf(g, id)).join(", ") : `${ids.length} people`;
        html += `<button class="exp" type="button" data-edit="${esc(e.id)}"><span class="exp-ico" aria-hidden="true">${cat[1]}</span>
          <span><span class="exp-t" style="display:block">${esc(e.title)}</span><span class="exp-s" style="display:block">${esc(nameOf(g, e.paidBy))} paid · for ${esc(forWho)}</span></span>${amt}</button>`;
      }
    });
    el.innerHTML = html;
  }

  function fmtDate(iso) {
    if (!iso) return "No date";
    const d = new Date(iso + "T12:00:00");
    if (isNaN(d)) return iso;
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  }

  function renderPeople(g) {
    $("people").innerHTML = g.members.map((m) =>
      `<li class="chip">${avatar(g, m.id)}<span>${esc(m.name)}</span>
        <button type="button" data-rename="${esc(m.id)}" title="Rename ${esc(m.name)}" aria-label="Rename ${esc(m.name)}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>
        <button type="button" data-remove="${esc(m.id)}" title="Remove ${esc(m.name)}" aria-label="Remove ${esc(m.name)}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`).join("") ||
      `<li class="small" style="padding:4px 8px">No one yet.</li>`;
  }

  function renderBalances(g, byMember) {
    if (!g.members.length) { $("balances").innerHTML = `<p class="pad small" style="margin:0">Balances appear once people are added.</p>`; return; }
    const max = Math.max(1, ...g.members.map((m) => Math.abs(byMember[m.id].net)));
    $("balances").innerHTML = g.members.map((m) => {
      const b = byMember[m.id];
      const cls = b.net > 0 ? "pos" : b.net < 0 ? "neg" : "";
      const label = b.net > 0 ? "gets back " : b.net < 0 ? "owes " : "";
      const w = (Math.abs(b.net) / max) * 50;
      return `<div class="bal"><div class="bal-name">${avatar(g, m.id)}<span>${esc(m.name)}</span></div>
        <div class="bal-v ${cls}">${b.net ? `<span class="sr">${label}</span>${b.net > 0 ? "+" : "−"}${esc(money(Math.abs(b.net), g.currency))}` : "settled"}</div>
        <div class="bal-bar" aria-hidden="true">${cls ? `<i class="${cls}" style="width:${w}%"></i>` : ""}</div>
        <div class="bal-sub">Paid ${esc(money(b.paid, g.currency))} · share ${esc(money(b.owed, g.currency))}</div></div>`;
    }).join("");
  }

  function renderSettle(g, payments) {
    if (!g.expenses.length) { $("settle").innerHTML = `<p class="pad small" style="margin:0">Add expenses to see who owes whom.</p>`; return; }
    if (!payments.length) { $("settle").innerHTML = `<div class="square"><span aria-hidden="true">✓</span> Everyone is square.</div>`; return; }
    $("settle").innerHTML = payments.map((p, i) =>
      `<div class="pay">${avatar(g, p.from)}<div class="pay-t"><b>${esc(nameOf(g, p.from))}</b> pays <b>${esc(nameOf(g, p.to))}</b><span class="pay-amt">${esc(money(p.amount, g.currency))}</span></div>
       <button class="btn btn-ghost btn-sm" type="button" data-paid="${i}" title="Record this payment">Mark paid</button></div>`).join("");
    $("settle").dataset.payments = JSON.stringify(payments);
  }

  /* ==========================================================
     GROUPS & PEOPLE
     ========================================================== */
  function currencyOptions(sel) {
    return CURRENCIES.map((c) => `<option value="${c}" ${c === sel ? "selected" : ""}>${c} — ${esc(curName(c))}</option>`).join("");
  }

  async function newGroup() {
    const res = await modal({
      title: "New group",
      body: `<div class="field"><label for="mName">Name</label><input id="mName" class="input" maxlength="60" placeholder="e.g. Lisbon trip, Friday dinner" required></div>
             <div class="field"><label for="mCur">Settle in</label><select id="mCur" class="select">${currencyOptions(lastCurrency())}</select>
             <span class="small">Expenses can be in any currency; balances are shown in this one.</span></div>
             <div class="field"><label for="mPeople">People <span class="muted">(optional, comma-separated)</span></label><input id="mPeople" class="input" placeholder="Ana, Ben, Cem"></div>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Create group", value: "ok", primary: true }],
      validate: () => ($("mName").value.trim() ? "" : "Give the group a name."),
      read: () => ({ name: $("mName").value.trim(), cur: $("mCur").value, people: $("mPeople").value }),
    });
    if (!res) return;
    const g = normalizeGroup({ id: uid(), name: res.name, currency: res.cur, members: [], expenses: [], created: Date.now() });
    splitNames(res.people).forEach((n) => addMember(g, n, true));
    state.groups[g.id] = g; state.activeId = g.id;
    save(); render();
    if (!g.members.length) setTimeout(() => $("personInput").focus(), 50);
  }
  const splitNames = (s) => String(s || "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  function lastCurrency() { const g = group(); return g ? g.currency : "EUR"; }

  function addMember(g, name, quiet) {
    name = name.trim().slice(0, 40);
    if (!name) return false;
    if (g.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) { if (!quiet) toast(`${name} is already in this group.`); return false; }
    g.members.push({ id: uid(), name });
    return true;
  }

  $("addPersonForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const g = group(); if (!g) return;
    const names = splitNames($("personInput").value);
    let added = 0; names.forEach((n) => { if (addMember(g, n)) added++; });
    if (added) { $("personInput").value = ""; save(); render(); $("personInput").focus(); }
  });

  async function editGroup() {
    const g = group(); if (!g) return;
    const res = await modal({
      title: "Edit group",
      body: `<div class="field"><label for="mName">Name</label><input id="mName" class="input" maxlength="60" value="${esc(g.name)}"></div>
             <div class="field"><label for="mCur">Settle in</label><select id="mCur" class="select">${currencyOptions(g.currency)}</select></div>
             <div class="rate-row" id="mRateRow" hidden><label for="mRate" id="mRateLbl"></label><input id="mRate" class="input num input-sm" inputmode="decimal"><span id="mRateCur"></span>
               <button class="btn btn-ghost btn-sm" type="button" id="mFetch">Use today's rate</button></div>
             <p class="small" id="mRateNote" hidden>Expenses already logged are converted with this rate.</p>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Save", value: "ok", primary: true }],
      onOpen: () => {
        const upd = () => {
          const to = $("mCur").value, need = to !== g.currency && g.expenses.length > 0;
          $("mRateRow").hidden = $("mRateNote").hidden = !need;
          if (need) {
            $("mRateLbl").textContent = `1 ${g.currency} =`; $("mRateCur").textContent = to;
            const known = state.rates[`${g.currency}>${to}`];
            $("mRate").value = known ? String(known) : "";
          }
        };
        $("mCur").addEventListener("change", upd);
        if (FRAMED) $("mFetch").hidden = true;
        $("mFetch").addEventListener("click", async () => {
          const r = await fetchRate(g.currency, $("mCur").value);
          if (r) $("mRate").value = String(r);
        });
        upd();
      },
      validate: () => {
        if (!$("mName").value.trim()) return "Give the group a name.";
        if (!$("mRateRow").hidden && !(C.parseAmount($("mRate").value) > 0)) return "Enter the exchange rate to convert existing expenses.";
        return "";
      },
      read: () => ({ name: $("mName").value.trim(), cur: $("mCur").value, rate: C.parseAmount($("mRate").value) }),
    });
    if (!res) return;
    g.name = res.name.slice(0, 60);
    if (res.cur !== g.currency) {
      // every rate is "settle currency per 1 unit": multiply by old→new
      g.expenses.forEach((e) => {
        if (e.currency === res.cur) e.rate = 1;
        else e.rate = roundRate((e.currency === g.currency ? 1 : Number(e.rate) || 0) * (res.rate || 0));
      });
      if (res.rate > 0) state.rates[`${g.currency}>${res.cur}`] = res.rate;
      g.currency = res.cur;
    }
    save(); render(); toast("Group updated.");
  }
  const roundRate = (r) => Number(Number(r).toPrecision(8));

  async function deleteGroup() {
    const g = group(); if (!g) return;
    const ok = await modal({
      title: `Delete “${g.name}”?`,
      body: `<p>This removes the group, its ${g.members.length} people and ${g.expenses.length} expenses from this browser. Download a backup first if you might need it.</p>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Delete group", value: "ok", danger: true }],
    });
    if (!ok) return;
    delete state.groups[g.id];
    state.activeId = Object.keys(state.groups)[0] || null;
    save(); render(); toast("Group deleted.");
  }

  async function renameMember(id) {
    const g = group(), m = member(g, id); if (!m) return;
    const res = await modal({
      title: "Rename",
      body: `<div class="field"><label for="mName">Name</label><input id="mName" class="input" maxlength="40" value="${esc(m.name)}"></div>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Save", value: "ok", primary: true }],
      validate: () => {
        const v = $("mName").value.trim();
        if (!v) return "Enter a name.";
        if (g.members.some((x) => x.id !== id && x.name.toLowerCase() === v.toLowerCase())) return "Someone in this group already has that name.";
        return "";
      },
      read: () => $("mName").value.trim(),
    });
    if (!res) return;
    m.name = res; save(); render();
  }

  function removeMember(id) {
    const g = group();
    const used = g.expenses.some((e) => e.paidBy === id || Object.keys(C.expenseShares(e, g.currency).shares).includes(id));
    if (used) return toast(`${nameOf(g, id)} is part of expenses. Edit or delete those first.`);
    g.members = g.members.filter((m) => m.id !== id);
    save(); render();
  }

  /* ==========================================================
     EXPENSE DIALOG
     ========================================================== */
  const dlg = $("expenseDialog");
  $("fCurrency").innerHTML = CURRENCIES.map((c) => `<option value="${c}">${c}</option>`).join("");
  $("fCategory").innerHTML = Object.keys(CATEGORIES).map((k) => `<option value="${k}">${CATEGORIES[k][1]} ${CATEGORIES[k][0]}</option>`).join("");

  const kind = () => document.querySelector('input[name="kind"]:checked').value;
  const mode = () => document.querySelector('input[name="mode"]:checked').value;
  const setRadio = (name, v) => { const r = document.querySelector(`input[name="${name}"][value="${v}"]`); if (r) r.checked = true; };

  function openExpense(exp, preset) {
    const g = group(); if (!g) return;
    if (g.members.length < 1) { toast("Add people to the group first."); $("personInput").focus(); return; }
    editing = exp || null;
    const e = exp || {
      kind: "expense", title: "", amount: "", currency: lastUsedCurrency(g), rate: "",
      paidBy: g.members[0].id, date: todayISO(), category: "food",
      split: { mode: "equal", members: g.members.map((m) => m.id) }, ...(preset || {}),
    };
    $("expDlgTitle").textContent = exp ? (e.kind === "transfer" ? "Edit payment" : "Edit expense") : (e.kind === "transfer" ? "Record payment" : "Add expense");
    setRadio("kind", e.kind || "expense");
    $("fTitle").value = e.title || "";
    $("fAmount").value = e.amount === "" ? "" : formatInput(e.amount, e.currency);
    ensureCurrencyOption(e.currency);
    $("fCurrency").value = e.currency;
    $("fRate").value = e.currency !== g.currency ? String(e.rate || state.rates[`${e.currency}>${g.currency}`] || "") : "";
    const opts = g.members.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
    $("fPaidBy").innerHTML = opts; $("fTo").innerHTML = opts;
    $("fPaidBy").value = member(g, e.paidBy) ? e.paidBy : g.members[0].id;
    $("fTo").value = (e.kind === "transfer" && (e.split.members || [])[0]) || (g.members.find((m) => m.id !== $("fPaidBy").value) || g.members[0]).id;
    $("fCategory").value = CATEGORIES[e.category] ? e.category : "other";
    $("fDate").value = e.date || todayISO();
    setRadio("mode", e.kind === "transfer" ? "equal" : e.split.mode || "equal");
    buildSplitRows(e.kind === "transfer" ? { mode: "equal", members: g.members.map((m) => m.id) } : e.split);
    $("deleteExpenseBtn").hidden = !exp;
    $("formError").textContent = "";
    dlg.querySelectorAll(".invalid").forEach((x) => x.classList.remove("invalid"));
    syncKind(); syncRate(); updateSplitNote();
    dlg.showModal();
    setTimeout(() => (e.kind === "transfer" ? $("fAmount") : $("fTitle")).focus(), 30);
  }
  function ensureCurrencyOption(c) {
    if (![...$("fCurrency").options].some((o) => o.value === c)) $("fCurrency").insertAdjacentHTML("beforeend", `<option value="${esc(c)}">${esc(c)}</option>`);
  }
  function lastUsedCurrency(g) {
    const last = g.expenses.slice().sort((a, b) => b.created - a.created)[0];
    return last ? last.currency : g.currency;
  }
  const formatInput = (n, cur) => Number(n).toFixed(C.decimals(cur));

  function buildSplitRows(split) {
    const g = group();
    const m = mode();
    const inSet = (id) => {
      if (split.mode === "equal") return (split.members || []).includes(id);
      if (split.mode === "shares") return Number((split.weights || {})[id]) > 0;
      if (split.mode === "exact") return Number((split.exact || {})[id]) > 0;
      return true;
    };
    // switching to "exact" with an amount entered: start from an equal split
    const prefill = {};
    if (m === "exact" && split.mode !== "exact" && $("fAmount").value) {
      const cur = $("fCurrency").value, amt = C.parseAmount($("fAmount").value);
      const ids = g.members.map((p) => p.id).filter(inSet);
      if (amt > 0 && ids.length) C.splitMinor(C.toMinor(amt, cur), ids.map(() => 1)).forEach((v, i) => { prefill[ids[i]] = formatInput(C.fromMinor(v, cur), cur); });
    }
    $("splitRows").innerHTML = g.members.map((p) => {
      let input = "";
      if (m === "shares") {
        const w = split.mode === "shares" ? (split.weights || {})[p.id] || 0 : inSet(p.id) ? 1 : 0;
        input = `<input class="input num" data-w="${esc(p.id)}" inputmode="decimal" value="${esc(w)}" aria-label="Shares for ${esc(p.name)}">`;
      } else if (m === "exact") {
        const v = split.mode === "exact" ? (split.exact || {})[p.id] || "" : prefill[p.id] || "";
        input = `<input class="input num" data-x="${esc(p.id)}" inputmode="decimal" value="${esc(v)}" placeholder="0.00" aria-label="Amount for ${esc(p.name)}">`;
      }
      const check = m === "equal" ? `<input type="checkbox" data-c="${esc(p.id)}" ${inSet(p.id) ? "checked" : ""}>` : "";
      return `<div class="srow ${m === "equal" ? "no-input" : ""}"><label>${check}${avatar(g, p.id)}<span>${esc(p.name)}</span></label>${input}<span class="share" data-s="${esc(p.id)}"></span></div>`;
    }).join("");
  }

  // read the split currently shown in the dialog
  function readSplit() {
    const m = mode();
    if (m === "equal") return { mode: "equal", members: [...$("splitRows").querySelectorAll("[data-c]")].filter((c) => c.checked).map((c) => c.dataset.c) };
    if (m === "shares") {
      const weights = {};
      $("splitRows").querySelectorAll("[data-w]").forEach((i) => { const v = C.parseAmount(i.value); if (v > 0) weights[i.dataset.w] = v; });
      return { mode: "shares", weights };
    }
    const exact = {};
    $("splitRows").querySelectorAll("[data-x]").forEach((i) => { const v = C.parseAmount(i.value); if (v > 0) exact[i.dataset.x] = v; });
    return { mode: "exact", exact };
  }

  function draft() {
    const g = group();
    const cur = $("fCurrency").value;
    const amount = C.parseAmount($("fAmount").value);
    const rate = cur === g.currency ? 1 : C.parseAmount($("fRate").value);
    return { cur, amount, rate };
  }

  function updateSplitNote() {
    const g = group(); if (!g || kind() === "transfer") return;
    const { cur, amount, rate } = draft();
    const split = readSplit();
    const note = $("splitNote"); note.classList.remove("bad");
    $("splitRows").querySelectorAll("[data-s]").forEach((s) => { s.textContent = ""; });
    if (split.mode === "exact") {
      const sum = Object.values(split.exact).reduce((s, v) => s + C.toMinor(v, cur), 0);
      if (!(amount > 0)) { note.textContent = `Entered ${money(sum, cur)} so far.`; return; }
      const gap = C.exactGap(amount, cur, split.exact);
      note.textContent = gap === 0 ? `Adds up to ${money(sum, cur)}. ✓` : gap > 0 ? `${money(gap, cur)} left to assign (of ${moneyAmt(amount, cur)}).` : `${money(-gap, cur)} too much (total is ${moneyAmt(amount, cur)}).`;
      if (gap !== 0) note.classList.add("bad");
    }
    if (!(amount > 0) || !(rate > 0)) { if (split.mode !== "exact") note.textContent = ""; return; }
    if (split.mode === "exact" && C.exactGap(amount, cur, split.exact) !== 0) return;
    const { shares } = C.expenseShares({ amount, currency: cur, rate, split }, g.currency);
    Object.keys(shares).forEach((id) => {
      const s = $("splitRows").querySelector(`[data-s="${CSS.escape(id)}"]`);
      if (s) s.textContent = money(shares[id], g.currency);
    });
    const ppl = Object.keys(shares).length;
    if (split.mode !== "exact") note.textContent = ppl ? `Split between ${ppl} ${ppl === 1 ? "person" : "people"}.` : "Pick at least one person.";
    if (!ppl) note.classList.add("bad");
  }

  function syncKind() {
    const t = kind() === "transfer";
    dlg.querySelectorAll('[data-for="expense"]').forEach((x) => { x.hidden = t; });
    dlg.querySelectorAll('[data-for="transfer"]').forEach((x) => { x.hidden = !t; });
    $("paidByLabel").textContent = t ? "From" : "Paid by";
    if (!editing) $("expDlgTitle").textContent = t ? "Record payment" : "Add expense";
  }

  function syncRate() {
    const g = group(), cur = $("fCurrency").value;
    const foreign = cur !== g.currency;
    $("rateRow").hidden = !foreign;
    if (foreign) {
      $("rateLabel").textContent = `1 ${cur} =`;
      $("rateCur").textContent = g.currency;
      if (!$("fRate").value) { const k = state.rates[`${cur}>${g.currency}`]; if (k) $("fRate").value = String(k); }
      const { amount, rate } = draft();
      $("rateHint").textContent = amount > 0 && rate > 0 ? `≈ ${money(C.toMinor(amount * rate, g.currency), g.currency)}` : "";
    }
  }

  dlg.addEventListener("input", (e) => {
    if (e.target.matches(".invalid")) e.target.classList.remove("invalid");
    if (e.target.id === "fAmount" || e.target.id === "fRate") syncRate();
    updateSplitNote();
  });
  dlg.addEventListener("change", (e) => {
    const t = e.target;
    if (t.name === "kind") { syncKind(); updateSplitNote(); }
    if (t.name === "mode") {
      // carry the current selection over to the new mode
      const prev = readSplitFromRows();
      buildSplitRows(prev); updateSplitNote();
    }
    if (t.id === "fCurrency") { $("fRate").value = ""; syncRate(); updateSplitNote(); }
    if (t.matches("[data-c]")) updateSplitNote();
  });
  // who is currently selected, whatever the mode shown
  function readSplitFromRows() {
    const rows = $("splitRows");
    const ids = [];
    rows.querySelectorAll("[data-c]").forEach((c) => { if (c.checked) ids.push(c.dataset.c); });
    rows.querySelectorAll("[data-w]").forEach((i) => { if (C.parseAmount(i.value) > 0) ids.push(i.dataset.w); });
    rows.querySelectorAll("[data-x]").forEach((i) => { if (C.parseAmount(i.value) > 0) ids.push(i.dataset.x); });
    return { mode: "equal", members: ids.length ? ids : group().members.map((m) => m.id) };
  }
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  $("fetchRateBtn").addEventListener("click", async () => {
    const g = group();
    const r = await fetchRate($("fCurrency").value, g.currency);
    if (r) { $("fRate").value = String(r); syncRate(); updateSplitNote(); }
  });

  $("expenseForm").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const g = group();
    const err = (msg, el) => { $("formError").textContent = msg; if (el) { el.classList.add("invalid"); el.focus(); } return false; };
    $("formError").textContent = "";
    const k = kind();
    const { cur, amount, rate } = draft();
    const title = $("fTitle").value.trim();
    if (k === "expense" && !title) return err("Add a short description.", $("fTitle"));
    if (!(amount > 0)) return err("Enter an amount above zero.", $("fAmount"));
    if (C.toMinor(amount, cur) <= 0) return err(`That amount is too small for ${cur}.`, $("fAmount"));
    if (amount > 1e9) return err("That amount is too large.", $("fAmount"));
    if (cur !== g.currency && !(rate > 0)) return err(`Enter the exchange rate from ${cur} to ${g.currency}.`, $("fRate"));
    let split;
    const paidBy = $("fPaidBy").value;
    if (k === "transfer") {
      const to = $("fTo").value;
      if (to === paidBy) return err("A payment needs two different people.", $("fTo"));
      split = { mode: "equal", members: [to] };
    } else {
      split = readSplit();
      if (split.mode === "equal" && !split.members.length) return err("Pick at least one person to split with.");
      if (split.mode === "shares" && !Object.keys(split.weights).length) return err("Give at least one person a share.");
      if (split.mode === "exact") {
        if (!Object.keys(split.exact).length) return err("Enter who paid how much.");
        const gap = C.exactGap(amount, cur, split.exact);
        if (gap !== 0) return err(gap > 0 ? `The amounts are ${money(gap, cur)} short of the total.` : `The amounts are ${money(-gap, cur)} over the total.`);
      }
    }
    const exp = {
      id: editing ? editing.id : uid(), created: editing ? editing.created : Date.now(),
      kind: k, title: k === "transfer" ? "Payment" : title.slice(0, 80),
      amount: C.fromMinor(C.toMinor(amount, cur), cur), currency: cur, rate: cur === g.currency ? 1 : roundRate(rate),
      paidBy, date: $("fDate").value || todayISO(), category: k === "transfer" ? "other" : $("fCategory").value, split,
    };
    if (cur !== g.currency) state.rates[`${cur}>${g.currency}`] = exp.rate;
    if (editing) g.expenses[g.expenses.findIndex((x) => x.id === editing.id)] = exp;
    else g.expenses.push(exp);
    save(); dlg.close(); render();
    toast(editing ? "Saved." : k === "transfer" ? "Payment recorded." : "Expense added.");
    editing = null;
  });

  $("deleteExpenseBtn").addEventListener("click", () => {
    const g = group(); if (!editing) return;
    const i = g.expenses.findIndex((x) => x.id === editing.id);
    if (i < 0) return;
    lastDeleted = { groupId: g.id, exp: g.expenses[i] };
    g.expenses.splice(i, 1);
    editing = null; save(); dlg.close(); render();
    toast("Deleted.", { label: "Undo", fn: undoDelete });
  });
  function undoDelete() {
    if (!lastDeleted || !state.groups[lastDeleted.groupId]) return;
    state.groups[lastDeleted.groupId].expenses.push(lastDeleted.exp);
    lastDeleted = null; save(); render(); toast("Restored.");
  }
  dlg.addEventListener("close", () => { editing = null; });

  /* ---------- Exchange rates ---------- */
  async function fetchRate(from, to) {
    if (from === to) return 1;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(RATES_API + encodeURIComponent(from), { signal: ctl.signal });
      clearTimeout(t);
      const d = await r.json();
      const v = d && d.rates && d.rates[to];
      if (!v) throw new Error("no rate");
      const rate = roundRate(v);
      state.rates[`${from}>${to}`] = rate; save();
      toast(`1 ${from} = ${rate} ${to} (today's rate).`);
      return rate;
    } catch (e) {
      toast("Couldn't get today's rate. Enter it by hand.");
      return null;
    }
  }

  /* ==========================================================
     EXPORTS
     ========================================================== */
  async function download(filename, content, type) {
    if (hostDownloads) {
      try { await hostDownloads.save({ filename, data: content }); return true; }
      catch (e) { if (!e || e.code !== "declined") toast("Couldn't save the file here."); return false; }
    }
    const blob = new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    return true;
  }
  const slug = (s) => (s || "group").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "group";

  function expenseNote(g, e) {
    const ids = Object.keys(C.expenseShares(e, g.currency).shares);
    const parts = [`Paid by ${nameOf(g, e.paidBy)}`, `Split: ${ids.map((id) => nameOf(g, id)).join(", ")}`];
    if (e.currency !== g.currency) parts.push(`${moneyAmt(e.amount, e.currency)} at ${e.rate}`);
    if (e.date) parts.push(e.date);
    return parts.join(" · ");
  }

  function summaryText(g) {
    const { byMember, spent } = C.balances(g);
    const pays = C.settle(C.netsOf(g));
    const L = [`${g.name} — TropSplit`, `Total spent: ${money(spent, g.currency)} (${g.members.length} people)`, ""];
    L.push("Balances:");
    g.members.forEach((m) => {
      const n = byMember[m.id].net;
      L.push(`  ${m.name}: ${n > 0 ? "gets back " + money(n, g.currency) : n < 0 ? "owes " + money(-n, g.currency) : "settled"}`);
    });
    L.push("", "To settle up:");
    if (!pays.length) L.push("  Everyone is square.");
    pays.forEach((p) => L.push(`  ${nameOf(g, p.from)} → ${nameOf(g, p.to)}: ${money(p.amount, g.currency)}`));
    return L.join("\n");
  }

  /** A Trally backup file with this group as one list (Trally → Import → this file → Add lists). */
  function trallyBackup(g) {
    const items = g.expenses.filter((e) => e.kind !== "transfer")
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.created - b.created)
      .map((e) => ({
        id: uid(), created: e.created || Date.now(), name: e.title,
        link: "", price: C.fromMinor(C.convertedMinor(e, g.currency), g.currency), qty: 1,
        category: (CATEGORIES[e.category] || CATEGORIES.other)[0], status: "bought", notes: expenseNote(g, e),
      }));
    const list = {
      id: "tropsplit-" + g.id, name: `${g.name} (TropSplit)`, created: Date.now(), items,
      settings: { currency: g.currency, tax: 0, shipping: 0, discount: 0, budget: 0, excludeMaybe: false },
      notepad: summaryText(g), notepadInPdf: true,
    };
    return { lists: { [list.id]: list }, activeId: list.id };
  }

  async function sendToTrally() {
    const g = group(); if (!g) return;
    if (!g.expenses.some((e) => e.kind !== "transfer")) return toast("Add an expense first.");
    const backup = trallyBackup(g);
    const sameOrigin = (() => { try { return new URL(TRALLY_URL).origin === location.origin; } catch (e) { return false; } })();
    if (sameOrigin) {
      const choice = await modal({
        title: "Send to Trally",
        body: `<p>Adds “${esc(g.name)} (TropSplit)” as a list in Trally, with each expense in ${esc(g.currency)} and the settle-up summary in its notes. Sending again updates that list.</p>
               <p class="small">If Trally is already open in another tab, reload it after sending.</p>`,
        buttons: [{ label: "Cancel", value: null }, { label: "Download file instead", value: "file" }, { label: "Send and open Trally", value: "send", primary: true }],
      });
      if (!choice) return;
      if (choice === "send") {
        try {
          const cur = JSON.parse(localStorage.getItem("trally.v1") || "null") || {};
          if (!cur.lists || typeof cur.lists !== "object") cur.lists = {};
          Object.assign(cur.lists, backup.lists);
          cur.activeId = backup.activeId;
          localStorage.setItem("trally.v1", JSON.stringify(cur));
          window.open(TRALLY_URL, "_blank", "noopener");
          toast("Sent to Trally.");
          return;
        } catch (e) { toast("Couldn't write to Trally here — downloading a file instead."); }
      }
    }
    const ok = await download(`${slug(g.name)}-trally.json`, JSON.stringify(backup, null, 2), "application/json");
    if (ok && !sameOrigin) {
      modal({
        title: "Trally file downloaded",
        body: `<p>Open <a href="${TRALLY_URL}" target="_blank" rel="noopener">Trally</a>, choose <b>Import</b>, pick the downloaded file and choose <b>Add lists</b>.</p>`,
        buttons: [{ label: "Done", value: "ok", primary: true }],
      });
    }
  }

  async function exportCSV() {
    const g = group(); if (!g) return;
    if (!g.expenses.length) return toast("Nothing to export yet.");
    const q = (v) => { let s = String(v == null ? "" : v); if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && isNaN(Number(s)))) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const head = ["Date", "Item", "Category", "Paid by", "Split between", "Original", "Currency", "Rate", `Price (${g.currency})`, "Notes",
      ...g.members.map((m) => `Share: ${m.name}`)];
    const lines = [head.map(q).join(",")];
    g.expenses.slice().sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.created - b.created).forEach((e) => {
      const { total, shares } = C.expenseShares(e, g.currency);
      const t = e.kind === "transfer";
      lines.push([e.date, t ? `Payment to ${nameOf(g, (e.split.members || [])[0])}` : e.title, t ? "Payment" : (CATEGORIES[e.category] || CATEGORIES.other)[0],
        nameOf(g, e.paidBy), Object.keys(shares).map((id) => nameOf(g, id)).join("; "), Number(e.amount).toFixed(C.decimals(e.currency)), e.currency,
        e.rate, plain(total, g.currency), t ? "Settle-up payment" : "",
        ...g.members.map((m) => (shares[m.id] ? plain(shares[m.id], g.currency) : ""))].map(q).join(","));
    });
    const { byMember } = C.balances(g);
    lines.push("", [q("Balance (+ gets back, − owes)"), ...Array(9).fill('""'), ...g.members.map((m) => q(plain(byMember[m.id].net, g.currency)))].join(","));
    if (await download(`${slug(g.name)}-${todayISO()}.csv`, "\uFEFF" + lines.join("\r\n"), "text/csv;charset=utf-8")) toast("CSV downloaded — opens in Excel, Numbers or Google Sheets.");
  }

  async function copyText(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg); }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); toast(okMsg); } catch (e2) { toast("Copying isn't allowed here."); }
      ta.remove();
    }
  }

  /* ---------- Share link (group packed into the URL hash) ---------- */
  const b64url = (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
  function shareLink() {
    const g = group(); if (!g) return;
    const packed = { v: 1, g: { id: g.id, name: g.name, currency: g.currency, members: g.members, expenses: g.expenses, created: g.created } };
    const url = location.href.split("#")[0] + "#g=" + b64url(JSON.stringify(packed));
    copyText(url, url.length > 8000 ? "Link copied — it's long, so some chat apps may cut it off. A backup file is safer." : "Link copied. Anyone who opens it gets a copy of this group.");
  }
  async function readShareHash() {
    const m = location.hash.match(/^#g=([A-Za-z0-9_-]+)$/);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    let g;
    try { g = JSON.parse(unb64url(m[1])).g; } catch (e) { return toast("That share link is damaged."); }
    if (!g || !Array.isArray(g.members)) return toast("That share link is damaged.");
    g = normalizeGroup(g);
    const existing = state.groups[g.id];
    const choice = await modal({
      title: `Open “${g.name}”?`,
      body: `<p>Someone shared a group with ${g.members.length} people and ${g.expenses.length} expenses. ${existing ? "You already have a copy of it." : ""}</p>`,
      buttons: [{ label: "Cancel", value: null }, ...(existing ? [{ label: "Keep both", value: "copy" }, { label: "Replace my copy", value: "replace", primary: true }] : [{ label: "Add group", value: "replace", primary: true }])],
    });
    if (!choice) return;
    if (choice === "copy") { g.id = uid(); g.name += " (shared)"; }
    g.created = Date.now();
    state.groups[g.id] = g; state.activeId = g.id; save(); render(); toast("Group added.");
  }

  /* ---------- Backup / restore ---------- */
  async function backupAll() {
    if (!Object.keys(state.groups).length) return toast("Nothing to back up yet.");
    if (await download(`tropsplit-backup-${todayISO()}.json`, JSON.stringify({ app: "TropSplit", version: 1, groups: state.groups, activeId: state.activeId, rates: state.rates }, null, 2), "application/json")) toast("Backup downloaded.");
  }
  $("importFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    let d;
    try { d = JSON.parse(await f.text()); } catch (err) { return toast("That file isn't valid JSON."); }
    if (d && d.lists && !d.groups) return toast("That's a Trally file — open it in Trally instead.");
    if (!d || !d.groups || typeof d.groups !== "object") return toast("That isn't a TropSplit backup.");
    const groups = Object.values(d.groups).filter((g) => g && typeof g === "object").map(normalizeGroup);
    if (!groups.length) return toast("That backup has no groups.");
    const choice = await modal({
      title: "Restore backup?",
      body: `<p>The file has ${groups.length} group${groups.length === 1 ? "" : "s"}. Add them next to your current groups, or replace everything?</p>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Replace all", value: "replace", danger: true }, { label: "Add groups", value: "add", primary: true }],
    });
    if (!choice) return;
    if (choice === "replace") state.groups = {};
    groups.forEach((g) => { if (state.groups[g.id]) g.id = uid(); state.groups[g.id] = g; });
    if (d.rates && typeof d.rates === "object") state.rates = { ...d.rates, ...state.rates };
    state.activeId = groups[0].id; save(); render(); toast("Backup restored.");
  });

  /* ---------- Import from TravelTropia (same site → shared browser storage) ---------- */
  const TT_CUR = { "€": "EUR", "$": "USD", "£": "GBP", "¥": "JPY", "CHF": "CHF", "kr": "SEK" };
  function travelTropiaTrips() {
    const out = [], seen = new Set();
    let keys = [];
    try { keys = Object.keys(localStorage).filter((k) => /^traveltropia\.(v1|acct\.|cloud\.)/.test(k)); } catch (e) { return out; }
    keys.forEach((k) => {
      let db; try { db = JSON.parse(localStorage.getItem(k)); } catch (e) { return; }
      if (!db || !Array.isArray(db.trips)) return;
      const me = (db.profile && db.profile.name) || "You";
      const cur = TT_CUR[String((db.settings && db.settings.currency) || "€").trim()] || "EUR";
      db.trips.forEach((t) => {
        if (!t || seen.has(t.id)) return;
        seen.add(t.id);
        const people = (Array.isArray(t.group) && t.group.length ? t.group : [{ me: true }]).map((p) => (p.me ? me : String(p.name || "Guest")));
        out.push({ id: t.id, title: String(t.title || "Trip"), start: t.start, people, me, cur, expenses: Array.isArray(t.expenses) ? t.expenses : [] });
      });
    });
    return out;
  }
  async function importTravelTropia() {
    const trips = travelTropiaTrips();
    if (!trips.length) {
      const sameSite = location.hostname === new URL(TRAVELTROPIA_URL).hostname;
      return modal({
        title: "Import from TravelTropia",
        body: sameSite
          ? `<p>No TravelTropia trips found in this browser. Plan a trip in <a href="${TRAVELTROPIA_URL}" target="_blank" rel="noopener">TravelTropia</a> first (on this device and browser), then come back.</p>`
          : `<p>TropSplit reads your trips straight from TravelTropia when both run on the same site. Open TropSplit from <b>febolukbasi.github.io/TropSplit</b> to import trips.</p>`,
        buttons: [{ label: "OK", value: "ok", primary: true }],
      });
    }
    const res = await modal({
      title: "Import from TravelTropia",
      body: `<p>Pick a trip. Its travellers become the group, and any expenses logged in TravelTropia come along (split equally).</p>
        <div class="pick-list">${trips.map((t, i) => `<label><input type="radio" name="ttTrip" value="${i}" ${i === 0 ? "checked" : ""}>
          <span><b>${esc(t.title)}</b><br><span class="small">${t.people.length} ${t.people.length === 1 ? "person" : "people"}${t.start ? " · " + esc(fmtDate(String(t.start).slice(0, 10))) : ""} · ${t.expenses.length} expense${t.expenses.length === 1 ? "" : "s"}</span></span></label>`).join("")}</div>
        <div class="field"><label for="mCur">Settle in</label><select id="mCur" class="select">${currencyOptions(trips[0].cur)}</select></div>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Import trip", value: "ok", primary: true }],
      read: () => ({ i: Number(document.querySelector('input[name="ttTrip"]:checked').value), cur: $("mCur").value }),
    });
    if (!res) return;
    const t = trips[res.i];
    const g = normalizeGroup({ id: uid(), name: t.title, currency: res.cur, members: [], expenses: [], created: Date.now() });
    t.people.forEach((n) => { if (!addMember(g, n, true)) addMember(g, n + " " + (g.members.length + 1), true); });
    const byName = (n) => (g.members.find((m) => m.name.toLowerCase() === String(n || "").toLowerCase()) || null);
    const date = /^\d{4}-\d{2}-\d{2}/.test(String(t.start || "")) ? String(t.start).slice(0, 10) : todayISO();
    t.expenses.forEach((e) => {
      const amt = Number(e.amount);
      if (!(amt > 0)) return;
      const payer = (e.by === "You" || !e.by ? byName(t.me) : byName(e.by)) || g.members[0];
      g.expenses.push({ id: uid(), created: Date.now(), kind: "expense", title: String(e.label || "Expense").slice(0, 80), amount: C.fromMinor(C.toMinor(amt, res.cur), res.cur), currency: res.cur, rate: 1,
        paidBy: payer.id, date, category: "other", split: { mode: "equal", members: g.members.map((m) => m.id) } });
    });
    state.groups[g.id] = g; state.activeId = g.id; save(); render();
    toast(`Imported “${t.title}”.`);
  }

  /* ---------- Example group ---------- */
  function loadExample() {
    const ids = ["ana", "ben", "cem", "dia"].map((x) => x + uid());
    const [a, b, c, d] = ids;
    const day = (n) => { const x = new Date(); x.setDate(x.getDate() - n); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
    const all = { mode: "equal", members: ids };
    const e = (title, amount, currency, rate, paidBy, date, category, split) => ({ id: uid(), created: Date.now(), kind: "expense", title, amount, currency, rate, paidBy, date, category, split });
    const g = normalizeGroup({
      id: uid(), name: "Weekend in Lisbon (example)", currency: "EUR", created: Date.now(),
      members: [{ id: a, name: "Ana" }, { id: b, name: "Ben" }, { id: c, name: "Cem" }, { id: d, name: "Dia" }],
      expenses: [
        e("Apartment, 2 nights", 360, "EUR", 1, a, day(3), "stay", all),
        e("Airport taxi", 32.5, "EUR", 1, b, day(3), "transport", all),
        e("Dinner at the tasca", 118.4, "EUR", 1, c, day(2), "food", all),
        e("Tram 28 day passes", 25.6, "EUR", 1, b, day(2), "transport", { mode: "equal", members: [a, b, c, d] }),
        e("Fado show tickets", 75, "EUR", 1, d, day(2), "activities", { mode: "equal", members: [a, c, d] }),
        e("Boat tour (booked in USD)", 96, "USD", 0.86, a, day(1), "activities", { mode: "shares", weights: { [a]: 1, [b]: 1, [c]: 2, [d]: 0 } }),
        e("Groceries & wine", 41.2, "EUR", 1, d, day(1), "groceries", { mode: "exact", exact: { [a]: 10.3, [b]: 10.3, [c]: 10.3, [d]: 10.3 } }),
      ],
    });
    state.groups[g.id] = g; state.activeId = g.id; save(); render();
    toast("Example loaded — click any expense to see how it's split.");
  }

  /* ==========================================================
     MODAL / TOAST / MENU
     ========================================================== */
  let modalResolve = null;
  function modal({ title, body, buttons, validate, read, onOpen }) {
    return new Promise((resolve) => {
      const m = $("modal");
      if (m.open) m.close();
      modalResolve = resolve;
      $("modalTitle").textContent = title;
      $("modalBody").innerHTML = body + `<p class="form-error" id="modalError" role="alert"></p>`;
      $("modalFoot").innerHTML = `<span class="spacer"></span>` + buttons.map((b, i) =>
        `<button type="${b.primary ? "submit" : "button"}" class="btn ${b.primary ? "btn-primary" : b.danger ? "btn-danger-ghost" : "btn-ghost"}" data-i="${i}">${esc(b.label)}</button>`).join("");
      const finish = (val) => { const r = modalResolve; modalResolve = null; m.close(); if (r) r(val); };
      $("modalFoot").querySelectorAll("button").forEach((btn) => {
        btn.onclick = (ev) => {
          ev.preventDefault();
          const b = buttons[Number(btn.dataset.i)];
          if (b.value == null) return finish(null);
          if (validate) { const msg = validate(); if (msg) { $("modalError").textContent = msg; return; } }
          finish(read ? (b.value === "ok" ? read() : { ...read(), _choice: b.value }) : b.value);
        };
      });
      $("modalForm").onsubmit = (ev) => { ev.preventDefault(); const p = $("modalFoot").querySelector('button[type="submit"]'); if (p) p.click(); };
      m.onclose = () => { if (modalResolve) { const r = modalResolve; modalResolve = null; r(null); } };
      m.showModal();
      if (onOpen) onOpen();
      const first = $("modalBody").querySelector("input:not([type=radio]), select") || $("modalFoot").querySelector(".btn-primary");
      if (first) setTimeout(() => first.focus(), 30);
    });
  }

  let toastT;
  function toast(msg, action) {
    const t = $("toast");
    t.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button">${esc(action.label)}</button>` : "");
    if (action) t.querySelector("button").onclick = () => { t.classList.remove("show"); action.fn(); };
    t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), action ? 6000 : 3200);
  }

  const menu = $("mainMenu"), menuBtn = $("menuBtn");
  const closeMenu = () => { menu.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); };
  menuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open; menuBtn.setAttribute("aria-expanded", String(open));
    if (open) { const f = menu.querySelector("button:not(:disabled)"); if (f) f.focus(); }
  });
  document.addEventListener("click", (e) => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) { closeMenu(); menuBtn.focus(); }
    if (e.key === "n" && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector("dialog[open]") && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && group()) {
      e.preventDefault(); openExpense();
    }
  });

  /* ---------- Click actions ---------- */
  const ACTIONS = {
    "new-group": newGroup, example: loadExample, "import-tt": importTravelTropia,
    "import-file": () => $("importFile").click(), trally: sendToTrally, csv: exportCSV,
    copy: () => { const g = group(); if (g) copyText(summaryText(g), "Summary copied — paste it in your group chat."); },
    share: shareLink, backup: backupAll, "delete-group": deleteGroup,
    "add-expense": () => openExpense(), "focus-person": () => $("personInput").focus(),
  };
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act],[data-edit],[data-remove],[data-rename],[data-paid]");
    if (!t) return;
    if (t.dataset.act) { closeMenu(); const fn = ACTIONS[t.dataset.act]; if (fn) fn(); return; }
    const g = group(); if (!g) return;
    if (t.dataset.edit) { const ex = g.expenses.find((x) => x.id === t.dataset.edit); if (ex) openExpense(ex); }
    else if (t.dataset.remove) removeMember(t.dataset.remove);
    else if (t.dataset.rename) renameMember(t.dataset.rename);
    else if (t.dataset.paid != null) {
      const p = JSON.parse($("settle").dataset.payments || "[]")[Number(t.dataset.paid)];
      if (p) openExpense(null, { kind: "transfer", amount: C.fromMinor(p.amount, g.currency), currency: g.currency, paidBy: p.from, split: { mode: "equal", members: [p.to] } });
    }
  });
  $("newGroupBtn").addEventListener("click", newGroup);
  $("addExpenseBtn").addEventListener("click", () => openExpense());
  $("editGroupBtn").addEventListener("click", editGroup);
  $("groupSelect").addEventListener("change", (e) => {
    if (e.target.value === "__new") { e.target.value = state.activeId; newGroup(); return; }
    state.activeId = e.target.value; filter = ""; $("filterInput").value = ""; save(); render();
  });
  $("filterInput").addEventListener("input", (e) => { filter = e.target.value; renderExpenses(group()); });
  window.addEventListener("storage", (e) => { if (e.key === STORAGE_KEY) { state = load(); applyTheme(); render(); } });
  window.addEventListener("hashchange", readShareHash);

  /* ---------- Start ---------- */
  if (FRAMED) {
    $("fetchRateBtn").hidden = true;
    document.querySelectorAll('[data-act="share"]').forEach((b) => { b.hidden = true; });
    document.querySelectorAll(".export-grid").forEach((x) => { x.style.gridTemplateColumns = "1fr 1fr 1fr"; });
  }
  applyTheme();
  render();
  readShareHash();
})();
