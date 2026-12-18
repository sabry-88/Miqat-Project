#!/usr/bin/env python3
"""Local operator scripts. No remote transport, DNS, migrations, or generated credentials."""
import argparse
import fcntl
import os
from pathlib import Path
import re
import socket
import sqlite3
import stat
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from uuid import uuid4

VERSION = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}\Z")
SNAPSHOT = re.compile(r"miqat-snapshot-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{32}\.sqlite3\Z")


class Refuse(Exception):
    pass


def existing(value, label, *, directory=False):
    p = Path(value)
    if not p.is_absolute() or p != p.resolve(strict=True):
        raise Refuse(f"{label} must be an existing absolute canonical path, not a symlink")
    if directory and (not p.is_dir() or p == Path('/')):
        raise Refuse(f"{label} must name a dedicated existing directory, not /")
    if not directory and not p.is_file():
        raise Refuse(f"{label} must be an existing regular file")
    return p


def verify(c):
    if c.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
        raise Refuse('SQLite integrity_check failed')
    if c.execute('PRAGMA foreign_key_check').fetchone() is not None:
        raise Refuse('SQLite foreign_key_check failed')


def copy_db(source, target):
    deadline = time.monotonic() + 120

    def progress(_status, _remaining, _total):
        if time.monotonic() >= deadline:
            raise Refuse('SQLite backup did not finish within 120 seconds')

    src = sqlite3.connect(source.as_uri() + '?mode=ro', uri=True, timeout=5)
    try:
        dst = sqlite3.connect(target, timeout=5)
        try:
            src.backup(dst, pages=128, progress=progress, sleep=0.1)
            dst.execute('PRAGMA journal_mode=DELETE').fetchall()
            verify(dst)
        finally:
            dst.close()
    finally:
        src.close()
    with target.open('rb') as f:
        os.fsync(f.fileno())


