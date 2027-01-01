# Kanvas

Grid isometrik interaktif dengan pan, zoom, dan generator poligon datar.

## Menjalankan

Buka `index.html` langsung dari folder proyek. Simpan folder `css` dan `js` di sampingnya. Tidak ada dependensi yang perlu dipasang untuk menjalankan halaman.

Untuk memuat ulang otomatis saat kode berubah, jalankan `Mulai.bat` di Windows atau `python3 server.py` dengan Python 3.9+. Server lokal menggunakan port 8000 secara bawaan.

## Kontrol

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
| `js/camera.js` | Mengubah koordinat layar dan grid, menangani pan, zoom, reset, dan pemilihan petak. |
| `js/renderer.js` | Menjadwalkan frame, menggambar grid, sorotan dan poligon, serta mengukur FPS dan durasi gambar. |
| `js/main.js` | Menghubungkan modul, ukuran kanvas, kepadatan piksel, dan tombol antarmuka. |

## Pengujian

Dari folder proyek, jalankan `node --test tests/app.test.cjs tests/polygon.test.cjs` dengan Node.js 20 atau lebih baru. Tes menggunakan simulasi Canvas dan DOM serta generator acak dengan nilai awal tetap untuk pengujian geometri.
