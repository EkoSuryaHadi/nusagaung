# Panduan Operasional FDE — GaungNusa

Folder ini berisi 3 template kontrak rekayasa yang diadaptasi dari praktik *Forward Deployed Engineer* (FDE) untuk stack **GaungNusa** (**Next.js 16 + PostgreSQL + DuckDB + Python ETL Worker**).

Template ini bersifat **opt-in per deployment atau fitur baru** (bukan gerbang wajib untuk perbaikan bug atau refactoring harian).

## Kapan Memakai Masing-Masing Template

| Template | Kapan Dipakai | Tujuan Utama |
| :--- | :--- | :--- |
| [RECON_TEMPLATE.md](./RECON_TEMPLATE.md) | Onboarding dataset klien baru (IoT/fleet, ERP, POS, Excel multi-sheet) atau integrasi DB/API eksternal | Memetakan ontologi aset, keunikan data Bronze→Silver, dan batasan sinkronisasi sebelum membuat pipeline atau dashboard |
| [EVALS_TEMPLATE.md](./EVALS_TEMPLATE.md) | Sebelum merilis fitur probabilistik baru (`viz`, `analyst`, `predictive`, `agent`) ke produksi | Mengunci ≥ 20 contoh uji (*golden set*), jenis grader, ambang lulus, dan mode gagal yang wajib tertangkap |
| [ROLLOUT_TEMPLATE.md](./ROLLOUT_TEMPLATE.md) | Menjelang rilis produksi ke VPS (`jalindata.com`) untuk perubahan berisiko sedang/tinggi | Memastikan gerbang CI, kill-switch fitur, sinyal pemantauan, dan prosedur rollback `< 5 menit` (`./scripts/vps-rollback.sh`) siap pakai |
