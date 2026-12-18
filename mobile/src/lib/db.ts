// 本机存储：IndexedDB。作品数据和视频、图片文件都只存在这台手机的浏览器里
const DB = "kclip";
let dbp: Promise<IDBDatabase> | null = null;
function open() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { for (const s of ["kv", "blobs"]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error("存储失败：手机空间可能不够"));
  });
}
export const kvGet = <T>(k: string) => tx<T | undefined>("kv", "readonly", (s) => s.get(k) as IDBRequest<T | undefined>);
export const kvSet = (k: string, v: unknown) => tx("kv", "readwrite", (s) => s.put(v, k));
export const blobGet = (k: string) => tx<Blob | undefined>("blobs", "readonly", (s) => s.get(k) as IDBRequest<Blob | undefined>);
export const blobSet = (k: string, v: Blob) => tx("blobs", "readwrite", (s) => s.put(v, k));
export const blobDel = (k: string) => tx("blobs", "readwrite", (s) => s.delete(k));
export async function blobKeys(prefix: string) {
  const keys = await tx<IDBValidKey[]>("blobs", "readonly", (s) => s.getAllKeys());
  return keys.map(String).filter((k) => k.startsWith(prefix));
}
// 请浏览器别在空间紧张时清掉这些数据
export const persistStorage = () => navigator.storage?.persist?.().catch(() => false);
export const newId = (p = "") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const urlCache = new Map<string, string>();
export async function blobUrl(k?: string) {
  if (!k) return "";
  if (urlCache.has(k)) return urlCache.get(k)!;
  const b = await blobGet(k);
  if (!b) return "";
  const u = URL.createObjectURL(b);
  urlCache.set(k, u);
  return u;
}
export function dropUrl(k: string) { const u = urlCache.get(k); if (u) { URL.revokeObjectURL(u); urlCache.delete(k); } }
