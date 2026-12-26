# Alur Data GaungNusa

```
File, Google Sheets, database, streaming
        │
        ▼
Bronze (teks asli)  ──►  Silver (bersih, bertipe)  ──►  Gold (siap dipakai)
        │                        │                          │
        └── baris rusak ─► Karantina ◄── baris kotor        └─► Dashboard, Power BI, API, Parquet
```

## Yang dijamin

- **Setiap baris tercatat.** Baris di Bronze = baris di Silver + karantina + versi lama. Kalau tidak cocok, promosi dibatalkan.
- **Tabel lama aman.** Versi baru dibuat dulu, lalu ditukar dalam satu transaksi. Proses yang gagal tidak mengubah apa pun.
- **Bronze menyimpan isi asli.** `007` tetap `007` dan NIK 16 digit tetap utuh. Tipe data ditentukan saat masuk Silver.
- **Pipeline berhenti saat satu langkah gagal.** Isi `"continueOnError": true` pada config langkah yang memang boleh dilewati.

Baris CSV yang selnya lebih banyak dari judul masuk karantina dengan alasan `MALFORMED_ROW` dan nomor barisnya. Baris yang selnya kurang diisi kosong di ujungnya.

## Jadwal

Atur di halaman detail sumber data atau pipeline. Zona waktu mengikuti `SCHEDULER_TIMEZONE`.

- Kegagalan dicoba lagi setelah 1, 5, dan 15 menit. Setelah itu dikirim alert ke `PIPELINE_ALERT_WEBHOOK_URL`.
- Jadwal yang terlewat saat aplikasi mati dijalankan sekali setelah hidup.
- Bila `USE_AIRFLOW=true`, pipeline dijadwalkan oleh Airflow. Sinkronisasi sumber tetap oleh aplikasi.

## Sinkronisasi inkremental (database)

- **Kolom acuan** harus selalu naik, misalnya `updated_at` atau `id`. Baris dengan kolom acuan kosong hanya terbaca saat pengambilan penuh.
- **Kolom kunci** membuat Silver memakai versi terbaru tiap data. Bronze tetap menyimpan versi lamanya.
- Baris yang dihapus di sumber tidak terhapus di sini. Pakai mode penuh bila penghapusan harus ikut.

## Streaming

Event `POST /api/sources/stream-ingest` masuk ke tabel `bronze.stream_<source>`, satu kolom per isi payload. Event ditulis ke jurnal di disk sebelum pengirim mendapat jawaban, jadi tidak hilang saat aplikasi mati atau database terputus. Simpan folder jurnal (`./data/stream_journal`) di volume permanen.

## Power BI dan alat SQL

1. Admin membuka **Pengaturan → Akses data untuk aplikasi lain → Aktifkan akses BI**.
2. Di Power BI pilih **Get data → PostgreSQL database**, lalu isi server, database, user, dan password.
3. Pilih tabel di schema `bi_t<nomor tenant>`.

Login ini hanya bisa membaca Silver dan Gold milik tenant tersebut, dengan PII disamarkan.

Port database sengaja hanya terbuka di server sendiri. Dari komputer lain, buka SSH tunnel lalu isi server `localhost:5433` di Power BI:

```bash
ssh -N -L 5433:127.0.0.1:5433 user@alamat-server
```

## API data

```python
import io, pandas as pd, requests

url = "https://alamat-gaungnusa/api/v1/tables"
headers = {"X-Api-Key": "gnk_..."}
print(requests.get(url, headers=headers).json()["tables"])
df = pd.read_csv(io.StringIO(requests.get(f"{url}/silver/nama_tabel?format=csv", headers=headers).text))
```

Format: `json`, `ndjson`, `csv`, `tsv`. Seluruh tabel dikirim, kecuali diberi `?limit=`.

## Format terbuka (DuckLake)

Dengan `LAKE_STORAGE=ducklake`, setiap versi Silver dan Gold juga disimpan sebagai Parquet di MinIO, dengan katalog di schema `ducklake`. Versi lama disimpan `LAKE_SNAPSHOT_DAYS` hari.

```sql
INSTALL ducklake; INSTALL postgres;
ATTACH 'ducklake:postgres:dbname=gaungnusa host=... user=... password=...' AS lake (META_SCHEMA 'ducklake');
FROM lake.silver.nama_tabel;                     -- versi terbaru
FROM lake.silver.nama_tabel AT (VERSION => 12);  -- versi lama
```

Pembaca juga perlu akses ke bucket MinIO. Ini salinan: dashboard dan Tanya Data masih membaca PostgreSQL. Kegagalan menyalin hanya dicatat di log dan tidak menggagalkan proses data.
