// 결과지 파일 → 텍스트. 전부 브라우저 안에서 한다 - 환자 이미지를 밖으로 보내지 않는다.
// worker·core·언어 데이터도 우리 서버에서 내려준다(병원망이 외부 CDN 을 막을 수 있다).
// 이 모듈은 자동 입력 화면에서 동적 import 로만 불러 다른 화면 번들에 안 섞인다.
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { createWorker, type Worker } from "tesseract.js";
import ocrWorkerUrl from "tesseract.js/dist/worker.min.js?url";
import ocrCoreUrl from "tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

let ocr: Promise<Worker> | null = null;
function ocrWorker() {
  ocr ??= createWorker("eng", undefined, {
    workerPath: ocrWorkerUrl,
    corePath: ocrCoreUrl,
    langPath: "/ocr", // public/ocr/eng.traineddata.gz
    workerBlobURL: false,
  });
  return ocr;
}

async function ocrText(image: Blob | HTMLCanvasElement): Promise<string> {
  const { data } = await (await ocrWorker()).recognize(image);
  return data.text;
}

export async function extractText(file: File): Promise<string> {
  if (!/\.pdf$/i.test(file.name)) return ocrText(file);

  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const text = await pageLines(page);
    if (text.trim()) return text;
    // 글자층이 없는(스캔) PDF 는 첫 장을 그려서 OCR.
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
    return await ocrText(canvas);
  } finally {
    task.destroy();
  }
}

// pdf.js 는 글자 조각을 흩어서 준다. 같은 높이(y)끼리 한 줄로 묶어야
// "OD right ... OS left" 같은 두 칸 결과지가 OCR 결과와 같은 모양이 된다.
async function pageLines(page: pdfjs.PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  const rows = new Map<number, { x: number; s: string }[]>();
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const y = Math.round(item.transform[5] / 3); // 3pt 안쪽 차이는 같은 줄
    const row = rows.get(y) ?? [];
    row.push({ x: item.transform[4], s: item.str });
    rows.set(y, row);
  }
  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, row]) => row.sort((a, b) => a.x - b.x).map((r) => r.s).join("  "))
    .join("\n");
}
