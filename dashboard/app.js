"use strict";
/* Pulse Radar — renders window.RADAR (loaded from ../data.js). No network. */
var R = window.RADAR || { rows: [], live: [], as_of: "—", watchlist_size: 0, board_size: 0, early_size: 0, model_version: "" };
var $ = function (id) { return document.getElementById(id); };
var state = { q: "", cat: "", chain: "", minTvl: 0, sort: "rank", dir: 1, watch: false };

function money(n) {
  if (n == null || isNaN(n)) return "—";
  var u = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (var i = 0; i < u.length; i++) if (Math.abs(n) >= u[i][0])
    return "$" + (n / u[i][0]).toFixed(n / u[i][0] >= 100 ? 0 : 2).replace(/\.00$/, "") + u[i][1];
  return "$" + Math.round(n);
}
function pct(v) {
  if (v == null || isNaN(v)) return { t: "—", c: "flat" };
  var p = v.toFixed(1) + "%";
  return { t: (v > 0 ? "+" : "") + p, c: v > 0 ? "pos" : v < 0 ? "neg" : "flat" };
}
function age(r) { return r.age_days == null ? "—" : r.age_days + "d"; }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
  return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function chips(list) { return list.map(function (c) { return '<span class="chip">' + esc(c) + "</span>"; }).join(""); }
function chipsShort(list) {
  var shown = list.slice(0, 3).map(function (c) { return '<span class="chip">' + esc(c) + "</span>"; }).join("");
  if (list.length > 3) shown += '<span class="chip more">+' + (list.length - 3) + "</span>";
  return shown;
}

