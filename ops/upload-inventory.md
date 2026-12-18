# Upload inventory and move plan (no move authorized)

## What the code and checkout establish

The repository contains tracked files in the legacy program-image and contract-scan directories. Tracking is not proof of who uploaded them or that they are present on the production server. Production file and row counts are unverified. No production location, filenames, or file content are included here.

| Category | Writer and reader | Stored reference |
| --- | --- | --- |
| Program images | `POST /api/company/upload`. The old writer used the release's `Miqat UI-UX/assets/uploads/`; the new writer and `GET /assets/uploads/...` use `MIQAT_UPLOADS_DIR`. | Upload returns a relative URL and filename; the program form saves the URL in `programs.image_url` when the program is saved. Old UI could also store inline `data:` images; those are DB values, not files to move. The upload POST alone does not create a program row. |
| Contract scans | `POST /api/admin/contracts/upload`. Old release path: `Miqat UI-UX/assets/uploads/contracts/`. The new reader looks in the persistent store's `contracts/` subdirectory. Admin access and linked booking-owner access are supported; no anonymous scan downloads. | Signing or adding a version stores a URL string, not an absolute storage path, in `contracts.document_path` and/or `contract_versions.document_path`. The upload POST alone does not link a record. |
| Protected documents (separate, unchanged) | Admin and company `POST .../documents` use `server/repos/documentStore.js`; role-checked `/file` routes read them, not the static upload URL. `MIQAT_DOCUMENTS_DIR` configures the store; its development default is release-relative `data/documents`. | `documents.file_path` stores a relative per-owner storage key, not the absolute directory; its root is decided by configuration. Verify production sets the persistent path. |

The two URL forms for the first two writers are unchanged. Matching files already in the persistent store do not require a DB update. A DB value that contains an absolute release path, a noncanonical old URL, or an inline image is not assumed to work as a file URL. Record that category separately. Nothing here rewrites historical rows or moves existing files.

## Read-only inspection for the authorized operator

Run these checks on an authorized local copy only. Fill in the exact paths first. Verify the copy covers every release that might have received uploads, not just `current`, and compare the actual environment configuration with these paths. Keep filenames, row IDs, contents, and full path values local; share only category counts and whether there are missing links.

