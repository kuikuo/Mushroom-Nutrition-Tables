/* Dense, build-free UI for the nutrient tables. */
(function () {
  "use strict";

  const D = window.MUSHROOM_DATA;
  if (!D) return;

  const $ = (id) => document.getElementById(id);
  const esc = (value) =>
    String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");
  const matches = (haystack, query) =>
    !query ||
    query
      .split(/\s+/)
      .filter(Boolean)
      .every((token) => haystack.includes(token));

  function linkify(value) {
    let out = esc(value);
    out = out.replace(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/g, (match) => {
      const trail = (match.match(/[.,;]+$/) || [""])[0];
      const doi = trail ? match.slice(0, -trail.length) : match;
      return (
        '<a href="https://doi.org/' +
        doi +
        '" target="_blank" rel="noopener">' +
        doi +
        "</a>" +
        trail
      );
    });
    return out;
  }

  function srcLink(ref, url) {
    if (!ref && !url) return "—";
    const label = ref || "link";
    if (!url) return esc(label);
    return (
      '<a href="' +
      esc(url) +
      '" target="_blank" rel="noopener">' +
      esc(label) +
      "</a>"
    );
  }

  function detailsCell(value, empty) {
    if (!value) return empty || "—";
    if (value.length <= 120) return linkify(value);
    return (
      "<details><summary>" +
      linkify(value.slice(0, 105)) +
      "…</summary><div>" +
      linkify(value) +
      "</div></details>"
    );
  }

  // ---------------------------------------------------------------- header
  const c = D.meta.counts;
  $("summary").textContent =
    fmt(c.catalogue) +
    " catalogue taxa · " +
    fmt(c.importedTaxa) +
    " with verified profiles · " +
    fmt(c.profiles) +
    " profiles · " +
    fmt(c.populated) +
    " populated nutrient values · " +
    fmt(c.reported) +
    " reported-only values · " +
    fmt(c.noData) +
    " taxa without data";
  $("unmatched-note").textContent =
    " " +
    fmt(c.unmatchedProfiles) +
    " profiles use source names not confidently matched to a catalogue taxon; they are retained and marked.";
  $("build-date").textContent = D.meta.generated;
  $("source-name").textContent = D.meta.source;
  document.querySelectorAll("[data-count]").forEach((el) => {
    const key = el.getAttribute("data-count");
    el.textContent = fmt(c[key]);
  });

  // ------------------------------------------------------- verified profiles
  const core = D.meta.core;
  const corePos = Object.fromEntries(core.map((x, i) => [x.key, i]));
  const detailColspan = core.length + 6;
  const groupCode = {
    "Energy": "E",
    "Macronutrients and components": "M",
    "Amino acids": "A",
    "Vitamins and related components": "V",
    "Minerals": "N",
    "Other": "O",
  };
  const byId = Object.fromEntries(D.profiles.map((p) => [p.id, p]));
  D.profiles.forEach((p) => {
    p._s = [
      p.id,
      p.catName,
      p.reportedName,
      p.form,
      p.basis,
      p.ref,
      p.remarks,
      (p.caveats || []).join(" "),
    ]
      .join(" ")
      .toLowerCase();
  });

  const pState = { q: "", sort: "taxon", dir: 1, caveats: false };
  const pBody = $("profiles-body");
  const pCount = $("profile-count");
  $("caveat-count").textContent = fmt(
    D.profiles.filter((p) => (p.caveats || []).length).length
  );

  function profileRow(p) {
    const name = p.catName || p.reportedName;
    const bits = [];
    if (p.code) bits.push("#" + p.code);
    if (p.fes) bits.push(p.fes);
    if (!p.code) bits.push("unmatched to catalogue");
    if (p.catName && p.reportedName && p.catName !== p.reportedName) {
      bits.push("as reported: " + p.reportedName);
    }
    if (p.poison) bits.push(p.poison + " poisonous report" + (p.poison === 1 ? "" : "s"));

    const caveats = (p.caveats || [])
      .map((x) => '<span class="tag">' + esc(x) + "</span>")
      .join("");

    const coreHas = p.values.some((v) => v !== "-");
    const groups = p.groups || [];
    const codes = groups.map((g) => groupCode[g] || "").filter(Boolean).join("");
    const valueText = coreHas
      ? esc(p.n)
      : esc(p.n) + (codes ? " · " + esc(codes) : "");
    const groupTitle = groups.length
      ? "Groups present: " + groups.join("; ")
      : "No populated values";

    return (
      '<tr class="profile-row" data-id="' +
      esc(p.id) +
      '">' +
      '<td class="taxon"><div class="tname">' +
      esc(name) +
      '</div><div class="sub">' +
      esc(bits.join(" · ")) +
      "</div></td>" +
      "<td>" +
      esc(p.form) +
      "</td>" +
      "<td>" +
      esc(p.basis) +
      "</td>" +
      p.values
        .map((v) => '<td class="num">' + esc(v === "-" ? "–" : v) + "</td>")
        .join("") +
      '<td class="num" title="' +
      esc(groupTitle) +
      '">' +
      valueText +
      "</td>" +
      '<td class="caveats">' +
      (caveats || "—") +
      "</td>" +
      "<td>" +
      srcLink(p.ref, p.refUrl) +
      "</td>" +
      "</tr>"
    );
  }

  function sortValue(p, key) {
    if (key === "taxon") return (p.catName || p.reportedName).toLowerCase();
    if (key === "n") return p.n;
    const raw = p.values[corePos[key]];
    const n = parseFloat(raw);
    return Number.isNaN(n) ? null : n;
  }

  function renderProfiles() {
    const q = pState.q;
    const list = D.profiles.filter(
      (p) => matches(p._s, q) && (!pState.caveats || (p.caveats || []).length)
    );
    list.sort((a, b) => {
      const va = sortValue(a, pState.sort);
      const vb = sortValue(b, pState.sort);
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      if (va < vb) return -pState.dir;
      if (va > vb) return pState.dir;
      return 0;
    });
    pBody.innerHTML = list.map(profileRow).join("");
    pCount.textContent = "Showing " + fmt(list.length) + " of " + fmt(D.profiles.length) + " profiles";
  }

  const groupOrder = D.meta.groups || [];
  function detailHtml(p) {
    let out =
      '<tr class="detail"><td colspan="' +
      detailColspan +
      '"><div class="detailbox">' +
      "<div><b>" +
      esc(p.id) +
      "</b> · " +
      esc(p.reportedName) +
      " · " +
      esc(p.form) +
      " · " +
      esc(p.basis) +
      "</div>";
    out +=
      '<div class="ref">' +
      (p.code
        ? "Catalogue #" + p.code + " " + esc(p.catName) + " (" + esc(p.fes) + ")"
        : "Unmatched to catalogue") +
      (p.poison ? " · " + p.poison + " poisonous report(s)" : "") +
      " · Source: " +
      (p.ref ? srcLink(p.ref, p.refUrl) : "—") +
      "</div>";
    if (p.remarks) out += '<p class="ref">' + esc(p.remarks) + "</p>";
    if (p.refCitation) {
      out +=
        '<p class="ref">' +
        esc(p.refCitation) +
        (p.refUrl
          ? ' <a href="' + esc(p.refUrl) + '" target="_blank" rel="noopener">link</a>'
          : "") +
        "</p>";
    }

    const values = (p.m || []).filter((m) => m[1] !== "-");
    if (!values.length) {
      out += "<p>No populated measurements.</p>";
    } else {
      const groups = {};
      values.forEach((m) => {
        const g = m[5] || "Other";
        (groups[g] = groups[g] || []).push(m);
      });
      const order = groupOrder.concat(
        Object.keys(groups).filter((g) => groupOrder.indexOf(g) === -1)
      );
      order.forEach((g) => {
        if (!groups[g]) return;
        out +=
          "<h4>" +
          esc(g) +
          " (" +
          groups[g].length +
          ")</h4>" +
          '<table class="panel"><thead><tr><th>Nutrient</th>' +
          '<th class="num">Value</th><th>Unit</th><th>Qualifier / source location</th>' +
          "</tr></thead><tbody>";
        groups[g].forEach((m) => {
          const note = [m[3], m[4]].filter(Boolean).join(" · ");
          out +=
            "<tr><td>" +
            esc(m[0]) +
            '</td><td class="num">' +
            esc(m[1]) +
            "</td><td>" +
            esc(m[2]) +
            "</td><td>" +
            esc(note) +
            "</td></tr>";
        });
        out += "</tbody></table>";
      });
    }
    return out + "</div></td></tr>";
  }

  pBody.addEventListener("click", (event) => {
    const row = event.target.closest("tr.profile-row");
    if (!row || event.target.closest("a")) return;
    const next = row.nextElementSibling;
    if (next && next.classList.contains("detail")) {
      next.remove();
      row.classList.remove("open");
      return;
    }
    pBody.querySelectorAll("tr.detail").forEach((x) => x.remove());
    pBody.querySelectorAll("tr.profile-row.open").forEach((x) => x.classList.remove("open"));
    row.classList.add("open");
    row.insertAdjacentHTML("afterend", detailHtml(byId[row.getAttribute("data-id")]));
  });

  $("profile-search").addEventListener("input", (event) => {
    pState.q = event.target.value.trim().toLowerCase();
    renderProfiles();
  });

  $("profile-caveats").addEventListener("change", (event) => {
    pState.caveats = event.target.checked;
    renderProfiles();
  });

  document.querySelectorAll("#profiles-table th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.getAttribute("data-sort");
      if (pState.sort === key) pState.dir *= -1;
      else {
        pState.sort = key;
        pState.dir = 1;
      }
      document.querySelectorAll("#profiles-table th[data-sort]").forEach((x) => {
        x.classList.remove("asc", "desc");
      });
      th.classList.add(pState.dir === 1 ? "asc" : "desc");
      renderProfiles();
    });
  });

  renderProfiles();
  const initialSort = document.querySelector('#profiles-table th[data-sort="taxon"]');
  if (initialSort) initialSort.classList.add("asc");

  // -------------------------------------------------------- reported values
  const rBody = $("reported-body");
  const rCount = $("reported-count");
  D.reported.forEach((r) => {
    r._s = [r.taxon, r.sample, r.nutrient, r.value, r.unit, r.reason, r.ref, r.location]
      .join(" ")
      .toLowerCase();
  });
  function renderReported(q) {
    const list = D.reported.filter((r) => matches(r._s, q));
    rBody.innerHTML = list
      .map(
        (r) =>
          "<tr><td>" +
          esc(r.taxon) +
          "</td><td>" +
          esc(r.sample) +
          "</td><td>" +
          esc(r.nutrient) +
          '</td><td class="repval">' +
          esc(r.value) +
          "</td><td>" +
          esc(r.unit) +
          "</td><td>" +
          detailsCell(r.reason) +
          "</td><td>" +
          srcLink(r.ref, r.url) +
          (r.location ? '<div class="sub">' + esc(r.location) + "</div>" : "") +
          "</td></tr>"
      )
      .join("");
    rCount.textContent = "Showing " + fmt(list.length) + " of " + fmt(D.reported.length) + " reported values";
  }
  $("reported-search").addEventListener("input", (event) => {
    renderReported(event.target.value.trim().toLowerCase());
  });
  renderReported("");

  // ------------------------------------------------------------ no data list
  const statusMeta = {
    no_usable_source: ["No usable source", "st-nus"],
    paywalled_retry: ["Paywalled", "st-pw"],
    screened_negative_stage1: ["Screen only", "st-scr"],
  };
  const mBody = $("missing-body");
  const mCount = $("missing-count");
  const mStatus = $("missing-status");
  const mSort = $("missing-sort");
  D.noinfo.forEach((r) => {
    r._s = [r.code, r.taxon, r.fes, r.outcome, r.evidence, r.total]
      .join(" ")
      .toLowerCase();
  });

  function renderMissing() {
    const q = $("missing-search").value.trim().toLowerCase();
    const status = mStatus.value;
    const sort = mSort.value;
    const list = D.noinfo.filter(
      (r) => (!status || r.outcome === status) && matches(r._s, q)
    );
    list.sort((a, b) => {
      if (sort === "code") return a.code - b.code;
      if (sort === "name") return a.taxon.toLowerCase().localeCompare(b.taxon.toLowerCase());
      return b.total - a.total || a.code - b.code;
    });
    mBody.innerHTML = list
      .map((r) => {
        const sm = statusMeta[r.outcome] || [r.outcome, ""];
        return (
          "<tr><td class=\"num\">" +
          r.code +
          "</td><td>" +
          esc(r.taxon) +
          "</td><td>" +
          esc(r.fes) +
          '</td><td class="num">' +
          esc(r.e1) +
          '</td><td class="num">' +
          esc(r.e2) +
          '</td><td class="num">' +
          esc(r.e3) +
          '</td><td class="num">' +
          esc(r.poison) +
          '</td><td class="num">' +
          esc(r.total) +
          '</td><td><span class="st ' +
          sm[1] +
          '">' +
          esc(sm[0]) +
          "</span></td><td>" +
          detailsCell(r.evidence, "No evidence string recorded.") +
          "</td></tr>"
        );
      })
      .join("");
    mCount.textContent = "Showing " + fmt(list.length) + " of " + fmt(D.noinfo.length) + " taxa in this table";
  }
  $("missing-search").addEventListener("input", renderMissing);
  mStatus.addEventListener("change", renderMissing);
  mSort.addEventListener("change", renderMissing);
  document.querySelectorAll(".linkbtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      mStatus.value = btn.getAttribute("data-status");
      renderMissing();
      $("missing-table").scrollIntoView({ block: "start" });
    });
  });
  renderMissing();

  // -------------------------------------------------------------- conflicts
  $("conflicts-body").innerHTML = D.conflicts
    .map(
      (r) =>
        '<tr><td class="num">' +
        r.code +
        "</td><td>" +
        esc(r.taxon) +
        "</td><td>" +
        esc(r.fes) +
        '</td><td class="num">' +
        esc(r.matched) +
        "</td><td>" +
        detailsCell(r.evidence, "—") +
        "</td></tr>"
    )
    .join("");

  // ------------------------------------------------------------------ audit
  $("audit-body").innerHTML = D.audit
    .map(
      (a) =>
        "<tr><td>" +
        esc(a.profile) +
        "</td><td>" +
        esc(a.taxon) +
        '</td><td class="num">' +
        esc(a.code) +
        "</td><td>" +
        esc(a.note) +
        "</td></tr>"
    )
    .join("");
})();
