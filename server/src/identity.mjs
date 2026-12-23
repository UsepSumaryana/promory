import { audit } from './db.mjs';

/**
 * Penyatuan identitas repo.
 *
 * Slug diturunkan dari URL remote di sisi klien, dan itu terbukti tidak cukup:
 * dua anggota tim bisa mendapat slug berbeda untuk repo git yang SAMA — satu
 * punya remote lengkap (`reusable/business-service-mini-ticast`), satu jatuh ke
 * nama folder (`business-service-mini-ticast`) karena remote-nya tidak terbaca.
 * Memory keduanya lalu terbelah tanpa ada yang menyadari, dan itu kegagalan
 * paling merugikan dari sistem ini: tujuan utamanya justru menyatukan temuan.
 *
 * Commit root dipakai sebagai identitas kanonis — identik di semua clone,
 * tidak bergantung nama remote, nama folder, maupun ada-tidaknya remote.
 *
 * Slug TETAP dipakai sebagai nama yang terbaca manusia; pemetaan ini hanya
 * memutuskan slug mana yang menang ketika satu repo dikenal dengan dua nama.
 */
export function resolveRepo(db, { slug, rootCommit }) {
  if (!slug) return { repo: slug, merged: false };
  const named = aliasOf(db, slug) ?? slug;

  // Klien lama (belum mengirim root), atau clone shallow yang commit root-nya
  // bukan yang asli — pakai slug-nya, jangan menebak.
  const root = typeof rootCommit === 'string' ? rootCommit.trim() : '';
  if (!/^[0-9a-f]{40}$/.test(root)) return { repo: named, merged: named !== slug };

  const known = db.prepare('SELECT canonical_slug FROM repo_identity WHERE root_commit=?').get(root);
  if (known) {
    return { repo: known.canonical_slug, merged: known.canonical_slug !== slug };
  }

  // Pertama kali root ini terlihat: slug yang dipakai sekarang jadi kanonis.
  db.prepare(
    'INSERT INTO repo_identity (root_commit, canonical_slug, created_at) VALUES (?,?,?) ' +
      'ON CONFLICT(root_commit) DO NOTHING',
  ).run(root, named, new Date().toISOString());
  return { repo: named, merged: named !== slug };
}

/** Nama sekarang untuk slug yang pernah diganti nama atau digabung. */
export const aliasOf = (db, slug) => db.prepare('SELECT canonical_slug FROM repo_alias WHERE slug=?').get(slug)?.canonical_slug;

/**
 * Pindahkan seluruh isi memory satu slug ke slug lain, dan arahkan nama lamanya
 * ke sana. Dipakai untuk menggabungkan repo yang terbelah, dan untuk ganti nama
 * (menggabungkan ke nama yang belum berisi apa pun).
 *
 * Tidak ada yang dibuang atau tertinggal: entri yang judulnya sudah ada di
 * tujuan tetap ikut dengan judul bertanda asalnya, supaya manusia yang memilih.
 * Membiarkannya di slug asal berarti menyembunyikannya, karena nama itu tidak
 * lagi bisa dibuka klien mana pun.
 */
export function mergeRepo(db, args) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const report = moveRepo(db, args);
    db.exec('COMMIT');
    return report;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function moveRepo(db, { from, to, rootCommit, actor = 'cli', action = 'merge-repo' }) {
  if (!from || !to || from === to) throw new Error('Repo asal dan tujuan harus berbeda.');
  const now = new Date().toISOString();
  const report = { movedEntries: 0, retitled: [], movedAdrs: 0, movedLineage: 0 };

  const moveEntry = db.prepare('UPDATE entries SET repo=?, title=? WHERE id=?');
  const taken = db.prepare(
    "SELECT 1 AS x FROM entries WHERE repo IN (?,?) AND scope=? AND IFNULL(branch,'')=IFNULL(?,'') AND title=? AND id<>?",
  );
  for (const e of db.prepare('SELECT * FROM entries WHERE repo=?').all(from)) {
    let title = e.title;
    for (let n = 1; taken.get(from, to, e.scope, e.branch, title, e.id); n++) title = `${e.title} (dari ${from}${n > 1 ? ` ${n}` : ''})`;
    if (title !== e.title) report.retitled.push(title);
    moveEntry.run(to, title, e.id);
    report.movedEntries++;
  }

  // Nomor ADR unik per repo, jadi yang dipindah dinomori ulang di tujuan, dan
  // rujukan supersedes di antara mereka ikut digeser.
  const shift = db.prepare('SELECT MAX(number) AS n FROM adrs WHERE repo=?').get(to)?.n ?? 0;
  for (const a of db.prepare('SELECT id FROM adrs WHERE repo=? ORDER BY number').all(from)) {
    db.prepare('UPDATE adrs SET repo=?, number=number+?, supersedes=supersedes+?, superseded_by=superseded_by+? WHERE id=?')
      .run(to, shift, shift, shift, a.id);
    report.movedAdrs++;
  }

  const lineages = db.prepare('SELECT * FROM lineage WHERE repo=?').all(from);
  for (const l of lineages) {
    const exists = db.prepare('SELECT 1 AS x FROM lineage WHERE repo=? AND branch=?').get(to, l.branch);
    if (exists) {
      db.prepare('DELETE FROM lineage WHERE repo=? AND branch=?').run(from, l.branch);
    } else {
      db.prepare('UPDATE lineage SET repo=? WHERE repo=? AND branch=?').run(to, from, l.branch);
      report.movedLineage++;
    }
  }

  // Semua jalan menuju nama lama dialihkan. Tanpa ini klien yang commit root-nya
  // terpetakan ke `from` terus menulis ke sana, dan repo itu terbelah lagi.
  db.prepare('UPDATE repo_identity SET canonical_slug=? WHERE canonical_slug=?').run(to, from);
  db.prepare('UPDATE repo_alias SET canonical_slug=? WHERE canonical_slug=?').run(to, from);
  db.prepare('DELETE FROM repo_alias WHERE slug=?').run(to);
  db.prepare(
    'INSERT INTO repo_alias (slug, canonical_slug, created_at) VALUES (?,?,?) ' +
      'ON CONFLICT(slug) DO UPDATE SET canonical_slug=excluded.canonical_slug',
  ).run(from, to, now);

  if (rootCommit && /^[0-9a-f]{40}$/.test(rootCommit)) {
    db.prepare(
      'INSERT INTO repo_identity (root_commit, canonical_slug, created_at) VALUES (?,?,?) ' +
        'ON CONFLICT(root_commit) DO UPDATE SET canonical_slug=excluded.canonical_slug',
    ).run(rootCommit, to, now);
  }

  audit(
    db,
    actor,
    action,
    to,
    `dari '${from}': ${report.movedEntries} entri, ${report.movedAdrs} ADR, ${report.movedLineage} lineage` +
      (report.retitled.length ? `; ${report.retitled.length} judul bentrok diberi tanda asal` : ''),
  );
  return report;
}
