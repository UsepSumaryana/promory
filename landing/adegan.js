// Adegan 3D halaman: 1.688 kotak yang berpindah bentuk mengikuti scroll, digambar langsung dengan WebGL2.
// Mesin dan angkanya berasal dari rancangan "Promory Landing Page"; luncuran menu (glide) ditambahkan di sini.
export class Adegan {
  // akar: pembungkus halaman; kanvas: <canvas> tetap; saatUbah(state): dipanggil setiap pilihan berubah
  constructor(akar, kanvas, saatUbah) {
    this.root = akar;
    this.cv = kanvas;
    this.saatUbah = saatUbah;
    this.elStage = [...akar.querySelectorAll('[data-stage]')];
    this.elRow = [...akar.querySelectorAll('[data-row]')];
    this.state = { pick: 0, paused: false, feat: 0, zoom: -1 };
  }

  setState(ubah) {
    Object.assign(this.state, ubah);
    this.sig = '';
    this.saatUbah(this.state);
  }

  ask(k) {
    this.setState({ pick: k });
    this.flash = 1;
  }

  openDrawer(k) {
    this.held = this.scrollTop;
    if (this.state.feat !== k) this.setState({ feat: k });
  }

  toggleZoom(k, x, y) {
    if (this.state.zoom === k) {
      this.setState({ zoom: -1 });
      return;
    }
    const s = this.S && this.S[k];
    if (!s) return;
    this.zx = x ?? s.x;
    this.zy = y ?? s.y;
    this.zAt = this.scrollTop;
    this.setState({ zoom: k });
  }

