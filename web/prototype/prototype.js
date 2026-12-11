// Prototipe Jangkau: data rekaan dan perilaku demo. Bukan kode produksi.
// Dipakai oleh dasbor.html, lembar.html, dan pdf.html (lihat atribut data-page di <body>).
(() => {
  "use strict";

  // ---------------------------------------------------------------- Data rekaan
  // Skenario: Level naik ke III Siaga pukul 09.00 dengan radius 2 km, lembar dikirim ke 26 lokasi pukul 09.04.
  // Pukul 12.00 rekomendasi baru menaikkan radius ke 3 km, sehingga 5 lokasi baru masuk zona.
  const CRATER = { x: 320, y: 200 };
  const PX_PER_KM = 40;
  const RADIUS_KM = 3;
  const PREV_RADIUS_KM = 2;
  const TYPES = ["Desa", "Sekolah", "Faskes", "Jalur dan pos pendakian", "Tambang", "Wisata"];

  // [nama, jenis, desa, jarak km, arah (derajat, 0 = timur, searah jarum jam), status awal, info]
  const RAW = [
    ["Posyandu Melati", "Faskes", "Desa Cibodas", 2.1, 200, "unsent"],
    ["SD Negeri 1 Cibodas", "Sekolah", "Desa Cibodas", 2.6, 215, "unsent"],
    ["Dusun Pasir Angin", "Desa", "Desa Cibodas", 2.7, 235, "unsent", { pop: 640 }],
    ["Pos Pendakian Jalur Selatan", "Jalur dan pos pendakian", "Desa Cikole", 2.9, 95, "unsent"],
    ["Bumi Perkemahan Cibodas", "Wisata", "Desa Cibodas", 2.8, 250, "unsent"],
    ["Pondok Pesantren Al Hidayah", "Sekolah", "Desa Sukamaju", 1.8, 20, "noresp", { sent: "09:04" }],
    ["Tambang Pasir Kali Putih", "Tambang", "Desa Cikole", 1.5, 120, "noresp", { sent: "09:04" }],
    ["Puskesmas Pembantu Cikole", "Faskes", "Desa Cikole", 1.9, 150, "escalated", { sent: "09:04", at: "09:40", to: "Kepala Puskesmas Kecamatan" }],
    ["TK Pertiwi Sukamaju", "Sekolah", "Desa Sukamaju", 1.7, 40, "phone", { sent: "09:04", at: "10:30", note: "Kepala TK sudah dihubungi, siswa dipulangkan." }],
    ["Desa Sukamaju", "Desa", "Desa Sukamaju", 1.6, 5, "ack", { pop: 3200, by: "Kepala Desa", at: "09:21" }],
    ["Desa Cikole", "Desa", "Desa Cikole", 1.4, 140, "ack", { pop: 2750, by: "Sekretaris Desa", at: "09:12" }],
    ["Dusun Legok", "Desa", "Desa Sukamaju", 1.1, 310, "ack", { pop: 820, by: "Kepala Dusun", at: "09:09" }],
    ["Dusun Cibeureum", "Desa", "Desa Sukamaju", 1.8, 330, "ack", { pop: 910, by: "Kepala Dusun", at: "09:30" }],
    ["Dusun Cipanas", "Desa", "Desa Cibodas", 1.4, 205, "ack", { pop: 540, by: "Kepala Dusun", at: "09:45" }],
    ["Dusun Babakan", "Desa", "Desa Sukamaju", 1.8, 355, "ack", { pop: 700, by: "Kepala Dusun", at: "09:58" }],
    ["SD Negeri 2 Sukamaju", "Sekolah", "Desa Sukamaju", 1.9, 30, "ack", { by: "Kepala Sekolah", at: "10:14" }],
    ["SMP Negeri 3 Contoh", "Sekolah", "Desa Sukamaju", 1.9, 60, "ack", { by: "Wakil Kepala Sekolah", at: "09:18" }],
    ["MI Nurul Huda", "Sekolah", "Desa Cikole", 1.7, 75, "ack", { by: "Kepala Madrasah", at: "09:26" }],
    ["SD Negeri Cikole", "Sekolah", "Desa Cikole", 1.3, 160, "ack", { by: "Guru Piket", at: "09:15" }],
    ["SMK Negeri 2 Contoh", "Sekolah", "Desa Cikole", 1.9, 85, "ack", { by: "Kepala Sekolah", at: "10:20" }],
    ["Puskesmas Contoh", "Faskes", "Desa Cikole", 1.5, 175, "ack", { by: "Kepala Puskesmas", at: "09:10" }],
    ["Posyandu Mawar", "Faskes", "Desa Cibodas", 1.2, 190, "ack", { by: "Kader Posyandu", at: "09:33" }],
    ["Klinik Pratama Sehat", "Faskes", "Desa Cikole", 1.9, 105, "ack", { by: "Penanggung Jawab Klinik", at: "09:41" }],
    ["Pos Pendakian Jalur Utara", "Jalur dan pos pendakian", "Desa Sukamaju", 0.9, 265, "ack", { by: "Petugas Pos", at: "09:06" }],
    ["Pos Pendakian Jalur Barat", "Jalur dan pos pendakian", "Desa Cibodas", 1.8, 225, "ack", { by: "Petugas Pos", at: "09:08" }],
    ["Shelter Pendaki Km 2", "Jalur dan pos pendakian", "Desa Sukamaju", 1.0, 290, "ack", { by: "Petugas Pos", at: "09:07" }],
    ["Tambang Pasir Lereng Timur", "Tambang", "Desa Sukamaju", 1.6, 345, "ack", { by: "Mandor", at: "09:52" }],
    ["Tambang Batu Cikole", "Tambang", "Desa Cikole", 1.9, 130, "ack", { by: "Pengawas Lapangan", at: "10:05" }],
    ["Area Wisata Kawah", "Wisata", "Desa Sukamaju", 0.5, 315, "ack", { by: "Pengelola Wisata", at: "09:05" }],
    ["Pemandian Air Panas Cikole", "Wisata", "Desa Cikole", 1.7, 165, "ack", { by: "Pengelola", at: "09:37" }],
    ["Kebun Teh Sukamaju", "Wisata", "Desa Sukamaju", 1.9, 50, "ack", { by: "Mandor Kebun", at: "10:02" }],
  ];

  // Lokasi di luar zona: hanya tampil sebagai titik abu-abu di peta.
  const OUTSIDE = [
    { name: "Pasar Desa Sukamaju", km: 3.4, deg: 15 },
    { name: "SD Negeri 3 Cikole", km: 4.1, deg: 165 },
    { name: "Balai Desa Cibodas", km: 4.4, deg: 200 },
  ];

  const sites = RAW.map(([name, type, desa, dist, deg, ack, info = {}], i) => ({
    id: i + 1, name, type, desa, km: dist, deg, ack, zone: ack === "unsent" ? "new" : "in", ...info,
  }))
    .sort((a, b) => (a.zone === b.zone ? a.km - b.km : a.zone === "new" ? -1 : 1))
    .map((s, i) => ({ ...s, no: i + 1 }));

  // ---------------------------------------------------------------- Utilitas
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmtKm = (n) => n.toFixed(1).replace(".", ",");
  const nf = new Intl.NumberFormat("id-ID");
  // Jam skenario: halaman dibuka pukul 12.06 WIB, lalu berjalan sesuai waktu nyata.
  const T0 = Date.now();
  const wib = () => {
    const m = 12 * 60 + 6 + Math.floor((Date.now() - T0) / 60000);
    return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };
  const icon = (n) => `<span class="jk-i jk-i--${n}" aria-hidden="true"></span>`;

  function toast(text) {
    const el = document.createElement("div");
    el.className = "jk-toast jk-toast--fixed";
    el.setAttribute("role", "status");
    el.innerHTML = `${icon("check")}${esc(text)}`;
    document.body.append(el);
    setTimeout(() => el.remove(), 3200);
  }

  function pos(dist, deg) {
    const r = (deg * Math.PI) / 180;
    return [CRATER.x + dist * PX_PER_KM * Math.cos(r), CRATER.y + dist * PX_PER_KM * Math.sin(r)].map((v) => Math.round(v * 10) / 10);
  }

  // ---------------------------------------------------------------- Peta ilustrasi
  function mapSvg({ numbered = false, you = null } = {}) {
    const R = RADIUS_KM * PX_PER_KM;
    const R0 = PREV_RADIUS_KM * PX_PER_KM;
    const { x: cx, y: cy } = CRATER;

    const outside = OUTSIDE.map((o) => {
      const [x, y] = pos(o.km, o.deg);
      return `<circle class="site-out" cx="${x}" cy="${y}" r="5"><title>${esc(o.name)}: di luar zona, ${fmtKm(o.km)} km</title></circle>`;
    }).join("");

    const ordered = [...sites].sort((a, b) => (a.zone === "new") - (b.zone === "new"));
    const inside = ordered.map((s) => {
      const [x, y] = pos(s.km, s.deg);
      const isNew = s.zone === "new";
      const cls = isNew ? "site-new" : "site-in";
      const title = `<title>${s.no}. ${esc(s.name)}: ${isNew ? "baru masuk zona" : "di dalam zona"}, ${fmtKm(s.km)} km</title>`;
      if (numbered) {
        return `<g>${title}<circle class="${cls}" cx="${x}" cy="${y}" r="8"/><text class="pin-text" x="${x}" y="${y}">${s.no}</text></g>`;
      }
      const pulse = isNew ? `<circle class="pulse" cx="${x}" cy="${y}" r="7"/>` : "";
      return `<g>${title}${pulse}<circle class="${cls}" cx="${x}" cy="${y}" r="${isNew ? 7 : 5.5}"/></g>`;
    }).join("");

    let youMark = "";
    const me = you && [...sites, ...OUTSIDE].find((s) => s.name === you);
    if (me) {
      const [x, y] = pos(me.km, me.deg);
      youMark = `<circle class="site-you" cx="${x}" cy="${y}" r="13"/><text class="label" x="${x + 16}" y="${y - 12}">Lokasi Anda</text>`;
    }

    return `<svg class="pt-map" viewBox="0 0 640 400" role="img" aria-label="Ilustrasi peta: zona turunan radius ${RADIUS_KM} km di sekitar kawah, ${sites.length} lokasi di dalam zona, ${sites.filter((s) => s.zone === "new").length} baru masuk. Bukan peta asli.">
  <defs><marker id="pt-ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path class="ash-head" d="M0 0 10 5 0 10z"/></marker></defs>
  <rect class="bg" width="640" height="400"/>
  <path class="road-edge" d="M0 340 C 140 310, 230 355, 330 342 S 520 290, 640 312"/>
  <path class="road" d="M0 340 C 140 310, 230 355, 330 342 S 520 290, 640 312"/>
  <path class="road-edge" d="M70 0 C 115 90, 85 210, 140 400"/>
  <path class="road" d="M70 0 C 115 90, 85 210, 140 400"/>
  <path class="river" d="M326 210 C 352 262, 330 305, 372 400"/>
  <text class="place" x="482" y="262">SUKAMAJU</text>
  <text class="place" x="150" y="232">CIBODAS</text>
  <text class="place" x="190" y="380">CIKOLE</text>
  <circle class="prev" cx="${cx}" cy="${cy}" r="${R0}"/>
  <circle class="derived" cx="${cx}" cy="${cy}" r="${R}"/>
  <text class="label" x="${cx}" y="${cy - R - 10}" text-anchor="middle">zona turunan dari teks rekomendasi · radius ${RADIUS_KM} km</text>
  <text class="label label--small" x="252" y="282" text-anchor="end">batas lama ${PREV_RADIUS_KM} km</text>
  <path class="ash" d="M334 190 L468 84" marker-end="url(#pt-ah)"/>
  <text class="label" x="474" y="80">arah abu (VONA)</text>
  ${outside}
  ${inside}
  <path class="crater" d="M${cx} ${cy - 10} L${cx + 10} ${cy + 7} L${cx - 10} ${cy + 7} Z"><title>Kawah Gunung Contoh, Level III Siaga</title></path>
  ${youMark}
  <text class="label label--small" x="632" y="392" text-anchor="end">Ilustrasi, bukan peta asli</text>
</svg>`;
  }

  // ---------------------------------------------------------------- Tag status
  function ackTag(s) {
    switch (s.ack) {
      case "unsent": return `<span class="jk-tag jk-tag--dashed jk-tag--sm">Belum dikirim</span>`;
      case "sent": return `<span class="jk-tag jk-tag--info jk-tag--sm">${icon("send")}Terkirim ${s.sent}</span>`;
      case "noresp": return `<span class="jk-tag jk-tag--danger jk-tag--sm">${icon("alert")}Tidak merespons</span>`;
      case "escalated": return `<span class="jk-tag jk-tag--danger jk-tag--solid jk-tag--sm">${icon("escalate")}Dieskalasi</span>`;
      case "phone": return `<span class="jk-tag jk-tag--sm">${icon("phone")}Dihubungi via telepon ${s.at}</span>`;
      case "ack": return `<span class="jk-tag jk-tag--success jk-tag--sm jk-tag--wrap">${icon("check")}Diterima oleh ${esc(s.by)} ${s.at}</span>`;
      default: return "";
    }
  }
  const zoneTag = (s) => s.zone === "new"
    ? `<span class="jk-tag jk-tag--attention jk-tag--solid jk-tag--caps jk-tag--sm">Baru masuk</span>`
    : `<span class="jk-tag jk-tag--solid jk-tag--caps jk-tag--sm">Masih di dalam</span>`;
  const marker = (s) => s.zone === "new"
    ? `<span class="jk-site__marker jk-marker jk-marker--new jk-pulse" aria-hidden="true"></span>`
    : `<span class="jk-site__marker jk-marker" aria-hidden="true"></span>`;

  const isDone = (s) => s.ack === "ack" || s.ack === "phone";
  const isSilent = (s) => s.ack === "noresp" || s.ack === "escalated";
  const FILTERS = {
    all: () => true,
    unsent: (s) => s.ack === "unsent",
    waiting: (s) => s.ack === "sent",
    silent: isSilent,
    done: isDone,
  };
  const PRIORITY = { escalated: 0, noresp: 1, unsent: 2, sent: 3, phone: 4, ack: 5 };

  // ---------------------------------------------------------------- Dasbor
  function initDashboard() {
    const ui = { mode: "normal", filter: "all", noteFor: null, query: "" };

    $("[data-map]").innerHTML = mapSvg();

    function renderCounts() {
      const total = sites.length;
      const done = sites.filter(isDone).length;
      const unsent = sites.filter((s) => s.ack === "unsent").length;
      const counts = {
        all: total, unsent, waiting: sites.filter((s) => s.ack === "sent").length,
        silent: sites.filter(isSilent).length, done,
      };
      $$("[data-count]").forEach((el) => { el.textContent = counts[el.dataset.count]; });
      $("[data-tab-count='konfirmasi']").textContent = `${done}/${total}`;
      const prog = $("[data-progress]");
      prog.style.setProperty("--jk-value", (done / total).toFixed(3));
      $("[data-progress-label]").innerHTML = `<strong>${done} dari ${total}</strong> lokasi sudah menerima`;
      const bar = $("[role='progressbar']", prog);
      bar.setAttribute("aria-valuenow", done);
      bar.setAttribute("aria-valuemax", total);
      $("[data-unsent-note]").textContent = unsent ? `${unsent} lokasi belum dikirimi lembar` : "Semua lokasi sudah dikirimi lembar";
      $$("[data-send]").forEach((b) => {
        b.disabled = unsent === 0;
        b.lastElementChild.textContent = unsent ? "Kirim lembar info ke lokasi terdampak" : "Lembar sudah terkirim ke semua lokasi";
      });
    }

    function renderConfirm() {
      const list = $("[data-list='konfirmasi']");
      const rows = sites.filter(FILTERS[ui.filter]).sort((a, b) => PRIORITY[a.ack] - PRIORITY[b.ack] || a.name.localeCompare(b.name, "id"));
      if (!rows.length) { list.innerHTML = `<li class="pt-empty">Tidak ada lokasi dengan status ini.</li>`; return; }
      list.innerHTML = rows.map((s) => {
        const meta = [s.type, s.desa, `${fmtKm(s.km)} km`];
        if (s.sent && s.ack !== "sent") meta.push(`terkirim ${s.sent}`);
        if (s.ack === "escalated") meta.push(`ke ${esc(s.to)} ${s.at}`);
        const note = s.ack === "phone" && s.note ? `<span class="jk-site__meta">Catatan: ${esc(s.note)}</span>` : "";
        const actions = isSilent(s) && ui.mode === "normal" ? `<div class="jk-site__actions">
            <button class="jk-btn jk-btn--sm" type="button" data-action="resend" data-id="${s.id}">${icon("refresh")}Kirim ulang</button>
            <button class="jk-btn jk-btn--sm jk-btn--ghost" type="button" data-action="phone" data-id="${s.id}">${icon("phone")}Tandai sudah dihubungi via telepon</button>
          </div>` : "";
        const form = ui.noteFor === s.id ? `<div class="jk-field pt-notefield">
            <label class="jk-field__label" for="note-${s.id}">Catatan telepon (wajib)</label>
            <textarea class="jk-input" id="note-${s.id}" rows="2" placeholder="Siapa yang dihubungi, jam berapa, apa jawabannya" aria-describedby="note-err-${s.id}"></textarea>
            <span class="jk-field__error" id="note-err-${s.id}" hidden>Catatan wajib diisi sebelum disimpan.</span>
            <div class="pt-row">
              <button class="jk-btn jk-btn--sm jk-btn--primary" type="button" data-action="phone-save" data-id="${s.id}">Simpan</button>
              <button class="jk-btn jk-btn--sm jk-btn--ghost" type="button" data-action="phone-cancel">Batal</button>
            </div>
          </div>` : "";
        return `<li class="jk-site${s.zone === "new" ? " jk-site--new" : ""}">
          ${marker(s)}
          <span class="jk-site__name">${esc(s.name)}</span>
          <span class="jk-site__meta">${meta.join(" · ")}</span>
          <span class="jk-site__badges">${ackTag(s)}</span>
          ${note}${actions}${form}
        </li>`;
      }).join("");
      if (ui.noteFor) $(`#note-${ui.noteFor}`)?.focus();
    }

    function renderAffected() {
      const list = $("[data-list='terdampak']");
      const q = ui.query.trim().toLowerCase();
      const match = (s) => !q || `${s.name} ${s.desa} ${s.type}`.toLowerCase().includes(q);
      const html = TYPES.map((type) => {
        const rows = sites.filter((s) => s.type === type && match(s)).sort((a, b) => (a.zone === b.zone ? a.km - b.km : a.zone === "new" ? -1 : 1));
        if (!rows.length) return "";
        return `<li class="jk-sites__group">${type} · ${rows.length}</li>` + rows.map((s) => `<li class="jk-site${s.zone === "new" ? " jk-site--new" : ""}">
            ${marker(s)}
            <span class="jk-site__name">${esc(s.name)}</span>
            <span class="jk-site__meta">${esc(s.desa)} · ${fmtKm(s.km)} km dari kawah${s.pop ? ` · ± ${nf.format(s.pop)} jiwa` : ""}</span>
            <span class="jk-site__badges">${zoneTag(s)}</span>
          </li>`).join("");
      }).join("");
      list.innerHTML = html || `<li class="pt-empty">Tidak ada lokasi yang cocok dengan "${esc(ui.query)}".</li>`;
    }

    function addTimeline(text) {
      const li = document.createElement("li");
      li.className = "jk-timeline__item jk-timeline__item--action";
      li.innerHTML = `<time class="jk-timeline__time">${wib()}</time><div><div class="jk-timeline__title">${text}</div></div>`;
      $("[data-timeline]").prepend(li);
    }

    function renderAll() { renderCounts(); renderConfirm(); renderAffected(); }

    // Mode demo: normal, data basi, replay.
    function setMode(mode) {
      ui.mode = mode;
      $$("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
      $("#pt-header").classList.toggle("jk-stale", mode === "stale");
      $$("[data-when]").forEach((el) => { el.hidden = !el.dataset.when.split(" ").includes(mode); });
      $$("[data-send]").forEach((el) => { el.hidden = mode !== "normal"; });
      const fresh = $("[data-fresh]");
      fresh.className = mode === "stale" ? "jk-fresh jk-fresh--stale" : "jk-fresh";
      fresh.textContent = mode === "stale" ? "Dicek Jangkau: 47 menit lalu" : "Dicek Jangkau: 2 menit lalu";
      if (mode === "normal" && !sites.some((s) => s.ack === "unsent")) $("[data-newrec]").hidden = true;
      renderConfirm();
    }

    $$("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
    $$("[data-theme-set]").forEach((b) => b.addEventListener("click", () => {
      document.documentElement.dataset.theme = b.dataset.themeSet;
      $$("[data-theme-set]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }));

    // Tab
    $$("[role='tab']").forEach((tab) => tab.addEventListener("click", () => {
      $$("[role='tab']").forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        $(`#${t.getAttribute("aria-controls")}`).hidden = !on;
      });
    }));

    // Filter konfirmasi
    $("[data-filters]").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-filter]");
      if (!chip) return;
      ui.filter = chip.dataset.filter;
      $$("[data-filter]").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      renderConfirm();
    });

    $("[data-search]").addEventListener("input", (e) => { ui.query = e.target.value; renderAffected(); });

    // Aksi per baris
    $("[data-list='konfirmasi']").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const site = sites.find((s) => s.id === Number(btn.dataset.id));
      switch (btn.dataset.action) {
        case "resend":
          Object.assign(site, { ack: "sent", sent: wib() });
          addTimeline(`${esc(site.name)}: lembar dikirim ulang oleh operator Rina`);
          toast(`Lembar dikirim ulang ke ${site.name}`);
          renderAll();
          break;
        case "phone":
          ui.noteFor = site.id;
          renderConfirm();
          break;
        case "phone-cancel":
          ui.noteFor = null;
          renderConfirm();
          break;
        case "phone-save": {
          const field = $(`#note-${site.id}`);
          const note = field.value.trim();
          if (!note) {
            field.setAttribute("aria-invalid", "true");
            $(`#note-err-${site.id}`).hidden = false;
            field.focus();
            return;
          }
          Object.assign(site, { ack: "phone", at: wib(), note });
          ui.noteFor = null;
          addTimeline(`${esc(site.name)}: dihubungi via telepon oleh operator Rina`);
          toast(`Dicatat: ${site.name} sudah dihubungi via telepon`);
          renderAll();
          break;
        }
      }
    });

    // Kirim lembar ke lokasi yang belum dikirimi
    $$("[data-send]").forEach((btn) => btn.addEventListener("click", () => {
      if (ui.mode !== "normal") return;
      const targets = sites.filter((s) => s.ack === "unsent");
      if (!targets.length) return;
      const t = wib();
      targets.forEach((s) => Object.assign(s, { ack: "sent", sent: t }));
      $("[data-newrec]").hidden = true;
      addTimeline(`Lembar dikirim ke ${targets.length} lokasi baru oleh operator Rina`);
      toast(`Lembar terkirim ke ${targets.length} lokasi`);
      renderAll();
    }));

    // Ekspor CSV (data rekaan)
    $("[data-csv]").addEventListener("click", () => {
      const head = ["no", "nama", "jenis", "desa", "jarak_km", "posisi", "status_konfirmasi", "jam"];
      const label = { unsent: "belum dikirim", sent: "terkirim", noresp: "tidak merespons", escalated: "dieskalasi", phone: "dihubungi via telepon", ack: "diterima" };
      const rows = sites.map((s) => [s.no, s.name, s.type, s.desa, s.km, s.zone === "new" ? "baru masuk" : "masih di dalam", label[s.ack], s.at || s.sent || ""]);
      const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
      a.download = "jangkau-contoh-gunung-contoh.csv";
      a.click();
      URL.revokeObjectURL(a.href);
    });

    renderAll();
    setMode("normal");
  }

  // ---------------------------------------------------------------- Lembar HP
  function initSheet() {
    const params = new URLSearchParams(location.search);
    const state = params.get("state") || "normal";
    if (params.has("embed")) document.documentElement.dataset.embed = "";
    $$("[data-state-link]").forEach((a) => a.setAttribute("aria-current", String(a.dataset.stateLink === state)));
    $$("[data-when]").forEach((el) => { el.hidden = !el.dataset.when.split(" ").includes(state); });

    let siteName = "SD Negeri 2 Sukamaju";
    if (state === "luar") {
      siteName = "Pasar Desa Sukamaju";
      $("[data-site-name]").textContent = siteName;
      const zone = $("[data-zone]");
      zone.classList.add("jk-inzone--out");
      $(".jk-inzone__title", zone).textContent = "Lokasi Anda di luar zona";
      $(".jk-inzone__detail", zone).textContent = "3,4 km dari kawah. Zona saat ini radius 3 km.";
    }
    if (state === "diganti") {
      $("[data-sheet-body]").classList.add("jk-superseded");
      $("[data-official-text]").textContent = "Masyarakat di sekitar Gunung Contoh maupun pengunjung, wisatawan, dan pendaki tidak melakukan aktivitas apa pun di dalam radius 2 km dari kawah puncak.";
      $("[data-official-meta]").textContent = "Terbit di MAGMA: 11 Des 2026 09:00 WIB. Lembar lama.";
      $(".jk-inzone__detail", $("[data-zone]")).textContent = "1,9 km dari kawah. Zona lama radius 2 km.";
    }
    if (state === "offline") {
      const fresh = $("[data-fresh]");
      fresh.className = "jk-fresh jk-fresh--aging";
      fresh.innerHTML = `${icon("offline")}Data di HP ini: 14 mnt lalu`;
    }

    const ack = $("[data-ack]");
    ack?.addEventListener("click", () => {
      if (ack.dataset.state) return;
      if (state === "offline") {
        ack.dataset.state = "queued";
        ack.innerHTML = `${icon("offline")}Tersimpan di HP`;
        $("[data-ack-hint]").textContent = "Konfirmasi tersimpan, akan terkirim saat ada sinyal.";
      } else {
        ack.dataset.state = "done";
        ack.innerHTML = `${icon("check")}Diterima <time class="jk-num">${wib()}</time> WIB`;
        $("[data-ack-hint]").textContent = "Sudah terkirim ke BPBD. Tidak bisa ditekan lagi untuk kiriman ini.";
      }
      ack.disabled = true;
    });

    $("[data-map]").innerHTML = mapSvg({ you: siteName });

    // Pratinjau audio memakai suara bawaan browser. Aplikasi asli memakai MP3 yang dibuat server.
    $("[data-audio]")?.addEventListener("click", () => {
      const text = "Pengumuman. Berdasarkan informasi resmi MAGMA Indonesia dari PVMBG, Gunung Contoh berstatus Level 3, Siaga. "
        + "Rekomendasi: " + $("[data-official-text]").textContent.replace(/\bkm\b/g, "kilometer") + " "
        + "Informasi ini diterbitkan pada 11 Desember 2026 pukul 12.00 WIB. Ikuti arahan BPBD dan aparat setempat. Ini contoh suara untuk prototipe.";
      if (!("speechSynthesis" in window)) { toast("Browser ini tidak bisa memutar contoh suara"); return; }
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "id-ID";
      speechSynthesis.speak(u);
    });
  }

  // ---------------------------------------------------------------- Lembar PDF
  function initPdf() {
    $("[data-map]").innerHTML = mapSvg({ numbered: true });
    const label = { unsent: "Belum", sent: "Belum", noresp: "Belum", escalated: "Belum", phone: "Ya, telp", ack: "Ya" };
    const shortType = { "Jalur dan pos pendakian": "Pendakian" };
    const row = (s) => `<tr>
      <td class="jk-num"><span class="jk-pin${s.zone === "new" ? " jk-pin--new" : ""}">${s.no}</span></td>
      <td>${esc(s.name)}</td><td>${esc(shortType[s.type] || s.type)}</td>
      <td>${s.zone === "new" ? "Baru masuk" : "Di dalam"}</td>
      <td>${label[s.ack]}${isDone(s) ? ` ${s.at}` : ""}</td></tr>`;
    const head = `<thead><tr><th class="jk-num">No</th><th>Lokasi</th><th>Jenis</th><th>Posisi</th><th>Diterima</th></tr></thead>`;
    const half = Math.ceil(sites.length / 2);
    $("[data-tables]").innerHTML = [sites.slice(0, half), sites.slice(half)]
      .map((part) => `<table class="jk-table">${head}<tbody>${part.map(row).join("")}</tbody></table>`).join("");
    $("[data-print]")?.addEventListener("click", () => window.print());
  }

  const page = document.body.dataset.page;
  if (page === "dasbor") initDashboard();
  if (page === "lembar") initSheet();
  if (page === "pdf") initPdf();
})();
