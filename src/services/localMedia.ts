import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { StoredLocalMedia } from '../types/medical';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const DB_NAME = 'mediref_ar_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'exam_images';

export const MAX_EXAM_FILES_PER_DAY = 5;
const MAX_IMAGE_DIMENSION = 1280;
const JPEG_QUALITY = 0.72;

export interface RedactionBox {
  // Normalized coordinates (0..1) relative to image width/height
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PreparedExamPage {
  tempId: string;
  fileName: string;
  originalDataUrl: string;
  compressedDataUrl: string;
  base64: string;
  mimeType: string;
  originalSizeKB: number;
  compressedSizeKB: number;
  redactions: RedactionBox[];
}

function estimateBase64KB(dataUrlOrBase64: string): number {
  const idx = dataUrlOrBase64.indexOf(',');
  const raw = idx !== -1 ? dataUrlOrBase64.slice(idx + 1) : dataUrlOrBase64;
  return Math.max(1, Math.round((raw.length * 3) / 4 / 1024));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر تحميل الصورة للضغط'));
    img.src = src;
  });
}

function drawCompressedCanvas(
  source: HTMLCanvasElement | HTMLImageElement,
  sourceWidth: number,
  sourceHeight: number,
  redactions: RedactionBox[] = []
): { dataUrl: string; base64: string; compressedSizeKB: number } {
  const scale = Math.min(
    1,
    MAX_IMAGE_DIMENSION / Math.max(sourceWidth, sourceHeight)
  );
  const targetW = Math.max(1, Math.round(sourceWidth * scale));
  const targetH = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة معالج ضغط الصور');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  // Paint privacy blackout boxes to strip patient name/PII before saving & sending to Gemini
  if (redactions.length > 0) {
    ctx.fillStyle = '#0f172a';
    for (const box of redactions) {
      const rx = Math.max(0, Math.round(box.x * targetW));
      const ry = Math.max(0, Math.round(box.y * targetH));
      const rw = Math.max(4, Math.round(box.w * targetW));
      const rh = Math.max(4, Math.round(box.h * targetH));
      ctx.fillRect(rx, ry, rw, rh);
    }
  }

  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
  return {
    dataUrl,
    base64,
    compressedSizeKB: estimateBase64KB(base64),
  };
}

export async function prepareImageFile(file: File): Promise<PreparedExamPage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار صورة صالحة (JPEG, PNG, WEBP).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.readAsDataURL(file);
  });

  const img = await loadImage(rawDataUrl);
  const originalSizeKB = Math.max(1, Math.round(file.size / 1024));
  const compressed = drawCompressedCanvas(
    img,
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    []
  );

  return {
    tempId: `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    fileName: file.name || 'exam_image.jpg',
    originalDataUrl: compressed.dataUrl,
    compressedDataUrl: compressed.dataUrl,
    base64: compressed.base64,
    mimeType: 'image/jpeg',
    originalSizeKB,
    compressedSizeKB: compressed.compressedSizeKB,
    redactions: [],
  };
}

export async function preparePdfFile(
  file: File,
  remainingSlots: number
): Promise<PreparedExamPage[]> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('الملف المحدد ليس PDF صالحاً.');
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;

  if (pdf.numPages > MAX_EXAM_FILES_PER_DAY) {
    throw new Error(
      `ملف PDF يحتوي على ${pdf.numPages} صفحة. الحد الأقصى للفحص الواحد هو ${MAX_EXAM_FILES_PER_DAY} صفحات لنفس المريض في نفس اليوم.`
    );
  }
  if (pdf.numPages > remainingSlots) {
    throw new Error(
      `المتبقي المسموح به لهذا المريض اليوم هو ${remainingSlots} ملفات/صفحات فقط (بحد أقصى ${MAX_EXAM_FILES_PER_DAY} في اليوم).`
    );
  }

  const originalPerPageKB = Math.max(
    1,
    Math.round(file.size / 1024 / Math.max(1, pdf.numPages))
  );
  const pages: PreparedExamPage[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.5 });
    const renderCanvas = document.createElement('canvas');
    renderCanvas.width = Math.round(viewport.width);
    renderCanvas.height = Math.round(viewport.height);
    const ctx = renderCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذر تحويل صفحة PDF إلى صورة');
    }

    await page.render({ canvas: renderCanvas, canvasContext: ctx, viewport }).promise;

    const compressed = drawCompressedCanvas(
      renderCanvas,
      renderCanvas.width,
      renderCanvas.height,
      []
    );

    pages.push({
      tempId: `pdf_${Date.now()}_p${pageNum}_${Math.random().toString(36).slice(2, 6)}`,
      fileName: `${file.name} - صفحة ${pageNum}`,
      originalDataUrl: compressed.dataUrl,
      compressedDataUrl: compressed.dataUrl,
      base64: compressed.base64,
      mimeType: 'image/jpeg',
      originalSizeKB: originalPerPageKB,
      compressedSizeKB: compressed.compressedSizeKB,
      redactions: [],
    });
  }

  return pages;
}

export async function applyRedactionsToPage(
  page: PreparedExamPage,
  redactions: RedactionBox[]
): Promise<PreparedExamPage> {
  const img = await loadImage(page.originalDataUrl);
  const compressed = drawCompressedCanvas(
    img,
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    redactions
  );

  return {
    ...page,
    compressedDataUrl: compressed.dataUrl,
    base64: compressed.base64,
    compressedSizeKB: compressed.compressedSizeKB,
    redactions,
  };
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('الحفظ على الجهاز غير مدعوم في هذا المتصفح'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('تعذر فتح ذاكرة الهاتف'));
  });
}

export const LocalMediaService = {
  async saveCompressedPages(
    patientRef: string,
    examDate: string,
    pages: PreparedExamPage[]
  ): Promise<string[]> {
    const db = await openMediaDb();
    const savedIds: string[] = [];

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const page of pages) {
        const record: StoredLocalMedia = {
          id: page.tempId,
          patientRef,
          examDate,
          fileName: page.fileName,
          mimeType: page.mimeType,
          dataUrl: page.compressedDataUrl,
          base64: page.base64,
          originalSizeKB: page.originalSizeKB,
          compressedSizeKB: page.compressedSizeKB,
          createdAt: new Date().toISOString(),
        };
        store.put(record);
        savedIds.push(record.id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('فشل الحفظ في ذاكرة الهاتف'));
    });

    db.close();
    return savedIds;
  },

  async getMediaByIds(ids: string[]): Promise<StoredLocalMedia[]> {
    if (ids.length === 0) return [];
    const db = await openMediaDb();
    const results: StoredLocalMedia[] = [];

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        const req = store.get(id);
        req.onsuccess = () => {
          if (req.result) {
            results.push(req.result as StoredLocalMedia);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('تعذر قراءة الصور المحفوظة'));
    });

    db.close();
    return results;
  },
};
