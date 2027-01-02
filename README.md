# Kanvas

Grid isometrik interaktif dengan generator poligon dan kontrol karakter. Branch `procedural-sprite` membaca sprite statis atau paket animasi karakter JSON, dengan inspeksi struktur setiap frame.

## Menjalankan

Buka `index.html` langsung dari folder proyek. Simpan folder `css` dan `js` di sampingnya. Tidak ada dependensi yang perlu dipasang untuk menjalankan halaman.

Untuk memuat ulang otomatis saat kode berubah, klik ganda `Mulai.pyw` pada Windows (Python 3.9+ dengan asosiasi file Python Windows) untuk membuka Kanvas **tanpa jendela CMD**. Server lokal tetap berjalan di 127.0.0.1:8000. Log mode tanpa konsol disimpan di folder temporer sistem (`kanvas-server-*.log`), bukan di repository. Jika `.pyw` belum diasosiasikan dengan Python, buka menggunakan `pythonw.exe`. Untuk menjalankan secara manual dari terminal, gunakan `python server.py` (Windows) atau `python3 server.py` (sistem lain).

Untuk menghentikan server, klik ikon power di toolbar kanan atas, lalu konfirmasi. Server berhenti secara normal tanpa menutup halaman Kanvas; pull dan auto-reload berhenti. Stop tidak dijalankan ketika pull masih berlangsung. Membuka kembali server dilakukan melalui launcher, bukan halaman yang sudah offline.

### Git pull dari Kanvas

Jika Kanvas dijalankan dari **clone Git** menggunakan `Mulai.pyw` atau `python3 server.py`, ikon GitHub tersedia di toolbar kanan atas. Klik ikon tersebut atau tekan **Shift+P** untuk menjalankan `git pull --ff-only --no-rebase --no-autostash --no-recurse-submodules --progress` pada branch aktif dan upstream yang sudah dikonfigurasi. Tidak ada pengecekan atau pull otomatis ke GitHub di latar. Saat pull berjalan, halaman diburamkan dengan progress bar abu-abu, pesan tahap pembaruan, dan durasi menunggu dalam detik di tengah layar. Selama Git berjalan, pesan terbaru menggantikan teks status yang sama, misalnya Receiving objects atau Resolving deltas beserta persentase tahap yang benar-benar dikirim Git. Pesan mentah, URL, dan kredensial tidak diteruskan; hanya tahap yang dikenal dan hitungan numerik yang ditampilkan. Pesan juga berubah saat menunggu server restart atau memuat ulang. Progress bar tetap indeterminate sampai pembaruan selesai, karena persentase tahap Git bukan persentase keseluruhan pull. Jika tidak ada commit baru atau pull gagal, overlay ditutup dan pesan hasil ditampilkan di toolbar. Pesan error pull tetap tampil sampai tombol × ditekan (atau pull baru dimulai); auto-reload ditahan selama error masih terlihat. Pesan tanpa pembaruan tetap hilang otomatis. Bila pull menerapkan commit baru, halaman dimuat ulang dan sesi proyek dipulihkan seperti reload biasa.

Pull ditolak jika ada perubahan staged/unstaged atau file untracked yang tidak diabaikan Git, HEAD detached, upstream belum diatur, atau branch divergen. Git harus tersedia di PATH dan autentikasi remote sudah siap (tanpa prompt interaktif dari server). Tidak ada push, checkout, reset, stash, force pull, atau pilihan perintah lain melalui UI. Operasi itu tetap dilakukan lewat terminal. Endpoint pull hanya menerima request POST dari origin server lokal dengan token sesi server, dan hanya satu pull dapat berjalan sekaligus.

Jika pull mengubah isi `server.py`, server memeriksa sintaks dengan interpreter yang sama, menutup listener lama, menjalankan proses baru pada port yang sama tanpa membuka tab tambahan, dan halaman menunggu server baru sebelum reload. Di Windows proses pengganti berjalan tanpa CMD. Jika file hilang/tidak valid, proses lama dipertahankan dan UI menampilkan peringatan. Jika proses baru gagal aktif, halaman memberi pesan setelah menunggu sekitar 30 detik; gunakan log atau launcher untuk pemulihan. Fitur restart otomatis mulai berlaku setelah server menjalankan versi backend yang sudah mendukungnya. Ikon tidak tersedia ketika membuka HTML langsung tanpa server.

