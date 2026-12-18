'use strict';

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const PREFIX = '/assets/uploads';
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf' };

function fail(code, status) {
  return Object.assign(new Error(code), { code, status });
}

function ancestor(root, candidate) {
  const relative = path.relative(root, candidate);
  return !relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}

function dirFor(kind, create = false) {
  const configured = process.env.MIQAT_UPLOADS_DIR;
  if (!configured) throw fail('UPLOAD_STORAGE_NOT_CONFIGURED', 503);
  const release = fs.realpathSync(path.join(__dirname, '..'));
  const parent = path.dirname(release);
  const releaseTree = path.basename(parent) === 'releases' ? parent : release;
  if (!path.isAbsolute(configured) || path.normalize(configured) !== configured ||
      ancestor(releaseTree, configured) || ancestor(configured, releaseTree)) {
    throw fail('UPLOAD_STORAGE_INVALID', 503);
  }
  try {
    if (fs.realpathSync(configured) !== configured) throw fail('UPLOAD_STORAGE_INVALID', 503);
    const root = fs.statSync(configured);
    if (!root.isDirectory() || (root.mode & 0o077) || (process.geteuid && root.uid !== process.geteuid())) {
      throw fail('UPLOAD_STORAGE_INVALID', 503);
    }
    if (kind === 'image') return configured;
    const dir = path.join(configured, 'contracts');
    if (create) {
      try { fs.mkdirSync(dir, { mode: 0o700 }); }
      catch (err) { if (err.code !== 'EEXIST') throw err; }
    }
    const ns = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!ns) throw fail('UPLOAD_NOT_FOUND', 404);
    if (!ns.isDirectory() || (ns.mode & 0o077) || ns.uid !== root.uid) throw fail('UPLOAD_STORAGE_INVALID', 503);
    return dir;
  } catch (err) {
    if (err.status) throw err;
    throw fail('UPLOAD_STORAGE_UNAVAILABLE', 503);
  }
}

function save(kind, label, extension, buffer) {
  const dir = dirFor(kind, true);
  const prefix = kind === 'contract' ? 'contract_' : 'upload_';
  const filename = prefix + randomUUID() + '_' + String(label).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) + extension;
  try {
    fs.writeFileSync(path.join(dir, filename), buffer, { flag: 'wx', mode: 0o600 });
  } catch (_) { throw fail('UPLOAD_STORAGE_UNAVAILABLE', 503); }
  return { url: '.' + PREFIX + (kind === 'contract' ? '/contracts/' : '/') + filename, filename, size: buffer.length };
}

function read(kind, name) {
  const ext = path.extname(name).toLowerCase();
  if (!/^[A-Za-z0-9_-]{1,180}\.[A-Za-z0-9]{2,5}$/.test(name) || !TYPES[ext] || (kind === 'image' && ext === '.pdf')) {
    throw fail('UPLOAD_NOT_FOUND', 404);
  }
  const dir = dirFor(kind);
  let fd;
  try {
    fd = fs.openSync(path.join(dir, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const f = fs.fstatSync(fd);
    if (!f.isFile() || f.size > 10 * 1024 * 1024) throw fail('UPLOAD_NOT_FOUND', 404);
    return { type: TYPES[ext], bytes: fs.readFileSync(fd) };
  } catch (err) {
    if (err.status || err.code === 'ENOENT' || err.code === 'ELOOP') throw fail('UPLOAD_NOT_FOUND', 404);
    throw fail('UPLOAD_STORAGE_UNAVAILABLE', 503);
  } finally { if (fd !== undefined) fs.closeSync(fd); }
}

module.exports = { PREFIX, save, read };
