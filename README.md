<div align="center">

<img src="dist/icon-192.png" alt="Logo PasResi" width="84" height="84">

# PasResi

**Satu ruang kerja untuk mengatur resi, mencetak label, dan memantau packing.**

Local-first · PDF & foto · Android Lite · MIT

[**Buka PasResi**](https://pasresi-ronin.workspace-m-1652.chatgpt.site) · [**Halaman Unduhan Resmi**](https://kenzyel.github.io/PasResi/) · [Unduh APK Langsung](https://kenzyel.github.io/PasResi/download/PasResi.apk) · [Fitur](#fitur-utama) · [Instalasi](#menjalankan-proyek) · [Lisensi](#lisensi)

</div>

![Tampilan beranda PasResi](docs/home.jpg)

*Beranda PasResi: dua alur kerja yang jelas untuk PDF dan foto resi. Gambar ini berasal dari aplikasi, tanpa data pelanggan.*

## Tentang PasResi

PasResi membantu penjual marketplace menyiapkan label pengiriman secara efisien, terutama ketika memproses puluhan pesanan sekaligus. Aplikasi mengelompokkan PDF berdasarkan isi pesanan dan ekspedisi, menampilkan progres packing, serta mencocokkan barcode agar paket tidak salah ditempel.

Fokus utama proyek ini adalah **kecepatan, kemudahan penggunaan, dan privasi**. Dokumen diproses di perangkat; isi label asli tidak digambar ulang saat PDF diurutkan.

## Fitur utama

| Alur kerja | Kemampuan |
| --- | --- |
| **Foto ke PDF** | Pilih banyak foto, atur urutan dan rotasi, rapikan perspektif secara otomatis atau manual, lalu susun 1, 2, atau 4 resi per lembar A4. |
| **Urutkan PDF** | Baca satu atau beberapa PDF, kelompokkan berdasarkan ekspedisi, layanan, produk, varian, dan Qty. Tambah PDF ke batch aktif tanpa membaca ulang file lama. |
| **Pemeriksaan barcode** | Periksa keterbacaan barcode pada hasil PDF digital sebelum mencetak. |
| **Cetak sesuai pesanan** | Pilih kelompok atau resi tertentu, cetak ulang bila diperlukan, dan tetap pertahankan halaman asli. |
| **Scan & cari** | Cari nomor resi di seluruh batch melalui kamera, pemindai USB/Bluetooth, atau masukan manual. Bunyi dan getaran berbeda untuk hasil cocok, tidak cocok, dan resi yang sudah ditempel. |
| **Packing** | Centang status cetak dan tempel secara terpisah, filter status, lihat progres, dan lanjutkan dari status yang tersimpan pada perangkat yang sama. |
| **OCR lokal** | Membaca rincian dari PDF foto atau hasil pindai, termasuk format Shopee yang telah diuji. Tidak menggunakan API OCR berbayar. |
| **Android Lite** | Pembungkus Android yang sangat ringan, dengan pemilih file sistem, akses kamera, dan pencetakan PDF melalui layanan cetak Android. |

Format yang telah didukung mencakup TikTok Shop, Shopee, serta format PDF Tokopedia yang dikenali. Keterbacaan dan variasi format berbeda menurut marketplace dan ekspedisi; halaman yang meragukan ditandai untuk diperiksa, bukan ditebak.

## Alur penggunaan

1. Pilih **Urutkan PDF** atau **Foto ke PDF** sesuai file yang dimiliki.
2. Periksa hasil pengelompokan, ekspedisi, produk, Qty, dan halaman yang perlu ditinjau.
3. Pilih resi untuk dicetak. Periksa barcode pada hasil akhir sebelum mencetak.
4. Pindai nomor resi dan cocokkan barang secara fisik, lalu tandai paket yang telah ditempel.

## Menjalankan proyek

### Web

**Prasyarat:** Node.js 20 atau lebih baru; tidak diperlukan instalasi dependency npm untuk aplikasi web karena pustaka produksi tersedia di `dist/vendor/`.

```bash
git clone https://github.com/kenzyel/PasResi.git
cd PasResi
node start-local.mjs
```

Buka **http://localhost:4173/**. Pengguna Windows juga bisa membuka `Buka-PasResi.bat`.

Untuk penggunaan online, buka [PasResi](https://pasresi-ronin.workspace-m-1652.chatgpt.site). Kamera membutuhkan konteks aman (HTTPS atau localhost) dan izin pengguna.

### APK Android Lite

APK adalah pembungkus Android WebView, bukan salinan penuh mesin OCR. Aset web dimuat dari PasResi online, sehingga APK tetap kecil; koneksi internet dan penyimpanan cache diperlukan ketika aplikasi pertama kali digunakan. Aplikasi Android memerlukan Android 6.0 (API 23) atau lebih baru.

**Prasyarat build:** Windows PowerShell, JDK 21 (atur `JAVA_HOME`), Android SDK Platform 34, serta Build Tools 35.0.0.

```powershell
cd android-lite
.\build.ps1
```

Output: `android-lite/out/PasResi.apk`.

Build pertama menghasilkan kunci penandatanganan lokal di `android-lite/signing/`. Simpan kunci tersebut secara aman untuk pembaruan aplikasi; jangan commit folder signing atau kata sandi. Build dari checkout baru menggunakan identitas tanda tangan baru kecuali memakai kunci yang sama.

## Arsitektur

```text
PasResi/
├── dist/                   # Aplikasi web statis (HTML, CSS, JavaScript)
│   ├── app.mjs             # Pengelompokan, status, scan dan ruang packing
│   ├── photo-view.mjs      # Editor foto dan alur Foto ke PDF
│   ├── packing.mjs         # Parser dan pengelompokan pesanan
│   ├── native-pdf.mjs      # Integrasi PDF lokal dengan pembungkus Android
│   └── vendor/             # Dependency dan lisensi pihak ketiga
├── android-lite/           # Kode aplikasi Android dan script build
├── tests/                  # Pengujian dengan data fiktif
├── docs/                   # Aset dokumentasi
├── check.mjs               # Pengujian inti
└── start-local.mjs         # Server statis lokal
```

## Pengujian

```bash
node check.mjs
for test in tests/*-check.mjs; do node "$test" || exit 1; done
```

PowerShell:

```powershell
node check.mjs
Get-ChildItem tests/*-check.mjs | ForEach-Object {
    node $_.FullName
    if ($LASTEXITCODE -ne 0) { throw "Test failed" }
}
```

Tes meliputi pengurutan halaman asli, batch banyak PDF, foto ke PDF, crop, OCR/parsing Shopee, deteksi barcode, status packing independen, suara/getaran, dan transfer byte PDF dari web ke pembungkus Android. Pengujian kode tidak menggantikan uji kamera fisik, file picker di berbagai perangkat, atau hasil printer.

## Privasi & batasan

- Resi, foto, dan PDF diproses secara lokal; aset aplikasi dan komponen OCR dapat diunduh dari situs saat diperlukan.
- Status packing menyimpan pengenal file dan nomor halaman secara lokal, bukan dokumen pelanggan.
- Kapasitas batch bergantung pada RAM dan ukuran file, bukan batas sepuluh PDF.
- Pemeriksaan barcode digital bukan jaminan kualitas hasil cetak. Selalu cocokkan isi barang sebelum menempel.
- Jangan unggah dokumen pelanggan, nomor resi, alamat, kredensial, atau kunci APK ke GitHub.

## Lisensi

Kode asli PasResi tersedia di bawah [MIT License](LICENSE). Pustaka PDF, OCR, barcode, ikon, dan font pihak ketiga memiliki lisensi masing-masing; lihat [pemberitahuan pihak ketiga](THIRD_PARTY_NOTICES.md).

---

Dikembangkan oleh **Ronin** untuk membantu proses packing lebih sederhana, akurat, dan efisien.