## Karakter

### Karakter bawaan

Tanpa unggahan JSON, karakter memakai sprite manekin 22 × 41 piksel pada skala asli 1× dengan palet abu-abu tema Kanvas. Data piksel ditanam langsung di `js/character/default.js` dan dirasterisasi sekali melalui pembaca sprite JSON, dengan anchor kaki (11,5; 41). Manekin statis mengikuti arah hadap kiri/kanan dengan mirror, seperti sprite statis unggahan. Karakter muncul pada petak valid terdekat dari pusat map, menggunakan kontrol, collision, sliding, kamera follow, minimap, portal, Ghost dan elevasi yang sama dengan karakter JSON.

Unggahan JSON mengganti visual karakter yang sama, bukan membuat karakter atau objek kedua. Visual bawaan tidak ikut diserialisasi; proyek dengan `character: null` otomatis menggunakan manekin. Inspektor sprite hanya tersedia untuk aset JSON yang diunggah.

### Eksperimen elevasi (branch `elevasion`)

- Mode Jump nonaktif (default): tap Spasi untuk naik satu level (8 piksel pada zoom 100%); tahan Spasi untuk naik mulus pada 50 piksel/detik. Saat dilepas, tinggi menyesuaikan ke level 8 piksel terdekat dalam 100 ms. Z adalah alternatif dengan fungsi yang sama bila kombinasi tombol Spasi dibatasi keyboard. Lepaskan untuk tetap melayang pada level terakhir.
- Terbang menembus batas map dan mengabaikan portal ground, tanpa mengaktifkan Ghost atau membuat sprite transparan. Posisi U/V masih diproyeksikan pada grid dasar.
- Ikon Jump atau tombol **J** menukar mode; mengaktifkan Jump membatalkan kenaikan level dan menurunkan karakter dengan gravitasi. Jika mendarat di luar kontur, karakter kembali ke petak valid terdekat kecuali Ghost masih aktif. Dari ground, Spasi melompat hingga 16 piksel dan kembali setelah 600 ms; tidak ada double jump.
- Arah, X, Spasi/Z dan toggle J/G/C/H dapat digunakan bersamaan tanpa mengosongkan tombol gerak. Gunakan WASD atau panah untuk semua arah. Spasi dan Z tetap dapat digunakan. Pada arah yang berlawanan, tombol terakhir yang ditekan menang pada sumbu tersebut; saat dilepaskan, input yang masih ditahan tetap berlaku.
- Camera Follow mengikuti elevasi tetap dan penurunan dari terbang (selama batas mengizinkan pada mode Batas Map), tetapi tidak ikut naik-turun saat lompatan biasa. Garis biru 1 px hanya muncul bersama overlay collision (**H**).
- Saat melompat, naik, melayang atau turun, karakter menggunakan pose statis sesuai arah hadap dari JSON. Animasi jalan/idle aktif kembali sesuai gerakan setelah mendarat; input dan kecepatan tidak berubah.
- Level terbang dan mode Jump disimpan untuk pemulihan sesi/proyek; lompatan aktif kembali ke ground saat reload. Membuka map secara manual mereset ketinggian.


1. Klik ikon poligon untuk membuat peta. Karakter bawaan langsung muncul di petak valid terdekat dari tengah peta. Ikon unggah dapat digunakan kapan saja untuk mengganti visual dengan satu JSON lokal.
2. Gunakan **WASD** atau **tombol panah**. Tekan dua tombol untuk arah diagonal. Kecepatan normal di bidang peta 5 petak/detik. Tahan **X** sambil bergerak untuk sprint 30 petak/detik (6×); lepaskan X untuk kembali ke kecepatan normal. Saat menyentuh dinding, karakter bisa bergeser mengikuti sisinya. Batas berlaku pada grid penuh dan potongan.
3. **C** atau ikon kamera mengaktifkan/nonaktifkan mode Camera Follow terpilih pada zoom 100%. Chevron di samping ikon membuka dua pilihan: **Camera Follow Classic** (default) selalu memusatkan titik kaki seperti semula; **Camera Follow (Batas Map)** membatasi kamera pada kontur terproyeksi dengan toleransi tambahan 32 piksel layar di setiap sisi. Pada mode kedua, kamera berhenti secara independen pada setiap sumbu saat batas diperluas tercapai, sementara karakter tetap bergerak sesuai collision. Jika seluruh batas yang diperluas muat pada suatu sumbu, map dipusatkan. Memilih mode langsung mengaktifkan follow dan pilihan tersimpan di sesi/projek; projek lama tanpa pilihan mode memakai Classic. Tekan C lagi untuk memulihkan posisi dan zoom kamera manual sebelumnya. **H** atau ikon tapak menampilkan batas tabrakan lingkaran berdiameter ¾ petak (elips 2:1 pada layar).

