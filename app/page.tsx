import Link from "next/link";
import { ArrowRight } from "lucide-react";

const PRIMARY =
  "inline-flex items-center justify-center rounded-[14px] bg-(--emerald-700) px-7 py-4 text-[17px] font-bold text-white transition-colors hover:bg-(--emerald-600)";
const TILE = "rounded-3xl p-6 sm:p-[30px]";
const TILE_TITLE = "text-[25px] sm:text-[27px] font-extrabold leading-tight tracking-[-0.035em]";
const SMALL_TITLE = "text-[22px] font-extrabold leading-tight tracking-[-0.03em]";

/** Kelopak kawung mengikuti alur data searah jarum jam, mulai dari kiri atas. */
const PETALS = [
  { name: "Sumber", note: "file, API", x: 134, y: 134, rotate: 45, fill: "#FFFFFF", left: "26.5%", top: "27%" },
  { name: "Bronze", note: "apa adanya", x: 346, y: 134, rotate: -45, fill: "var(--tile-bronze)", left: "73.5%", top: "27%" },
  { name: "Silver", note: "sudah bersih", x: 346, y: 346, rotate: 45, fill: "var(--tile-silver)", left: "73.5%", top: "73%" },
  { name: "Gold", note: "siap pakai", x: 134, y: 346, rotate: -45, fill: "var(--tile-gold)", left: "26.5%", top: "73%" },
];

/** Kelopak motif di sekelilingnya, terpotong oleh tepi kotak. */
const NEIGHBOURS = [
  [-78, 134, -45], [-78, 346, 45], [558, 134, 45], [558, 346, -45],
  [134, -78, -45], [346, -78, 45], [134, 558, 45], [346, 558, -45],
];

const PIPELINE = ["Clean", "Validate", "Aggregate"];
const QUALITY = [
  { label: "Kelengkapan", value: 96 },
  { label: "Keunikan", value: 88 },
  { label: "Kesegaran", value: 61 },
];
const ANSWER = [
  { label: "K-01", value: 412 },
  { label: "K-02", value: 388 },
  { label: "K-03", value: 301 },
];

function Connector() {
  return <span aria-hidden="true" className="h-0.5 w-3 bg-(--text-primary)" />;
}

