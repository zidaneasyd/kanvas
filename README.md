# Kanvas

Grid isometrik interaktif dengan generator poligon dan kontrol karakter. Tahap 2A pada branch `procedural-sprite` menambahkan analisis struktur gambar statis dari JSON.

## Menjalankan

Buka `index.html` langsung dari folder proyek. Simpan folder `css` dan `js` di sampingnya. Tidak ada dependensi yang perlu dipasang untuk menjalankan halaman.

Untuk memuat ulang otomatis saat kode berubah, jalankan `Mulai.bat` di Windows atau `python3 server.py` dengan Python 3.9+. Server lokal menggunakan port 8000 secara bawaan.

## Karakter

1. Klik ikon poligon untuk membuat peta dan ikon unggah untuk memilih satu JSON lokal. Urutannya bebas. Karakter muncul di petak valid terdekat dari tengah peta setelah keduanya tersedia.
2. Gunakan **WASD** atau **tombol panah**. Tekan dua tombol untuk arah diagonal. Kecepatan di bidang peta tetap 5 petak/detik. Saat menyentuh dinding, karakter bisa bergeser mengikuti sisinya. Batas berlaku pada grid penuh dan potongan.
3. **C** atau ikon kamera mengunci titik kaki di tengah layar pada zoom 100%. Tekan lagi untuk memulihkan posisi dan zoom kamera manual sebelumnya. **H** atau ikon tapak menampilkan batas tabrakan lingkaran berdiameter ¾ petak (elips 2:1 pada layar).

Contoh format JSON minimal

```json
{
  "name": "Contoh",
  "palette": {"A": "#E1B584", "B": "#548086"},
  "rows": [".A.", "BBB", "B.B"]
}
```

Setiap simbol mewakili satu piksel. Titik berarti transparan. Semua baris harus sama panjang. Warna memakai format `#RRGGBB`. Titik kaki berada di tengah bentang piksel berwarna pada baris terbawah yang terisi. Skala asli gambar 1× sebelum zoom kamera: pada zoom 100%, satu piksel JSON menjadi satu piksel layar. Saat berjalan ke kiri, gambar dicerminkan terhadap titik kaki. Delapan arah berlaku untuk gerakan. Format ini belum memuat pose arah atau frame animasi.

Mengganti JSON mempertahankan posisi saat ini. Jika file gagal dibaca, karakter sebelumnya tetap aktif. Mengacak peta akan memindahkan karakter ke titik awal peta baru.

## Inspeksi struktur sprite (Tahap 2A)

Setelah unggah JSON, klik ikon inspeksi (kaca pembesar) di kanan atas. Map tidak perlu dibuat terlebih dahulu. Panel menampilkan gambar asli dengan batas isi, pusat batas (+ biru), pusat massa piksel (berlian putih), titik kaki (hijau), dan kotak anatomi perkiraan (kuning putus-putus).

Analisis membaca simbol Unicode, transparansi dan warna dari JSON saat impor, bukan setiap frame. Semua koordinat memakai piksel sumber: kiri/atas inklusif, kanan/bawah eksklusif. Pusat massa adalah rata-rata pusat semua piksel berwarna. Titik kaki tetap di tengah bentang baris terbawah yang terisi seperti tahap 1. Histogram menggabungkan alias RGB yang sama dan menghitung warna yang tidak dipakai. Kepadatan siluet adalah bagian berwarna dari kotak batas; keliling menghitung sisi piksel yang berbatasan dengan transparansi atau tepi, termasuk lubang.

Data lengkap tersedia pada `appearance.analysis`: dimensi, `bounds`, `center`, `centroid`, `foot`, jumlah piksel, `palette`, profil jumlah/rentang piksel per baris (`silhouette.rows`) dan `anatomy`. Panel menampilkan maksimal 128 warna, tetapi data tetap utuh.

