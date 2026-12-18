import * as pdfjsLib from 'pdfjs-dist';
import Tesseract from 'tesseract.js';

// Configure PDF.js worker via Vite-friendly module URL
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

/**
 * Extract text & page preview images from a multi-page PDF.
 * Automatically falls back to Tesseract OCR for scanned/image-only pages.
 */
export async function extractTextFromPDF(file, onProgress = () => {}) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const numPages = pdf.numPages;

  let fullText = '';
  const pagePreviews = [];
  let usedOcrFallback = false;

  for (let pageNum = 1; pageNum <= numPages; pageNum += 1) {
    onProgress({
      stage: 'pdf',
      page: pageNum,
      totalPages: numPages,
      percent: Math.round((pageNum / numPages) * 100),
      message: `Reading PDF page ${pageNum} of ${numPages}...`,
    });

    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Group text items by Y coordinate to preserve line structure
    const linesMap = new Map();
    for (const item of textContent.items) {
      const y = Math.round(item.transform[5] / 4) * 4;
      if (!linesMap.has(y)) linesMap.set(y, []);
      linesMap.get(y).push({ x: item.transform[4], str: item.str });
    }

    const sortedYs = [...linesMap.keys()].sort((a, b) => b - a);
    let pageText = sortedYs
      .map((y) =>
        linesMap
          .get(y)
          .sort((a, b) => a.x - b.x)
          .map((it) => it.str)
          .join(' ')
          .replace(/\s{2,}/g, ' ')
          .trim()
      )
      .filter(Boolean)
      .join('\n');

    // Render page preview image for teacher verification
    const viewport = page.getViewport({ scale: 1.4 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const previewUrl = canvas.toDataURL('image/png');
    pagePreviews.push({ page: pageNum, previewUrl });

    // If page has almost no selectable text, run Tesseract OCR on rendered canvas
    if (pageText.trim().length < 25) {
      usedOcrFallback = true;
      onProgress({
        stage: 'ocr',
        page: pageNum,
        totalPages: numPages,
        percent: Math.round((pageNum / numPages) * 100),
        message: `Running OCR on scanned PDF page ${pageNum} of ${numPages}...`,
      });
      const ocrRes = await Tesseract.recognize(previewUrl, 'eng');
      pageText = ocrRes?.data?.text || '';
    }

    fullText += `\n${pageText}\n`;
  }

  return {
    text: fullText.trim(),
    pagePreviews,
    numPages,
    usedOcrFallback,
  };
}

/**
 * Extract text from JPG / JPEG / PNG question paper using Tesseract.js OCR.
 */
export async function extractTextFromImage(file, onProgress = () => {}) {
  const previewUrl = URL.createObjectURL(file);

  const result = await Tesseract.recognize(file, 'eng', {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        onProgress({
          stage: 'ocr',
          percent: Math.round((m.progress || 0) * 100),
          message: `OCR recognizing text (${Math.round((m.progress || 0) * 100)}%)...`,
        });
      }
    },
  });

  return {
    text: result?.data?.text?.trim() || '',
    pagePreviews: [{ page: 1, previewUrl }],
    confidence: Math.round(result?.data?.confidence || 0),
  };
}
