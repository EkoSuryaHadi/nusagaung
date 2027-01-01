# RECON — Onboarding Dataset & Sistem Klien: `<NAMA_KLIEN / DATASET>`

- **Tenant**: `<tenantSlug / tenantId>`
- **Tanggal & Penanggung Jawab**: `<YYYY-MM-DD>` · `<Nama FDE>`
- **Sumber Data**: `<File Excel/CSV | PostgreSQL/MySQL | Google Sheets | Stream API>`

---

## 1. Ontologi Aset Semantik

Petakan hierarki entitas nyata di lapangan ke kolom aktual pada tabel Bronze/Silver:

```text
Tenant / Site (<kolom_site>)
  └── Asset / Unit (<kolom_unit, mis. vessel_id / device_id / outlet>)
        └── Sub-Unit / Komponen (<kolom_komponen, mis. engine_no / sensor_channel>)
              └── Kode Material / Referensi ERP (<kolom_kode, jika ada>)
```

- **Kunci Bisnis Unik (Deduplikasi)**: `<mis. unit_id + timestamp>`
- **Kolom Waktu Utama**: `<nama kolom & zona waktu sumber, mis. Asia/Jakarta>`

---

## 2. Keunikan Data (*Data Quirks*) Bronze → Silver

Centang dan catat keunikan yang ditemukan pada sampel data klien:

- [ ] **Idle / Warmup Noise**: Nilai sensor saat unit mati atau pemanasan (mis. `speed = 0`, `rpm < 100`) — apakah difilter atau dipisah?
- [ ] **Cumulative Counter vs Delta Usage**: Apakah metrik berupa angka kumulatif atau pemakaian per interval (mis. `flowmeterfuelused1_l`, `supply_l`, `return_l`)? Catat relasi selisihnya (`net = supply - return`).
- [ ] **Right-Censored Events**: Event yang belum selesai pada saat snapshot (mis. `event_observed = 0` vs `1` untuk TTF/lead time).
- [ ] **Format Tanggal Campuran**: Tahun di depan (`YYYY-MM-DD`) vs `DD/MM/YYYY` atau timestamp UTC vs lokal.
- [ ] **Kolom PII / Sensitif**: Kolom yang wajib di-masking untuk role non-ADMIN (mis. nama operator, email, no HP, nilai kontrak).
- [ ] **Multi-Sheet Excel / Header Non-Standar**: Nama sheet target (`sheetName`) dan apakah baris pertama berisi header bersih.

---

## 3. Batasan Sinkronisasi DB / API Eksternal (jika ada)

- **Batas Laju (*Rate Limit*)**: `<mis. max 60 req/menit, tangani HTTP 429>`
- **Kolom Kursor Inkremental**: `<mis. updated_at / id>`
- **Idempotency & Keamanan Tulis**: Sinkronisasi bersifat read-only ke sumber; setiap aksi tulis keluar (Reverse ETL) wajib melalui persetujuan manusia dan kunci idempotensi.