function KawungFlow() {
  return (
    <div className="relative aspect-square w-full max-w-[540px]">
      <svg aria-hidden="true" viewBox="0 0 480 480" className="absolute inset-0 h-full w-full overflow-visible">
        <g fill="var(--kawung-shade)">
          {NEIGHBOURS.map(([x, y, rotate]) => (
            <ellipse key={`${x}:${y}`} rx="138" ry="76" transform={`translate(${x} ${y}) rotate(${rotate})`} />
          ))}
        </g>
        {PETALS.map((p) => (
          <ellipse key={p.name} rx="138" ry="76" fill={p.fill} transform={`translate(${p.x} ${p.y}) rotate(${p.rotate})`} />
        ))}
        <circle cx="240" cy="240" r="50" fill="var(--text-primary)" stroke="var(--emerald-700)" strokeWidth="8" />
        <path d="M221 256v-14M240 256v-32M259 256v-22" stroke="var(--tile-gold)" strokeWidth="6" strokeLinecap="round" />
      </svg>
      <ol aria-label="Alur data" className="m-0 list-none p-0">
        {PETALS.map((p) => (
          <li
            key={p.name}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-center leading-tight"
            style={{ left: p.left, top: p.top }}
          >
            <span className="block text-lg font-extrabold tracking-[-0.02em] sm:text-[21px]">{p.name}</span>
            <span className="block text-sm font-medium">{p.note}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function KawungPattern() {
  return (
    <svg aria-hidden="true" className="absolute inset-0 h-full w-full">
      <defs>
        <pattern id="kawung" width="132" height="132" patternUnits="userSpaceOnUse">
          <g fill="var(--kawung-shade)">
            <ellipse rx="43" ry="23" transform="translate(33 33) rotate(45)" />
            <ellipse rx="43" ry="23" transform="translate(99 33) rotate(-45)" />
            <ellipse rx="43" ry="23" transform="translate(33 99) rotate(-45)" />
            <ellipse rx="43" ry="23" transform="translate(99 99) rotate(45)" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#kawung)" />
    </svg>
  );
}

export default function LandingPage() {
  return (
    <div
      className="min-h-screen bg-(--emerald-tint) text-(--text-primary)"
      style={{ fontFamily: "'Plus Jakarta Sans', var(--font-body)" }}
    >
      <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-4">
        <header className="flex items-center justify-between gap-4 px-2 py-1">
          <Link href="/" className="flex min-h-11 items-center gap-2.5 text-(--text-primary)">
            <img src="/logo-emblem.png" alt="" className="h-[30px] w-9 object-contain" />
            <span className="text-xl font-extrabold tracking-[-0.03em]">GaungNusa</span>
          </Link>
          <nav aria-label="Navigasi utama" className="flex items-center gap-6 text-[15px] font-semibold">
            <a href="#fitur" className="hidden py-2.5 text-(--text-primary) hover:text-(--emerald-700) sm:block">
              Fitur
            </a>
            <a href="#instalasi" className="hidden py-2.5 text-(--text-primary) hover:text-(--emerald-700) sm:block">
              Instalasi
            </a>
            <Link
              href="/login"
              className="rounded-xl bg-(--emerald-700) px-[22px] py-[11px] text-white transition-colors hover:bg-(--emerald-600)"
            >
              Masuk
            </Link>
          </nav>
        </header>

        <main className="flex flex-col gap-4">
          <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
            <section className="flex flex-col justify-between gap-10 rounded-3xl bg-white p-7 sm:p-12">
              <h1 className="m-0 text-balance text-[clamp(2.5rem,5.6vw,4.5rem)] font-extrabold leading-[1.02] tracking-[-0.035em] [word-spacing:0.06em]">
                Data dari mana saja, rapi di satu tempat.
              </h1>
              <div className="flex flex-col items-start gap-6">
                <p className="m-0 max-w-[470px] text-[19px] text-(--text-secondary)">
                  GaungNusa mengumpulkan, membersihkan, dan menyajikan data tim Anda. Berjalan di server sendiri.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Link href="/login" className={PRIMARY}>
                    Buka platform
                  </Link>
                  <a
                    href="#fitur"
                    className="inline-flex items-center rounded-[14px] bg-(--emerald-tint) px-7 py-4 text-[17px] font-bold text-(--text-primary) transition-colors hover:bg-(--emerald-border)"
                  >
                    Lihat fiturnya
                  </a>
                </div>
              </div>
            </section>
            <div className="flex items-center justify-center overflow-hidden rounded-3xl bg-(--emerald-700)">
              <KawungFlow />
            </div>
          </div>

          <div id="fitur" className="grid scroll-mt-4 gap-4 lg:grid-cols-[1.7fr_1fr]">
            <section className={`${TILE} flex flex-col justify-between gap-8 bg-white`}>
              <div>
                <h2 className={`${TILE_TITLE} mb-1.5`}>Susun pipeline secara visual</h2>
                <p className="m-0 text-[17px] text-(--text-secondary)">
                  Atur langkahnya sekali, lalu jalankan lagi saat data baru masuk.
                </p>
              </div>
              <ol
                aria-label="Contoh langkah pipeline"
                className="m-0 flex list-none flex-wrap items-center gap-x-[7px] gap-y-3 p-0 text-[15px] font-bold"
              >
                <li className="rounded-xl px-[18px] py-[15px] shadow-[inset_0_0_0_2px_var(--text-primary)]">produksi.csv</li>
                {PIPELINE.map((step) => (
                  <li key={step} className="flex items-center gap-[7px]">
                    <Connector />
                    <span className="rounded-xl bg-(--emerald-tint) px-[18px] py-[15px]">{step}</span>
                  </li>
                ))}
                <li className="flex items-center gap-[7px]">
                  <Connector />
                  <span className="rounded-xl bg-(--tile-gold) px-[18px] py-[15px]">agg_produksi</span>
                </li>
              </ol>
            </section>

            <section className={`${TILE} flex flex-col justify-between gap-4 bg-(--tile-gold)`}>
              <p className="m-0 text-[92px] font-extrabold leading-[0.9] tracking-[-0.07em]">
                87<span className="text-[26px] font-bold tracking-[-0.02em]"> dari 100</span>
              </p>
              <dl className="m-0 flex flex-col gap-[7px] text-[15px] font-semibold">
                {QUALITY.map((q) => (
                  <div key={q.label} className="flex items-center gap-2.5">
                    <dt className="w-[100px] shrink-0">{q.label}</dt>
                    <dd className="m-0 flex flex-1 items-center gap-2.5">
                      <span aria-hidden="true" className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/15">
                        <span className="block h-full rounded-full bg-(--text-primary)" style={{ width: `${q.value}%` }} />
                      </span>
                      <span className="w-6 text-right">{q.value}</span>
                    </dd>
                  </div>
                ))}
              </dl>
              <div>
                <h2 className={`${SMALL_TITLE} mb-1`}>Kualitas tabel terlihat</h2>
                <p className="m-0 text-base">Yang diaudit punya skor. Yang belum, ditandai.</p>
              </div>
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-[5fr_3.4fr_4.3fr]">
            <section className={`${TILE} flex flex-col gap-6 bg-(--emerald-700) text-white`}>
              <div>
                <h2 className={`${TILE_TITLE} mb-1.5`}>Tanya, lalu periksa jawabannya</h2>
                <p className="m-0 text-[17px] text-(--emerald-border)">SQL yang dipakai selalu disertakan.</p>
              </div>
              <p className="m-0 self-end rounded-2xl rounded-br bg-(--tile-gold) px-[18px] py-3 text-base font-semibold text-(--text-primary)">
                Sumur mana paling tinggi?
              </p>
              <div className="flex flex-1 flex-col justify-center gap-2.5 rounded-2xl bg-white p-5 text-[15px] font-bold text-(--text-primary)">
                {ANSWER.map((row, i) => (
                  <div key={row.label} className="flex items-center gap-3">
                    <span className="w-11 shrink-0">{row.label}</span>
                    <span aria-hidden="true" className="flex-1">
                      <span
                        className={`block h-5 rounded-md ${i === 0 ? "bg-(--emerald-700)" : "bg-(--emerald-border)"}`}
                        style={{ width: `${Math.round((row.value / ANSWER[0].value) * 100)}%` }}
                      />
                    </span>
                    <span className="w-8 text-right">{row.value}</span>
                  </div>
                ))}
                <code className="mt-2 font-mono text-[13px] font-normal text-(--text-secondary) wrap-anywhere">
                  SELECT sumur, SUM(bbl) FROM gold.agg_produksi GROUP BY sumur
                </code>
              </div>
            </section>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <section className="flex flex-col justify-between gap-4 rounded-3xl bg-(--tile-silver) p-[26px]">
                <svg aria-hidden="true" viewBox="0 0 220 84" className="h-auto w-full max-w-60">
                  <g fill="none" stroke="var(--text-primary)" strokeWidth="3">
                    <path d="M22 18C66 18 66 42 110 42M22 66C66 66 66 42 110 42M110 42H198" />
                    <circle cx="110" cy="42" r="13" fill="#FFFFFF" />
                    <circle cx="198" cy="42" r="15" fill="var(--tile-gold)" />
                  </g>
                  <circle cx="22" cy="18" r="13" fill="var(--clay-500)" />
                  <circle cx="22" cy="66" r="13" fill="var(--clay-500)" />
                </svg>
                <div>
                  <h2 className={`${SMALL_TITLE} mb-1`}>Telusuri asalnya</h2>
                  <p className="m-0 text-base">Lihat tabel mana yang membentuk sebuah angka.</p>
                </div>
              </section>
              <section className="flex flex-col justify-between gap-4 rounded-3xl bg-(--tile-bronze) p-[26px]">
                <p className="m-0 flex flex-wrap justify-between gap-x-3 rounded-[14px] bg-white px-4 py-3 text-[15px] font-bold">
                  Google Sheets <span className="text-(--emerald-700)">Terkirim</span>
                </p>
                <div>
                  <h2 className={`${SMALL_TITLE} mb-1`}>Kirim ke sistem lain</h2>
                  <p className="m-0 text-base">Atau ke webhook, ERP, dan CRM.</p>
                </div>
              </section>
            </div>

            <section className={`${TILE} flex flex-col justify-between gap-6 bg-white`}>
              <div>
                <h2 className={`${TILE_TITLE} mb-1.5`}>Dashboard yang Anda atur sendiri</h2>
                <p className="m-0 text-[17px] text-(--text-secondary)">Grafik, KPI, dan tabel.</p>
              </div>
              <div>
                <p className="m-0 text-[15px] font-semibold text-(--text-secondary)">Produksi harian</p>
                <p className="m-0 text-[44px] font-extrabold leading-tight tracking-[-0.035em] [word-spacing:0.06em]">
                  1.271 <span className="text-lg font-bold tracking-normal">bbl</span>
                </p>
                <svg viewBox="0 0 326 130" role="img" aria-label="Contoh grafik produksi harian" className="mt-3 h-auto w-full">
                  <path
                    d="M4 86L32 92L61 76L90 70L119 90L148 118L177 98L206 78L235 64L264 68L290 58L312 40"
                    fill="none"
                    stroke="var(--emerald-700)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="312" cy="40" r="8" fill="var(--tile-gold)" stroke="var(--emerald-700)" strokeWidth="4" />
                </svg>
              </div>
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
            <section id="instalasi" className={`${TILE} flex scroll-mt-4 flex-col justify-between gap-7 bg-white`}>
              <div>
                <h2 className={`${TILE_TITLE} mb-1.5`}>Datanya tetap di tempat Anda</h2>
                <p className="m-0 text-[17px] text-(--text-secondary)">
                  Dipasang dengan Docker. Akses diatur untuk Admin, Analis, dan Viewer.
                </p>
              </div>
              <ul className="m-0 flex list-none flex-wrap gap-x-[22px] gap-y-2 p-0 text-[17px] font-extrabold tracking-[-0.02em]">
                <li>DuckDB</li>
                <li>PostgreSQL</li>
                <li>MinIO</li>
                <li>Parquet</li>
              </ul>
            </section>
            <section className="relative overflow-hidden rounded-3xl bg-(--emerald-700) p-8 text-white sm:p-12">
              <KawungPattern />
              <div className="relative flex flex-col items-start gap-6">
                <h2 className="m-0 text-[clamp(2.125rem,4.6vw,3.625rem)] font-extrabold leading-[1.04] tracking-[-0.035em] [word-spacing:0.06em]">
                  Mulai dari satu file.
                </h2>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-[14px] bg-(--tile-gold) px-[30px] py-4 text-[17px] font-extrabold text-(--text-primary) transition-colors hover:bg-white"
                >
                  Buka platform <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
            </section>
          </div>
        </main>

        <footer className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-2 pb-3.5 pt-2.5 text-sm text-(--text-secondary)">
          <span>Angka di halaman ini adalah contoh.</span>
          <a
            href="https://github.com/EkoSuryaHadi/nusagaung"
            target="_blank"
            rel="noreferrer"
            className="font-bold text-(--emerald-700) hover:underline"
          >
            Kode sumber di GitHub
          </a>
        </footer>
      </div>
    </div>
  );
}
