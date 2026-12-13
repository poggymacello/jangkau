# Daftar komponen (SBOM)

Dibuat otomatis oleh `backend/scripts/sbom.py` pada 2026-12-13. Jangan diubah manual; jalankan ulang skripnya setelah dependensi berubah.

Semua komponen di bawah open source. Layanan luar yang dipakai saat berjalan: API MAGMA (milik PVMBG, lewat backend saja), OpenFreeMap (data OSM, ODbL) untuk peta dasar, dan layanan push peramban (protokol Web Push standar W3C/IETF; jalur alternatif open source: ntfy). Tidak ada SDK Google Maps, Mapbox GL v2+, atau SDK notifikasi proprietary.

Data terbuka yang dipakai peta: OpenStreetMap lewat OpenFreeMap (ODbL), elevasi Terrain Tiles (AWS Open Data) dan Open-Meteo (CC BY 4.0), citra Sentinel-2 cloudless 2016 dari EOX (CC BY 4.0), dan font Inter serta Manrope yang dibundel sendiri lewat Fontsource (OFL-1.1). Tidak ada citra Esri, Google Street View, atau Google Fonts (dihapus 12 Des 2026 untuk menekan jumlah komponen proprietary).

Model bahasa (opsional, hanya untuk draf ringkasan laporan DOCX): Qwen3.8-27B dari Qwen, bobot terbuka berlisensi Apache-2.0 (https://huggingface.co/Qwen/Qwen3.8-27B). Backend memanggilnya lewat format OpenAI Chat Completions, jadi server inferensinya diganti lewat env `LLM_BASE_URL` tanpa mengubah kode. Runtime open source untuk menjalankannya sendiri: llama.cpp (MIT), Ollama (MIT), atau vLLM (Apache-2.0). Demo daring memanggil model yang sama lewat penyedia inferensi OpenScale (layanan proprietary berformat OpenAI) karena VM demo tidak punya GPU; penggantinya salah satu runtime open source di atas (Ketentuan Teknis 10.5). Tanpa model, laporan tetap dibuat dari templat.

Hosting: server mana pun yang menjalankan Linux. Stack-nya open source semua: Ubuntu, Python + uvicorn, Caddy (Apache-2.0), SQLite (public domain). Penyedia VM (mis. Azure) hanya tempat menyewa mesin dan bisa diganti VPS lain atau server sendiri tanpa mengubah kode: `deploy/setup.sh` berjalan di Ubuntu biasa.

## Perlu ditinjau

Tidak ada lisensi copyleft kuat atau tidak jelas di dependensi produksi.

## Backend (Python, 46 paket produksi)

Ringkasan lisensi: MIT (13), BSD-3-Clause (8), Apache-2.0 (6), MIT; MIT License (5), BSD License; BSD-3-Clause (2), MPL-2.0 (2), PSF-2.0; Python Software Foundation License (1), Apache-2.0 AND MIT (1), Apache 2.0; Apache Software License (1), MPL-2.0; Mozilla Public License 2.0 (MPL 2.0) (1), MIT-0 (1), BSD License (1), Apache-2.0 OR BSD-3-Clause (1), BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 (1), Apache Software License; Apache-2.0 (1), PSF-2.0 (1).

| Komponen | Versi | Lisensi | Sumber |
|---|---|---|---|
| aiohappyeyeballs | 2.7.1 | PSF-2.0; Python Software Foundation License | https://github.com/aio-libs/aiohappyeyeballs |
| aiohttp | 3.14.5 | Apache-2.0 AND MIT | https://github.com/aio-libs/aiohttp |
| aiosignal | 1.4.0 | Apache 2.0; Apache Software License | https://github.com/aio-libs/aiosignal |
| annotated-doc | 0.0.7 | MIT | https://github.com/fastapi/annotated-doc |
| annotated-types | 0.8.0 | MIT | https://github.com/annotated-types/annotated-types |
| anyio | 4.16.0 | MIT | https://anyio.readthedocs.io/en/stable/versionhistory.html |
| APScheduler | 3.11.3 | MIT; MIT License | https://apscheduler.readthedocs.io/en/3.x/versionhistory.html |
| attrs | 26.1.0 | MIT | https://www.attrs.org/en/stable/changelog.html |
| certifi | 2026.11.20 | MPL-2.0; Mozilla Public License 2.0 (MPL 2.0) | https://github.com/certifi/python-certifi |
| cffi | 2.1.1 | MIT-0 | https://cffi.readthedocs.io/en/latest/whatsnew.html |
| charset-normalizer | 3.5.3 | MIT | https://github.com/jawah/charset_normalizer/blob/master/CHANGELOG.md |
| click | 8.5.1 | BSD-3-Clause | https://github.com/pallets/click/ |
| colorama | 0.4.6 | BSD License | https://github.com/tartley/colorama |
| cryptography | 51.0.1 | Apache-2.0 OR BSD-3-Clause | https://github.com/pyca/cryptography |
| fastapi | 0.167.0 | MIT | https://github.com/fastapi/fastapi |
| frozenlist | 1.8.0 | Apache-2.0 | https://github.com/aio-libs/frozenlist |
| h11 | 0.16.0 | MIT; MIT License | https://github.com/python-hyper/h11 |
| http_ece | 1.2.2 | MIT | https://github.com/web-push-libs/encrypted-content-encoding |
| httpcore | 1.0.9 | BSD-3-Clause | https://www.encode.io/httpcore/ |
| httptools | 0.9.0 | MIT | https://github.com/MagicStack/httptools |
| httpx | 0.28.1 | BSD License; BSD-3-Clause | https://github.com/encode/httpx |
| idna | 3.22 | BSD-3-Clause | https://github.com/kjd/idna |
| multidict | 7.2.1 | Apache-2.0 | https://github.com/aio-libs/multidict |
| numpy | 2.4.6 | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 | https://numpy.org |
| opentelemetry-api | 1.46.1 | Apache-2.0 | https://github.com/open-telemetry/opentelemetry-python/tree/main/opentelemetry-api |
| propcache | 0.5.4 | Apache-2.0 | https://github.com/aio-libs/propcache |
| py-vapid | 1.9.6 | MPL-2.0 | https://github.com/mozilla-services/vapid |
| pycparser | 3.12 | BSD-3-Clause | https://github.com/eliben/pycparser |
| pydantic | 2.14.4 | MIT | https://github.com/pydantic/pydantic |
| pydantic_core | 2.50.5 | MIT | https://github.com/pydantic |
| pyproj | 3.7.1 | MIT; MIT License | https://pyproj4.github.io/pyproj/ |
| python-dotenv | 1.2.4 | BSD-3-Clause | https://github.com/theskumar/python-dotenv |
| pywebpush | 2.5.0 | MPL-2.0 | https://github.com/web-push-libs/pywebpush |
| PyYAML | 6.0.4 | MIT; MIT License | https://pyyaml.org/ |
| requests | 2.34.2 | Apache Software License; Apache-2.0 | https://github.com/psf/requests |
| shapely | 2.2.0 | BSD-3-Clause | https://github.com/shapely/shapely |
| starlette | 1.10.0 | BSD-3-Clause | https://github.com/Kludex/starlette |
| typing-inspection | 0.4.5 | MIT | https://github.com/pydantic/typing-inspection |
| typing_extensions | 4.16.0 | PSF-2.0 | https://github.com/python/typing_extensions |
| tzdata | 2026.6 | Apache-2.0 | https://github.com/python/tzdata |
| tzlocal | 5.4.5 | MIT | https://github.com/regebro/tzlocal/blob/master/CHANGES.txt |
| urllib3 | 2.8.0 | MIT | https://github.com/urllib3/urllib3/blob/main/CHANGES.rst |
| uvicorn | 0.34.0 | BSD License; BSD-3-Clause | https://www.uvicorn.org/ |
| watchfiles | 1.3.0 | MIT; MIT License | https://github.com/samuelcolvin/watchfiles |
| websockets | 17.4 | BSD-3-Clause | https://github.com/python-websockets/websockets |
| yarl | 1.25.1 | Apache-2.0 | https://github.com/aio-libs/yarl |

## Dasbor dan lembar (npm, 162 paket produksi)

Ringkasan lisensi: MIT (130), ISC (11), BSD-3-Clause (7), BSD-2-Clause (3), Apache-2.0 (3), OFL-1.1 (2), MPL-2.0 (2), (MIT OR Apache-2.0) (1), BlueOak-1.0.0 (1), Unlicense (1), 0BSD (1).

| Komponen | Versi | Lisensi | Sumber |
|---|---|---|---|
| @floating-ui/core | 1.8.0 | MIT | https://floating-ui.com |
| @floating-ui/dom | 1.8.0 | MIT | https://floating-ui.com |
| @floating-ui/react-dom | 2.1.9 | MIT | https://floating-ui.com/docs/react-dom |
| @floating-ui/utils | 0.2.12 | MIT | https://floating-ui.com |
| @fontsource-variable/inter | 5.3.1 | OFL-1.1 | https://fontsource.org/fonts/inter |
| @fontsource-variable/manrope | 5.3.2 | OFL-1.1 | https://fontsource.org/fonts/manrope |
| @jridgewell/gen-mapping | 0.3.13 | MIT | https://github.com/jridgewell/sourcemaps/tree/main/packages/gen-mapping |
| @jridgewell/remapping | 2.3.5 | MIT | https://github.com/jridgewell/sourcemaps/tree/main/packages/remapping |
| @jridgewell/resolve-uri | 3.1.3 | MIT | https://github.com/jridgewell/resolve-uri#readme |
| @jridgewell/source-map | 0.3.11 | MIT | https://github.com/jridgewell/sourcemaps/tree/main/packages/source-map |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT | https://github.com/jridgewell/sourcemaps/tree/main/packages/sourcemap-codec |
| @jridgewell/trace-mapping | 0.3.31 | MIT | https://github.com/jridgewell/sourcemaps/tree/main/packages/trace-mapping |
| @mapbox/jsonlint-lines-primitives | 2.0.3 | MIT | https://github.com/mapbox/jsonlint#readme |
| @mapbox/point-geometry | 1.1.0 | ISC | https://github.com/mapbox/point-geometry |
| @mapbox/tiny-sdf | 2.3.0 | BSD-2-Clause | https://github.com/mapbox/tiny-sdf#readme |
| @mapbox/unitbezier | 1.0.0 | BSD-2-Clause | https://github.com/mapbox/unitbezier |
| @mapbox/vector-tile | 3.0.0 | BSD-3-Clause | https://github.com/mapbox/vector-tile-js#readme |
| @maplibre/geojson-vt | 7.0.1 | ISC | https://github.com/maplibre/geojson-vt#readme |
| @maplibre/maplibre-gl-style-spec | 27.2.0 | ISC | https://maplibre.org/maplibre-style-spec/ |
| @maplibre/mlt | 1.4.0 | (MIT OR Apache-2.0) | https://github.com/maplibre/maplibre-tile-spec/#readme |
| @maplibre/vt-pbf | 4.3.3 | MIT | https://github.com/maplibre/vt-pbf#readme |
| @oxc-project/types | 0.161.0 | MIT | https://oxc.rs |
| @radix-ui/react-alert-dialog | 1.2.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-arrow | 1.1.20 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-avatar | 1.3.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-checkbox | 1.4.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-collapsible | 1.2.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-collection | 1.2.3 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-compose-refs | 1.1.7 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-context | 1.3.2 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-dialog | 1.3.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-direction | 1.2.2 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-dismissable-layer | 1.2.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-dropdown-menu | 2.2.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-focus-guards | 1.2.2 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-focus-scope | 1.3.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-icons | 1.3.2 | MIT | https://www.npmjs.com/package/@radix-ui/react-icons |
| @radix-ui/react-id | 1.1.6 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-label | 2.1.20 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-menu | 2.2.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-popover | 1.3.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-popper | 1.4.3 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-portal | 1.2.3 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-presence | 1.1.13 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-primitive | 2.2.3 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-radio-group | 1.5.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-roving-focus | 1.2.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-scroll-area | 1.4.3 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-select | 2.4.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-separator | 1.2.3 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-slot | 1.5.3 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-switch | 1.4.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-tabs | 1.2.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-tooltip | 1.4.4 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-use-callback-ref | 1.1.7 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-use-controllable-state | 1.3.3 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-use-effect-event | 0.0.7 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-use-is-hydrated | 0.1.5 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-use-layout-effect | 1.1.6 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-use-size | 1.1.7 | MIT | https://radix-ui.com/primitives |
| @radix-ui/react-visually-hidden | 1.2.16 | MIT | https://radix-ui.com/primitives |
| @radix-ui/utils | 0.0.5 | MIT | https://radix-ui.com/primitives |
| @rolldown/binding-win32-x64-msvc | 1.4.0 | MIT | https://rolldown.rs/ |
| @rolldown/pluginutils | 1.1.2 | MIT | https://github.com/rolldown/plugins/tree/main/packages/pluginutils#readme |
| @tailwindcss/node | 4.3.5 | MIT | https://tailwindcss.com |
| @tailwindcss/oxide | 4.3.5 | MIT | https://github.com/tailwindlabs/tailwindcss#readme |
| @tailwindcss/oxide-wasm32-wasi | 4.3.5 | MIT | https://github.com/tailwindlabs/tailwindcss#readme |
| @tailwindcss/oxide-win32-x64-msvc | 4.3.5 | MIT | https://github.com/tailwindlabs/tailwindcss#readme |
| @tailwindcss/vite | 4.3.5 | MIT | https://tailwindcss.com |
| @tanstack/history | 1.162.5 | MIT | https://tanstack.com/router |
| @tanstack/react-router | 1.171.0 | MIT | https://tanstack.com/router |
| @tanstack/react-store | 0.11.4 | MIT | https://tanstack.com/store |
| @tanstack/react-table | 8.21.3 | MIT | https://tanstack.com/table |
| @tanstack/router-core | 1.172.0 | MIT | https://tanstack.com/router |
| @tanstack/store | 0.11.3 | MIT | https://tanstack.com/store |
| @tanstack/table-core | 8.21.3 | MIT | https://tanstack.com/table |
| @types/geojson | 7946.0.16 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/geojson |
| @types/node | 26.6.12 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/node |
| @types/trusted-types | 2.0.7 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/trusted-types |
| acorn | 8.19.0 | MIT | https://github.com/acornjs/acorn |
| bidi-js | 1.1.0 | MIT | https://github.com/lojjic/bidi-js#readme |
| buffer-from | 1.1.2 | MIT | https://github.com/LinusU/buffer-from#readme |
| class-variance-authority | 0.7.1 | Apache-2.0 | https://github.com/joe-bell/cva#readme |
| clsx | 2.1.1 | MIT | https://github.com/lukeed/clsx#readme |
| cmdk | 1.1.1 | MIT | https://github.com/pacocoursey/cmdk#readme |
| commander | 2.20.3 | MIT | https://github.com/tj/commander.js#readme |
| cookie-es | 3.1.1 | MIT | https://github.com/unjs/cookie-es#readme |
| detect-libc | 2.1.2 | Apache-2.0 | https://github.com/lovell/detect-libc#readme |
| detect-node-es | 1.1.0 | MIT | https://github.com/thekashey/detect-node |
| docx | 9.16.2 | MIT | https://docx.js.org |
| earcut | 3.2.4 | ISC | https://github.com/mapbox/earcut#readme |
| enhanced-resolve | 5.27.2 | MIT | https://github.com/webpack/enhanced-resolve#readme |
| fdir | 6.5.0 | MIT | https://github.com/thecodrr/fdir#readme |
| fflate | 0.8.4 | MIT | https://101arrowz.github.io/fflate |
| get-nonce | 1.0.1 | MIT | https://github.com/theKashey/get-nonce |
| gl-matrix | 3.4.4 | MIT | http://glmatrix.net |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 | https://github.com/isaacs/node-graceful-fs#readme |
| idb | 7.1.1 | ISC | https://github.com/jakearchibald/idb#readme |
| idb-keyval | 6.3.0 | Apache-2.0 | https://github.com/jakearchibald/idb-keyval#readme |
| isbot | 5.2.5 | Unlicense | https://isbot.js.org |
| jiti | 2.7.0 | MIT | https://github.com/unjs/jiti#readme |
| json-stringify-pretty-compact | 4.0.0 | MIT | https://github.com/lydell/json-stringify-pretty-compact#readme |
| kdbush | 4.1.0 | ISC | https://github.com/mourner/kdbush#readme |
| lightningcss | 1.33.0 | MPL-2.0 | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | https://github.com/parcel-bundler/lightningcss#readme |
| lucide-react | 1.89.0 | ISC | https://lucide.dev |
| magic-string | 1.4.5 | MIT | https://github.com/Rich-Harris/magic-string#readme |
| maplibre-contour | 0.2.0 | BSD-3-Clause | https://github.com/onthegomap/maplibre-contour |
| maplibre-gl | 6.22.0 | BSD-3-Clause | https://maplibre.org/ |
| minimist | 1.2.8 | MIT | https://github.com/minimistjs/minimist |
| murmurhash-js | 1.0.0 | MIT | https://github.com/mikolalysenko/murmurhash-js#readme |
| nanoid | 3.3.20 | MIT | https://github.com/ai/nanoid#readme |
| nanoid | 6.0.2 | MIT | https://github.com/ai/nanoid#readme |
| napi-windows-process-start-time | 0.1.0 | MIT | https://github.com/sapphi-red/napi-windows-process-start-time#readme |
| pbf | 5.2.1 | BSD-3-Clause | https://github.com/mapbox/pbf |
| picocolors | 1.1.1 | ISC | https://github.com/alexeyraspopov/picocolors#readme |
| picomatch | 4.0.7 | MIT | https://github.com/micromatch/picomatch |
| pmtiles | 4.5.0 | BSD-3-Clause | https://github.com/protomaps/pmtiles |
| postcss | 8.5.34 | MIT | https://postcss.org/ |
| potpack | 2.1.0 | ISC | https://mapbox.github.io/potpack/ |
| protocol-buffers-schema | 3.6.1 | MIT | https://github.com/mafintosh/protocol-buffers-schema |
| quickselect | 3.0.0 | ISC | https://github.com/mourner/quickselect#readme |
| react | 19.3.1 | MIT | https://react.dev/ |
| react-dom | 19.3.1 | MIT | https://react.dev/ |
| react-remove-scroll | 2.7.2 | MIT | https://github.com/theKashey/react-remove-scroll#readme |
| react-remove-scroll-bar | 2.3.8 | MIT | https://github.com/theKashey/react-remove-scroll-bar#readme |
| react-style-singleton | 2.2.3 | MIT | https://github.com/theKashey/react-style-singleton#readme |
| react-top-loading-bar | 3.0.2 | MIT | https://klendi.github.io/react-top-loading-bar |
| require-from-string | 2.0.2 | MIT | https://github.com/floatdrop/require-from-string#readme |
| rolldown | 1.4.0 | MIT | https://rolldown.rs/ |
| scheduler | 0.28.0 | MIT | https://react.dev/ |
| seroval | 1.9.1 | MIT | https://seroval.pages.dev |
| seroval-plugins | 1.9.0 | MIT | https://seroval.pages.dev/docs/using-plugins |
| sonner | 2.0.8 | MIT | https://sonner.emilkowal.ski/ |
| source-map | 0.6.1 | BSD-3-Clause | https://github.com/mozilla/source-map |
| source-map-js | 1.3.0 | BSD-3-Clause | https://github.com/7rulnik/source-map-js |
| source-map-support | 0.5.21 | MIT | https://github.com/evanw/node-source-map-support#readme |
| tailwind-merge | 3.7.3 | MIT | https://github.com/dcastil/tailwind-merge |
| tailwindcss | 4.3.5 | MIT | https://tailwindcss.com |
| tapable | 2.3.6 | MIT | https://github.com/webpack/tapable |
| terser | 5.51.4 | BSD-2-Clause | https://terser.org |
| three | 0.182.0 | MIT | https://threejs.org/ |
| tinyglobby | 0.2.17 | MIT | https://superchupu.dev/tinyglobby |
| tinyqueue | 3.0.0 | ISC | https://github.com/mourner/tinyqueue |
| tslib | 2.9.1 | 0BSD | https://www.typescriptlang.org/ |
| tw-animate-css | 1.4.0 | MIT | https://github.com/Wombosvideo/tw-animate-css#readme |
| undici-types | 8.9.0 | MIT | https://undici.nodejs.org |
| uqr | 0.1.3 | MIT | https://github.com/unjs/uqr#readme |
| use-callback-ref | 1.3.3 | MIT | https://www.npmjs.com/package/use-callback-ref |
| use-sidecar | 1.1.3 | MIT | https://github.com/theKashey/use-sidecar |
| use-sync-external-store | 1.7.0 | MIT | https://github.com/react/react#readme |
| vite | 8.4.2 | MIT | https://vite.dev |
| workbox-cacheable-response | 7.4.1 | MIT | https://github.com/GoogleChrome/workbox |
| workbox-core | 7.4.1 | MIT | https://github.com/GoogleChrome/workbox |
| workbox-expiration | 7.4.1 | MIT | https://github.com/GoogleChrome/workbox |
| workbox-precaching | 7.4.1 | MIT | https://github.com/GoogleChrome/workbox |
| workbox-range-requests | 7.4.1 | MIT | https://github.com/GoogleChrome/workbox |
| workbox-routing | 7.4.1 | MIT | https://github.com/GoogleChrome/workbox |
| workbox-strategies | 7.4.1 | MIT | https://github.com/GoogleChrome/workbox |
| workbox-window | 7.4.1 | MIT | https://github.com/GoogleChrome/workbox |
| zod | 4.6.7 | MIT | https://zod.dev |
| zustand | 5.1.0 | MIT | https://github.com/pmndrs/zustand |

## Komponen yang disertakan sebagai kode

| Komponen | Lisensi | Berkas lisensi |
|---|---|---|
| shadcn-admin (kerangka dasbor) | MIT | `web/dashboard/LICENSE.shadcn-admin` |
| mapcn (komponen peta) | MIT | `web/dashboard/LICENSE.mapcn` |
