#!/usr/bin/env bash
# pm-context.sh — cetak identitas repo, branch, lineage, dan lokasi memory.
# Dipakai oleh agent project-memory. Read-only, tidak pernah menulis ke repo.
set -u

# Direktori repo boleh diberikan sebagai argumen pertama. Tanpa ini, script
# hanya bisa melihat cwd - dan sesi yang dimulai di workspace payung (folder
# berisi banyak repo terpisah) tidak punya repo di cwd sama sekali, sehingga
# penulisan memory tidak tahu harus mendarat di repo mana.
if [ $# -ge 1 ] && [ -n "${1:-}" ]; then
  cd "$1" 2>/dev/null || { echo "DIREKTORI_TIDAK_ADA"; exit 0; }
fi

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "NOT_A_GIT_REPO"; exit 0; }

# Slug repo diturunkan dari URL remote, BUKAN dari nama direktori — dua orang
# yang meng-clone repo yang sama ke folder berbeda harus mendapat slug yang sama,
# atau memory mereka tidak akan pernah bertemu.
#
# Normalisasi menutup empat cara URL yang sama bisa tertulis berbeda: skema
# (https/ssh/scp), `user@`, nomor port, garis miring atau `.git` di ujung, dan
# beda huruf besar-kecil. Path lengkap setelah host dipertahankan, supaya dua
# repo bernama sama di subgrup berbeda tidak saling menimpa.
slug() {
  echo "$1" \
    | tr 'A-Z' 'a-z' \
    | sed -e 's#^[a-z][a-z0-9+.-]*://##' \
          -e 's#^[^@/]*@##' \
          -e 's#^\([^/:]*\):[0-9][0-9]*/#\1/#' \
          -e 's#^\([^/:]*\):#\1/#' \
          -e 's#/*$##' \
          -e 's#\.git$##' \
          -e 's#^[^/]*/##' \
          -e 's#[^a-z0-9._/-]#-#g' \
          -e 's#/#-#g'
}

# origin lebih dulu, lalu upstream, lalu remote apa pun yang ada.
REMOTE_URL=""; REMOTE_NAME=""
for r in origin upstream $(git remote 2>/dev/null); do
  u="$(git remote get-url "$r" 2>/dev/null)" || continue
  [ -n "$u" ] && { REMOTE_URL="$u"; REMOTE_NAME="$r"; break; }
done

if [ -n "$REMOTE_URL" ]; then
  REPO="$(slug "$REMOTE_URL")"
  SLUG_SOURCE="remote:$REMOTE_NAME"
else
  # Tanpa remote, satu-satunya nama yang tersisa adalah nama folder — dan itu
  # berbeda antar orang. Ditandai eksplisit supaya agent bisa memperingatkan
  # bahwa memory ini tidak akan menyatu dengan milik rekan.
  REPO="$(basename "$ROOT" | tr 'A-Z' 'a-z' | sed 's#[^a-z0-9._-]#-#g')"
  SLUG_SOURCE="fallback-nama-direktori"
fi

BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null)"
BSLUG="$(echo "$BRANCH" | sed 's#[^A-Za-z0-9._-]#-#g')"

echo "repo_slug: $REPO"
echo "repo_slug_source: $SLUG_SOURCE"
[ -n "$REMOTE_URL" ] && echo "remote_url: $REMOTE_URL"
[ "$SLUG_SOURCE" = "fallback-nama-direktori" ] && echo "PERINGATAN: repo tanpa remote — slug diambil dari nama folder, jadi memory tidak akan menyatu dengan rekan yang memakai nama folder berbeda."
# Identitas repo yang BENAR-BENAR stabil: commit root.
#
# Slug di atas diturunkan dari URL remote, dan itu ternyata tidak cukup. Dua
# anggota tim bisa mendapat slug berbeda untuk repo git yang sama — satu punya
# remote lengkap (grup/nama), satu jatuh ke nama folder karena remote-nya tidak
# terbaca. Memory mereka lalu terbelah tanpa ada yang menyadari; persis yang
# terjadi pada business-service-mini-ticast (2026-08-31).
#
# Commit root identik di semua clone: tidak bergantung nama remote, nama folder,
# maupun ada-tidaknya remote. Server memakai ini untuk menyatukan slug yang
# berbeda ke satu repo.
#
# Batasnya: clone shallow (--depth) tidak punya commit root yang sebenarnya, jadi
# nilainya ikut ditandai dan server boleh mengabaikannya.
ROOT_COMMIT="$(git rev-list --max-parents=0 HEAD 2>/dev/null | sort | head -1)"
SHALLOW="$(git rev-parse --is-shallow-repository 2>/dev/null)"
if [ -n "$ROOT_COMMIT" ] && [ "$SHALLOW" != "true" ]; then
  echo "repo_root_commit: $ROOT_COMMIT"
else
  echo "repo_root_commit: (tidak tersedia$([ "$SHALLOW" = "true" ] && echo ", clone shallow"))"
fi
echo "worktree: $ROOT"
echo "branch: $BRANCH"
echo "branch_slug: $BSLUG"

