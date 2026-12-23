import { audit } from './db.mjs';
import { aliasOf, mergeRepo } from './identity.mjs';

/**
 * Perawatan repo untuk GUI: daftar, ganti nama, gabung, ekspor, hapus.
 *
 * Repo tidak punya tabel sendiri; ia ada selama ada baris yang menyebut namanya.
 * Daftarnya karena itu dikumpulkan dari semua tabel, termasuk `repo_identity`:
 * repo yang pernah dibuka anggota tetapi belum pernah diisi juga perlu terlihat.
 */
export function listRepos(db) {
  const repos = new Map();
  const at = (repo) => {
    if (!repos.has(repo))
      repos.set(repo, { repo, entries: 0, shared: 0, unused: 0, adrs: 0, branches: 0, types: {}, aliases: [], updated_at: null });
    return repos.get(repo);
  };

  for (const r of db
    .prepare(
      `SELECT e.repo, COUNT(*) AS entries, MAX(e.updated_at) AS updated_at,
              SUM(e.scope='shared') AS shared, SUM(IFNULL(s.hits,0)=0) AS unused
         FROM entries e LEFT JOIN retrieval_stats s ON s.entry_id = e.id GROUP BY e.repo`,
    )
    .all())
    Object.assign(at(r.repo), r);
  for (const r of db.prepare('SELECT repo, type, COUNT(*) AS n FROM entries GROUP BY repo, type').all())
    at(r.repo).types[r.type] = r.n;
  for (const r of db.prepare('SELECT repo, COUNT(*) AS n, MAX(updated_at) AS u FROM adrs GROUP BY repo').all()) {
    const x = at(r.repo);
    x.adrs = r.n;
    if (!x.updated_at || r.u > x.updated_at) x.updated_at = r.u;
  }
  for (const r of db.prepare('SELECT repo, COUNT(*) AS n FROM lineage GROUP BY repo').all()) at(r.repo).branches = r.n;
  for (const r of db.prepare('SELECT DISTINCT canonical_slug AS repo FROM repo_identity').all()) at(r.repo);
  for (const r of db.prepare('SELECT slug, canonical_slug FROM repo_alias ORDER BY slug').all())
    if (repos.has(r.canonical_slug)) at(r.canonical_slug).aliases.push(r.slug);

  return [...repos.values()].sort((a, b) => a.repo.localeCompare(b.repo));
}

const exists = (db, repo) => listRepos(db).some((r) => r.repo === repo);

// Bentuk yang sama dengan keluaran slug() di pm-context.sh, supaya nama baru
// tidak bisa memuat spasi atau garis miring yang tidak pernah dikirim klien.
const SLUG = /^[a-z0-9][a-z0-9._-]{0,119}$/;

/** Galat yang pesannya untuk admin, beserta status HTTP-nya. */
const fail = (status, message) => Object.assign(new Error(message), { status });

export function renameRepo(db, { from, to, actor }) {
  if (!exists(db, from)) throw fail(404, `Repo '${from}' tidak ada.`);
  if (!SLUG.test(to)) throw fail(400, 'Nama repo hanya boleh huruf kecil, angka, titik, garis bawah, dan tanda hubung.');
  if (from === to) throw fail(400, 'Nama barunya sama dengan yang sekarang.');
  if (exists(db, to)) throw fail(409, `Repo '${to}' sudah ada. Pakai Gabungkan kalau isinya memang satu repo.`);
  const owner = aliasOf(db, to);
  if (owner && owner !== from) throw fail(409, `'${to}' adalah nama lama dari '${owner}'.`);
  return mergeRepo(db, { from, to, actor, action: 'rename-repo' });
}

export function joinRepo(db, { from, to, actor }) {
  if (from === to) throw fail(400, 'Pilih dua repo yang berbeda.');
  for (const r of [from, to]) if (!exists(db, r)) throw fail(404, `Repo '${r}' tidak ada.`);
  return mergeRepo(db, { from, to, actor });
}

export function exportRepo(db, repo) {
  if (!exists(db, repo)) throw fail(404, `Repo '${repo}' tidak ada.`);
  const all = (table) => db.prepare(`SELECT * FROM ${table} WHERE repo=?`).all(repo);
  return { repo, exported_at: new Date().toISOString(), entries: all('entries'), adrs: all('adrs'), lineage: all('lineage') };
}

export function deleteRepo(db, { repo, confirm, actor }) {
  if (!exists(db, repo)) throw fail(404, `Repo '${repo}' tidak ada.`);
  // Diperiksa di server juga: satu permintaan ini bisa membuang ribuan entri.
  if (confirm !== repo) throw fail(400, 'Ketik nama repo persis untuk menghapusnya.');
  const gone = {};
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const t of ['entries', 'adrs', 'lineage']) gone[t] = Number(db.prepare(`DELETE FROM ${t} WHERE repo=?`).run(repo).changes);
    db.prepare('DELETE FROM repo_identity WHERE canonical_slug=?').run(repo);
    db.prepare('DELETE FROM repo_alias WHERE canonical_slug=?').run(repo);
    audit(db, actor, 'delete-repo', repo, `${gone.entries} entri, ${gone.adrs} ADR, ${gone.lineage} lineage`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return gone;
}
