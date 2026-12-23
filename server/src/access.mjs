/**
 * Batas akses member di GUI: hanya repo yang pernah ia isi.
 *
 * Kontribusi dibaca dari `audit`, bukan dari kolom `author` di `entries`: kolom
 * itu berpindah ke kurator saat entri disunting, dan orang yang tulisannya
 * dirapikan admin tidak boleh kehilangan akses karenanya. Baris audit tetap
 * memakai nama repo saat ditulis, jadi nama lama diterjemahkan lewat alias.
 */
const WRITES = ['create-entry', 'update-entry', 'edit-entry', 'create-adr'];

export function contributedRepos(db, name) {
  const rows = db
    .prepare(
      `SELECT DISTINCT IFNULL(r.canonical_slug, a.repo) AS repo
         FROM audit a LEFT JOIN repo_alias r ON r.slug = a.repo
        WHERE a.author = ? AND a.repo IS NOT NULL AND a.action IN (${WRITES.map(() => '?').join(',')})`,
    )
    .all(name, ...WRITES);
  return new Set(rows.map((r) => r.repo));
}

const deny = (status, message) => Object.assign(new Error(message), { status });

const READ_REPO = new Set(['/api/entries', '/api/adrs', '/api/lineage', '/api/usage']);

/**
 * Daftar izin, bukan daftar larangan: rute baru tertutup bagi member sampai
 * sengaja dibuka di sini. Mengembalikan himpunan repo yang boleh dilihat, atau
 * null untuk admin (tanpa batas).
 */
export function guardApi(db, user, method, url) {
  if (user.role === 'admin') return null;
  const path = url.pathname;
  const repos = contributedRepos(db, user.name);

  if (method === 'GET' && (path === '/api/me' || path === '/api/repos')) return repos;

  if (method === 'GET' && READ_REPO.has(path)) {
    // Pesannya sama untuk repo yang tidak ada, supaya nama repo tidak bisa ditebak.
    if (!repos.has(url.searchParams.get('repo'))) throw deny(403, 'Kamu belum berkontribusi di repo ini.');
    return repos;
  }

  const entry = path.match(/^\/api\/entries\/(\d+)$/);
  if (entry && (method === 'PATCH' || method === 'DELETE')) {
    const row = db.prepare('SELECT repo FROM entries WHERE id=?').get(Number(entry[1]));
    if (!row || !repos.has(row.repo)) throw deny(404, 'entri tidak ada');
    return repos;
  }

  throw deny(403, 'butuh peran admin');
}
