interface OcrWorker {
  recognize(image: File): Promise<{ data: { text: string } }>;
  terminate(): Promise<unknown>;
}

declare global {
  interface Window {
    Tesseract?: {
      createWorker(language: string, engine: number, options: object): Promise<OcrWorker>;
    };
  }
}

async function loadTesseract() {
  if (!window.Tesseract) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/ocr/tesseract.min.js";
      script.onload = () => resolve();
      script.onerror = () => reject(Error("OCR library could not load."));
      document.head.append(script);
    });
  }
  return window.Tesseract!;
}

/** Reads a photo entirely in the browser using the bundled OCR files in /public/ocr. */
export async function readPhotoText(file: File, onProgress: (status: string) => void) {
  const tesseract = await loadTesseract();
  const base = `${location.origin}/ocr`;
  const worker = await tesseract.createWorker("eng", 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    workerBlobURL: false,
    logger: (m: { status: string; progress?: number }) =>
      onProgress(`${m.status} ${Math.round((m.progress || 0) * 100)}%`),
  });
  try {
    return (await worker.recognize(file)).data.text || "";
  } finally {
    await worker.terminate();
  }
}

/** SHA-256 of the photo, used to stop the same page being recorded twice. */
export async function fingerprintFile(file: File) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}