# --- daftar ref kandidat ---------------------------------------------------
# Versi sebelumnya memanggil git SEKALI PER REF: merge-base + rev-list untuk
# parent, is-ancestor untuk contained_by. Di repo kecil tidak terasa, tapi
# tif-bsm punya 514 ref (114 lokal + 400 remote) - sekitar 1.500 proses git,
# masing-masing ~150-190 ms di Windows. Skripnya butuh lebih dari 5 menit, hook
# SessionStart terbunuh oleh timeout di detik ke-58-60, dan briefing tidak
# pernah sampai ke sesi. Kedua pertanyaan di bawah kini dijawab dengan
# `git for-each-ref --contains/--no-contains`, yang memeriksa semua ref dalam
# satu proses.
#
# Symref (refs/remotes/origin/HEAD, yang nama pendeknya "origin" di git modern)
# dibuang lewat %(symref): ia hanya alias branch lain. Versi lama menyaringnya
# dengan `grep -v 'HEAD$'`, yang meloloskan "origin" sebagai calon induk.
#
# Hasilnya dicetak ke stdout, satu nama per baris, dikurangi branch saat ini
# (dan origin/<branch> bila $2 = skip-upstream).
refs_where() {
  git for-each-ref $1 \
    --format='%(if)%(symref)%(then)%(else)%(refname:short)%(end)' \
    refs/heads refs/remotes 2>/dev/null |
  while IFS= read -r _b; do
    [ -n "$_b" ] || continue
    [ "$_b" = "$BRANCH" ] && continue
    [ "${2:-}" = skip-upstream ] && [ "$_b" = "origin/$BRANCH" ] && continue
    printf '%s\n' "$_b"
  done
}

# --- parent branch: branch lain yang paling baru divergen dari HEAD ---
# Ref yang memuat HEAD tidak bisa jadi induk (jaraknya nol), jadi yang dicari
# adalah ancestor first-parent terdekat HEAD~k yang termuat di ref lain yang
# TIDAK memuat HEAD. Sifatnya monoton - ref yang memuat HEAD~k juga memuat
# HEAD~(k+1) - sehingga k terkecil itu bisa dicari dengan pencarian eksponensial
# lalu biner: ~2 log2(k) pemanggilan git, bukan 2 per ref. Di tif-bsm: <1 detik.
#
# Perbedaan semantik yang disadari: versi lama memilih ref dengan
# `rev-list --count merge-base..HEAD` terkecil di antara SEMUA ref, termasuk
# merge-base yang jatuh di sisi branch yang di-merge masuk. Versi ini menelusuri
# jalur first-parent saja. Untuk pola branch biasa hasilnya sama; hasilnya tetap
# berlabel tebakan, dan agent mengoreksinya lewat merged_in/contained_by.
# Jika beberapa ref seri di k yang sama, ref pertama menurut urutan for-each-ref
# (alfabetis) yang menang - sama dengan aturan seri versi lama.
BEST=""; BESTN=""; FORK=""
DEPTH="$(git rev-list --first-parent --count HEAD 2>/dev/null)"
case "$DEPTH" in ''|*[!0-9]*) DEPTH=0 ;; esac
parent_at() { refs_where "--contains HEAD~$1 --no-contains HEAD" skip-upstream | head -1; }
if [ "$DEPTH" -gt 1 ]; then
  MAXK=$((DEPTH - 1))
  LO=0; HI=1; HIT=""
  # Eksponensial: cari HI pertama yang punya kandidat.
  while :; do
    HIT="$(parent_at "$HI")"
    [ -n "$HIT" ] && break
    LO=$HI
    [ "$HI" -ge "$MAXK" ] && break
    HI=$((HI * 2)); [ "$HI" -gt "$MAXK" ] && HI=$MAXK
  done
  if [ -n "$HIT" ]; then
    # Biner di (LO, HI]: LO tanpa kandidat, HI dengan kandidat.
    while [ $((HI - LO)) -gt 1 ]; do
      MID=$(( (LO + HI) / 2 ))
      M="$(parent_at "$MID")"
      if [ -n "$M" ]; then HI=$MID; HIT="$M"; else LO=$MID; fi
    done
    BEST="$HIT"
    FORK="$(git merge-base HEAD "$BEST" 2>/dev/null)"
    [ -n "$FORK" ] && BESTN="$(git rev-list --count "$FORK..HEAD" 2>/dev/null)"
  fi
fi
echo "parent_branch: ${BEST:-unknown}"
echo "commits_since_fork: ${BESTN:-0}"
[ -n "$FORK" ] && echo "fork_point: $FORK"

# --- branch yang sudah memuat seluruh isi branch ini (HEAD adalah ancestor-nya) ---
# Pencarian parent di atas melewatkan ref yang memuat HEAD, dan justru itulah
# tanda bahwa pekerjaan branch ini sudah ter-merge ke sana. origin/<branch> ikut
# dicantumkan, sama seperti versi lama; promote.mjs di server yang menyaringnya.
echo "contained_by:"
CONTAINED="$(refs_where "--contains HEAD")"
if [ -n "$CONTAINED" ]; then
  printf '%s\n' "$CONTAINED" | sed 's/^/  - /'
else
  echo "  (none)"
fi

# --- branch yang pernah di-merge masuk ke branch ini ---
echo "merged_in:"
git log --merges --first-parent -30 --format='  - %h %s (%ad)' --date=short HEAD 2>/dev/null \
  | grep -iE "merge (branch|pull request|remote-tracking)" || echo "  (none)"

# --- state kerja saat ini ---
echo "head: $(git log -1 --format='%h %s' 2>/dev/null)"
echo "dirty_files: $(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')"

