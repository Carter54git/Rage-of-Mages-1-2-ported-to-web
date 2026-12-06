export function openProfile(edition) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("againrom-" + edition, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function transaction(db, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", mode);
    const request = action(tx.objectStore("files"));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error);
  });
}

const flags = { O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_EXCL: 128,
  O_TRUNC: 512, O_APPEND: 1024, O_DIRECTORY: 65536 };

function fail(code) {
  throw Object.assign(new Error(code), { code });
}

const parent = path => path.slice(0, path.lastIndexOf("/")) || "/";

export async function mount(assets, db) {
  const consoleFS = globalThis.fs;
  const nodes = new Map();
  const handles = new Map();
  let nextInode = 1;
  let nextHandle = 3;

  function add(path, data) {
    if (path !== "/" && !nodes.has(parent(path))) add(parent(path), null);
    const node = { data, ino: nextInode++, links: 1, time: Date.now() };
    nodes.set(path, node);
    return node;
  }

  const temporary = path => /(?:^|\/)\.[^/]+/.test(path) || path.endsWith(".tmp");
  const persistent = path => path.startsWith("/profile/") && !temporary(path);
  const put = (path, data, exclusive = false) => transaction(db, "readwrite",
    store => exclusive ? store.add(data, path) : store.put(data, path));
  const erase = path => transaction(db, "readwrite", store => store.delete(path));

  add("/", null);
  add("/game", null);
  add("/profile", null);
  for (const [name, blob] of assets) add("/game/" + name, blob);
  const saved = await transaction(db, "readonly", store => store.getAllKeys());
  for (const path of saved) {
    if (persistent(path)) add(path, await transaction(db, "readonly", store => store.get(path)));
  }

  const lookup = path => nodes.get(path) ?? fail("ENOENT");
  const handle = fd => handles.get(fd) ?? fail("EBADF");
  function directory(path) {
    if (lookup(path).data !== null) fail("ENOTDIR");
  }
  function writable(path) {
    if (!path.startsWith("/profile/")) fail("EACCES");
  }
  function stat(node) {
    const dir = node.data === null;
    return {
      isDirectory: () => dir, dev: 1, ino: node.ino, mode: dir ? 0o40755 : 0o100644,
      nlink: node.links, uid: 0, gid: 0, rdev: 0, size: node.data?.size ?? 0, blksize: 4096,
      blocks: 0, atimeMs: node.time, mtimeMs: node.time, ctimeMs: node.time,
    };
  }
  function remove(path) {
    lookup(path).links--;
    nodes.delete(path);
  }

  const operations = {
    open(path, mode) {
      let node = nodes.get(path);
      const writing = Boolean(mode & (flags.O_WRONLY | flags.O_RDWR));
      if (writing || mode & flags.O_CREAT) writable(path);
      if (node && (mode & flags.O_CREAT) && (mode & flags.O_EXCL)) fail("EEXIST");
      if (!node && (mode & flags.O_CREAT)) {
        directory(parent(path));
        node = add(path, new Blob());
      }
      if (!node) fail("ENOENT");
      if ((mode & flags.O_DIRECTORY) && node.data !== null) fail("ENOTDIR");
      if (writing && node.data === null) fail("EISDIR");
      if (mode & flags.O_TRUNC) node.data = new Blob();
      const fd = nextHandle++;
      handles.set(fd, { node, path, mode, offset: 0 });
      return fd;
    },
    close(fd) {
      handle(fd);
      handles.delete(fd);
    },
    stat(path) { return stat(lookup(path)); },
    lstat(path) { return this.stat(path); },
    fstat(fd) { return stat(handle(fd).node); },
    readdir(path) {
      directory(path);
      return [...nodes.keys()].filter(name => name !== path && parent(name) === path)
        .map(name => name.slice(name.lastIndexOf("/") + 1));
    },
    mkdir(path) {
      writable(path);
      if (nodes.has(path)) fail("EEXIST");
      directory(parent(path));
      add(path, null);
    },
    async read(fd, buffer, start, length, position) {
      const file = handle(fd);
      if (file.node.data === null) fail("EISDIR");
      const offset = position ?? file.offset;
      const bytes = new Uint8Array(await file.node.data.slice(offset, offset + length).arrayBuffer());
      buffer.set(bytes, start);
      if (position === null) file.offset += bytes.length;
      return bytes.length;
    },
    write(fd, buffer, start, length, position) {
      if (fd === 1 || fd === 2) return consoleFS.writeSync(fd, buffer.subarray(start, start + length));
      const file = handle(fd);
      if (!(file.mode & (flags.O_WRONLY | flags.O_RDWR))) fail("EBADF");
      const data = file.node.data;
      const offset = file.mode & flags.O_APPEND ? data.size : position ?? file.offset;
      const padding = new Uint8Array(Math.max(0, offset - data.size));
      file.node.data = new Blob([data.slice(0, offset), padding,
        buffer.subarray(start, start + length), data.slice(offset + length)]);
      if (position === null) file.offset = offset + length;
      return length;
    },
    async unlink(path) {
      writable(path);
      if (lookup(path).data === null) fail("EISDIR");
      if (persistent(path)) await erase(path);
      remove(path);
    },
    rmdir(path) {
      writable(path);
      if (this.readdir(path).length) fail("ENOTEMPTY");
      remove(path);
    },
    async rename(from, to) {
      writable(from);
      writable(to);
      const node = lookup(from);
      directory(parent(to));
      if (from === to) return;
      if (node.data === null) fail("ENOSYS");
      await transaction(db, "readwrite", store => {
        if (persistent(to)) store.put(node.data, to);
        if (persistent(from)) store.delete(from);
      });
      if (nodes.has(to)) remove(to);
      nodes.set(to, node);
      nodes.delete(from);
    },
    async link(from, to) {
      writable(to);
      const node = lookup(from);
      if (node.data === null) fail("EPERM");
      if (nodes.has(to)) fail("EEXIST");
      directory(parent(to));
      try {
        if (persistent(to)) await put(to, node.data, true);
      } catch (error) {
        if (error?.name === "ConstraintError") fail("EEXIST");
        throw error;
      }
      node.links++;
      nodes.set(to, node);
    },
    fsync(fd) {
      const { path, node } = handle(fd);
      if (node.data !== null && persistent(path)) return put(path, node.data);
    },
    chmod(path) { writable(path); lookup(path); },
    fchmod(fd) { writable(handle(fd).path); },
    readlink(path) { lookup(path); fail("EINVAL"); },
  };

  globalThis.process.cwd = () => "/";
  globalThis.fs = { ...consoleFS, constants: flags };
  for (const [name, operation] of Object.entries(operations)) {
    globalThis.fs[name] = (...args) => {
      const callback = args.pop();
      Promise.resolve().then(() => operation.apply(operations, args)).then(
        result => callback(null, result),
        error => {
          if (!error.code || typeof error.code !== "string") {
            console.error(error);
            error = Object.assign(new Error("Browser filesystem operation failed"), { code: "EIO" });
          }
          callback(error);
        },
      );
    };
  }
}
