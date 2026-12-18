#!/usr/bin/env python3
"""Disposable SQLite and CLI refusal checks. Never calls systemctl or the network."""
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
checks = 0


def run(action, *args, need=None):
    global checks
    got = subprocess.run([str(HERE / (action + '.sh')), *map(str, args)], text=True, capture_output=True, timeout=20)
    if need:
        assert got.returncode != 0 and need in got.stderr, (action, need, got)
    else:
        assert got.returncode == 0, got
    checks += 1
    return got.stdout.strip()


def sqlite_checks(p, value):
    with sqlite3.connect(p.as_uri() + '?mode=ro', uri=True) as conn:
        assert conn.execute('PRAGMA integrity_check').fetchall() == [('ok',)]
        assert conn.execute('PRAGMA foreign_key_check').fetchall() == []
        assert conn.execute('SELECT value FROM sample').fetchall() == [(value,)]
    assert p.stat().st_mode & 0o077 == 0


with tempfile.TemporaryDirectory(prefix='miqat-ops-fixture-', dir='/tmp') as d:
    d = Path(d)
    db = d / 'fixture.sqlite3'
    out = d / 'snapshots'
    out.mkdir(mode=0o700)
    # Check required arguments without reaching any activation path.
    for action, options in {
        'deploy': ('target', 'release', 'expected-host', 'unit', 'authorize', 'runtime-env', 'db', 'backup-dir', 'retention-days'),
        'rollback': ('target', 'release', 'expected-host', 'unit', 'authorize'),
        'backup': ('db', 'backup-dir', 'retention-days'),
        'restore': ('snapshot', 'scratch-parent'),
    }.items():
        for omit in options:
            argv = [word for key in options if key != omit for word in ('--' + key, '1' if key == 'retention-days' else 'fixture')]
            run(action, *argv, need='--' + omit)

    marker = out / 'keep-unrelated.txt'
    marker.touch()
    expired = out / ('miqat-snapshot-20000101T000000Z-' + 'a' * 32 + '.sqlite3')
    expired.touch()
    os.utime(expired, (1, 1))
    writer = sqlite3.connect(db)
    try:
        writer.execute('PRAGMA journal_mode=WAL')
        writer.execute('CREATE TABLE sample (value TEXT NOT NULL)')
        writer.execute('INSERT INTO sample VALUES (?)', ('committed in WAL',))
        writer.commit()
        assert Path(str(db) + '-wal').stat().st_size > 0
        writer.execute('INSERT INTO sample VALUES (?)', ('not committed',))
        run('backup', '--db', db, '--backup-dir', out, '--retention-days', '2')
        assert not expired.exists() and marker.exists()
        snap, = out.glob('miqat-snapshot-*.sqlite3')
        sqlite_checks(snap, 'committed in WAL')
        run('restore', '--snapshot', snap, '--scratch-parent', d, need='--scratch-parent must be exactly /tmp')
        restored = Path(run('restore', '--snapshot', snap, '--scratch-parent', '/tmp').split(': ', 1)[1])
        try:
            assert restored.parent.parent == Path('/tmp') and restored.parent.name.startswith('miqat-restore-')
            sqlite_checks(restored, 'committed in WAL')
        finally:
            shutil.rmtree(restored.parent)
    finally:
        writer.close()

    broken = d / ('miqat-snapshot-20000101T000000Z-' + 'b' * 32 + '.sqlite3')
    with sqlite3.connect(broken) as conn:
        conn.executescript('CREATE TABLE parent (id INTEGER PRIMARY KEY);'
                           'CREATE TABLE child (parent_id INTEGER REFERENCES parent(id));'
                           'INSERT INTO child VALUES (1);')
    run('backup', '--db', broken, '--backup-dir', out, '--retention-days', '2', need='foreign_key_check failed')
    run('restore', '--snapshot', broken, '--scratch-parent', '/tmp', need='foreign_key_check failed')
    assert list(out.glob('miqat-snapshot-*.sqlite3')) == [snap]
    assert not list(out.glob('.miqat-part-*'))

print(f'{checks} fixture invocations passed; WAL snapshot and scratch restore verified; no service or network calls')
