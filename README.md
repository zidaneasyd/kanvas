# Kanvas

Grid isometrik interaktif dengan pan, zoom, dan generator denah kota kecil.

## Menjalankan

Buka `index.html` langsung dari folder proyek. Simpan folder `css` dan `js` di sampingnya. Tidak ada dependensi yang perlu dipasang untuk menjalankan halaman.

Untuk memuat ulang otomatis saat kode berubah, jalankan `Mulai.bat` di Windows atau `python3 server.py` dengan Python 3.9+. Server lokal menggunakan port 8000 secara bawaan.

## Kontrol

- Seret dengan tombol tengah mouse, jari, atau pena untuk menggeser kamera.
- Gulir untuk zoom di posisi kursor. Tombol − dan + memperbesar atau memperkecil dari tengah layar.
- Klik tengah dua kali, tekan 0, atau gunakan tombol reset untuk kembali ke tengah pada 200%.
- Klik ikon poligon untuk membuat denah kota acak hingga 32 × 32 petak. Klik lagi untuk menggantinya. Kamera memusatkan denah dan memperkecil zoom jika perlu. Luas mencakup semua petak di dalam garis biru, termasuk jalan dan taman.
- Klik gelombang di samping FPS untuk animasi berkelanjutan. Klik jeda untuk kembali ke mode sesuai kebutuhan. FPS turun ke nol saat kanvas diam.
- Tombol Run di kanan atas belum memiliki fungsi.

## Struktur

`index.html` memuat `css/style.css` dan skrip klasik dengan `defer` agar halaman juga bisa dibuka dari berkas lokal. Muat `js/main.js` terakhir.

| Berkas | Tanggung jawab |
| --- | --- |
| `js/polygon.js` | Menyusun blok kota, menelusuri batas luar, dan menghitung luas dalam koordinat grid. |
| `js/camera.js` | Mengubah koordinat layar dan grid, menangani pan, zoom, reset, dan pemilihan petak. |
| `js/town.js` | Menggambar jalan, rumah, taman, dan alun-alun dari data blok. |
| `js/renderer.js` | Menjadwalkan frame, menggambar grid, sorotan dan poligon, serta mengukur FPS dan durasi gambar. |
| `js/main.js` | Menghubungkan modul, ukuran kanvas, kepadatan piksel, dan tombol antarmuka. |

## Pengujian

Dari folder proyek, jalankan `node --test tests/app.test.cjs tests/polygon.test.cjs` dengan Node.js 20 atau lebih baru. Tes menggunakan simulasi Canvas dan DOM serta generator acak dengan nilai awal tetap untuk pengujian geometri.