Contoh format JSON minimal

```json
{
  "name": "Contoh",
  "palette": {"A": "#E1B584", "B": "#548086"},
  "rows": [".A.", "BBB", "B.B"]
}
```

Setiap simbol mewakili satu piksel. Titik berarti transparan. Semua baris harus sama panjang. Warna memakai format `#RRGGBB`. Titik kaki berada di tengah bentang piksel berwarna pada baris terbawah yang terisi. Skala asli gambar 1× sebelum zoom kamera: pada zoom 100%, satu piksel JSON menjadi satu piksel layar. Saat berjalan ke kiri, gambar dicerminkan terhadap titik kaki. Delapan arah berlaku untuk gerakan. Format lama ini tetap diterima untuk aset statis. Untuk karakter lengkap, gunakan format v2 berikut.

Mengganti JSON mempertahankan posisi saat ini. Jika file gagal dibaca, karakter sebelumnya tetap aktif. Mengacak peta akan memindahkan karakter ke titik awal peta baru.

### Paket animasi karakter JSON v2

Satu file per karakter memakai `format: "kanvas-character"`, `version: 2` dan `name`. Struktur:

| Properti | Isi |
| --- | --- |
| `palette` | Satu palet bersama, simbol Unicode tunggal → `#RRGGBB`. |
| `frames` | Objek ID frame → `{rows, anchor}`; lebar dan tinggi dihitung dari rows, boleh berbeda. |
| `poses` | Nama pose → ID frame statis. |
| `animations` | Nama klip → `{loop, frames: [{frame, duration_ms}, ...]}`. |
| `directionMap` | Delapan arah `S, SE, E, NE, N, NW, W, SW` → `{pose, idle?, run?, mirror}`. |

Contoh potongan pemetaan, dengan ID yang menunjuk ke pose dan klip yang benar-benar tersedia dalam file:

```json
{
  "S":  {"pose":"front","idle":"idle_front","run":"run_front","mirror":"last"},
  "SE": {"pose":"front","idle":"idle_front","run":"run_front","mirror":false},
  "E":  {"pose":"front","idle":"idle_front","run":"run_front","mirror":false},
  "NE": {"pose":"back","run":"run_back","mirror":false},
  "N":  {"pose":"back","run":"run_back","mirror":"last"},
  "NW": {"pose":"back","run":"run_back","mirror":true},
  "W":  {"pose":"front","idle":"idle_front","run":"run_front","mirror":true},
  "SW": {"pose":"front","idle":"idle_front","run":"run_front","mirror":true}
}
```

Klip `idle` atau `run` yang tidak tersedia karena sengaja dihilangkan menggunakan pose statis arah yang sama. `mirror: "last"` mempertahankan sisi horizontal terakhir saat berjalan vertikal. Nama klip/pose/ID frame bebas; semua referensi dan durasi divalidasi. `loop` secara bawaan true; false menahan frame terakhir. Jika `anchor: [x,y]` tidak diberikan, gunakan titik kaki hasil analisis. Untuk menghindari pergeseran seluruh sprite saat berjalan, berikan anchor lantai konsisten antar-frame satu klip.

Durasi per frame dibaca dalam milidetik, bukan FPS yang di-hardcode. Gerak dan collision tetap independen dari gambar; saat benar-benar bergerak dipilih klip run, saat berhenti gunakan idle atau pose. Perubahan arah yang memakai klip sama tidak mengulang timeline. Kanvas menyimpan frame di cache dan hanya meminta render saat diperlukan; saat idle animasi, timer meminta rAF pada perubahan frame. Skala asli tetap 1×, kamera follow 100%. Format dibatasi 2.048 frame dan total 16.777.216 posisi piksel; satu sisi maksimal 4.096 px.