  // Mengembalikan false bila perangkat tidak mendukung WebGL2
  start() {
    this.N = 1688;
    this.T = 0;
    this.P = { x: 0, y: 0, sx: 0, sy: 0, on: 0, in: false };
    this.cam = { x: 0, y: 0 };
    this.zm = 0;
    this.vel = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.yv = 0;
    this.pv = 0;
    this.intro = 0;
    this.flash = 0;
    this.q = 1;
    this.seed();
    this.dr = new Float32Array(9);
    this.mq = matchMedia('(prefers-reduced-motion: reduce)');
    if (!this.initGL()) return false;
    const at = (e) => {
      this.P.sx = e.clientX;
      this.P.sy = e.clientY;
      this.P.in = true;
    };
    const on = (t, n, f, o) => t.addEventListener(n, f, o);
    on(
      window,
      'pointermove',
      (e) => {
        at(e);
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x,
          dy = e.clientY - d.y;
        d.x = e.clientX;
        d.y = e.clientY;
        d.m += Math.abs(dx) + Math.abs(dy);
        if (d.m > 6 && !this.mq.matches) {
          this.yv = dx * 0.32;
          this.pv = dy * 0.2;
          this.yaw += dx * 0.0055;
          this.pitch += dy * 0.0035;
        }
      },
      { passive: true },
    );
    on(this.root, 'pointerdown', (e) => {
      at(e);
      const s = e.target.closest && e.target.closest('[data-stage]');
      if (!s || e.target.closest('button,a') || e.button) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, m: 0, k: +s.dataset.stage, touch: e.pointerType !== 'mouse' };
    });
    on(window, 'pointerup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.id !== e.pointerId || d.m > 6) return;
      this.tap(d.k);
    });
    on(window, 'pointercancel', () => {
      this.drag = null;
    });
    for (const n of ['wheel', 'touchstart', 'mousedown', 'keydown'])
      on(
        window,
        n,
        (e) => {
          if (n !== 'keydown' || /^(Arrow|Page|Home|End|Escape| )/.test(e.key)) this.stopGlide();
        },
        { passive: true },
      );
    on(document, 'pointerleave', () => {
      this.P.in = false;
    });
    on(this.cv, 'webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    on(this.cv, 'webglcontextrestored', () => {
      this.lost = !this.initGL();
      this.sig = '';
    });
    this.sig = '';
    this.colors();
    const loop = (now) => {
      requestAnimationFrame(loop);
      this.tick(now);
    };
    requestAnimationFrame(loop);
    return true;
  }

  /* Meluncur ke posisi scroll tertentu. Kotak terbang langsung dari letaknya sekarang ke bentuk tujuan,
     tanpa mampir ke bab di antaranya. Mengembalikan false bila gerak sedang dimatikan. */
  glide(ke) {
    if (this.mq.matches || this.state.paused || this.lost || !this.cm) return false;
    const jauh = Math.abs(ke - scrollY);
    if (jauh < 2) return true;
    this.snap(1000 + Math.min(800, jauh * 0.14));
    this.G.dari = scrollY;
    this.G.ke = ke;
    if (this.state.zoom >= 0) this.setState({ zoom: -1 });
    this.root.classList.toggle('meluncur', jauh > innerHeight * 0.8);
    return true;
  }

  /* pengguna mengambil alih scroll: lepaskan, lalu susul bab yang sedang terlihat */
  stopGlide() {
    if (this.G && this.G.ke !== undefined) {
      this.snap(700);
      this.root.classList.remove('meluncur');
    }
  }

  snap(lama) {
    const O = this.O,
      a = new Float32Array(this.out);
    this.intro = 1;
    for (let i = 0; i < this.N; i++) for (let c = 0; c < 3; c++) a[i * 14 + c] -= O[i * 3 + c];
    this.G = { a, cm: this.cm, t: 0, lama: lama / 1000 };
  }

  /* klik mengirim kejutan ke kotak-kotak dan mendekatkan kamera ke titik itu */
  tap(k) {
    const x = this.P.x,
      y = this.P.y,
      st = this.S && this.S[k];
    if (!st) return;
    if (k === 6) {
      let b = 0,
        bd = 1e9;
      for (let d = 0; d < 9; d++) {
        const c = this.dc && this.dc[d];
        if (!c) continue;
        const m = Math.hypot(c[0] - x, c[1] - y);
        if (m < bd) {
          bd = m;
          b = d;
        }
      }
      this.openDrawer(b);
    } else this.toggleZoom(k, x, y);
    if (!this.mq.matches && !this.state.paused) this.shock(x, y);
  }

  shock(x, y) {
    const o = this.out,
      V = this.V,
      R = this.R;
    this.wave = { x, y, t: 0 };
    for (let i = 0; i < this.N; i++) {
      const dx = o[i * 14] - x,
        dy = o[i * 14 + 1] - y,
        d = Math.hypot(dx, dy) + 1,
        f = Math.exp(-(d * d) / 42000);
      if (f < 0.01) continue;
      const a = f * (700 + R[i * 6] * 900);
      V[i * 3] += (dx / d) * a;
      V[i * 3 + 1] += (dy / d) * a;
      V[i * 3 + 2] += a * (0.5 + R[i * 6 + 1]);
    }
  }

  /* ---------- data: satu kotak per catatan, 1.688 semuanya ---------- */
  seed() {
    const N = this.N;
    let a = 20261223;
    const rnd = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    this.R = new Float32Array(N * 6);
    for (let i = 0; i < N * 6; i++) this.R[i] = rnd();
    // logo per baris: [baris, kolom pertama, panjang, warna], dicuplik dari bentuk logo
    const L = [
      [0, 14, 37, 1],
      [1, 13, 41, 1],
      [2, 12, 44, 1],
      [3, 11, 47, 1],
      [4, 10, 49, 1],
      [5, 9, 51, 1],
      [6, 7, 54, 1],
      [7, 6, 56, 1],
      [8, 5, 57, 1],
      [9, 4, 59, 1],
      [10, 3, 61, 1],
      [11, 2, 62, 1],
      [12, 50, 14, 1],
      [13, 52, 13, 1],
      [14, 53, 12, 1],
      [15, 54, 11, 1],
      [16, 54, 11, 1],
      [17, 54, 11, 1],
      [18, 13, 23, 2],
      [18, 55, 11, 1],
      [19, 10, 25, 2],
      [19, 55, 11, 1],
      [20, 8, 26, 2],
      [20, 54, 11, 1],
      [21, 7, 25, 2],
      [21, 54, 11, 1],
      [22, 6, 25, 2],
      [22, 54, 11, 1],
      [23, 5, 25, 2],
      [23, 53, 12, 1],
      [24, 4, 25, 2],
      [24, 52, 13, 1],
      [25, 3, 25, 2],
      [25, 50, 14, 1],
      [26, 2, 25, 2],
      [26, 37, 27, 1],
      [27, 2, 24, 2],
      [27, 35, 28, 1],
      [28, 1, 24, 2],
      [28, 34, 29, 1],
      [29, 1, 23, 2],
      [29, 32, 30, 1],
      [30, 0, 23, 2],
      [30, 31, 30, 1],
      [31, 0, 22, 2],
      [31, 30, 31, 1],
      [32, 0, 21, 2],
      [32, 29, 31, 1],
      [33, 0, 20, 2],
      [33, 28, 30, 1],
      [34, 0, 19, 2],
      [34, 27, 30, 1],
      [35, 0, 18, 2],
      [35, 25, 30, 1],
      [36, 0, 16, 2],
      [36, 24, 29, 1],
      [37, 0, 15, 2],
      [37, 23, 25, 1],
      [38, 0, 14, 2],
      [39, 0, 13, 2],
      [40, 0, 12, 2],
      [41, 0, 11, 2],
      [42, 0, 10, 2],
      [43, 0, 9, 2],
      [44, 0, 8, 2],
      [45, 0, 7, 2],
      [46, 0, 6, 2],
      [47, 0, 5, 2],
      [48, 0, 4, 2],
      [49, 0, 3, 2],
      [50, 0, 2, 2],
      [51, 0, 1, 2],
    ];
    this.logo = [];
    for (const [r, c, n, k] of L) for (let j = 0; j < n; j++) this.logo.push([c + j - 32.5, 25.5 - r, k]);
    // 94 catatan yang belum pernah terkirim (1.688 - 1.594)
    this.dark = new Uint8Array(N);
    for (let left = 94; left > 0;) {
      const i = (rnd() * N) | 0;
      if (!this.dark[i]) {
        this.dark[i] = 1;
        left--;
      }
    }
    // tanda prompt terminal, tiga lapis
    const seg = (x, y, ax, ay, bx, by) => {
      const dx = bx - ax,
        dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(x - ax - t * dx, y - ay - t * dy);
    };
    for (let p = 0.032; p > 0.01; p -= 0.0001) {
      const c = [];
      for (let y = p / 2; y < 1; y += p)
        for (let x = p / 2; x < 1.42; x += p) {
          const ch = Math.min(seg(x, y, 0.1, 0.9, 0.52, 0.5), seg(x, y, 0.52, 0.5, 0.1, 0.1)) < 0.095;
          const un = x > 0.74 && x < 1.4 && y > 0.02 && y < 0.18;
          if (ch || un) c.push([x - 0.71, y - 0.5, un ? 2 : 1]);
        }
      if (c.length * 3 >= N) {
        this.prompt = c;
        this.pp = p;
        break;
      }
    }
    this.pop = new Float32Array(N);
    this.picks = [[12 * 40 + 11, 21 * 40 + 27, 32 * 40 + 14], [15 * 40 + 26, 28 * 40 + 11], []];
    this.out = new Float32Array(N * 14);
    this.O = new Float32Array(N * 3);
    this.V = new Float32Array(N * 3);
    this.A = new Float32Array(14);
    this.B = new Float32Array(14);
    this.ground = [1, 0, 0.55, 1, 0, 1, 0, 0, 1];
  }

  rgb(h) {
    const n = parseInt(String(h).replace('#', ''), 16) || 0;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  qa(x, y, z, a) {
    const s = Math.sin(a / 2);
    return [x * s, y * s, z * s, Math.cos(a / 2)];
  }
  qm(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
  }
  yp(yaw, pitch) {
    return this.qm(this.qa(1, 0, 0, pitch + this.pitch), this.qa(0, 1, 0, yaw + this.yaw));
  }

  /* tulis satu kotak: letak lokal diputar bersama kelompoknya lalu ditaruh di panggung; g = kuat pijarnya */
  put(o, st, q, x, y, z, sx, sy, sz, lq, c, m, g) {
    const cx = q[1] * z - q[2] * y + q[3] * x,
      cy = q[2] * x - q[0] * z + q[3] * y,
      cz = q[0] * y - q[1] * x + q[3] * z;
    o[0] = st.x + x + 2 * (q[1] * cz - q[2] * cy);
    o[1] = st.y + y + 2 * (q[2] * cx - q[0] * cz);
    o[2] = z + 2 * (q[0] * cy - q[1] * cx);
    o[3] = sx;
    o[4] = sy;
    o[5] = sz;
    const f = lq ? this.qm(q, lq) : q;
    o[6] = f[0];
    o[7] = f[1];
    o[8] = f[2];
    o[9] = f[3];
    o[10] = c[0] * m;
    o[11] = c[1] * m;
    o[12] = c[2] * m;
    o[13] = g || 0;
  }

  /* bekal tiap bentuk, dihitung sekali per gambar */
  prep(k, st) {
    const T = this.T,
      g = { k, st, T };
    if (k === 0) {
      g.p = Math.min(st.w / 62, st.h / 48);
      g.q = this.yp(-0.5 + st.p * 0.7, 0.3 - st.p * 0.35);
      g.sw = ((T * 0.13) % 1.5) * 130 - 70;
    }
    if (k === 1) {
      g.u = Math.max(0.55, Math.min(1.15, st.w / 1200));
      g.q = [0, 0, 0, 1];
    }
    if (k === 2) {
      g.s = Math.min(st.w / 830, st.h / 700);
      g.q = this.qm(this.qa(1, 0, 0, 0.8 + this.pitch), this.qa(0, 1, 0, -0.62 + st.p * 0.55 + this.yaw));
      g.w = ((T * 0.1 + st.p * 0.45 + 5) % 1) * 92 - 11;
    }
    if (k === 3) {
      g.p = Math.min(st.w / 44, st.h / 46);
      g.q = this.yp(-0.52 + st.p * 0.6, 0.3);
    }
    if (k === 4) {
      g.p = Math.min(st.w / 33, st.h / 25);
      g.q = this.qm(this.qa(0, 0, 1, -0.1), this.yp(-0.42 - st.p * 0.4, 0.14));
      g.a = -st.p * 3.4 + T * 0.14;
    }
    if (k === 5) {
      g.p = (st.w * 1.12) / 106;
      g.c = Math.max(8, g.p * 1.7);
      g.q = this.yp(-0.42 - st.p * 0.35, 0.2);
    }
    if (k === 6) {
      g.p = Math.min(st.w / 27, st.h / 23);
      g.q = this.yp(0.62 - (this.dr[0] + this.dr[3] + this.dr[6] - (this.dr[2] + this.dr[5] + this.dr[8])) * 0.16, 0.3);
      this.dc = this.dc || [];
    }
    if (k === 7) {
      g.s = Math.min(st.w / 1.6, st.h / 1.08);
      g.q = this.yp(-0.48 + st.p * 0.8, 0.2);
      g.on = Math.sin(T * 3.4) > -0.25 ? 1 : 0;
    }
    if (k === 8) {
      g.p = Math.min(st.w / 67, st.h / 53);
      g.q = this.yp(0.32 + st.p * 0.8, 0.12);
      g.sw = ((T * 0.13) % 1.5) * 130 - 70;
    }
    return g;
  }

  at(g, i, o) {
    const R = this.R,
      r0 = R[i * 6],
      r1 = R[i * 6 + 1],
      r2 = R[i * 6 + 2],
      r3 = R[i * 6 + 3],
      r4 = R[i * 6 + 4],
      st = g.st,
      T = g.T,
      C = this.C;
    const j = 0.92 + r0 * 0.14;
    if (g.k === 0 || g.k === 8) {
      // logo dengan garis cahaya yang melintas
      const c = this.logo[i],
        p = g.p,
        s = (c[0] - c[1] * 0.5 - g.sw) / 5,
        l = Math.exp(-s * s),
        wave = Math.sin(c[0] * 0.16 - c[1] * 0.1 + T * 0.9) * p * 0.9 + l * p * 2.2;
      this.put(o, st, g.q, c[0] * p, c[1] * p, wave, p * 0.93, p * 0.93, p * (3.2 + r1 * 2), null, c[2] === 1 ? C.or : C.bl, j, l * 0.42);
    } else if (g.k === 1) {
      // kotak tercerai, warna dan cahayanya hilang
      const s = (9 + 34 * r3 * r3 * r3) * g.u,
        q = this.qa(r1 * 0.8, 0.6, r4 * 0.8, r0 * 6.3 + (T * 0.22 + st.p * 2) * (r4 - 0.5) * 2);
      const n = Math.hypot(q[0], q[1], q[2], q[3]);
      this.put(
        o,
        st,
        g.q,
        (r1 - 0.5) * st.w * 1.12,
        -st.h * 0.5 + st.h * 0.95 * Math.pow(r2, 3.4) + st.p * 170 * (r3 - 0.3),
        -420 + r4 * 640,
        s,
        s,
        s,
        [q[0] / n, q[1] / n, q[2] / n, q[3] / n],
        r0 < 0.07 ? C.or : C.sl,
        r0 < 0.07 ? 1 : 0.75 + r3 * 0.6,
        0,
      );
    } else if (g.k === 2) {
      const col = i % 24,
        row = (i / 24) | 0,
        s = g.s,
        d = (row - g.w - 4 * Math.sin(col * 0.5)) / 3.2,
        up = Math.exp(-d * d),
        old = r0 < 0.05,
        m = Math.max(old ? 1 : 0, up),
        a = C.pa,
        b = C.or,
        w = 0.84 + (col % 3) * 0.05 + r1 * 0.05;
      this.put(
        o,
        st,
        g.q,
        (col - 11.5) * 30 * s,
        up * 46 * s,
        (row - 35) * 10.4 * s,
        26 * s,
        36 * s,
        3.6 * s,
        null,
        [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, a[2] + (b[2] - a[2]) * m],
        w + (1 - w) * m,
        up * 0.5,
      );
    } else if (g.k === 3) {
      const p = g.p,
        e = this.pop[i],
        z = r0 * p * 1.1 + Math.sin((i % 40) * 0.25 + T * 0.7) * p * 0.5,
        b = C.bl,
        c = C.or,
        s = p * (0.92 + e * 4.4),
        x = (i % 40) - 19.5,
        y = 21 - ((i / 40) | 0);
      // dinding beriak saat pesan dikirim
      const f = this.flash > 0 ? Math.exp(-Math.pow((Math.hypot(x, y) - (1 - this.flash) * 36) / 4, 2)) * this.flash : 0;
      this.put(
        o,
        st,
        g.q,
        x * p,
        y * p,
        z + e * 170 + f * p * 3,
        s,
        s,
        p * (1.6 + e * 1.6),
        null,
        [b[0] + (c[0] - b[0]) * e, b[1] + (c[1] - b[1]) * e, b[2] + (c[2] - b[2]) * e],
        (0.78 + r1 * 0.36) * (1 - e) + e,
        e * 0.24 + f * 0.6,
      );
    } else if (g.k === 4) {
      const p = g.p,
        a = (((i / 26) | 0) / 65) * 6.28318 + g.a,
        rad = p * 10.35,
        dk = this.dark[i];
      this.put(
        o,
        st,
        g.q,
        ((i % 26) - 12.5) * p,
        Math.sin(a) * rad,
        Math.cos(a) * rad,
        p * 0.92,
        p * 0.92,
        p * (dk ? 0.5 : 0.9 + r1 * 1.1),
        this.qa(1, 0, 0, -a),
        dk ? C.ink : C.or,
        dk ? 1 : j,
        0,
      );
    } else if (g.k === 5) {
      const kk = i % 4,
        jj = (i / 4) | 0,
        u = ((jj / 4) | 0) / 105,
        c4 = jj % 4,
        um = [0.4, 0.56, 0.72, 0.3][kk];
      let e = Math.min(1, u / um);
      e = e * e * (3 - 2 * e);
      const ys = [0.4, 0.13, -0.2, -0.44][kk] * st.h,
        zs = [160, -220, 210, -120][kk],
        c = g.c,
        tw = u * 7 + T * 0.35 + st.p * 2.2;
      const qx = (kk & 1 ? 1 : -1) * c * e,
        qy = (kk & 2 ? 1 : -1) * c * e,
        ox = qx + (c4 & 1 ? 0.5 : -0.5) * c,
        oy = qy + (c4 & 2 ? 0.5 : -0.5) * c;
      const cs = Math.cos(tw),
        sn = Math.sin(tw),
        pu = Math.pow(Math.max(0, Math.cos((u * 1.2 - T * 0.12 - kk * 0.27) * 6.28318)), 26),
        z = 0.92 + pu * 0.4;
      this.put(
        o,
        st,
        g.q,
        (u - 0.5) * st.w * 1.12,
        ys * (1 - e) + oy * cs - ox * sn,
        zs * (1 - e) + ox * cs + oy * sn,
        g.p * 0.92,
        c * z,
        c * z,
        this.qa(1, 0, 0, tw),
        [C.or, C.bl, C.pa, C.sk][kk],
        j,
        pu * 0.42,
      );
    } else if (g.k === 6) {
      // lemari sembilan laci, satu per fitur; yang terbuka menyala
      const d = i % 9,
        m = (i / 9) | 0,
        p = g.p,
        e = this.dr[d],
        cx = ((d % 3) - 1) * 6.7 * p,
        cy = (1 - ((d / 3) | 0)) * 5.7 * p;
      const x = m % 6,
        y = ((m / 6) | 0) % 5,
        z = (m / 30) | 0,
        b = [C.bl, C.sk, C.ink][(d / 3) | 0],
        c = C.or;
      this.put(
        o,
        st,
        g.q,
        cx + (x - 2.5) * p,
        cy + (y - 2) * p,
        (2.6 - z) * p + e * 5.4 * p,
        p * 0.94,
        p * 0.94,
        p * 0.94,
        null,
        [b[0] + (c[0] - b[0]) * e, b[1] + (c[1] - b[1]) * e, b[2] + (c[2] - b[2]) * e],
        j,
        e * 0.22,
      );
      if (m === 14) this.dc[d] = [o[0], o[1]];
    } else {
      const n = this.prompt.length,
        c = this.prompt[i % n],
        l = (i / n) | 0,
        p = this.pp * g.s,
        on = c[2] === 2;
      this.put(
        o,
        st,
        g.q,
        c[0] * g.s,
        c[1] * g.s,
        (1 - l) * p * 1.9 + Math.sin(c[0] * 5 + T) * p * 0.7,
        p * 0.94,
        p * 0.94,
        p * 1.8,
        null,
        on ? C.wh : C.ink,
        on ? 1 : 1 + r0 * 0.7,
        on ? g.on * 0.35 : 0,
      );
    }
  }

  /* ---------- menggambar ---------- */
  initGL() {
    const gl =
      this.cv &&
      this.cv.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) return false;
    this.gl = gl;
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
    const rot = 'vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}\n';
    const cam = `uniform vec2 uH;uniform vec2 uPv;uniform float uD;uniform vec4 uCq;uniform vec3 uCp;uniform float uZ;
vec4 proj(vec3 p,out float z){p=uCp+rot(uCq,p-uCp);p.z+=uZ;z=p.z;float w=1.-p.z/uD;return vec4((p.xy-uPv*(1.-w))/uH,-1.10526*p.z/uD+.6842,w);}\n`;
    const inst = 'in vec3 aC;in vec3 aN;in vec3 iP;in vec3 iS;in vec4 iQ;in vec3 iK;in float iG;\n';
    const shad = `uniform highp sampler2D uSm;uniform mat4 uLm;uniform float uTx;
float hash(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float shadow(vec3 p,float r,int n){vec3 s=(uLm*vec4(p,1.)).xyz*.5+.5;if(s.x<0.||s.y<0.||s.x>1.||s.y>1.||s.z>1.)return 1.;
float a=hash(gl_FragCoord.xy)*6.2832,t=0.;for(int i=0;i<n;i++){float f=(float(i)+.5)/float(n);float g=a+float(i)*2.39996;t+=step(s.z,texture(uSm,s.xy+vec2(cos(g),sin(g))*sqrt(f)*r*uTx).r);}return t/float(n);}\n`;
    const H = '#version 300 es\nprecision highp float;precision highp int;\n';
    const src = {
      sm: [H + rot + inst + 'uniform mat4 uLm;void main(){gl_Position=uLm*vec4(iP+rot(iQ,aC*iS),1.);}', H + 'void main(){}'],
      // halaman sebagai dinding di belakang kotak: menerima bayangan, dan genangan cahaya di latar gelap
      gr: [
        H +
          rot +
          cam +
          'uniform float uPl;const vec2 q[4]=vec2[4](vec2(-1,-1),vec2(1,-1),vec2(-1,1),vec2(1,1));out vec3 vP;void main(){vec2 c=q[gl_VertexID];vP=vec3(uPv+c*uH*4.5,-uPl);float z;gl_Position=proj(vP,z);}',
        H +
          shad +
          `uniform vec3 uM;uniform float uMo;uniform vec4 uPool;uniform float uDk;uniform vec3 uWarm;in vec3 vP;out vec4 o;
void main(){float s=shadow(vP+vec3(0,0,3.),9.,16);vec2 d=(vP.xy-uPool.xy-vec2(-.12,.1)*uPool.z)/vec2(uPool.z,uPool.w);
float pool=exp(-dot(d,d)*1.5)*uDk;float m=length(vP.xy-uM.xy);float cur=exp(-m*m/62000.)*uMo*uDk;
vec3 l=(vec3(.13,.33,.42)*pool*.62+uWarm*cur*.30)*mix(.35,1.,s);l+=(hash(gl_FragCoord.xy+7.)-.5)/255.*step(.002,pool+cur);
l=max(l,0.);float la=clamp(max(l.r,max(l.g,l.b))*1.5,0.,1.);float sh=(1.-s)*mix(.22,.55,uDk)*(1.-la);o=vec4(l+vec3(.01,.035,.05)*sh,la+sh*(1.-la));}`,
      ],
      bx: [
        H +
          rot +
          cam +
          inst +
          `out vec3 vP;out vec3 vL;out float vZ;flat out vec3 vH;flat out vec4 vQ;flat out vec3 vK;flat out float vG;
void main(){vL=aC*iS;vH=iS*.5;vQ=iQ;vK=iK;vG=iG;vP=iP+rot(iQ,vL);gl_Position=proj(vP,vZ);}`,
        H +
          rot +
          shad +
          `uniform vec2 uPv;uniform float uD;uniform float uZ;uniform vec3 uM;uniform float uMo;uniform float uDk;uniform vec3 uKey;uniform vec3 uWarm;uniform vec3 uWv;uniform float uWa;
in vec3 vP;in vec3 vL;in float vZ;flat in vec3 vH;flat in vec4 vQ;flat in vec3 vK;flat in float vG;out vec4 o;
float ggx(vec3 n,vec3 v,vec3 l,float a){vec3 h=normalize(v+l);float nh=max(dot(n,h),0.),nl=max(dot(n,l),0.),nv=max(dot(n,v),.05),a2=a*a,d=nh*nh*(a2-1.)+1.;
float vis=.5/(mix(2.*nl*nv,nl+nv,a)+1e-4);float f=.045+.955*pow(1.-max(dot(l,h),0.),5.);return min(a2/(3.14159*d*d)*vis*f*nl,6.);}
void main(){
float r=clamp(min(vH.x,min(vH.y,vH.z))*.3,.4,7.);vec3 q=max(abs(vL)-(vH-r),0.)*sign(vL);vec3 n=normalize(rot(vQ,normalize(q+1e-5)));
vec3 V=normalize(vec3(uPv,uD-uZ)-vP);float nv=max(dot(n,V),0.);float s=shadow(vP+n*2.4,1.9,8);
float ao=mix(.42,1.,smoothstep(-1.,.75,vL.z/vH.z));
vec3 sky=mix(vec3(.62,.68,.72),vec3(.17,.27,.34),uDk),gnd=mix(vec3(.40,.38,.37),vec3(.055,.075,.10),uDk);
vec3 alb=vK*vK;                              // hitung dalam cahaya linear
vec3 c=alb*mix(gnd,sky,n.y*.5+.5)*ao;
float nl=max(dot(n,uKey),0.);c+=alb*nl*s*mix(vec3(1.02,.98,.92),vec3(1.5,1.34,1.14),uDk);
c+=ggx(n,V,uKey,.17)*s*vec3(1.,.95,.88)*1.5;
vec3 k2=normalize(vec3(.85,-.25,-.35));c+=alb*max(dot(n,k2),0.)*vec3(.16,.42,.58)*(.5+uDk*1.6);   // cahaya dingin dari belakang
vec3 R=reflect(-V,n);float fr=.05+.95*pow(1.-nv,5.);
float box=smoothstep(.72,.93,dot(R,normalize(vec3(-.45,.62,.64)))),strip=smoothstep(.05,.2,R.x)*(1.-smoothstep(.34,.5,R.x))*smoothstep(-.3,.3,R.y);
c+=(box*vec3(1.,.96,.9)+strip*vec3(.5,.8,1.)*.55)*(.09+fr*.8)*mix(.5,1.,s);
c+=pow(1.-nv,3.)*mix(vec3(.10,.13,.15),vec3(.10,.30,.42),uDk)*ao;
vec3 lm=uM-vP;float d2=dot(lm,lm);vec3 l=lm/sqrt(d2);float at=uMo/(1.+d2/26000.)/(1.+d2/90000.);   // cahaya di kursor
c+=(alb*max(dot(n,l),0.)*2.8+ggx(n,V,l,.2)*1.6)*at*uWarm*mix(.55,1.5,uDk);
float wr=length(vP.xy-uWv.xy)-uWv.z;c+=(alb*2.+.12)*uWarm*exp(-wr*wr/1800.)*uWa;
c+=(alb*2.6+.05*vK)*vG;
float w=1.-vZ/uD;float f=smoothstep(140.,1500.,-(vZ-uZ))*.82;float nr=smoothstep(.2,.36,w);
o=vec4(sqrt(max(c,0.)),1.)*(1.-f)*nr;}`,
      ],
      hf: [
        0,
        H +
          `uniform sampler2D uT;uniform sampler2D uDp;uniform vec2 uPx;uniform float uThr;uniform float uFoc;in vec2 v;layout(location=0) out vec4 b;layout(location=1) out vec4 n;
void main(){vec4 s=vec4(0),m=vec4(0);for(int i=0;i<4;i++){vec2 u=v+(vec2(i&1,i>>1)-.5)*uPx;vec4 c=min(texture(uT,u),vec4(4.));float d=texture(uDp,u).r*2.-1.;float z=(d-.6842)/(d-1.10526);
float k=smoothstep(.2,.46,z-uFoc)*step(d,.9999);m+=c*k;float l=max(c.r,max(c.g,c.b));s+=vec4(c.rgb*smoothstep(uThr,uThr+.35,l),1.)/(1.+l);}b=vec4(s.rgb/s.a,1.);n=m*.25;}`,
      ],
      dn: [
        0,
        H +
          `uniform sampler2D uT;uniform vec2 uPx;in vec2 v;out vec4 o;void main(){o=texture(uT,v)*4.;for(int i=0;i<4;i++)o+=texture(uT,v+(vec2(i&1,i>>1)*2.-1.)*uPx);o/=8.;}`,
      ],
      up: [
        0,
        H +
          `uniform sampler2D uT;uniform vec2 uPx;uniform float uA;in vec2 v;out vec4 o;void main(){vec2 p=uPx;o=texture(uT,v+vec2(-2,0)*p)+texture(uT,v+vec2(2,0)*p)+texture(uT,v+vec2(0,-2)*p)+texture(uT,v+vec2(0,2)*p)+2.*(texture(uT,v+p)+texture(uT,v-p)+texture(uT,v+vec2(p.x,-p.y))+texture(uT,v+vec2(-p.x,p.y)));o=o/12.*uA;}`,
      ],
      out: [
        0,
        H +
          `uniform sampler2D uT;uniform sampler2D uB;uniform sampler2D uN;uniform float uBl;in vec2 v;out vec4 o;
void main(){vec4 c=texture(uT,v),n=min(texture(uN,v)*1.25,vec4(4.));n*=1./max(1.,n.a);c=c*(1.-n.a)+n;float a=min(c.a,1.);vec3 u=c.rgb/max(a,.004);
u=mix(u,.82+.18*(1.-exp(-(u-.82)/.18)),step(.82,u));vec3 b=texture(uB,v).rgb*uBl;float ba=min(max(b.r,max(b.g,b.b)),.95);b=min(b,vec3(.95));
vec3 q=u*a;q=q+b*(1.-q*.85);a=a+ba*(1.-a);o=vec4(min(q,vec3(a)),a);}`,
      ],
    };
    const fsq = H + 'out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0,1);}';
    const at = ['aC', 'aN', 'iP', 'iS', 'iQ', 'iK', 'iG'];
    const sh = (t, s) => {
      const x = gl.createShader(t);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(x));
      return x;
    };
    this.pr = {};
    for (const k in src) {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, src[k][0] || fsq));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, src[k][1]));
      at.forEach((n, i) => gl.bindAttribLocation(p, i, n));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error(k, gl.getProgramInfoLog(p));
        return false;
      }
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const n = gl.getActiveUniform(p, i).name;
        u[n] = gl.getUniformLocation(p, n);
      }
      this.pr[k] = { p, u };
    }
    const v = [];
    for (let ax = 0; ax < 3; ax++)
      for (const s of [1, -1])
        for (const [a, b] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const c = [0, 0, 0],
            n = [0, 0, 0];
          c[ax] = s / 2;
          c[(ax + 1) % 3] = (a / 2) * s;
          c[(ax + 2) % 3] = b / 2;
          n[ax] = s;
          v.push(...c, ...n);
        }
    this.va = gl.createVertexArray();
    this.ve = gl.createVertexArray();
    gl.bindVertexArray(this.va);
    const attr = (l, sz, st, of, dv) => {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, sz, gl.FLOAT, false, st, of);
      gl.vertexAttribDivisor(l, dv);
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    attr(0, 3, 24, 0, 0);
    attr(1, 3, 24, 12, 0);
    this.ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
    gl.bufferData(gl.ARRAY_BUFFER, this.N * 56, gl.DYNAMIC_DRAW);
    attr(2, 3, 56, 0, 1);
    attr(3, 3, 56, 12, 1);
    attr(4, 4, 56, 24, 1);
    attr(5, 3, 56, 40, 1);
    attr(6, 1, 56, 52, 1);
    this.sz = innerWidth < 700 ? 1024 : 1536;
    this.st = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.st);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.sz, this.sz);
    for (const [a, b] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, a, b);
    this.sf = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sf);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.st, 0);
    gl.drawBuffers([gl.NONE]);
    this.fb = null;
    gl.enable(gl.CULL_FACE);
    return true;
  }

  size(w, h, d) {
    const gl = this.gl,
      W = Math.max(32, Math.round(w * d)),
      H = Math.max(32, Math.round(h * d));
    if (this.cv.width !== W || this.cv.height !== H) {
      this.cv.width = W;
      this.cv.height = H;
    }
    if (this.fb && this.fb.W === W && this.fb.H === H) return;
    if (this.fb) {
      this.fb.t.forEach((t) => gl.deleteTexture(t));
      this.fb.r.forEach((r) => gl.deleteRenderbuffer(r));
      this.fb.f.forEach((f) => gl.deleteFramebuffer(f));
    }
    const F = (this.fb = { W, H, t: [], r: [], f: [] }),
      IF = this.hdr ? gl.RGBA16F : gl.RGBA8;
    const tex = (w2, h2, f) => {
      const t = gl.createTexture();
      F.t.push(t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, f || IF, w2, h2);
      const l = f ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, l);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, l);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const fbo = () => {
      const f = gl.createFramebuffer();
      F.f.push(f);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      return f;
    };
    const samples = Math.min(
      4,
      gl.getParameter(gl.MAX_SAMPLES),
      Math.max(...(gl.getInternalformatParameter(gl.RENDERBUFFER, IF, gl.SAMPLES) || [0]), 0),
    );
    const rb = (f, a) => {
      const r = gl.createRenderbuffer();
      F.r.push(r);
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, r);
    };
    F.ms = fbo();
    rb(IF, gl.COLOR_ATTACHMENT0);
    rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    F.c = tex(W, H);
    F.d = tex(W, H, gl.DEPTH_COMPONENT24);
    F.rs = fbo();
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, F.c, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, F.d, 0);
    const lv = (n) => {
      const w2 = Math.max(2, W >> n),
        h2 = Math.max(2, H >> n),
        t = tex(w2, h2),
        f = fbo();
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w: w2, h: h2 };
    };
    F.h = lv(1);
    F.hn = lv(1);
    F.h2 = fbo();
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, F.h.t, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, F.hn.t, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    F.b = [2, 3, 4, 5].map(lv);
    F.n = [2, 3].map(lv);
  }

  draw(w, h) {
    const gl = this.gl,
      F = this.fb,
      P = this.pr,
      C = this.cm,
      D = 1200;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
    gl.bufferData(gl.ARRAY_BUFFER, this.out, gl.DYNAMIC_DRAW);
    const use = (k) => {
      gl.useProgram(P[k].p);
      return P[k].u;
    };
    const tx = (n, t, u) => {
      gl.activeTexture(gl.TEXTURE0 + n);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(u, n);
    };
    // cahaya dari kiri atas, agak di depan
    const K = [-0.42, 0.62, 0.66],
      n = Math.hypot(...K),
      l = K.map((x) => x / n),
      rx = [l[2], 0, -l[0]],
      rn = Math.hypot(...rx),
      r = rx.map((x) => x / rn),
      u = [l[1] * r[2] - l[2] * r[1], l[2] * r[0] - l[0] * r[2], l[0] * r[1] - l[1] * r[0]];
    const ex = 1 / (w * 0.5 + 330),
      ey = 1 / (h * 0.5 + 330),
      ez = -1 / 1700;
    const Lm = new Float32Array([
      r[0] * ex,
      u[0] * ey,
      l[0] * ez,
      0,
      r[1] * ex,
      u[1] * ey,
      l[1] * ez,
      0,
      r[2] * ex,
      u[2] * ey,
      l[2] * ez,
      0,
      0,
      0,
      0,
      1,
    ]);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.bindVertexArray(this.va);
    gl.activeTexture(gl.TEXTURE0 + 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    let U = use('sm');
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sf);
    gl.viewport(0, 0, this.sz, this.sz);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 3);
    gl.uniformMatrix4fv(U.uLm, false, Lm);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.N);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    const common = () => {
      gl.uniform2f(U.uH, w / 2, h / 2);
      gl.uniform2f(U.uPv, C.px, C.py);
      gl.uniform1f(U.uD, D);
      gl.uniform4f(U.uCq, ...C.q);
      gl.uniform3f(U.uCp, C.x, C.y, 0);
      gl.uniform1f(U.uZ, C.z);
      gl.uniform1f(U.uDk, C.dk);
      gl.uniform3f(U.uM, this.P.x, this.P.y, 130);
      gl.uniform1f(U.uMo, this.P.on);
      gl.uniform3f(U.uWarm, 1, 0.8, 0.6);
      gl.uniformMatrix4fv(U.uLm, false, Lm);
      gl.uniform1f(U.uTx, 1 / this.sz);
      tx(3, this.st, U.uSm);
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.ms);
    gl.viewport(0, 0, F.W, F.H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    U = use('gr');
    common();
    gl.uniform1f(U.uPl, C.pl);
    gl.uniform4f(U.uPool, C.x, C.y, C.w * 0.62 + 90, C.h * 0.62 + 120);
    gl.depthMask(false);
    gl.bindVertexArray(this.ve);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.bindVertexArray(this.va);
    U = use('bx');
    common();
    gl.uniform3f(U.uKey, ...l);
    const wv = this.wave;
    gl.uniform3f(U.uWv, wv ? wv.x : 0, wv ? wv.y : 0, wv ? wv.t * 950 : 0);
    gl.uniform1f(U.uWa, wv ? Math.exp(-wv.t * 3.2) * 0.9 : 0);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.N);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.ms);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.rs);
    gl.blitFramebuffer(0, 0, F.W, F.H, 0, 0, F.W, F.H, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.ve);
    const pass = (f, W, H) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.viewport(0, 0, W, H);
    };
    const tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    U = use('hf');
    pass(F.h2, F.h.w, F.h.h);
    tx(0, F.c, U.uT);
    tx(1, F.d, U.uDp);
    gl.uniform2f(U.uPx, 1 / F.W, 1 / F.H);
    gl.uniform1f(U.uThr, this.hdr ? 0.98 : 0.86);
    gl.uniform1f(U.uFoc, C.z / D);
    tri();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    U = use('dn');
    const down = (a, b) => {
      pass(b.f, b.w, b.h);
      tx(0, a.t, U.uT);
      gl.uniform2f(U.uPx, 1 / a.w, 1 / a.h);
      tri();
    };
    down(F.h, F.b[0]);
    down(F.b[0], F.b[1]);
    down(F.b[1], F.b[2]);
    down(F.b[2], F.b[3]);
    down(F.hn, F.n[0]);
    down(F.n[0], F.n[1]);
    U = use('up');
    const upTo = (a, b, k) => {
      pass(b.f, b.w, b.h);
      tx(0, a.t, U.uT);
      gl.uniform2f(U.uPx, 0.5 / a.w, 0.5 / a.h);
      gl.uniform1f(U.uA, k);
      tri();
    };
    upTo(F.n[1], F.n[0], 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    upTo(F.b[3], F.b[2], 0.9);
    upTo(F.b[2], F.b[1], 0.9);
    upTo(F.b[1], F.b[0], 0.9);
    gl.disable(gl.BLEND);
    U = use('out');
    pass(null, F.W, F.H);
    tx(0, F.c, U.uT);
    tx(1, F.b[0].t, U.uB);
    tx(2, F.n[0].t, U.uN);
    gl.uniform1f(U.uBl, 0.1 + C.dk * 0.26);
    tri();
  }

  colors() {
    this.C = {
      or: this.rgb('#E07F48'),
      bl: this.rgb('#2F86A8'),
      sl: this.rgb('#8FA3AC'),
      pa: this.rgb('#DCE8EC'),
      sk: this.rgb('#86C3D9'),
      ink: this.rgb('#1A323D'),
      wh: this.rgb('#FFFFFF'),
    };
  }

  // gs: sisa scroll menuju tujuan, supaya bentuk dihitung di letak akhirnya
  stages(ox, oy, vh, gs) {
    const list = [];
    this.elStage.forEach((el) => {
      const r = el.getBoundingClientRect(),
        rt = r.top - gs;
      list[+el.dataset.stage] = {
        x: r.left + r.width / 2 - ox,
        y: oy - (rt + r.height / 2),
        w: r.width,
        h: r.height,
        top: rt,
        bottom: rt + r.height,
        p: Math.max(-1, Math.min(1, (rt + r.height / 2 - vh / 2) / vh)),
      };
    });
    return list;
  }

  tick(now) {
    if (!this.root || document.hidden || this.lost) return;
    const vw = this.root.clientWidth,
      vh = innerHeight,
      rh = this.root.offsetHeight;
    if (!vw || !vh) return;
    const still = this.mq.matches,
      raw = (now - (this.last || now)) / 1000,
      dt = Math.min(0.05, raw);
    this.last = now;
    const run = !still && !this.state.paused;
    const G = this.G;
    let gs = 0;
    if (G) {
      G.t = run ? Math.min(1, G.t + dt / G.lama) : 1;
      if (G.ke !== undefined) {
        const e = G.t * G.t * G.t * (G.t * (G.t * 6 - 15) + 10),
          y = G.dari + (G.ke - G.dari) * e;
        scrollTo({ top: y, behavior: 'instant' });
        gs = G.ke - scrollY;
        if (G.t > 0.6) this.root.classList.remove('meluncur');
      }
      if (G.t >= 1) {
        this.G = null;
        gs = 0;
      }
    }
    const rect = this.root.getBoundingClientRect(),
      top = rect.top;
    const damp = (a, b, k) => b + (a - b) * Math.exp(-k * dt);
    const v = dt ? ((this.scrollTop ?? top) - top) / Math.max(dt, 0.008) : 0;
    this.scrollTop = top;
    this.vel = run ? damp(this.vel, Math.max(-(G ? 1500 : 4000), Math.min(G ? 1500 : 4000, v)), 7) : 0;
    if (run) this.T += dt;
    // di bawah 38 fps selama sedetik: kurangi jumlah piksel
    if (run && raw < 0.2) {
      this.slow = damp(this.slow ?? raw, raw, 1.5);
      this.age = (this.age || 0) + dt;
      if (this.age > 1.5 && this.slow > 0.026 && this.q > 0.55) {
        this.q -= 0.2;
        this.age = 0;
        this.slow = 0.016;
      }
    }
    if (this.state.zoom >= 0 && Math.abs(top - this.zAt) > 180) this.setState({ zoom: -1 });
    let busy = false;
    const go = (a, b, k) => {
      if (Math.abs(b - a) < 0.002 || still) return b;
      busy = true;
      return damp(a, b, k);
    };
    const want = this.picks[this.state.pick];
    for (let i = 0; i < this.N; i++) {
      const g = want.includes(i) ? 1 : 0;
      if (g !== this.pop[i]) this.pop[i] = go(this.pop[i], g, 6.5);
    }
    for (let d = 0; d < 9; d++) this.dr[d] = go(this.dr[d], d === this.state.feat ? 1 : 0, 6);
    this.zm = go(this.zm, this.state.zoom >= 0 ? 1 : 0, 4.2);
    this.flash = run ? Math.max(0, this.flash - dt * 0.9) : 0;
    this.intro = run ? Math.min(1, this.intro + dt / 1.7) : 1;
    if (this.wave) {
      this.wave.t += dt;
      if (this.wave.t > 2 || !run) this.wave = null;
    }
    if (!this.drag || this.drag.m <= 6) {
      this.yaw += this.yv * dt;
      this.pitch += this.pv * dt;
      this.yv = damp(this.yv, 0, 3);
      this.pv = damp(this.pv, 0, 3);
      this.yaw = still ? 0 : damp(this.yaw, 0, 0.9);
      this.pitch = still ? 0 : damp(this.pitch, 0, 1.4);
    } else {
      this.yv = damp(this.yv, 0, 5);
      this.pv = damp(this.pv, 0, 5);
    }
    this.pitch = Math.max(-0.7, Math.min(0.7, this.pitch));
    const sig = [vw, vh, rh, top, this.state.pick, this.state.feat, this.state.zoom].join();
    if (!run && !busy && sig === this.sig) return;
    this.sig = sig;
    this.size(vw, vh, Math.min(devicePixelRatio || 1, 1.6) * this.q);
    const left = rect.left,
      S = (this.S = this.stages(left + vw / 2, vh / 2, vh, gs));
    // fitur: baris terdekat ke tengah layar membuka lacinya, sampai pengguna memilih sendiri
    if (this.held === undefined || Math.abs(this.held - top) > 90) {
      this.held = undefined;
      let b = -1,
        bd = vh * 0.6;
      this.elRow.forEach((e, i) => {
        const r = e.getBoundingClientRect(),
          d = Math.abs(r.top - gs + r.height / 2 - vh * 0.5);
        if (d < bd) {
          bd = d;
          b = i;
        }
      });
      if (b >= 0 && b !== this.state.feat) this.setState({ feat: b });
    }
    // tinggalkan bab setelah lewat tengah layar, mendarat di bab berikutnya sebelum teksnya dibaca
    let [a, t] = this.scene(S, top - gs, vh);
    if (still) {
      if (t > 0.5) a++;
      t = 0;
    }
    this.camera(S, a, t, vw, vh, left, dt, run);
    this.fill(S, a, t, run ? dt : 0);
    this.draw(vw, vh);
  }

  scene(S, top, vh) {
    let a = 0,
      t = 0;
    for (let k = 0; k < S.length - 1; k++) {
      let ex = S[k].bottom - Math.min(S[k].h * 0.35, 130) - vh * 0.5;
      if (k === 0) ex = Math.max(ex, top + 40);
      const en = S[k + 1].top + Math.min(S[k + 1].h * 0.3, 130) - vh * 0.84;
      if (ex >= 0) break;
      a = k;
      t = -ex / Math.max(260, en - ex);
      if (t < 1) break;
      a = k + 1;
      t = 0;
    }
    return [a, t];
  }

  camera(S, a, t, vw, vh, left, dt, run) {
    const A = S[a],
      B = S[Math.min(a + 1, S.length - 1)],
      e = t * t * (3 - 2 * t),
      m = (x, y) => x + (y - x) * e,
      D = 1200,
      arc = Math.sin(Math.PI * t),
      P = this.P;
    const mx = P.in && run ? P.sx / innerWidth - 0.5 : 0,
      my = P.in && run ? P.sy / innerHeight - 0.5 : 0,
      k = 1 - Math.exp(-4 * dt);
    this.cam.x += (mx - this.cam.x) * k;
    this.cam.y += (my - this.cam.y) * k;
    const zm = this.zm * this.zm * (3 - 2 * this.zm),
      sx = m(A.x, B.x),
      sy = m(A.y, B.y),
      cx = sx + ((this.zx ?? sx) - sx) * zm,
      cy = sy + ((this.zy ?? sy) - sy) * zm;
    // maju pelan selama bab lewat, menukik di antara bab, mendekat saat diklik
    const z = -A.p * 150 * (1 - t) - B.p * 150 * t + arc * D * 0.4 + zm * D * 0.5;
    const G = this.ground,
      pl = [170, 120, 170, 170, 125, 200, 110, 90, 170];
    this.cm = {
      x: cx,
      y: cy,
      px: cx * (0.55 + 0.45 * zm),
      py: cy * (0.55 + 0.45 * zm),
      z,
      w: m(A.w, B.w),
      h: m(A.h, B.h),
      dk: m(G[a], G[Math.min(a + 1, 8)]),
      pl: m(pl[a], pl[Math.min(a + 1, 8)]),
      q: this.qm(
        this.qa(0, 0, 1, arc * (a % 2 ? -0.1 : 0.1)),
        this.qm(this.qa(1, 0, 0, this.cam.y * 0.26 + Math.max(-0.16, Math.min(0.16, this.vel * 0.00007))), this.qa(0, 1, 0, this.cam.x * 0.42)),
      ),
    };
    if (this.G) {
      const F = this.G.cm,
        C = this.cm,
        u = this.G.t,
        h = u * u * (3 - 2 * u),
        l = (x, y) => x + (y - x) * h,
        naik = Math.sin(Math.PI * u);
      const sg = F.q[0] * C.q[0] + F.q[1] * C.q[1] + F.q[2] * C.q[2] + F.q[3] * C.q[3] < 0 ? -1 : 1,
        q = F.q.map((x, i) => l(x, C.q[i] * sg)),
        n = Math.hypot(...q);
      this.cm = {
        x: l(F.x, C.x),
        y: l(F.y, C.y),
        px: l(F.px, C.px),
        py: l(F.py, C.py),
        z: l(F.z, C.z) + naik * D * 0.3,
        w: l(F.w, C.w),
        h: l(F.h, C.h),
        dk: l(F.dk, C.dk),
        pl: l(F.pl, C.pl),
        q: this.qm(
          this.qa(0, 0, 1, naik * 0.07),
          q.map((x) => x / n),
        ),
      };
    }
    const C = this.cm,
      w = 1 - (60 + C.z) / D,
      wx = (P.sx - left - vw / 2 - C.px) * w + C.px,
      wy = (vh / 2 - P.sy - C.py) * w + C.py,
      kk = 1 - Math.exp(-14 * dt);
    P.x += (wx - P.x) * (run ? kk : 1);
    P.y += (wy - P.y) * (run ? kk : 1);
    P.on += ((P.in && run ? 1 : 0) - P.on) * (run ? k : 1);
  }

  morph(A, B, t, i, sx, sy, ex, ey, lebar, dir, st) {
    const out = this.out,
      R = this.R,
      o = i * 14,
      r1 = R[i * 6 + 1] - 0.5,
      r2 = R[i * 6 + 2] - 0.5,
      r3 = R[i * 6 + 3];
    // kotak terangkat bergelombang, berputar sekali, dan sebagian lewat tepat di depan kamera
    const lag = 0.45 * (0.55 * R[i * 6 + 5] + 0.45 * Math.max(0, Math.min(1, 0.5 + ((A[0] - sx) / (lebar + 1)) * dir)));
    let e = Math.max(0, Math.min(1, t * 1.45 - lag));
    e = e * e * e * (e * (e * 6 - 15) + 10);
    const arc = Math.sin(e * 3.14159),
      sg = A[6] * B[6] + A[7] * B[7] + A[8] * B[8] + A[9] * B[9] < 0 ? -1 : 1;
    for (let c = 0; c < 6; c++) out[o + c] = A[c] + (B[c] - A[c]) * e;
    const mx = sx + (ex - sx) * e,
      my = sy + (ey - sy) * e,
      w = arc * dir * (0.9 + r3 * 1.1),
      cs = Math.cos(w),
      sn = Math.sin(w),
      gx = (out[o] - mx) * (1 + arc * 0.45) + arc * r1 * 260,
      gy = (out[o + 1] - my) * (1 + arc * 0.2) + arc * r2 * 200;
    out[o] = mx + gx * cs - gy * sn;
    out[o + 1] = my + gx * sn + gy * cs;
    out[o + 2] += arc * (-260 + r3 * r3 * 1150);
    for (let c = 3; c < 6; c++) out[o + c] *= 1 - arc * 0.3;
    let q = [0, 0, 0, 0],
      n = 0;
    for (let c = 0; c < 4; c++) {
      q[c] = A[6 + c] * (1 - e) + B[6 + c] * sg * e;
      n += q[c] * q[c];
    }
    n = Math.sqrt(n) || 1;
    q = this.qm([q[0] / n, q[1] / n, q[2] / n, q[3] / n], this.qa(r1 > 0 ? 0.8 : -0.8, 0.6, 0, e * 6.28318));
    out[o + 6] = q[0];
    out[o + 7] = q[1];
    out[o + 8] = q[2];
    out[o + 9] = q[3];
    for (let c = 10; c < 14; c++) out[o + c] = A[c] + (B[c] - A[c]) * e;
    out[o + 13] += arc * (r3 > 0.9 ? 0.9 : 0.05);
    out[o + 4] *= 1 + (st - 1) * arc;
  }

  fill(S, a, t, dt) {
    const N = this.N,
      out = this.out,
      A = this.A,
      B = this.B,
      R = this.R,
      O = this.O,
      V = this.V,
      P = this.P,
      ga = this.prep(a, S[a]),
      gb = t > 0 ? this.prep(a + 1, S[a + 1]) : null,
      G = this.G;
    const sx = S[a].x,
      sy = S[a].y,
      ex = gb ? S[a + 1].x : sx,
      ey = gb ? S[a + 1].y : sy,
      dir = a % 2 ? -1 : 1,
      st = 1 + Math.min(0.9, Math.abs(this.vel) / 3200),
      inn = 1 - this.intro,
      io = inn * inn * inn,
      reach = 15000;
    for (let i = 0; i < N; i++) {
      this.at(ga, i, A);
      const o = i * 14,
        r1 = R[i * 6 + 1] - 0.5,
        r2 = R[i * 6 + 2] - 0.5,
        r3 = R[i * 6 + 3];
      if (!gb) for (let c = 0; c < 14; c++) out[o + c] = A[c];
      else {
        this.at(gb, i, B);
        this.morph(A, B, t, i, sx, sy, ex, ey, S[a].w, dir, st);
      }
      if (G) {
        for (let c = 0; c < 14; c++) {
          B[c] = out[o + c];
          A[c] = G.a[o + c];
        }
        this.morph(A, B, G.t, i, G.cm.x, G.cm.y, gb ? ex : sx, gb ? ey : sy, G.cm.w, 1, 1);
      }
      if (io > 0) {
        const f = Math.pow(Math.max(0, inn * 1.35 - R[i * 6 + 5] * 0.35), 3);
        out[o] += (out[o] - sx) * f * 1.6 + r1 * 700 * f;
        out[o + 1] += r2 * 700 * f;
        out[o + 2] += f * (r3 * 1500 - 700);
      }
      if (dt) {
        // pegas kembali ke tempat; kursor menyibak dan mengangkat kotak
        const k = i * 3,
          dx = out[o] - P.x,
          dy = out[o + 1] - P.y,
          d2 = dx * dx + dy * dy;
        let tx = 0,
          ty = 0,
          tz = 0;
        if (P.on > 0.02 && d2 < reach * 5) {
          const f = Math.exp(-d2 / reach) * P.on,
            d = Math.sqrt(d2) + 1;
          tx = (dx / d) * f * 26;
          ty = (dy / d) * f * 26;
          tz = f * 74;
          out[o + 13] += f * 0.12;
        }
        const K = 95,
          C = 11;
        V[k] = (V[k] + (tx - O[k]) * K * dt) * Math.exp(-C * dt);
        V[k + 1] = (V[k + 1] + (ty - O[k + 1]) * K * dt) * Math.exp(-C * dt);
        V[k + 2] = (V[k + 2] + (tz - O[k + 2]) * K * dt) * Math.exp(-C * dt);
        O[k] += V[k] * dt;
        O[k + 1] += V[k + 1] * dt;
        O[k + 2] += V[k + 2] * dt;
        out[o] += O[k];
        out[o + 1] += O[k + 1];
        out[o + 2] += O[k + 2];
      }
    }
  }
}