def sync_directory(p):
    fd = os.open(p, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def backup(args):
    if not 1 <= args.retention_days <= 3650:
        raise Refuse('--retention-days must be between 1 and 3650')
    source = existing(args.db, '--db')
    out = existing(args.backup_dir, '--backup-dir', directory=True)
    if out == source.parent or out in source.parents:
        raise Refuse('--backup-dir must be dedicated to snapshots, not the database directory or its ancestor')
    if out.stat().st_uid != os.geteuid() or out.stat().st_mode & 0o022:
        raise Refuse('--backup-dir must be owned by this operator and not writable by group or others')
    timestamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    final = out / ('miqat-snapshot-' + timestamp + '-' + uuid4().hex + '.sqlite3')
    fd, name = tempfile.mkstemp(prefix='.miqat-part-', dir=out)
    os.close(fd)
    part = Path(name)
    try:
        copy_db(source, part)
        os.link(part, final)  # Publish without overwriting an existing path.
        part.unlink()
        sync_directory(out)
    finally:
        part.unlink(missing_ok=True)
    print(f'Verified SQLite snapshot: {final}', flush=True)
    cutoff = time.time() - args.retention_days * 86400
    for p in out.iterdir():
        if p == final or not SNAPSHOT.fullmatch(p.name):
            continue
        info = p.lstat()
        if stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid() and info.st_mtime < cutoff:
            p.unlink()
    sync_directory(out)
    return final


def restore(args):
    if Path(args.scratch_parent) != Path('/tmp'):
        raise Refuse('--scratch-parent must be exactly /tmp; restore never accepts an existing target or a production path')
    parent = existing(args.scratch_parent, '--scratch-parent', directory=True)
    source = existing(args.snapshot, '--snapshot')
    if not SNAPSHOT.fullmatch(source.name):
        raise Refuse('--snapshot must name a verified snapshot made by backup.sh')
    scratch = Path(tempfile.mkdtemp(prefix='miqat-restore-', dir=parent))
    target = scratch / 'restored.sqlite3'
    try:
        fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        os.close(fd)
        copy_db(source, target)
    except Exception:
        for suffix in ('', '-journal', '-wal', '-shm'):
            Path(str(target) + suffix).unlink(missing_ok=True)
        scratch.rmdir()
        raise
    print(f'Verified scratch restore (integrity and foreign keys): {target}')


def run_systemctl(*params):
    return subprocess.run(['systemctl', *params], text=True, capture_output=True, check=True, timeout=120).stdout.strip()


def activate(args):
    if args.authorize != 'ACTIVATE-MIQAT-RELEASE' or os.geteuid() != 0:
        raise Refuse('authority missing: root and --authorize ACTIVATE-MIQAT-RELEASE are required')
    if args.expected_host != socket.gethostname():
        raise Refuse('target mismatch: --expected-host does not name the current host')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]*\.service', args.unit):
        raise Refuse('--unit must be the exact systemd service name, including .service')
    if not VERSION.fullmatch(args.release):
        raise Refuse('--release must be a release directory name, not a path')
    if not args.compatibility_confirmed:
        raise Refuse('authority missing: --compatibility-confirmed requires operator review of schema and data compatibility')
    root = existing(args.target, '--target', directory=True)
    releases = existing(root / 'releases', 'release directory', directory=True)
    dest = releases / args.release
    current = root / 'current'
    previous = root / 'previous'
    for p in (*root.parents, root, releases):
        if p.stat().st_uid != 0 or p.stat().st_mode & 0o022:
            raise Refuse(f'release parent must be root-owned and not group/other writable: {p}')

    def release(path):
        p = existing(path, 'release', directory=True)
        if p.parent != releases or not VERSION.fullmatch(p.name):
            raise Refuse('release must be a direct version directory under the target releases directory')
        if p.stat().st_uid != 0 or p.stat().st_mode & 0o022:
            raise Refuse('release directory must be root-owned and not group/other writable')
        entry = existing(p / 'server' / 'server.js', 'release server/server.js')
        for item in (entry.parent, entry):
            if item.stat().st_uid != 0 or item.stat().st_mode & 0o022:
                raise Refuse(f'release entry path must be root-owned and not group/other writable: {item}')
        return p

    def link_target(p):
        if not p.is_symlink():
            raise Refuse(f'target requires an existing symlink: {p}')
        return release(p.resolve(strict=True))

    def switch(p, target):
        temp = root / ('.switch-' + uuid4().hex)
        try:
            temp.symlink_to(target.relative_to(root))
            os.replace(temp, p)
            sync_directory(root)
        finally:
            temp.unlink(missing_ok=True)

    with os.fdopen(os.open(root / '.release.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600), 'w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Refuse('target busy: another release operation holds the lock') from None
        new, old = release(dest), link_target(current)
        if new == old:
            raise Refuse('--release is already current; nothing switched')
        if (previous.exists() or previous.is_symlink()) and not previous.is_symlink():
            raise Refuse('previous exists but is not a symlink; refusing to overwrite it')
        if args.action == 'rollback' and new != link_target(previous):
            raise Refuse('--release does not match the previous release; rollback refused')
        if run_systemctl('show', '--property=WorkingDirectory', '--value', args.unit) != str(current):
            raise Refuse('--unit WorkingDirectory does not match --target/current')
        if args.action == 'deploy':
            source = existing(args.db, '--db')
            if root in source.parents:
                raise Refuse('--db must be on persistent storage outside the release tree')
            env_file = existing(args.runtime_env, '--runtime-env')
            if env_file.stat().st_uid != 0 or env_file.stat().st_mode & 0o077:
                raise Refuse('--runtime-env must be owned by root and inaccessible to group and others')
            env_files = run_systemctl('show', '--property=EnvironmentFiles', '--value', args.unit)
            if env_files != str(env_file) + ' (ignore_errors=no)':
                raise Refuse('--unit must use exactly the --runtime-env file as a required EnvironmentFile')
            key = re.compile(r'^\s*MIQAT_DB_PATH\s*=')
            env_lines = env_file.read_text(encoding='utf-8').splitlines()
            settings = [line for line in env_lines if key.match(line)]
            if (settings != [f'MIQAT_DB_PATH={source}'] or
                    not re.fullmatch(r'/[A-Za-z0-9/_.-]+', str(source)) or
                    any(line.rstrip().endswith('\\') for line in env_lines)):
                raise Refuse('--runtime-env must set MIQAT_DB_PATH exactly once as an unquoted canonical --db path, without continuations')
            backup(args)
        switch(current, new)
        try:
            run_systemctl('restart', args.unit)
            run_systemctl('is-active', '--quiet', args.unit)
        except (OSError, subprocess.SubprocessError):
            switch(current, old)
            try:
                run_systemctl('restart', args.unit)
                run_systemctl('is-active', '--quiet', args.unit)
            except (OSError, subprocess.SubprocessError):
                raise Refuse('activation and fallback restart failed; original link restored; operator must inspect service') from None
            raise Refuse('new release did not start; original link and service restored') from None
        switch(previous, old)
        print(f'{args.action}: {current} now points to {new.name}; {args.unit} reported active (not an external health check)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest='action', required=True)
    for action in ('deploy', 'rollback', 'backup', 'restore'):
        p = subs.add_parser(action)
        if action in ('deploy', 'rollback'):
            for option in ('target', 'release', 'expected-host', 'unit', 'authorize'):
                p.add_argument('--' + option, required=True)
            p.add_argument('--compatibility-confirmed', action='store_true')
        if action == 'deploy':
            p.add_argument('--runtime-env', required=True)
        if action in ('deploy', 'backup'):
            p.add_argument('--db', required=True)
            p.add_argument('--backup-dir', required=True)
            p.add_argument('--retention-days', type=int, required=True)
        if action == 'restore':
            p.add_argument('--snapshot', required=True)
            p.add_argument('--scratch-parent', required=True)
    args = parser.parse_args()
    os.umask(0o077)
    try:
        {'deploy': activate, 'rollback': activate, 'backup': backup, 'restore': restore}[args.action](args)
    except subprocess.CalledProcessError as err:
        parser.exit(1, f'Refused: systemctl failed ({err.returncode}): {err.stderr.strip()}\n')
    except (Refuse, OSError, sqlite3.Error, RuntimeError, subprocess.TimeoutExpired) as err:
        parser.exit(1, f'Refused: {err}\n')


if __name__ == '__main__':
    main()