function fillSelect(el, values) {
  values.forEach(function (v) {
    var o = document.createElement("option"); o.value = v; o.textContent = v; el.appendChild(o);
  });
}
function init() {
  $("c-board").textContent = R.board_size || R.rows.length;
  $("c-watch").textContent = R.watchlist_size;
  $("c-early").textContent = R.early_size;
  $("c-date").textContent = R.as_of;
  $("f-date").textContent = R.as_of;
  $("f-model").textContent = R.model_version || "pulse-1";
  var cats = [], chains = [];
  R.rows.forEach(function (r) {
    if (cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  fillSelect($("f-cat"), cats.sort());
  fillSelect($("f-chain"), chains.sort());
  renderLive();
  bind();
  render();
}
function bind() {
  $("q").addEventListener("input", function (e) { state.q = e.target.value.trim().toLowerCase(); render(); });
  $("f-cat").addEventListener("change", function (e) { state.cat = e.target.value; render(); });
  $("f-chain").addEventListener("change", function (e) { state.chain = e.target.value; render(); });
  $("f-tvl").addEventListener("change", function (e) { state.minTvl = +e.target.value; render(); });
  $("f-sort").addEventListener("change", function (e) { state.sort = e.target.value; state.dir = 1; render(); });
  $("f-watch").addEventListener("change", function (e) { state.watch = e.target.checked; render(); });
  $("f-reset").addEventListener("click", function () {
    state = { q: "", cat: "", chain: "", minTvl: 0, sort: "rank", dir: 1, watch: false };
    $("q").value = ""; $("f-cat").value = ""; $("f-chain").value = "";
    $("f-tvl").value = "0"; $("f-sort").value = "rank"; $("f-watch").checked = false;
    render();
  });
  document.querySelectorAll("#board thead button[data-sort]").forEach(function (b) {
    b.addEventListener("click", function () {
      var k = b.getAttribute("data-sort");
      if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = 1; }
      $("f-sort").value = state.sort; render();
    });
  });
  $("d-back").addEventListener("click", closeDetail);
}
function filtered() {
  var list = R.rows.filter(function (r) {
    if (state.watch && !r.watchlist) return false;
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
    if (r.tvl_usd < state.minTvl) return false;
    if (state.q && (r.name + " " + r.slug).toLowerCase().indexOf(state.q) < 0) return false;
    return true;
  });
  var key = { rank: "rank", value: "implied_value_usd", tvl: "tvl_usd",
    growth: "change_7d", age: "age_days", name: "name", category: "category" }[state.sort] || "rank";
  list.sort(function (a, b) {
    var x = a[key], y = b[key];
    if (x == null) return 1; if (y == null) return -1;
    return (typeof x === "string" ? x.localeCompare(y) : x - y) * state.dir;
  });
  return list;
}
function render() {
  var list = filtered();
  var tb = $("rows"); tb.innerHTML = "";
  list.forEach(function (r) {
    var g = pct(r.change_7d);
    var tr = document.createElement("tr");
    tr.tabIndex = 0;
    tr.innerHTML =
      '<td class="num">' + r.rank + "</td>" +
      "<td><strong>" + esc(r.name) + "</strong>" +
      (r.watchlist ? '<span class="badge">Watchlist</span>' : "") +
      '<br><span class="slug">' + esc(r.slug) + "</span></td>" +
      "<td>" + esc(r.category) + "</td>" +
      '<td class="chains">' + chipsShort(r.chains) + "</td>" +
      '<td class="num">' + money(r.tvl_usd) + "</td>" +
      '<td class="num ' + g.c + '">' + g.t + "</td>" +
      '<td class="num">' + age(r) + "</td>" +
      '<td class="num"><strong>' + money(r.implied_value_usd) + "</strong></td>";
    tr.addEventListener("click", function () { openDetail(r); });
    tr.addEventListener("keydown", function (e) { if (e.key === "Enter") openDetail(r); });
    tb.appendChild(tr);
  });
  $("result").textContent = list.length + " of " + R.rows.length + " protocols shown";
  document.querySelectorAll("#board thead button[data-sort]").forEach(function (b) {
    b.removeAttribute("aria-sort");
    if (b.getAttribute("data-sort") === state.sort)
      b.setAttribute("aria-sort", state.dir === 1 ? "ascending" : "descending");
  });
}
function openDetail(r) {
  var g = pct(r.change_7d);
  $("d-name").textContent = r.name;
  $("d-meta").textContent = "Rank #" + r.rank + " · " + r.slug + " · " + r.category +
    (r.watchlist ? " · Watchlist" : "");
  $("d-value").textContent = money(r.implied_value_usd);
  var rows = [
    ["TVL", money(r.tvl_usd)],
    ["Category peer multiple", "× " + (+r.cat_multiple).toFixed(2)],
    ["Base value (TVL × multiple)", money(r.base_usd)],
    ["Growth multiplier", "× " + (+r.growth_multiplier).toFixed(2)],
    ["Maturity multiplier", "× " + (+r.maturity_multiplier).toFixed(2)],
    ["Chain spread multiplier", "× " + (+r.chain_multiplier).toFixed(2)],
    ["Implied value", money(r.implied_value_usd)]
  ];
  $("d-break").innerHTML = rows.map(function (p) {
    return "<tr><td>" + p[0] + "</td><td><strong>" + p[1] + "</strong></td></tr>";
  }).join("");
  $("d-facts").innerHTML =
    "<span>Age: " + age(r) + "</span>" +
    '<span>7d change: <span class="' + g.c + '">' + g.t + "</span></span>" +
    "<span>Chains: " + esc(r.chains.join(", ")) + "</span>" +
    "<span>Listed: " + (r.listed_at || "—") + "</span>";
  $("d-farm").innerHTML = (r.farm_steps || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
  var d = $("detail"); d.hidden = false; d.focus();
  if (d.scrollIntoView) d.scrollIntoView({ behavior: "smooth", block: "start" });
}
function closeDetail() {
  $("detail").hidden = true;
  var h = document.getElementById("board-h");
  if (h.scrollIntoView) h.scrollIntoView({ behavior: "smooth" });
}
function renderLive() {
  var tb = $("live-rows"); tb.innerHTML = "";
  (R.live || []).forEach(function (r) {
    var g = pct(r.change_7d);
    var tr = document.createElement("tr");
    tr.innerHTML =
      "<td><strong>" + esc(r.name) + '</strong><br><span class="slug">' + esc(r.slug) + "</span></td>" +
      "<td>" + esc(r.category) + "</td>" +
      "<td>" + chips(r.chains) + "</td>" +
      '<td class="num">' + money(r.tvl_usd) + "</td>" +
      '<td class="num">' + money(r.mcap_usd) + "</td>" +
      '<td class="num ' + g.c + '">' + g.t + "</td>";
    tb.appendChild(tr);
  });
}
init();
