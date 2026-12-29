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
  }).catch((e) => {
    ocr = null; // 망이 잠깐 끊겨 준비에 실패해도 다음 파일에서 다시 시도
    throw e;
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
    // 화면용 그리기는 requestAnimationFrame 을 써서, 안 보는 탭에선 멈춘다. 인쇄용은 안 쓴다.
    await page.render({ canvas, viewport, intent: "print" }).promise;
    return await ocrText(canvas);
  } finally {
    task.destroy();
  }
}

// pdf.js 는 글자 조각을 흩어서 준다. 같은 높이(y)끼리 한 줄로 묶어야
// "OD right ... OS left" 같은 두 칸 결과지가 OCR 결과와 같은 모양이 된다.
// 위에서부터 내려가며 앞 줄 첫 조각과 3pt 안쪽이면 같은 줄로 본다(고정 칸으로 반올림하면
// 451.4·451.6 처럼 경계 양쪽에 걸친 조각이 두 줄로 쪼개진다).
async function pageLines(page: pdfjs.PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  const items = content.items
    .flatMap((it) => ("str" in it && it.str.trim() ? [{ x: it.transform[4], y: it.transform[5], s: it.str }] : []))
    .sort((a, b) => b.y - a.y);
  const rows: { y: number; parts: typeof items }[] = [];
  for (const it of items) {
    const last = rows[rows.length - 1];
    if (last && last.y - it.y <= 3) last.parts.push(it);
    else rows.push({ y: it.y, parts: [it] });
  }
  return rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join("  ")).join("\n");
}