```bash
set -euo pipefail
# Set these from the service unit and the operator's copy, not by guessing:
: "${RELEASE_ROOT:?set the directory containing releases/ on the authorized copy}"
: "${UPLOAD_ROOT:?set the persistent program/scan directory on the authorized copy}"
: "${DOCUMENT_ROOT:?set the separate documents directory on the authorized copy}"
: "${DB_COPY:?set the authorized SQLite copy, with any needed WAL state captured}"

count_files() {
  label=$1 dir=$2 depth=$3
  if [ ! -d "$dir" ]; then printf '%s: directory absent\n' "$label"; return; fi
  if [ "$depth" = direct ]; then
    total=$(find "$dir" -maxdepth 1 -type f -printf . | wc -c)
  else
    total=$(find "$dir" -type f -printf . | wc -c)
  fi
  printf '%s: %s regular files\n' "$label" "$total"
}
for release in "$RELEASE_ROOT"/releases/*/; do
  [ -d "$release" ] || continue
  # Review per release locally; the outputs do not display names.
  count_files 'release program-image directory' "$release/Miqat UI-UX/assets/uploads" direct
  count_files 'release contract-scan directory' "$release/Miqat UI-UX/assets/uploads/contracts" direct
  count_files 'possible old protected document directory' "$release/data/documents" recursive
done
count_files 'persistent program-image directory' "$UPLOAD_ROOT" direct
count_files 'persistent contract-scan directory' "$UPLOAD_ROOT/contracts" direct
count_files 'persistent protected document directory' "$DOCUMENT_ROOT" recursive

# Reads path/reference columns from the local copy. Prints categories and counts only.
python3 - "$DB_COPY" "$RELEASE_ROOT" "$UPLOAD_ROOT" "$DOCUMENT_ROOT" <<'PY'
import collections, pathlib, sqlite3, sys
source, release_root, uploads, documents = map(lambda s: pathlib.Path(s).resolve(), sys.argv[1:])
checkouts = list((release_root / 'releases').glob('*/'))
queries = {
    'programs.image_url': 'SELECT image_url FROM programs WHERE image_url IS NOT NULL',
    'contracts.document_path': 'SELECT document_path FROM contracts WHERE document_path IS NOT NULL',
    'contract_versions.document_path': 'SELECT document_path FROM contract_versions WHERE document_path IS NOT NULL',
    'documents.file_path': 'SELECT file_path FROM documents WHERE file_path IS NOT NULL',
}
def below(p, root):
    return p.resolve().is_relative_to(root.resolve())
with sqlite3.connect(source.as_uri() + '?mode=ro', uri=True) as db:
    for column, sql in queries.items():
        counts = collections.Counter()
        for (value,) in db.execute(sql):
            v = value.strip()
            if not v:
                counts['empty'] += 1
            elif v.startswith('data:'):
                counts['inline DB data'] += 1
            elif v.startswith(('./assets/uploads/', '/assets/uploads/')):
                rel = pathlib.Path(v.split('assets/uploads/', 1)[1])
                dest = uploads / rel
                if rel.is_absolute() or '..' in rel.parts or not below(dest, uploads):
                    counts['upload reference outside expected namespace'] += 1
                elif dest.is_file():
                    counts['upload URL present in persistent store'] += 1
                elif any((r / 'Miqat UI-UX' / 'assets' / 'uploads' / rel).is_file() for r in checkouts):
                    counts['upload URL found only under a release on this copy'] += 1
                else:
                    counts['upload URL missing on this copy'] += 1
            elif pathlib.Path(v).is_absolute():
                if v == str(release_root / 'current') or v.startswith(str(release_root / 'current') + '/') or below(pathlib.Path(v), release_root / 'releases'):
                    counts['absolute path inside release tree'] += 1
                else:
                    counts['other absolute or root-relative reference; review locally'] += 1
            elif column == 'documents.file_path':
                path = documents / v
                if not below(path, documents):
                    counts['protected document key outside expected namespace'] += 1
                elif path.is_file():
                    counts['protected document key present in configured store'] += 1
                elif any((r / 'data' / 'documents' / v).is_file() for r in checkouts):
                    counts['protected document key found only under a release on this copy'] += 1
                else:
                    counts['protected document key missing on this copy'] += 1
            else:
                counts['other relative or external reference; review locally'] += 1
        print(column, dict(sorted(counts.items())))
PY
```

Questions to settle locally: Does each count cover the right release and configured directory? Are any same-name files in different releases different by checksum? Which records have no matching file, and which files have no record? Could some absolute paths refer to the original server's mount rather than the authorized copy's path mapping? Do not open or follow external URLs to answer these questions. Zero on the copy is not proof of zero in production.

## Later move, only after approval

1. Obtain owner approval for the exact source releases, target, inventory, handling of missing, orphaned or conflicting files, service window or write freeze, and any DB reference update. Take and verify a consistent SQLite snapshot plus separate protected backups of all source uploads and the destination, before any copy or linkage change.
2. On a scratch clone, copy, don't delete. Preserve each supported relative key and compare source/destination checksums and byte counts. Refuse conflicts rather than replacing files; check ownership, permissions, and allowed paths. Compare aggregate reference counts and check each expected file link. Usual legacy URLs should work unchanged after this copy; review any absolute or alternate URL individually. A needed record rewrite requires its own ordinary reviewed migration and a tested reversal.
3. Check image display and byte readback via the returned URL. Check the linked scan as an authorized user and that an unrelated or unauthenticated user is refused. Check the Vercel route, not just disk presence. Check a separate protected document read without migrating that store unless approved. Keep old data until owner sign-off and the recovery window pass. Do not delete sources or run these steps on production under this preparation task.