Untuk HTML pratinjau yang memuat literal JSON `const SPRITES = [...]`, tersedia konverter lokal tanpa menjalankan skrip HTML:

```bash
python tools/convert_sprite_preview.py pratinjau.html --list
python tools/convert_sprite_preview.py pratinjau.html karakter.json --name "Karakter" --pose-front 3 --pose-back 4 --idle-front 0 --run-front 2 --run-back 1
```

Ganti indeks sesuai daftar sumber. Konverter menyatukan palet tanpa mengubah warna/piksel atau durasi, menetapkan anchor median X titik kaki dan dasar Y maksimum per klip. Aset pengguna tidak tertanam pada runtime atau repositori.

## Inspeksi struktur sprite (Tahap 2A)

Setelah unggah JSON, klik ikon inspeksi (kaca pembesar) di kanan atas. Map tidak perlu dibuat terlebih dahulu. Untuk format v2, pilih ID frame dari daftar. Panel membedakan titik kaki hasil deteksi dari anchor yang dipakai renderer, dan menampilkan gambar asli dengan batas isi, pusat batas (+ biru), pusat massa piksel (berlian putih), titik kaki (hijau), dan kotak anatomi perkiraan (kuning putus-putus).

Analisis membaca simbol Unicode, transparansi dan warna dari JSON saat impor, bukan setiap frame. Semua koordinat memakai piksel sumber: kiri/atas inklusif, kanan/bawah eksklusif. Pusat massa adalah rata-rata pusat semua piksel berwarna. Titik kaki tetap di tengah bentang baris terbawah yang terisi seperti tahap 1. Histogram menggabungkan alias RGB yang sama dan menghitung warna yang tidak dipakai. Kepadatan siluet adalah bagian berwarna dari kotak batas; keliling menghitung sisi piksel yang berbatasan dengan transparansi atau tepi, termasuk lubang.

Data lengkap tersedia pada `appearance.analysis` (pose utama) dan `appearance.pack.frames.get(id).analysis` (setiap frame v2): dimensi, `bounds`, `center`, `centroid`, `foot`, jumlah piksel, `palette`, profil jumlah/rentang piksel per baris (`silhouette.rows`) dan `anatomy`. Panel menampilkan maksimal 128 warna, tetapi data tetap utuh.

Anatomi masih heuristik geometri: penyempitan di antara bagian lebih lebar dan percabangan dua bagian di bawah. Jika petunjuk kurang jelas, hasilnya parsial atau tidak tersedia. Kotak perkiraan bukan segmentasi per piksel, bukan skeleton dan tidak mengubah gambar, titik kaki, collision, kamera, atau animasi. Tidak ada indeks piksel atau palet khusus karakter. Pemisahan layer dan anchor sendi menjadi tahap selanjutnya.

## Dunia dan proyek

Fitur prioritas tinggi dari branch `sprite` sudah tersedia dengan karakter JSON dan tabrakan lingkaran. Kontrol dunia terdapat di sisi kiri agar bilah kanan atas tetap ringkas.

