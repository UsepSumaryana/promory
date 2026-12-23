/**
 * Uji hak akses GUI lewat HTTP: admin melihat semuanya, member hanya repo yang
 * pernah ia isi. Menyalakan server sendiri dengan database sementara.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'pm-akses-'));
const PORT = 18787;
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = { bos: 'tok_uji_bos', rani: 'tok_uji_rani', dimas: 'tok_uji_dimas', baru: 'tok_uji_baru' };
const server = spawn(process.execPath, [fileURLToPath(new URL('../src/index.mjs', import.meta.url))], {
  env: { ...process.env, PM_PORT: String(PORT), PM_HOST: '127.0.0.1', PM_DB: join(dir, 'uji.db'), PM_TOKENS: Object.entries(TOKEN).map((p) => p.join(':')).join(',') },
  stdio: ['ignore', 'ignore', 'inherit'],
});

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : ` — ${detail}`}`);
  if (!ok) failed++;
};
async function api(who, method, path, body) {
  const res = await fetch(BASE + path, { method, headers: { authorization: `Bearer ${TOKEN[who]}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function tool(who, name, args) {
  const res = await fetch(`${BASE}/`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN[who]}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const raw = await res.text();
  if (!res.ok || raw.includes('"isError":true') || raw.includes('"error":')) throw new Error(`${name}: ${res.status} ${raw.slice(0, 200)}`);
}
const write = (who, repo, title) => tool(who, 'memory_write', { repo, scope: 'shared', type: 'gotcha', title, body: 'isi' });
const repos = async (who) => (await api(who, 'GET', '/api/repos')).body.map((r) => r.repo).sort().join();
const entries = async (repo) => (await api('bos', 'GET', `/api/entries?repo=${repo}`)).body;

try {
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/health`).then((r) => r.ok, () => false)) break;
    if (i > 50) throw new Error('server tidak menyala');
    await new Promise((r) => setTimeout(r, 100));
  }
  await write('rani', 'toko', 'temuan rani');
  await write('dimas', 'toko', 'temuan dimas');
  await write('dimas', 'gudang', 'stok');
  await tool('rani', 'adr_write', { repo: 'arsip', title: 'pakai sqlite', context: 'k', decision: 'd' });
  await tool('rani', 'lineage_put', { repo: 'gudang', branch: 'coba' });

  check('admin melihat semua repo', (await repos('bos')) === 'arsip,gudang,toko', await repos('bos'));
  check('member melihat repo entri dan ADR-nya saja', (await repos('rani')) === 'arsip,toko', await repos('rani'));
  check('member tanpa kontribusi mendapat daftar kosong', (await repos('baru')) === '');
  check('member bisa masuk', (await api('rani', 'GET', '/api/me')).body.role === 'member');

  for (const p of ['entries', 'adrs', 'lineage', 'usage']) {
    check(`member membaca /${p} di reponya`, (await api('rani', 'GET', `/api/${p}?repo=toko`)).status === 200);
    check(`member ditolak di /${p} repo lain`, (await api('rani', 'GET', `/api/${p}?repo=gudang`)).status === 403);
    check(`/${p} tanpa repo ditolak`, (await api('rani', 'GET', `/api/${p}`)).status === 403);
  }
  const lain = await api('rani', 'GET', '/api/entries?repo=gudang');
  const hampa = await api('rani', 'GET', '/api/entries?repo=tidak-ada');
  check('repo lain dan repo yang tidak ada dijawab sama', JSON.stringify(lain) === JSON.stringify(hampa));

  const [stok] = await entries('gudang');
  check('member tidak bisa menyunting entri repo lain', (await api('rani', 'PATCH', `/api/entries/${stok.id}`, { title: 'x' })).status === 404);
  check('member tidak bisa menghapus entri repo lain', (await api('rani', 'DELETE', `/api/entries/${stok.id}`)).status === 404);
  check('entri repo lain tetap utuh', JSON.stringify((await entries('gudang'))[0]) === JSON.stringify(stok));

  const milik = (await entries('toko')).find((e) => e.title === 'temuan rani');
  check('member menyunting entri di reponya', (await api('rani', 'PATCH', `/api/entries/${milik.id}`, { pinned: true })).body.pinned === 1);
  await api('bos', 'PATCH', `/api/entries/${milik.id}`, { body: 'dirapikan admin' });
  check('suntingan admin tidak mencabut akses penulis', (await repos('rani')) === 'arsip,toko');

  for (const [m, p, b] of [
    ['GET', '/api/audit'], ['GET', '/api/users'], ['POST', '/api/users', { name: 'x', role: 'admin' }], ['PATCH', '/api/users/2', { role: 'admin' }],
    ['POST', '/api/users/1/rotate'], ['GET', '/api/repos/export?repo=toko'], ['POST', '/api/repos/rename', { from: 'toko', to: 'warung' }],
    ['POST', '/api/repos/merge', { from: 'gudang', to: 'toko' }], ['DELETE', '/api/repos?repo=toko&confirm=toko'], ['PATCH', '/api/adrs/1', { title: 'x' }],
  ]) check(`member ditolak: ${m} ${p}`, (await api('rani', m, p, b)).status === 403);

  await api('bos', 'POST', '/api/repos/rename', { from: 'toko', to: 'warung' });
  check('akses mengikuti repo yang diganti nama', (await repos('rani')) === 'arsip,warung', await repos('rani'));
  check('member menghapus entri di reponya', (await api('rani', 'DELETE', `/api/entries/${milik.id}`)).status === 200);
  check('akses tetap ada setelah entrinya dihapus', (await repos('rani')) === 'arsip,warung');

  await api('bos', 'PATCH', '/api/users/3', { disabled: true });
  check('member nonaktif ditolak 401', (await api('dimas', 'GET', '/api/me')).status === 401);
} finally {
  server.kill();
  await new Promise((r) => server.once('exit', r));
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} gagal` : '\nSemua lolos');
process.exit(failed ? 1 : 0);