Anatomi masih heuristik geometri: penyempitan di antara bagian lebih lebar dan percabangan dua bagian di bawah. Jika petunjuk kurang jelas, hasilnya parsial atau tidak tersedia. Kotak perkiraan bukan segmentasi per piksel, bukan skeleton dan tidak mengubah gambar, titik kaki, collision, kamera, atau animasi. Tidak ada indeks piksel atau palet khusus karakter. Pemisahan layer dan anchor sendi menjadi tahap selanjutnya.

## Kontrol kanvas

- Seret dengan tombol tengah mouse, jari, atau pena untuk menggeser kamera.
- Gulir untuk zoom di posisi kursor. Tombol − dan + memperbesar atau memperkecil dari tengah layar.
- Klik tengah dua kali, tekan 0, atau gunakan tombol reset untuk kembali ke tengah pada 200%.
- Klik ikon poligon untuk membuat poligon acak tanpa isian hingga 64 × 64 petak. Setiap klik menyusun blok desa atau kota kecil, menghubungkannya lewat jalur bercabang, dan menambahkan dua hingga empat jalan keluar. Hanya kontur luarnya yang digambar. Kamera memusatkan poligon dan memperkecil zoom hingga 5% jika perlu, termasuk di layar ponsel. Luas mencakup semua petak di dalam garis biru 1 px.
- Setelah poligon muncul, klik gunting di kiri atas untuk menyisakan garis luar dan grid di dalamnya. Dalam mode potongan, kontur dan garis interior memakai warna abu-abu grid yang sama dengan tebal 1 px. Garis interior berhenti di kontur dan setiap sisi digambar sekali. Pan dibatasi agar poligon tetap terlihat. Sorotan petak hanya muncul di dalamnya. Reset, tombol 0 dan klik tengah ganda menampilkan seluruh poligon.
- Saat dipotong, tombol zoom dan layar penuh tetap tersedia bersama angka zoom dan luas. Animasi dijeda. Klik panah kembali di kiri atas, tekan Esc, atau klik dua kali pada kanvas untuk kembali ke grid penuh tanpa mengacak poligon.
- Klik gelombang di samping FPS untuk animasi berkelanjutan. Klik jeda untuk kembali ke mode sesuai kebutuhan. FPS turun ke nol saat kanvas diam.
- Tombol Run di kanan atas belum memiliki fungsi.

## Struktur

`index.html` memuat `css/style.css` dan skrip klasik dengan `defer` agar halaman juga bisa dibuka dari berkas lokal. Muat `js/main.js` terakhir.

| Berkas | Tanggung jawab |
| --- | --- |
| `js/polygon.js` | Membentuk kontur acak di grid, menelusuri batas luar, dan menghitung luas dalam koordinat grid. |
| `js/camera.js` | Mengubah koordinat layar dan grid, menangani pan, zoom, reset, pemilihan petak, dan kamera pengikut. |
| `js/character/analysis.js` | Mengukur geometri siluet, histogram warna dan perkiraan anatomi dari piksel JSON. |
| `js/character/asset.js` | Memeriksa JSON, menyimpan hasil analisis dan menggambar piksel sekali ke kanvas terpisah. |
| `js/character/inspector.js` | Menampilkan pratinjau dan statistik analisis tanpa mengubah renderer map. |
| `js/character/controller.js` | Mengolah input, waktu gerak, posisi, dan arah hadap. |
| `js/character/collision.js` | Mencari titik awal, menguji lintasan lingkaran dengan kontak sisi/sudut secara kontinu, dan menghitung pergeseran di dinding. |
| `js/character/renderer.js` | Menggambar karakter dan tapaknya pada proyeksi kamera. |
| `js/renderer.js` | Menjadwalkan frame, menggambar grid, sorotan dan poligon, serta mengukur FPS dan durasi gambar. |
| `js/main.js` | Menghubungkan modul, ukuran kanvas, kepadatan piksel, dan tombol antarmuka. |

## Pengujian

Dari folder proyek, jalankan `node --test` dengan Node.js 20 atau lebih baru. Tes menggunakan simulasi Canvas dan DOM serta generator acak dengan nilai awal tetap untuk pengujian geometri.
