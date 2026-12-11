// Pembuat elemen kecil. Semua teks masuk lewat text node (textContent), tidak pernah innerHTML,
// jadi teks dari API (rekomendasi, nama lokasi) tidak bisa menyisipkan markup.

type Anak = Node | string | number | null | undefined | false | Anak[];
type Atribut = Record<string, string | number | boolean | null | undefined | EventListener>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  atribut: Atribut | null = null,
  ...anak: Anak[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (atribut) {
    for (const [k, v] of Object.entries(atribut)) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2), v);
      } else if (k === 'class') {
        el.className = String(v);
      } else if (v === true) {
        el.setAttribute(k, '');
      } else {
        el.setAttribute(k, String(v));
      }
    }
  }
  tambah(el, anak);
  return el;
}

function tambah(el: Element, anak: Anak[]): void {
  for (const a of anak) {
    if (a === null || a === undefined || a === false) continue;
    if (Array.isArray(a)) tambah(el, a);
    else if (a instanceof Node) el.appendChild(a);
    else el.appendChild(document.createTextNode(String(a)));
  }
}

export function ganti(el: Element, ...anak: Anak[]): void {
  el.replaceChildren();
  tambah(el, anak);
}

/** Hanya tautan https ke host yang diizinkan; selain itu null (tidak dirender sebagai tautan). */
export function urlTepercaya(url: string | null | undefined, hostIzin: string[]): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    if (!hostIzin.some((hh) => u.hostname === hh || u.hostname.endsWith(`.${hh}`))) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function angka(n: number, digit = 0): string {
  return n.toLocaleString('id-ID', { maximumFractionDigits: digit, minimumFractionDigits: digit });
}
