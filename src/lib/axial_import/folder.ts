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
const MAX_DEPTH = 3;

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

/**
 * 아직 끝내지 않은 결과 파일. 기본은 폴더 최상위의 최근 7일,
 * all 이면 날짜 제한 없이 하위 폴더까지(과거 결과 한꺼번에 넣기).
 */
export async function listNewFiles(handle: DirHandle, all = false): Promise<File[]> {
  const done = new Set(await doneKeys());
  const since = all ? 0 : Date.now() - RECENT_MS;
  const out: File[] = [];
  // ponytail: 10초마다 하위 폴더 전체를 다시 훑는다. 수만 개 폴더면 느려지니 그때 폴더별 마지막 시각을 기억.
  const walk = async (dir: DirHandle, depth: number) => {
    for await (const entry of dir.values()) {
      if (entry.kind === "directory") {
        if (all && depth < MAX_DEPTH) await walk(entry as DirHandle, depth + 1);
        continue;
      }
      if (!EXT.test(entry.name)) continue;
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        if (file.lastModified >= since && !done.has(fileKey(file))) out.push(file);
      } catch (e) {
        // PACS 전송 프로그램이 막 옮겼거나 장비가 아직 쓰는 중 - 이 파일만 다음에.
        console.warn("axial import: skip", entry.name, e);
      }
    }
  };
  await walk(handle, 0);
  return out.sort((a, b) => a.lastModified - b.lastModified);
}

/** 훑다가 실패했을 때 권한이 정말 풀렸는지. */
export async function stillGranted(handle: DirHandle): Promise<boolean> {
  try {
    return (await handle.queryPermission({ mode: "read" })) === "granted";
  } catch {
    return false;
  }
}

// 끝낸 파일은 키마다 한 줄씩 둔다 - 배열 하나를 읽고 다시 쓰면 동시에 두 번 부를 때 하나가 날아간다.
// ponytail: 지우지 않고 쌓는다. 하루 수십 건이면 몇 년 써도 작다.
export async function markDone(key: string): Promise<void> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction("done", "readwrite");
    tx.objectStore("done").put(Date.now(), key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function doneKeys(): Promise<string[]> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = d.transaction("done").objectStore("done").getAllKeys();
    req.onsuccess = () => resolve(req.result as string[]);
    req.onerror = () => reject(req.error);
  });
}

// --- IndexedDB 키-값 하나 ---
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("axial_import", 2);
    req.onupgradeneeded = () => {
      const names = req.result.objectStoreNames;
      if (!names.contains("kv")) req.result.createObjectStore("kv");
      if (!names.contains("done")) req.result.createObjectStore("done");
    };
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