| Shortcut / kontrol | Fungsi |
| --- | --- |
| M | Tampilkan/sembunyikan minimap. |
| Ikon peta | Daftar map tersimpan tanpa panel per baris atau border; ikon pensil untuk rename, ikon tong sampah untuk menghapus setelah persetujuan. Pilih map untuk membuka dan auto-cut. |
| Tahan X | Sprint 6× sambil menggunakan WASD/panah; kembali normal ketika dilepas. |
| Shift + M / ikon simpan map | Simpan map aktif tanpa mengubah tampilannya. |
| Alt + M | Editor sambungan spasial (modal 95% layar) dengan ikon tanpa border atau latar terpisah. Klik map hanya memilih; ikon pensil membuka rename. Klik tepi, atur lebar, pilih map/ruas tujuan, lalu ikon centang. Klik garis atau penanda portal untuk menampilkan ikon edit/hapus. World Map memakai grid isometrik tak terbatas dan skala seragam berdasarkan ukuran map asli. Seret kontur dengan klik kiri untuk pindah per petak U/V; penempatan bertumpuk boleh ditampilkan sementara, tetapi hanya tersimpan setelah semua overlap selesai. Tutup modal untuk kembali ke posisi valid terakhir; tepi bersentuhan diperbolehkan. Tombol tengah untuk pan, roda mouse untuk zoom. Portal minimal 1 petak (otomatis 3 jika cukup, atau 1–2 jika ruas lebih pendek); garis menghubungkan titik tengah dan dapat berbelok mengikuti sumbu U/V. Nama, ID, sambungan dan posisi tersimpan; zoom/pan tidak berubah saat edit atau drag. |
| P / ikon portal | Pilih ruas di kontur lalu hubungkan ke ruas di map lain. |
| G / ikon Ghost | Karakter transparan, melewati batas map; matikan untuk kembali ke posisi valid terdekat. |
| Shift + P | Git pull branch aktif (saat server lokal menyediakan ikon GitHub). |
| Shift + S | Ekspor proyek lengkap JSON. |
| ? | Panduan shortcut. |

### Portal dua arah

1. Buat dan simpan minimal dua map. Buka salah satunya.
2. Aktifkan portal dan klik garis kontur. Ruas default dua petak (atau satu jika sisi lebih pendek); geser dua node untuk mengubah panjang minimal satu petak.
3. Klik ikon centang (**Sambungkan**), pilih map tujuan, lalu klik kontur kedua dan ikon centang (**Pasang keluar**). Pasangan hanya tersimpan jika kedua ruas valid dan tidak bertumpuk. Ikon silang / Esc membatalkan editor.
4. Gerakkan karakter keluar melalui ruas portal; tabrakan lingkaran memicu perpindahan ketika mendekati ruas dari dalam. Ghost juga dapat melewati portal. Posisi keluar sedikit ke dalam map tujuan dan menghadap menjauhi garis. Fade out 240 ms, map berganti saat gelap, lalu fade in 460 ms. Karakter dijeda selama fade out tanpa mengosongkan tombol arah, dan bergerak sesuai tombol yang masih ditahan setelah masuk map tujuan. Kamera follow tetap pada 100%. Cooldown 800 ms setelah pindah mencegah transisi bolak-balik; preferensi reduced motion melewati fade. Saat masuk map lain, nama (atau ID jika belum dinamai) muncul dalam huruf kapital di tengah bawah layar selama 1,8 detik, tanpa panel latar. Ini juga berlaku ketika membuka map tersimpan yang berbeda, bukan saat memilih map di Alt+M atau memulihkan sesi.
5. Klik kanan pada garis portal untuk menghapus kedua endpoint. Menghapus map tersimpan menghapus seluruh link terkait, tanpa menghapus kontur yang kebetulan sedang aktif.

### Penyimpanan dan impor/ekspor

Sesi tab otomatis menyimpan satu snapshot JSON terpisah dari branch `sprite`: posisi, arah hadap, kamera manual/follow, mode potong, animasi grid, tampilan collision, Ghost, visibilitas minimap, map, link portal, dan data asli JSON karakter. Refresh pada alamat dan tab yang sama akan memulihkannya; tombol yang ditahan tidak dilanjutkan. Jika kapasitas atau izin sessionStorage tidak cukup, gunakan ekspor proyek sebagai cadangan.

Ekspor dari dialog peta atau Shift+S; impor dari dialog peta. Format `kanvas-project`, versi 3, mode `procedural-sprite` menyimpan `maps`, `links`, `state`, `character`. Kontur dan link divalidasi sebelum state diganti. Kontur aktif tidak harus disimpan dalam daftar map. Proyek gambar Kanvas v1/v2 dapat dimigrasikan: hanya kontur, pasangan portal resiprokal, posisi dan pengaturan kompatibel yang dibawa; sprite sheet, target gambar, serta aset kombo tidak diimpor. Karakter JSON aktif dipertahankan pada migrasi lama. V3 khusus branch prosedural; file v3 tidak ditujukan untuk diimpor kembali ke branch sprite gambar.

Batas perlindungan: 200 map dan 2.000 pasangan portal. Grid interior dibangun ulang dari kontur, bukan disimpan dalam salinan data.

