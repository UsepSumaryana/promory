# Halaman pengenalan Promory

Situs statis tanpa langkah build. Buka lewat server statis apa pun, misalnya `npx serve landing`.

| Berkas | Isi |
|---|---|
| `index.html`, `bahasa.js` | Teks. Bahasa Inggris tertulis di keduanya, Indonesia hanya di `bahasa.js`; ubah bersamaan |
| `style.css` | Tampilan |
| `adegan.js` | Mesin 3D WebGL2 tanpa pustaka: 1.688 kotak yang berpindah bentuk mengikuti scroll |
| `main.js` | Menu, contoh pesan, daftar fitur, zoom, dan tombol salin |

Tampilan dan mesin 3D mengikuti rancangan "Promory Landing Page" di Claude Design. Tambahan di luar rancangan: versi Indonesia, menu hamburger di layar 900 px ke bawah, dan perpindahan bab yang meluncur saat menu diklik (`glide` di `adegan.js`).

Bahasa awal Inggris; tautan `/?lang=id` membuka versi Indonesia, dan pilihan terakhir diingat. Tanpa WebGL2, logo SVG menggantikan adegan. Pada perangkat dengan gerak minimal, bentuk berganti tanpa animasi. Di perangkat yang tersendat, resolusi adegan turun sendiri.

`og.png` adalah tangkapan layar pembuka versi Inggris (1200×630). Ambil ulang kalau tampilan pembuka berubah.

Angka di halaman (1.688, 1.594, 22.105, 1.266.329, 3.587) diukur di server tim pada 23 Desember 2026. Kalau diperbarui, ubah juga `N` dan jumlah kotak gelap di `seed()` pada `adegan.js`.

## Memasang di Caddy

```
promory.example.com {
	root * /opt/project-memory/landing
	encode zstd gzip
	file_server
	header {
		Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
		X-Content-Type-Options nosniff
		Referrer-Policy strict-origin-when-cross-origin
	}
}
```
