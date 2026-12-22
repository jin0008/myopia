// 결과 폴더 연결과 새 파일 찾기. 크롬·엣지의 File System Access API.
// 폴더 핸들과 "끝낸 파일" 목록은 이 PC·이 브라우저의 IndexedDB 에 둔다(서버 X).
// 파일은 확인·건너뛰기·안축장 아님으로 끝났을 때만 기억한다. 그래서 새로고침해도
// 끝내지 않은 결과는 다음 훑기에 다시 올라온다 - 대기 목록을 따로 저장할 필요가 없다.

type Perm = "granted" | "denied" | "prompt";
export type DirHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
  queryPermission(o: { mode: "read" }): Promise<Perm>;
  requestPermission(o: { mode: "read" }): Promise<Perm>;
};
type Picker = (o?: { mode?: "read"; id?: string }) => Promise<DirHandle>;

const EXT = /\.(jpe?g|png|pdf)$/i;
const RECENT_MS = 7 * 24 * 60 * 60 * 1000;
const SEEN_MAX = 5000;

export function folderSupported(): boolean {
  return typeof (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker === "function";
}

export async function pickFolder(): Promise<DirHandle> {
  const picker = (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker;
  const handle = await picker({ mode: "read", id: "axial-results" });
  await idbSet("folder", handle);
  return handle;
}

export async function loadFolder(): Promise<{ handle: DirHandle; permission: Perm } | null> {
  const handle = (await idbGet("folder")) as DirHandle | undefined;
  if (!handle) return null;
  return { handle, permission: await handle.queryPermission({ mode: "read" }) };
}

/** 사용자 클릭 안에서 불러야 한다(브라우저 규칙). */
export async function requestFolderPermission(handle: DirHandle): Promise<boolean> {
  return (await handle.requestPermission({ mode: "read" })) === "granted";
}

export async function forgetFolder(): Promise<void> {
  await idbSet("folder", undefined);
}

export function fileKey(f: File): string {
  return `${f.name}|${f.size}|${f.lastModified}`;
}

/** 폴더 최상위의 최근 7일 결과 파일 중 아직 끝내지 않은 것. */
export async function listNewFiles(handle: DirHandle): Promise<File[]> {
  const seen = new Set((await idbGet("seen")) as string[] | undefined);
  const since = Date.now() - RECENT_MS;
  const out: File[] = [];
  for await (const entry of handle.values()) {
    if (entry.kind !== "file" || !EXT.test(entry.name)) continue;
    const file = await (entry as FileSystemFileHandle).getFile();
    if (file.lastModified >= since && !seen.has(fileKey(file))) out.push(file);
  }
  return out.sort((a, b) => a.lastModified - b.lastModified);
}

export async function markDone(key: string): Promise<void> {
  const seen = ((await idbGet("seen")) as string[] | undefined) ?? [];
  if (seen.includes(key)) return;
  seen.push(key);
  await idbSet("seen", seen.slice(-SEEN_MAX));
}

// --- IndexedDB 키-값 하나 ---
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("axial_import", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet(key: string): Promise<unknown> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = d.transaction("kv").objectStore("kv").get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbSet(key: string, value: unknown): Promise<void> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction("kv", "readwrite");
    tx.objectStore("kv").put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