## Minimap

Minimap tampil otomatis di kanan bawah setelah map dibuat atau dimuat, dengan jarak 8 px dari tepi bawah (ditambah safe-area perangkat). Ukuran kanvas maksimal 330 × 240 CSS px, responsif terhadap layar. Tekan **M** untuk menyembunyikan atau menampilkan minimap beserta ikonnya; preferensi disimpan bersama proyek dan sesi. Saat tersembunyi, minimap tidak dirender. Siluet seluruh kontur digambar tanpa border dan dengan isian semi-transparan; tidak ada panel latar. Panah biru menunjukkan posisi dan arah hadap karakter (termasuk delapan arah isometrik). Frame putih tipis 1 CSS px menunjukkan area layar kamera aktual.

Skala minimap mengikuti seluruh map, bukan zoom/pan kamera utama. Frame bergerak dan berubah ukuran sesuai pan, zoom, follow, reset dan resize. Jika viewport lebih besar dari area minimap, frame dipotong pada tepi minimap; jika kamera berada seluruhnya di luar area minimap, frame tidak terlihat. Minimap tetap aktif dalam mode potong. Kanvas minimap tidak menangkap input mouse/touch.

Di atas minimap terdapat lima ikon kecil berjajar horizontal dan rata kanan tanpa border atau latar: frame layar, panah karakter, penanda portal, Camera Follow (C, dengan chevron dropdown mode), dan Ghost (G). Tiga ikon pertama mengatur visibilitas layer minimap secara independen (default aktif), tanpa mengubah karakter, kamera atau portal di kanvas utama. Preferensi layer disimpan di projek JSON dan sesi.

Portal pada map aktif ditandai dengan garis 2 CSS px, enam strip biru-putih bergantian. Penanda mengikuti arah dan titik tengah ruas portal; panjang visual minimal 12 px membantu strip tetap terbaca pada map besar.

Minimap menggunakan frame renderer yang sudah ada; gambar hanya diperbarui ketika kontur, ukuran, layer, portal, posisi/arah karakter yang terlihat atau area kamera yang terlihat berubah. Tidak ada timer atau rAF tambahan.

## Kontrol kanvas

- Seret dengan tombol tengah mouse, jari, atau pena untuk menggeser kamera.
- Gulir untuk zoom di posisi kursor. Tombol − dan + memperbesar atau memperkecil dari tengah layar.
- Klik tengah dua kali, tekan 0, atau gunakan tombol reset untuk kembali ke tengah pada 200%.
- Klik ikon poligon untuk membuat poligon acak tanpa isian. Ikon chevron di samping generator membuka preset maksimum 8, 16, 32, 64, 96 (default) atau 128 petak per sumbu; Custom memungkinkan lebar dan tinggi terpisah (bilangan bulat 8–128). Memilih ukuran hanya mengubah pengaturan generator, bukan peta aktif; klik ikon poligon atau tambah untuk membuat bentuk baru. Preferensi disimpan dalam sesi dan proyek. Setiap klik menyusun blok atau jalur bercabang dengan jalan keluar, disesuaikan dengan ukuran. Hanya kontur luarnya yang digambar. Kamera memusatkan poligon dan memperkecil zoom hingga 2,5% jika perlu, termasuk di layar ponsel. Luas mencakup semua petak di dalam garis biru 1 px, bukan luas kotak maksimum.
- Setelah poligon muncul, klik gunting di kiri atas untuk menyisakan garis luar dan grid di dalamnya. Dalam mode potongan, kontur dan garis interior memakai warna abu-abu grid yang sama dengan tebal 1 px. Garis interior berhenti di kontur dan setiap sisi digambar sekali. Pan dibatasi agar poligon tetap terlihat. Sorotan petak hanya muncul di dalamnya. Reset, tombol 0 dan klik tengah ganda menampilkan seluruh poligon.
- Saat dipotong, tombol zoom dan layar penuh tetap tersedia bersama angka zoom dan luas. Animasi grid dijeda. Cut tidak dapat dibatalkan dengan Esc atau klik ganda. Ikon tambah di kiri atas menghasilkan map acak baru sesuai ukuran yang dipilih dan langsung masuk Cut. Kamera, posisi dan elevasi karakter, mode follow/Ghost/Jump serta overlay tapak dan animasi grid direset; map/portal tersimpan, aset sprite, preferensi pilihan mode Camera Follow, ukuran, dan minimap tetap tersedia. Simpan map yang masih ingin dipakai sebelum membuat map baru.
- Klik gelombang di samping FPS untuk animasi berkelanjutan. Klik jeda untuk kembali ke mode sesuai kebutuhan. FPS turun ke nol saat kanvas diam.
- Tombol Run di kanan atas belum memiliki fungsi.

