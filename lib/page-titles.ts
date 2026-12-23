/** Browser tab titles for the signed-in pages, most specific pattern first. */
const TITLES: [RegExp, string][] = [
  [/^\/dashboard$/, "Dashboard"],
  [/^\/sources\/new$/, "Tambah Sumber Data"],
  [/^\/sources\/[^/]+\/edit$/, "Ubah Sumber Data"],
  [/^\/sources\/[^/]+$/, "Detail Sumber Data"],
  [/^\/sources$/, "Sumber Data"],
  [/^\/pipelines\/new$/, "Buat Pipeline"],
  [/^\/pipelines\/[^/]+$/, "Detail Pipeline"],
  [/^\/pipelines$/, "Pipeline ETL"],
  [/^\/streaming$/, "Monitor Streaming"],
  [/^\/lakehouse\/[^/]+\/[^/]+$/, "Detail Tabel"],
  [/^\/lakehouse$/, "Lakehouse"],
  [/^\/lineage$/, "Silsilah Data"],
  [/^\/health-monitor$/, "Kesehatan Sistem"],
  [/^\/dashboards\/new$/, "Penyusun Dashboard"],
  [/^\/dashboards\/[^/]+$/, "Lihat Dashboard"],
  [/^\/dashboards$/, "Dashboard Visual"],
  [/^\/tanya-data$/, "Tanya Data"],
  [/^\/reverse-etl$/, "Reverse ETL"],
  [/^\/settings$/, "Pengaturan"],
];

export function pageTitle(pathname: string): string {
  const match = TITLES.find(([pattern]) => pattern.test(pathname));
  return match ? `${match[1]} · GaungNusa` : "GaungNusa";
}
