/* 비급여 진료비 지도 — 클라이언트 스크립트(검색 필터, 계산기). 외부 라이브러리 없음. */
(function () {
  "use strict";

  function won(n) {
    if (n === null || n === undefined) return "—";
    return Number(n).toLocaleString("ko-KR") + "원";
  }

  /* ---------- 1) 전체 항목 페이지 필터 ---------- */
  function initItemsFilter() {
    var table = document.getElementById("items-table");
    if (!table) return;
    var q = document.getElementById("item-filter");
    var cat = document.getElementById("cat-filter");
    var kind = document.getElementById("kind-filter");
    var count = document.getElementById("filter-count");
    var rows = Array.prototype.slice.call(table.querySelectorAll("tbody tr"));

    // URL의 ?q= 값을 검색창에 채운다
    try {
      var params = new URLSearchParams(window.location.search);
      var initQ = params.get("q");
      if (initQ) q.value = initQ;
    } catch (e) {}

    function apply() {
      var term = (q.value || "").trim().toLowerCase();
      var c = cat.value;
      var k = kind.value;
      var shown = 0;
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var ok = true;
        if (term && r.getAttribute("data-name").indexOf(term) === -1) ok = false;
        if (ok && c && r.getAttribute("data-cat") !== c) ok = false;
        if (ok && k && r.getAttribute("data-kind") !== k) ok = false;
        r.style.display = ok ? "" : "none";
        if (ok) shown++;
      }
      if (count) count.textContent = shown + " / " + rows.length + "개 항목";
    }
    q.addEventListener("input", apply);
    cat.addEventListener("change", apply);
    kind.addEventListener("change", apply);
    apply();
  }

  /* ---------- 2) 계산기 ---------- */
  function initCalculator() {
    var root = document.getElementById("calc");
    if (!root) return;
    var elSearch = document.getElementById("calcSearch");
    var elItem = document.getElementById("calcItem");
    var elScope = document.getElementById("calcScope");
    var elTarget = document.getElementById("calcTarget");
    var elResult = document.getElementById("calcResult");
    var elAdd = document.getElementById("calcAdd");
    var elReset = document.getElementById("calcReset");
    var elBody = document.getElementById("basketBody");
    var elTotals = document.getElementById("basketTotals");
    var elCmpAmount = document.getElementById("cmpAmount");
    var elCmpBtn = document.getElementById("cmpBtn");
    var elCmpResult = document.getElementById("cmpResult");

    var DATA = null;
    var basket = [];

    fetch("assets/data.json")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        DATA = data;
        populateItems("");
        populateTargets();
        render();
      })
      .catch(function () {
        elResult.innerHTML = "<p class='muted'>데이터를 불러오지 못했습니다. 페이지를 새로고침해 주세요.</p>";
      });

    function populateItems(term) {
      var t = (term || "").trim().toLowerCase();
      var keep = elItem.value;
      elItem.innerHTML = "";
      var frag = document.createDocumentFragment();
      var shown = 0;
      for (var i = 0; i < DATA.items.length; i++) {
        var it = DATA.items[i];
        if (t && (it.f.toLowerCase().indexOf(t) === -1 && it.c.toLowerCase().indexOf(t) === -1)) continue;
        var opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = it.f;
        frag.appendChild(opt);
        shown++;
      }
      elItem.appendChild(frag);
      if (keep && elItem.querySelector('option[value="' + keep + '"]')) elItem.value = keep;
    }

    function populateTargets() {
      var scope = elScope.value;
      var list = scope === "types" ? DATA.types : DATA.regions;
      elTarget.innerHTML = "";
      var frag = document.createDocumentFragment();
      for (var i = 0; i < list.length; i++) {
        var opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = list[i];
        frag.appendChild(opt);
      }
      elTarget.appendChild(frag);
      // 기본 선택: 규모별이면 ‘의원’, 지역별이면 첫 지역(서울)
      var want = scope === "types" ? DATA.types.indexOf("의원") : 0;
      if (want >= 0) elTarget.value = String(want);
    }

    function current() {
      if (!DATA) return null;
      var it = DATA.items[Number(elItem.value)] || DATA.items[0];
      var scope = elScope.value; // 'types' | 'regions'
      var idx = Number(elTarget.value);
      var list = scope === "types" ? DATA.types : DATA.regions;
      var cells = scope === "types" ? it.t : it.r;
      return { item: it, scope: scope, idx: idx, list: list, cells: cells, cell: cells[idx], label: list[idx] };
    }

    function cellHtml(cell) {
      if (!cell) return "<p class='muted'>이 항목은 선택한 구분의 공개 금액이 없습니다. 다른 구분을 선택해 보세요.</p>";
      return (
        "<div class='price-row'>" +
        "<div><span>최저금액</span><b>" + won(cell[0]) + "</b></div>" +
        "<div><span>최고금액</span><b>" + won(cell[1]) + "</b></div>" +
        "<div><span>평균금액</span><b>" + won(cell[2]) + "</b></div>" +
        "<div><span>중간금액</span><b>" + won(cell[3]) + "</b></div>" +
        "</div>"
      );
    }

    function render() {
      var cur = current();
      if (!cur) return;
      var head = "<p><strong>" + escapeHtml(cur.item.f) + "</strong> — " +
        (cur.scope === "types" ? "병원 규모별(전국)" : "지역별(시·도)") + " 통계, 선택: <strong>" + escapeHtml(cur.label) + "</strong></p>";
      var rows = "";
      for (var i = 0; i < cur.list.length; i++) {
        var c = cur.cells[i];
        rows += "<tr" + (i === cur.idx ? " style='background:#e4f3f1;font-weight:700'" : "") + ">" +
          "<td>" + escapeHtml(cur.list[i]) + "</td>" +
          "<td class='num'>" + (c ? won(c[0]) : "—") + "</td>" +
          "<td class='num'>" + (c ? won(c[1]) : "—") + "</td>" +
          "<td class='num'>" + (c ? won(c[2]) : "—") + "</td>" +
          "<td class='num'>" + (c ? won(c[3]) : "—") + "</td></tr>";
      }
      elResult.innerHTML = head + cellHtml(cur.cell) +
        "<div class='table-wrap' style='margin-top:10px'><table class='data-table'><thead><tr><th>구분</th><th class='num'>최저</th><th class='num'>최고</th><th class='num'>평균</th><th class='num'>중간</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
        "<p class='tiny'>단위: 원. 공개되지 않은 구분은 ‘—’로 표시합니다.</p>";
    }

    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, function (m) {
        return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m];
      });
    }

    function renderBasket() {
      if (!basket.length) {
        elBody.innerHTML = "<tr><td colspan='8' class='muted'>아직 담은 항목이 없습니다.</td></tr>";
        elTotals.innerHTML = "";
        return;
      }
      var html = "";
      var sum = { min: 0, max: 0, avg: 0, med: 0, n: 0 };
      for (var i = 0; i < basket.length; i++) {
        var b = basket[i];
        html += "<tr><td>" + escapeHtml(b.item.f) + "</td><td>" + (b.scope === "types" ? "규모별" : "지역별") + "</td><td>" + escapeHtml(b.label) + "</td>" +
          "<td class='num'>" + won(b.cell[0]) + "</td><td class='num'>" + won(b.cell[1]) + "</td><td class='num'>" + won(b.cell[2]) + "</td><td class='num'><strong>" + won(b.cell[3]) + "</strong></td>" +
          "<td><button type='button' class='del' data-i='" + i + "' aria-label='삭제'>✕</button></td></tr>";
        if (b.cell[0] !== null) sum.min += b.cell[0];
        if (b.cell[1] !== null) sum.max += b.cell[1];
        if (b.cell[2] !== null) sum.avg += b.cell[2];
        if (b.cell[3] !== null) sum.med += b.cell[3];
        sum.n++;
      }
      elBody.innerHTML = html;
      elTotals.innerHTML =
        "<p><strong>합계 (" + sum.n + "개 항목)</strong></p><div class='price-row'>" +
        "<div><span>최저 합계</span><b>" + won(sum.min) + "</b></div>" +
        "<div><span>최고 합계</span><b>" + won(sum.max) + "</b></div>" +
        "<div><span>평균 합계</span><b>" + won(sum.avg) + "</b></div>" +
        "<div><span>중간값 합계</span><b>" + won(sum.med) + "</b></div></div>" +
        "<p class='tiny'>항목마다 선택한 구분의 통계를 단순 합산한 참고값입니다. 실제 총 진료비는 시술 범위·추가 검사에 따라 달라집니다.</p>";
      var dels = elBody.querySelectorAll(".del");
      for (var j = 0; j < dels.length; j++) {
        dels[j].addEventListener("click", function (ev) {
          var idx = Number(ev.currentTarget.getAttribute("data-i"));
          basket.splice(idx, 1);
          renderBasket();
        });
      }
    }

    elSearch.addEventListener("input", function () { populateItems(elSearch.value); render(); });
    elItem.addEventListener("change", render);
    elScope.addEventListener("change", function () { populateTargets(); render(); });
    elTarget.addEventListener("change", render);

    elAdd.addEventListener("click", function () {
      var cur = current();
      if (!cur) return;
      if (!cur.cell) { alert("선택한 구분의 공개 금액이 없어 담을 수 없습니다."); return; }
      for (var i = 0; i < basket.length; i++) {
        var b = basket[i];
        if (b.item.c === cur.item.c && b.scope === cur.scope && b.idx === cur.idx) { alert("이미 담은 항목입니다."); return; }
      }
      basket.push({ item: cur.item, scope: cur.scope, idx: cur.idx, label: cur.label, cell: cur.cell });
      renderBasket();
    });
    elReset.addEventListener("click", function () { basket = []; renderBasket(); });

    elCmpBtn.addEventListener("click", function () {
      var cur = current();
      var amount = Number(elCmpAmount.value);
      if (!cur || !cur.cell) { elCmpResult.innerHTML = "<p class='muted'>먼저 공개 금액이 있는 항목·구분을 선택하세요.</p>"; return; }
      if (!amount || amount <= 0) { elCmpResult.innerHTML = "<p class='muted'>실제로 낸 금액을 입력하세요.</p>"; return; }
      var c = cur.cell;
      var mn = c[0], mx = c[1], avg = c[2], med = c[3];
      var pos = (mx > mn) ? Math.max(0, Math.min(100, Math.round((amount - mn) / (mx - mn) * 100))) : null;
      var vsMed = med ? Math.round((amount / med - 1) * 100) : null;
      var lines = "<p><strong>" + escapeHtml(cur.item.f) + "</strong> · " + escapeHtml(cur.label) + " 기준</p>";
      lines += "<p>공개 범위: " + won(mn) + " ~ " + won(mx) + " (중간 " + won(med) + ", 평균 " + won(avg) + ")</p>";
      if (amount < mn) lines += "<p>입력한 금액은 공개된 <strong>최저금액보다 낮습니다</strong>.</p>";
      else if (amount > mx) lines += "<p>입력한 금액은 공개된 <strong>최고금액보다 높습니다</strong>.</p>";
      else if (pos !== null) lines += "<p>공개된 최저~최고 범위에서 <strong>하위에서 " + pos + "% 지점</strong>에 해당합니다.</p>";
      if (vsMed !== null) lines += "<p>중간금액 대비 <strong>" + (vsMed >= 0 ? "+" : "") + vsMed + "%</strong> (" + (vsMed >= 0 ? "높음" : "낮음") + ")</p>";
      lines += "<p class='tiny'>통계값과의 단순 비교이며, 같은 진료라도 시술 범위·재료에 따라 달라질 수 있습니다. 특정 기관을 평가하려는 것이 아닙니다.</p>";
      elCmpResult.innerHTML = lines;
    });

    renderBasket();
  }

  document.addEventListener("DOMContentLoaded", function () {
    initItemsFilter();
    initCalculator();
  });
})();