## Struktur

`index.html` memuat `css/style.css` dan skrip klasik dengan `defer` agar halaman juga bisa dibuka dari berkas lokal. Muat `js/main.js` terakhir.

| Berkas | Tanggung jawab |
| --- | --- |
| `js/polygon.js` | Membentuk kontur acak di grid, menelusuri batas luar, dan menghitung luas dalam koordinat grid. |
| `js/map-size.js` | Dropdown preset dan input ukuran custom generator. |
| `js/camera.js` | Mengubah koordinat layar dan grid, menangani pan, zoom, reset, pemilihan petak, dan kamera pengikut. |
| `js/character/analysis.js` | Mengukur geometri siluet, histogram warna dan perkiraan anatomi dari piksel JSON. |
| `js/character/asset.js` | Validasi JSON statis/v2, cache frame dan analisis setiap frame. |
| `js/character/animation.js` | Memilih klip arah, pencerminan, dan timeline berdasarkan durasi data. |
| `js/character/inspector.js` | Menampilkan pratinjau dan statistik analisis tanpa mengubah renderer map. |
| `js/character/controller.js` | Mengolah input, waktu gerak, posisi, dan arah hadap. |
| `js/character/collision.js` | Mencari titik awal, menguji lintasan lingkaran dengan kontak sisi/sudut secara kontinu, dan menghitung pergeseran di dinding. |
| `js/character/renderer.js` | Menggambar karakter dan tapaknya pada proyeksi kamera. |
| `js/renderer.js` | Menjadwalkan frame, menggambar grid, sorotan dan poligon, serta mengukur FPS dan durasi gambar. |
| `js/world/minimap.js` | Fit kontur lengkap, frame viewport dan panah arah karakter. |
| `js/world/maps.js` | Model map, identitas, validasi kontur, dan pasangan portal atomik. |
| `js/world/portal.js` | Snap, editor ruas, kontak collision dan titik keluar. |
| `js/world/session.js` | Snapshot sesi tab tanpa gambar bitmap. |
| `js/world/project.js` | Validasi, ekspor/impor, dan migrasi format lama; menyimpan paket karakter asli. |
| `js/world/ui.js` | Daftar peta dan dialog shortcut/proyek. |
| `js/world/layout.js` | Penempatan peta ukuran asli di bidang U/V bebas, rute portal langsung atau berbelok. |
| `js/world/graph.js` | Modal graf mandiri, pan/zoom dan editor portal. |
| `js/world/graph-editor.js` | Snap kontur, pilihan ruas bebas, ukuran portal dan koordinat grid asli. |
| `js/main.js` | Integrasi modul, kamera, ukuran kanvas, dan lifecycle dunia. |

## Pengujian

Dari folder proyek, jalankan `node --test` dengan Node.js 20 atau lebih baru. Tes menggunakan simulasi Canvas dan DOM serta generator acak dengan nilai awal tetap untuk pengujian geometri.

### World Map: posisi bebas

Proyek v3 menyimpan posisi tampilan masing-masing map sebagai `graphPositions: [{mapId, u, v}]` (offset petak bulat relatif terhadap kontur asli). Slot lama `graphSlots` dimigrasikan menggunakan pitch 136 petak dan pembulatan ke grid terdekat; kontur dan portal gameplay tidak berubah. Peta yang belum mempunyai posisi ditempatkan otomatis dengan jarak awal 8 petak jika memungkinkan. Portal minimal 1 petak; default 3 jika tersedia, atau 1–2 jika ruas lebih pendek. Lebar manual tetap dapat disunting. Posisi bertumpuk tidak pernah masuk snapshot, sesi atau ekspor; tutup modal untuk membatalkan seluruh susunan sementara.
