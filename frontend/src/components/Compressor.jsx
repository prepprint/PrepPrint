import { useCallback, useState, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import {
  UploadCloud, Image as ImageIcon, FileText, Download,
  Loader2, Zap, Settings2, Trash2, X, FileArchive, Sparkles,
  Pencil, Check, Layers, ZoomIn, ZoomOut, Crop, RotateCcw,
  ChevronLeft, ChevronRight, SlidersHorizontal, PenTool
} from 'lucide-react';

const EXAM_PRESETS = [
  { label: 'Signature (30 KB)', kb: 30, format: 'jpg' },
  { label: 'Photo (50 KB)', kb: 50, format: 'jpg' },
  { label: 'Form PDF (200 KB)', kb: 200, format: 'pdf' },
  { label: 'Doc PDF (500 KB)', kb: 500, format: 'pdf' }
];

const OUTPUT_FORMATS = [
  { value: 'same', label: 'Same as Input' },
  { value: 'pdf', label: 'PDF (.pdf)' },
  { value: 'jpg', label: 'JPG (.jpg)' },
  { value: 'jpeg', label: 'JPEG (.jpeg)' },
  { value: 'png', label: 'PNG (.png)' }
];

const CROP_PRESETS = [
  { label: 'Free', ratio: null },
  { label: 'Photo (3.5×4.5)', ratio: 35 / 45 },
  { label: 'Signature (3:1)', ratio: 3 / 1 },
  { label: 'Square (1:1)', ratio: 1 }
];

const ENHANCE_PRESETS = [
  { label: 'Original', settings: { brightness: 100, contrast: 100, saturate: 100, grayscale: 0 } },
  { label: 'Doc Clear', settings: { brightness: 112, contrast: 138, saturate: 95, grayscale: 0 } },
  { label: 'Crisp B&W', settings: { brightness: 118, contrast: 175, saturate: 0, grayscale: 100 } },
  { label: 'Color Boost', settings: { brightness: 105, contrast: 122, saturate: 135, grayscale: 0 } }
];

const buildEnhanceFilter = (s) =>
  `brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturate}%) grayscale(${s.grayscale}%)`;

const MAX_QUEUE_FILES = 30;

const SIGNATURE_PRESETS = [
  {
    label: 'Auto Clean (Keep Ink)',
    settings: { paperClean: 58, inkDarkness: 65, inkMode: 'original' }
  },
  {
    label: 'Exam Pure Black',
    settings: { paperClean: 62, inkDarkness: 78, inkMode: 'black' }
  },
  {
    label: 'Faint Pen Boost',
    settings: { paperClean: 68, inkDarkness: 90, inkMode: 'black' }
  },
  {
    label: 'Heavy Shadow Fix',
    settings: { paperClean: 74, inkDarkness: 72, inkMode: 'original' }
  }
];

// Pixel-level illumination flattening + soft anti-aliased paper whitening for signatures
const renderSignatureCleanedCanvas = (img, settings, targetCanvas = null, maxPreviewDim = 0) => {
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (maxPreviewDim > 0 && Math.max(w, h) > maxPreviewDim) {
    const ratio = maxPreviewDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * ratio));
    h = Math.max(1, Math.round(h * ratio));
  }

  const canvas = targetCanvas || document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  // Estimate uneven paper lighting via a smooth downscaled background map
  const bgW = Math.max(8, Math.min(48, Math.round(w / 14)));
  const bgH = Math.max(8, Math.min(48, Math.round(h / 14)));
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = bgW;
  smallCanvas.height = bgH;
  const smallCtx = smallCanvas.getContext('2d', { willReadFrequently: true });
  smallCtx.drawImage(canvas, 0, 0, bgW, bgH);

  // Morphological dilation-like brightening on the tiny map so dark ink strokes don't pull down paper luminance
  const smallImg = smallCtx.getImageData(0, 0, bgW, bgH);
  const sData = smallImg.data;
  const dilated = new Uint8ClampedArray(sData.length);
  for (let y = 0; y < bgH; y++) {
    for (let x = 0; x < bgW; x++) {
      let maxR = 0, maxG = 0, maxB = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = Math.max(0, Math.min(bgH - 1, y + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.max(0, Math.min(bgW - 1, x + dx));
          const idx = (ny * bgW + nx) * 4;
          if (sData[idx] > maxR) maxR = sData[idx];
          if (sData[idx + 1] > maxG) maxG = sData[idx + 1];
          if (sData[idx + 2] > maxB) maxB = sData[idx + 2];
        }
      }
      const outIdx = (y * bgW + x) * 4;
      dilated[outIdx] = Math.max(120, maxR);
      dilated[outIdx + 1] = Math.max(120, maxG);
      dilated[outIdx + 2] = Math.max(120, maxB);
      dilated[outIdx + 3] = 255;
    }
  }
  smallImg.data.set(dilated);
  smallCtx.putImageData(smallImg, 0, 0);

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true });
  bgCtx.imageSmoothingEnabled = true;
  bgCtx.imageSmoothingQuality = 'high';
  bgCtx.drawImage(smallCanvas, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const bgData = bgCtx.getImageData(0, 0, w, h).data;
  const px = imgData.data;

  // Map UI sliders (0..100) to white cutoff and ink darkening gamma
  const paperClean = Math.max(0, Math.min(100, settings.paperClean ?? 58));
  const inkDarkness = Math.max(0, Math.min(100, settings.inkDarkness ?? 65));
  const pureBlack = settings.inkMode === 'black';

  // White point drops as paperClean rises (higher = aggressively removes darker paper shadows)
  const whitePoint = 248 - paperClean * 0.92; // ~156..248
  const softBand = 28;
  const darkGamma = 1 + (inkDarkness / 100) * 1.9; // 1.0..2.9

  for (let i = 0; i < px.length; i += 4) {
    // Flatten uneven lighting by normalizing against local paper background
    const bgR = bgData[i] || 255;
    const bgG = bgData[i + 1] || 255;
    const bgB = bgData[i + 2] || 255;

    const nr = Math.min(255, (px[i] / bgR) * 255);
    const ng = Math.min(255, (px[i + 1] / bgG) * 255);
    const nb = Math.min(255, (px[i + 2] / bgB) * 255);

    const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;

    if (lum >= whitePoint) {
      px[i] = 255;
      px[i + 1] = 255;
      px[i + 2] = 255;
      px[i + 3] = 255;
    } else {
      // Smooth anti-aliased blend near paper threshold so pen edges stay crisp
      const t = Math.max(0, Math.min(1, (whitePoint - lum) / softBand));
      const inkWeight = t * t * (3 - 2 * t); // smoothstep

      // Darken normalized ink channels
      const dr = 255 * Math.pow(nr / 255, darkGamma);
      const dg = 255 * Math.pow(ng / 255, darkGamma);
      const db = 255 * Math.pow(nb / 255, darkGamma);

      if (pureBlack) {
        const gray = 255 * Math.pow(lum / 255, darkGamma * 1.15);
        const finalGray = Math.round(255 - inkWeight * (255 - gray));
        px[i] = finalGray;
        px[i + 1] = finalGray;
        px[i + 2] = finalGray;
      } else {
        // Gently boost ink chroma slightly so blue ballpoint stays vibrant on white paper
        const dLum = 0.299 * dr + 0.587 * dg + 0.114 * db;
        const satBoost = 1.25;
        const sr = Math.max(0, Math.min(255, dLum + (dr - dLum) * satBoost));
        const sg = Math.max(0, Math.min(255, dLum + (dg - dLum) * satBoost));
        const sb = Math.max(0, Math.min(255, dLum + (db - dLum) * satBoost));
        px[i] = Math.round(255 - inkWeight * (255 - sr));
        px[i + 1] = Math.round(255 - inkWeight * (255 - sg));
        px[i + 2] = Math.round(255 - inkWeight * (255 - sb));
      }
      px[i + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  clearCanvas(smallCanvas);
  clearCanvas(bgCanvas);
  return canvas;
};

const parsePageRangeString = (str, totalPages) => {
  const result = new Set();
  (str || '').split(',').forEach((part) => {
    const trimmed = part.trim();
    if (!trimmed) return;
    if (trimmed.includes('-')) {
      const [aStr, bStr] = trimmed.split('-');
      const a = parseInt(aStr, 10);
      const b = parseInt(bStr, 10);
      if (!Number.isNaN(a) && !Number.isNaN(b)) {
        const start = Math.max(1, Math.min(a, b));
        const end = Math.min(totalPages, Math.max(a, b));
        for (let p = start; p <= end; p++) result.add(p);
      }
    } else {
      const p = parseInt(trimmed, 10);
      if (!Number.isNaN(p) && p >= 1 && p <= totalPages) result.add(p);
    }
  });
  return Array.from(result).sort((x, y) => x - y);
};

const stripExt = (name) => (name || '').replace(/\.[^/.]+$/, '');

const stripKnownExt = (name) =>
  (name || '').replace(/\.(pdf|jpe?g|png|webp|zip)$/i, '');

const sanitizeFilename = (name) =>
  stripKnownExt(
    (name || '')
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  ).trim();

// Force application/octet-stream on download so Android Chrome & WhatsApp
// obey the exact .jpg filename instead of auto-appending .jpeg
const triggerExactDownload = (blob, fileName) => {
  const exactBlob = new Blob([blob], { type: 'application/octet-stream' });
  const dlUrl = URL.createObjectURL(exactBlob);
  const link = document.createElement('a');
  link.href = dlUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
};

const formatBytes = (bytes) => {
  if (!bytes && bytes !== 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

const loadImageElement = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });

const canvasToBlob = (canvas, mimeType, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas encoding failed.'))),
      mimeType,
      quality
    );
  });

const drawWhiteBackedCanvas = (source, width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
};

const drawTransparentCanvas = (source, width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
};

const clearCanvas = (canvas) => {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
};

// Smart binary-search compression with a STRICT <= targetBytes ceiling
const compressCanvasToTarget = async (sourceCanvas, format, targetBytes) => {
  const isPng = format === 'png';
  const mimeType = isPng ? 'image/png' : 'image/jpeg';
  // Keep a small safety margin so rounding never displays 80.1 KB for an 80 KB limit
  const strictLimit = Math.max(512, Math.floor(targetBytes) - 256);

  if (isPng) {
    let bestBlob = await canvasToBlob(sourceCanvas, mimeType);
    if (bestBlob.size <= strictLimit) return bestBlob;

    let scale = 0.85;
    while (bestBlob.size > strictLimit && scale >= 0.05) {
      const nextW = Math.max(16, Math.round(sourceCanvas.width * scale));
      const nextH = Math.max(16, Math.round(sourceCanvas.height * scale));
      const scaled = drawTransparentCanvas(sourceCanvas, nextW, nextH);
      bestBlob = await canvasToBlob(scaled, mimeType);
      clearCanvas(scaled);
      scale *= 0.8;
    }
    return bestBlob;
  }

  // JPEG / JPG: binary search quality between 0.05 and 0.94 to stay strictly <= strictLimit
  let workCanvas = sourceCanvas;
  let ownsWorkCanvas = false;

  const tryQualitySearch = async (canvas) => {
    const highBlob = await canvasToBlob(canvas, mimeType, 0.94);
    if (highBlob.size <= strictLimit) return highBlob;

    let low = 0.05;
    let high = 0.94;
    let best = null;

    for (let step = 0; step < 7; step++) {
      const mid = (low + high) / 2;
      const candidate = await canvasToBlob(canvas, mimeType, mid);
      if (candidate.size <= strictLimit) {
        best = candidate;
        low = mid;
      } else {
        high = mid;
      }
    }
    return best || (await canvasToBlob(canvas, mimeType, 0.05));
  };

  let resultBlob = await tryQualitySearch(workCanvas);

  // If even low JPEG quality exceeds strictLimit, step down dimensions smoothly until strictly under
  let scale = 0.82;
  while (resultBlob.size > strictLimit && scale >= 0.05) {
    if (ownsWorkCanvas) clearCanvas(workCanvas);
    const nextW = Math.max(16, Math.round(sourceCanvas.width * scale));
    const nextH = Math.max(16, Math.round(sourceCanvas.height * scale));
    workCanvas = drawWhiteBackedCanvas(sourceCanvas, nextW, nextH);
    ownsWorkCanvas = true;
    resultBlob = await tryQualitySearch(workCanvas);
    scale *= 0.82;
  }

  if (ownsWorkCanvas) clearCanvas(workCanvas);
  return resultBlob;
};

const buildPdfFromCanvases = async (renderedPages, targetBytes, label, onProgress) => {
  const totalPages = renderedPages.length;
  // Hard ceiling strictly below targetKb * 1024 so output never exceeds the user's limit
  const hardLimit = Math.max(2048, Math.floor(targetBytes) - 256);
  const estOverhead = 2600 + totalPages * 650;
  let perPageBudget = Math.max(1024, Math.floor((hardLimit - estOverhead) / totalPages));

  let bestBytes = null;

  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const pdfDoc = await PDFDocument.create();
      let totalJpgBytes = 0;

      for (let i = 0; i < totalPages; i++) {
        const passTag = attempt > 0 ? ` · Fine-tuning pass ${attempt + 1}` : '';
        onProgress(
          `Compressing ${label}${totalPages > 1 ? ` (${i + 1}/${totalPages})` : ''}${passTag}...`
        );
        const { canvas, widthPt, heightPt } = renderedPages[i];
        const jpgBlob = await compressCanvasToTarget(canvas, 'jpg', perPageBudget);
        const jpgBytes = await jpgBlob.arrayBuffer();
        totalJpgBytes += jpgBytes.byteLength;

        const embedded = await pdfDoc.embedJpg(jpgBytes);

        let pageW = widthPt;
        let pageH = heightPt;
        if (pageW > 842 || pageH > 1191) {
          const fitScale = Math.min(595.28 / pageW, 841.89 / pageH);
          pageW = pageW * fitScale;
          pageH = pageH * fitScale;
        }

        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
      }

      const pdfBytes = await pdfDoc.save();
      if (!bestBytes || pdfBytes.length < bestBytes.length) {
        bestBytes = pdfBytes;
      }

      if (pdfBytes.length <= hardLimit) {
        return new Blob([pdfBytes], { type: 'application/pdf' });
      }

      // Measure real PDF container overhead and tighten per-page image budget for next pass
      const actualOverhead = Math.max(0, pdfBytes.length - totalJpgBytes);
      const availableForImages = Math.max(
        totalPages * 512,
        hardLimit - actualOverhead - 512
      );
      const nextBudget = Math.max(512, Math.floor((availableForImages / totalPages) * 0.94));
      if (nextBudget >= perPageBudget) {
        perPageBudget = Math.max(512, Math.floor(perPageBudget * 0.8));
      } else {
        perPageBudget = nextBudget;
      }
    }

    return new Blob([bestBytes], { type: 'application/pdf' });
  } finally {
    renderedPages.forEach(({ canvas }) => clearCanvas(canvas));
  }
};

const buildCenteredCropRect = (ratio, imgW, imgH) => {
  if (!ratio || !imgW || !imgH) return { x: 8, y: 8, w: 84, h: 84 };
  const k = ratio * (imgH / imgW);
  let w, h;
  if (k <= 1) {
    h = 84;
    w = h * k;
  } else {
    w = 84;
    h = w / k;
  }
  return { x: (100 - w) / 2, y: (100 - h) / 2, w, h };
};

export default function Compressor() {
  const [files, setFiles] = useState([]);
  const [selectedFileId, setSelectedFileId] = useState(null);
  const [targetKb, setTargetKb] = useState(150);
  const [outputFormat, setOutputFormat] = useState('same');
  const [mergeToSinglePdf, setMergeToSinglePdf] = useState(false);
  const [combinedName, setCombinedName] = useState('');
  const [pdfJsLoaded, setPdfJsLoaded] = useState(false);

  const [editingFileId, setEditingFileId] = useState(null);
  const [editingName, setEditingName] = useState('');

  const [isProcessing, setIsProcessing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [resultItems, setResultItems] = useState([]);
  const [editingResultId, setEditingResultId] = useState(null);
  const [editingResultValue, setEditingResultValue] = useState('');
  const [error, setError] = useState('');

  // Zoom Lightbox State (Cursor-anchored wheel zoom, pan & pinch)
  const [zoomTarget, setZoomTarget] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [zoomPan, setZoomPan] = useState({ x: 0, y: 0 });
  const [isZoomPanning, setIsZoomPanning] = useState(false);
  const [zoomImgSrc, setZoomImgSrc] = useState(null);
  const [zoomLoading, setZoomLoading] = useState(false);
  const [zoomPage, setZoomPage] = useState(1);
  const [zoomTotalPages, setZoomTotalPages] = useState(1);
  const zoomViewportRef = useRef(null);
  const zoomTransformRef = useRef({ scale: 1, x: 0, y: 0 });
  const zoomPanDragRef = useRef(null);
  const zoomPinchRef = useRef(null);

  // Image Crop Modal State
  const [cropModalItem, setCropModalItem] = useState(null);
  const [cropSourceUrl, setCropSourceUrl] = useState(null);
  const [cropImgDims, setCropImgDims] = useState({ w: 1, h: 1 });
  const [cropAspect, setCropAspect] = useState(null);
  const [cropRect, setCropRect] = useState({ x: 8, y: 8, w: 84, h: 84 });
  const [isApplyingCrop, setIsApplyingCrop] = useState(false);
  const cropStageRef = useRef(null);
  const cropDragRef = useRef(null);

  // Document Enhancer Modal State (images only, 100% browser-side)
  const [enhanceModalItem, setEnhanceModalItem] = useState(null);
  const [enhanceSourceUrl, setEnhanceSourceUrl] = useState(null);
  const [enhanceSettings, setEnhanceSettings] = useState(ENHANCE_PRESETS[0].settings);
  const [isApplyingEnhance, setIsApplyingEnhance] = useState(false);

  // Signature Cleaner Modal State (images only, 100% browser-side)
  const [sigModalItem, setSigModalItem] = useState(null);
  const [sigSourceUrl, setSigSourceUrl] = useState(null);
  const [sigSourceImg, setSigSourceImg] = useState(null);
  const [sigSettings, setSigSettings] = useState(SIGNATURE_PRESETS[0].settings);
  const [sigCompareOriginal, setSigCompareOriginal] = useState(false);
  const [isApplyingSig, setIsApplyingSig] = useState(false);
  const sigPreviewCanvasRef = useRef(null);

  // PDF Page Picker / Extractor Modal State (keep pages in PDF or extract as JPGs)
  const [pageModalItem, setPageModalItem] = useState(null);
  const [pageThumbs, setPageThumbs] = useState([]);
  const [pageThumbsLoading, setPageThumbsLoading] = useState(false);
  const [pageDraftSelection, setPageDraftSelection] = useState([]);
  const [pageRangeInput, setPageRangeInput] = useState('');
  const [isExtractingJpgs, setIsExtractingJpgs] = useState(false);
  const [extractProgress, setExtractProgress] = useState('');

  const filesRef = useRef(files);
  filesRef.current = files;
  const resultsRef = useRef(resultItems);
  resultsRef.current = resultItems;
  const pendingPdfThumbsRef = useRef(new Set());

  useEffect(() => {
    if (window.pdfjsLib) {
      setPdfJsLoaded(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.async = true;
    script.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      setPdfJsLoaded(true);
    };
    document.body.appendChild(script);

    return () => {
      filesRef.current.forEach((item) => {
        if (item.previewUrl && !item.isDataUrl) URL.revokeObjectURL(item.previewUrl);
      });
      resultsRef.current.forEach((res) => {
        if (res.url) URL.revokeObjectURL(res.url);
      });
    };
  }, []);

  const applyZoomTransform = useCallback((nextScale, nextX = 0, nextY = 0) => {
    const clamped = Math.max(0.5, Math.min(6, Number(nextScale.toFixed(3))));
    const finalX = clamped <= 1 ? 0 : nextX;
    const finalY = clamped <= 1 ? 0 : nextY;
    zoomTransformRef.current = { scale: clamped, x: finalX, y: finalY };
    setZoomLevel(clamped);
    setZoomPan({ x: finalX, y: finalY });
  }, []);

  const zoomAtPoint = useCallback((nextScale, clientX, clientY) => {
    const vp = zoomViewportRef.current;
    const { scale: oldScale, x: oldX, y: oldY } = zoomTransformRef.current;
    const clamped = Math.max(0.5, Math.min(6, Number(nextScale.toFixed(3))));
    if (!vp || clamped <= 1) {
      applyZoomTransform(clamped, 0, 0);
      return;
    }
    const rect = vp.getBoundingClientRect();
    const px = clientX - rect.left - rect.width / 2;
    const py = clientY - rect.top - rect.height / 2;
    const ratio = clamped / oldScale;
    const newX = px - (px - oldX) * ratio;
    const newY = py - (py - oldY) * ratio;
    applyZoomTransform(clamped, newX, newY);
  }, [applyZoomTransform]);

  // Attach non-passive wheel listener for smooth cursor-anchored zoom in Lightbox
  useEffect(() => {
    if (!zoomTarget) return;
    const vp = zoomViewportRef.current;
    if (!vp) return;
    const onWheel = (e) => {
      e.preventDefault();
      const { scale } = zoomTransformRef.current;
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      zoomAtPoint(scale * factor, e.clientX, e.clientY);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [zoomTarget, zoomImgSrc, zoomAtPoint]);

  // Close modals with Escape key + Zoom Lightbox keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (zoomTarget) setZoomTarget(null);
        else if (cropModalItem && !isApplyingCrop) closeCropModal();
        else if (enhanceModalItem && !isApplyingEnhance) closeEnhanceModal();
        else if (sigModalItem && !isApplyingSig) closeSigModal();
        else if (pageModalItem && !isExtractingJpgs) closePageModal();
      } else if (zoomTarget) {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          applyZoomTransform(zoomTransformRef.current.scale * 1.25, zoomTransformRef.current.x, zoomTransformRef.current.y);
        } else if (e.key === '-') {
          e.preventDefault();
          applyZoomTransform(zoomTransformRef.current.scale / 1.25, zoomTransformRef.current.x, zoomTransformRef.current.y);
        } else if (e.key === '0') {
          e.preventDefault();
          applyZoomTransform(1, 0, 0);
        } else if (e.key === 'ArrowLeft' && zoomTotalPages > 1 && !zoomLoading) {
          setZoomPage((p) => Math.max(1, p - 1));
        } else if (e.key === 'ArrowRight' && zoomTotalPages > 1 && !zoomLoading) {
          setZoomPage((p) => Math.min(zoomTotalPages, p + 1));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomTarget, zoomTotalPages, zoomLoading, applyZoomTransform, cropModalItem, isApplyingCrop, enhanceModalItem, isApplyingEnhance, sigModalItem, isApplyingSig, pageModalItem, isExtractingJpgs]);

  // Live canvas preview update for Signature Cleaner modal
  useEffect(() => {
    if (!sigModalItem || !sigSourceImg || !sigPreviewCanvasRef.current) return;
    if (sigCompareOriginal) {
      const canvas = sigPreviewCanvasRef.current;
      let w = sigSourceImg.naturalWidth || sigSourceImg.width;
      let h = sigSourceImg.naturalHeight || sigSourceImg.height;
      if (Math.max(w, h) > 900) {
        const ratio = 900 / Math.max(w, h);
        w = Math.max(1, Math.round(w * ratio));
        h = Math.max(1, Math.round(h * ratio));
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(sigSourceImg, 0, 0, w, h);
    } else {
      renderSignatureCleanedCanvas(sigSourceImg, sigSettings, sigPreviewCanvasRef.current, 900);
    }
  }, [sigModalItem, sigSourceImg, sigSettings, sigCompareOriginal]);

  // Render high-res preview inside Zoom Lightbox (for both images & PDFs)
  useEffect(() => {
    if (!zoomTarget) {
      setZoomImgSrc(null);
      setZoomLoading(false);
      setZoomTotalPages(1);
      return;
    }

    if (!zoomTarget.pdfSource) {
      setZoomImgSrc(zoomTarget.src);
      setZoomLoading(false);
      setZoomTotalPages(1);
      return;
    }

    let cancelled = false;
    const renderPdfPageForZoom = async () => {
      if (!window.pdfjsLib) return;
      setZoomLoading(true);
      try {
        const buffer = await zoomTarget.pdfSource.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
        if (cancelled) return;
        setZoomTotalPages(pdf.numPages);
        const safePage = Math.max(1, Math.min(zoomPage, pdf.numPages));
        const page = await pdf.getPage(safePage);
        const viewport = page.getViewport({ scale: 1.8 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        clearCanvas(canvas);
        if (!cancelled) setZoomImgSrc(dataUrl);
      } catch (err) {
        console.error('Zoom PDF render failed:', err);
      } finally {
        if (!cancelled) setZoomLoading(false);
      }
    };

    renderPdfPageForZoom();
    return () => {
      cancelled = true;
    };
  }, [zoomTarget, zoomPage]);

  const openZoomModal = ({ title, subtitle, src, pdfSource = null }) => {
    applyZoomTransform(1, 0, 0);
    setZoomPage(1);
    setZoomTotalPages(1);
    setZoomTarget({ title, subtitle, src, pdfSource });
  };

  const handleZoomPointerDown = (e) => {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    if (zoomTransformRef.current.scale <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsZoomPanning(true);
    zoomPanDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: zoomTransformRef.current.x,
      originY: zoomTransformRef.current.y
    };
  };

  const handleZoomPointerMove = (e) => {
    const drag = zoomPanDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    applyZoomTransform(zoomTransformRef.current.scale, drag.originX + dx, drag.originY + dy);
  };

  const handleZoomPointerUp = (e) => {
    if (zoomPanDragRef.current && zoomPanDragRef.current.pointerId === e.pointerId) {
      zoomPanDragRef.current = null;
      setIsZoomPanning(false);
    }
  };

  const handleZoomDoubleClick = (e) => {
    if (zoomTransformRef.current.scale > 1.05) {
      applyZoomTransform(1, 0, 0);
    } else {
      zoomAtPoint(2.5, e.clientX, e.clientY);
    }
  };

  const handleZoomTouchStart = (e) => {
    if (e.touches.length === 2) {
      const [t1, t2] = e.touches;
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      zoomPinchRef.current = {
        startDist: Math.max(1, dist),
        startScale: zoomTransformRef.current.scale
      };
      zoomPanDragRef.current = null;
      setIsZoomPanning(false);
    }
  };

  const handleZoomTouchMove = (e) => {
    if (e.touches.length === 2 && zoomPinchRef.current) {
      e.preventDefault();
      const [t1, t2] = e.touches;
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      const nextScale = zoomPinchRef.current.startScale * (dist / zoomPinchRef.current.startDist);
      zoomAtPoint(nextScale, midX, midY);
    }
  };

  const handleZoomTouchEnd = (e) => {
    if (e.touches.length < 2) {
      zoomPinchRef.current = null;
    }
  };

  const openCropModal = (item) => {
    if (item.isPdf) return;
    const baseFile = item.originalFile || item.file;
    const url = URL.createObjectURL(baseFile);
    setCropSourceUrl(url);
    setCropModalItem(item);
    setCropAspect(null);
    setCropRect({ x: 8, y: 8, w: 84, h: 84 });
  };

  const closeCropModal = () => {
    if (cropSourceUrl) URL.revokeObjectURL(cropSourceUrl);
    setCropSourceUrl(null);
    setCropModalItem(null);
    cropDragRef.current = null;
  };

  const handleCropPointerDown = (e, mode) => {
    e.preventDefault();
    e.stopPropagation();
    if (!cropStageRef.current) return;
    const rect = cropStageRef.current.getBoundingClientRect();
    cropDragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      stageW: rect.width,
      stageH: rect.height,
      startRect: { ...cropRect }
    };

    const onMove = (moveEvent) => {
      const drag = cropDragRef.current;
      if (!drag) return;
      const dxPct = ((moveEvent.clientX - drag.startX) / drag.stageW) * 100;
      const dyPct = ((moveEvent.clientY - drag.startY) / drag.stageH) * 100;
      const s = drag.startRect;
      const minSize = 8;

      if (drag.mode === 'move') {
        const nextX = Math.max(0, Math.min(100 - s.w, s.x + dxPct));
        const nextY = Math.max(0, Math.min(100 - s.h, s.y + dyPct));
        setCropRect({ x: nextX, y: nextY, w: s.w, h: s.h });
        return;
      }

      const k = cropAspect ? cropAspect * (cropImgDims.h / cropImgDims.w) : null;
      let { x, y, w, h } = s;

      if (!k) {
        if (drag.mode.includes('e')) {
          w = Math.max(minSize, Math.min(100 - s.x, s.w + dxPct));
        }
        if (drag.mode.includes('s')) {
          h = Math.max(minSize, Math.min(100 - s.y, s.h + dyPct));
        }
        if (drag.mode.includes('w')) {
          const maxLeft = s.x + s.w - minSize;
          x = Math.max(0, Math.min(maxLeft, s.x + dxPct));
          w = s.x + s.w - x;
        }
        if (drag.mode.includes('n')) {
          const maxTop = s.y + s.h - minSize;
          y = Math.max(0, Math.min(maxTop, s.y + dyPct));
          h = s.y + s.h - y;
        }
        setCropRect({ x, y, w, h });
      } else {
        // Aspect-locked resize from each corner
        if (drag.mode === 'se') {
          let newW = Math.max(minSize, Math.min(100 - s.x, s.w + dxPct));
          let newH = newW / k;
          if (s.y + newH > 100) {
            newH = 100 - s.y;
            newW = newH * k;
          }
          if (newH < minSize) {
            newH = minSize;
            newW = newH * k;
          }
          setCropRect({ x: s.x, y: s.y, w: newW, h: newH });
        } else if (drag.mode === 'sw') {
          const right = s.x + s.w;
          let newW = Math.max(minSize, Math.min(right, s.w - dxPct));
          let newH = newW / k;
          if (s.y + newH > 100) {
            newH = 100 - s.y;
            newW = newH * k;
          }
          if (newH < minSize) {
            newH = minSize;
            newW = newH * k;
          }
          setCropRect({ x: right - newW, y: s.y, w: newW, h: newH });
        } else if (drag.mode === 'ne') {
          const bottom = s.y + s.h;
          let newW = Math.max(minSize, Math.min(100 - s.x, s.w + dxPct));
          let newH = newW / k;
          if (bottom - newH < 0) {
            newH = bottom;
            newW = newH * k;
          }
          if (newH < minSize) {
            newH = minSize;
            newW = newH * k;
          }
          setCropRect({ x: s.x, y: bottom - newH, w: newW, h: newH });
        } else if (drag.mode === 'nw') {
          const right = s.x + s.w;
          const bottom = s.y + s.h;
          let newW = Math.max(minSize, Math.min(right, s.w - dxPct));
          let newH = newW / k;
          if (bottom - newH < 0) {
            newH = bottom;
            newW = newH * k;
          }
          if (newH < minSize) {
            newH = minSize;
            newW = newH * k;
          }
          setCropRect({ x: right - newW, y: bottom - newH, w: newW, h: newH });
        }
      }
    };

    const onUp = () => {
      cropDragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const applyCrop = async () => {
    if (!cropModalItem || !cropSourceUrl) return;
    setIsApplyingCrop(true);
    try {
      const img = await loadImageElement(cropSourceUrl);
      const sx = Math.max(0, Math.round((cropRect.x / 100) * img.width));
      const sy = Math.max(0, Math.round((cropRect.y / 100) * img.height));
      const sw = Math.max(1, Math.min(img.width - sx, Math.round((cropRect.w / 100) * img.width)));
      const sh = Math.max(1, Math.min(img.height - sy, Math.round((cropRect.h / 100) * img.height)));

      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      const isPng = cropModalItem.file.type === 'image/png' || cropModalItem.file.name.toLowerCase().endsWith('.png');
      if (!isPng) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, sw, sh);
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const mimeType = isPng ? 'image/png' : 'image/jpeg';
      const croppedBlob = await canvasToBlob(canvas, mimeType, 0.95);
      clearCanvas(canvas);

      const croppedFile = new File([croppedBlob], cropModalItem.file.name, { type: mimeType });
      const newPreviewUrl = URL.createObjectURL(croppedFile);

      setFiles((prev) =>
        prev.map((f) => {
          if (f.id !== cropModalItem.id) return f;
          if (f.previewUrl && !f.isDataUrl) URL.revokeObjectURL(f.previewUrl);
          return {
            ...f,
            originalFile: f.originalFile || f.file,
            file: croppedFile,
            previewUrl: newPreviewUrl,
            isDataUrl: false,
            isCropped: true
          };
        })
      );
      clearResults();
      closeCropModal();
    } catch (err) {
      console.error('Crop failed:', err);
      setError('Could not crop image. Please try again.');
    } finally {
      setIsApplyingCrop(false);
    }
  };

  const resetCropForItem = () => {
    if (!cropModalItem?.originalFile) {
      setCropAspect(null);
      setCropRect({ x: 0, y: 0, w: 100, h: 100 });
      return;
    }
    const orig = cropModalItem.originalFile;
    const restoredUrl = URL.createObjectURL(orig);
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== cropModalItem.id) return f;
        if (f.previewUrl && !f.isDataUrl) URL.revokeObjectURL(f.previewUrl);
        return {
          ...f,
          file: orig,
          previewUrl: restoredUrl,
          isDataUrl: false,
          isCropped: false,
          isEnhanced: false,
          isSignatureCleaned: false
        };
      })
    );
    clearResults();
    closeCropModal();
  };

  // Document Enhancer Modal Handlers
  const openEnhanceModal = (item) => {
    if (item.isPdf) return;
    const url = URL.createObjectURL(item.file);
    setEnhanceSourceUrl(url);
    setEnhanceModalItem(item);
    setEnhanceSettings(ENHANCE_PRESETS[0].settings);
  };

  const closeEnhanceModal = () => {
    if (enhanceSourceUrl) URL.revokeObjectURL(enhanceSourceUrl);
    setEnhanceSourceUrl(null);
    setEnhanceModalItem(null);
  };

  const applyEnhance = async () => {
    if (!enhanceModalItem || !enhanceSourceUrl) return;
    setIsApplyingEnhance(true);
    try {
      const img = await loadImageElement(enhanceSourceUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      const isPng =
        enhanceModalItem.file.type === 'image/png' ||
        enhanceModalItem.file.name.toLowerCase().endsWith('.png');
      if (!isPng) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.filter = buildEnhanceFilter(enhanceSettings);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.filter = 'none';

      const mimeType = isPng ? 'image/png' : 'image/jpeg';
      const enhancedBlob = await canvasToBlob(canvas, mimeType, 0.95);
      clearCanvas(canvas);

      const enhancedFile = new File([enhancedBlob], enhanceModalItem.file.name, { type: mimeType });
      const newPreviewUrl = URL.createObjectURL(enhancedFile);

      setFiles((prev) =>
        prev.map((f) => {
          if (f.id !== enhanceModalItem.id) return f;
          if (f.previewUrl && !f.isDataUrl) URL.revokeObjectURL(f.previewUrl);
          return {
            ...f,
            originalFile: f.originalFile || f.file,
            file: enhancedFile,
            previewUrl: newPreviewUrl,
            isDataUrl: false,
            isEnhanced: true
          };
        })
      );
      clearResults();
      closeEnhanceModal();
    } catch (err) {
      console.error('Enhance failed:', err);
      setError('Could not enhance image. Please try again.');
    } finally {
      setIsApplyingEnhance(false);
    }
  };

  const resetEnhanceForItem = () => {
    if (!enhanceModalItem?.originalFile) {
      setEnhanceSettings(ENHANCE_PRESETS[0].settings);
      return;
    }
    const orig = enhanceModalItem.originalFile;
    const restoredUrl = URL.createObjectURL(orig);
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== enhanceModalItem.id) return f;
        if (f.previewUrl && !f.isDataUrl) URL.revokeObjectURL(f.previewUrl);
        return {
          ...f,
          file: orig,
          previewUrl: restoredUrl,
          isDataUrl: false,
          isCropped: false,
          isEnhanced: false,
          isSignatureCleaned: false
        };
      })
    );
    clearResults();
    closeEnhanceModal();
  };

  // Signature Cleaner Modal Handlers (100% Browser-Side)
  const openSigModal = async (item) => {
    if (item.isPdf) return;
    const url = URL.createObjectURL(item.file);
    setSigSourceUrl(url);
    setSigSourceImg(null);
    setSigModalItem(item);
    setSigSettings(SIGNATURE_PRESETS[0].settings);
    setSigCompareOriginal(false);
    try {
      const img = await loadImageElement(url);
      setSigSourceImg(img);
    } catch (err) {
      console.error('Failed to load signature image:', err);
      setError('Could not load image for signature cleaning.');
      URL.revokeObjectURL(url);
      setSigSourceUrl(null);
      setSigModalItem(null);
    }
  };

  const closeSigModal = () => {
    const oldUrl = sigSourceUrl;
    if (oldUrl) setTimeout(() => URL.revokeObjectURL(oldUrl), 1500);
    setSigSourceUrl(null);
    setSigSourceImg(null);
    setSigModalItem(null);
    setSigCompareOriginal(false);
  };

  const applySignatureClean = async () => {
    if (!sigModalItem || !sigSourceImg) return;
    setIsApplyingSig(true);
    try {
      const cleanedCanvas = renderSignatureCleanedCanvas(sigSourceImg, sigSettings);
      const isPng =
        sigModalItem.file.type === 'image/png' ||
        sigModalItem.file.name.toLowerCase().endsWith('.png');
      const mimeType = isPng ? 'image/png' : 'image/jpeg';
      const cleanedBlob = await canvasToBlob(cleanedCanvas, mimeType, 0.94);
      clearCanvas(cleanedCanvas);

      const cleanedFile = new File([cleanedBlob], sigModalItem.file.name, { type: mimeType });
      const newPreviewUrl = URL.createObjectURL(cleanedFile);

      setFiles((prev) =>
        prev.map((f) => {
          if (f.id !== sigModalItem.id) return f;
          if (f.previewUrl && !f.isDataUrl) {
            const stale = f.previewUrl;
            setTimeout(() => URL.revokeObjectURL(stale), 1500);
          }
          return {
            ...f,
            originalFile: f.originalFile || f.file,
            file: cleanedFile,
            previewUrl: newPreviewUrl,
            isDataUrl: false,
            isSignatureCleaned: true
          };
        })
      );
      clearResults();
      closeSigModal();
    } catch (err) {
      console.error('Signature clean failed:', err);
      setError('Could not clean signature. Please try again.');
    } finally {
      setIsApplyingSig(false);
    }
  };

  const resetSignatureForItem = () => {
    if (!sigModalItem?.originalFile) {
      setSigSettings(SIGNATURE_PRESETS[0].settings);
      setSigCompareOriginal(false);
      return;
    }
    const orig = sigModalItem.originalFile;
    const restoredUrl = URL.createObjectURL(orig);
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== sigModalItem.id) return f;
        if (f.previewUrl && !f.isDataUrl) {
          const stale = f.previewUrl;
          setTimeout(() => URL.revokeObjectURL(stale), 1500);
        }
        return {
          ...f,
          file: orig,
          previewUrl: restoredUrl,
          isDataUrl: false,
          isCropped: false,
          isEnhanced: false,
          isSignatureCleaned: false
        };
      })
    );
    clearResults();
    closeSigModal();
  };

  // PDF Page Picker Modal Handlers
  const openPageModal = async (item) => {
    if (!item.isPdf) return;
    if (!window.pdfjsLib) {
      setError('PDF engine is still loading — please wait a second and tap again.');
      return;
    }
    setError('');
    setPageModalItem(item);
    setPageThumbs([]);
    setPageThumbsLoading(true);
    setPageRangeInput('');

    try {
      const buffer = await item.file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
      const total = pdf.numPages;
      const initialSel =
        item.selectedPages && item.selectedPages.length > 0
          ? item.selectedPages.filter((p) => p >= 1 && p <= total)
          : Array.from({ length: total }, (_, idx) => idx + 1);
      setPageDraftSelection(initialSel);

      const thumbs = [];
      for (let p = 1; p <= total; p++) {
        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale: 0.32 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        clearCanvas(canvas);
        thumbs.push({ pageNum: p, src: dataUrl });
        if (p % 4 === 0 || p === total) {
          setPageThumbs([...thumbs]);
        }
      }
    } catch (err) {
      console.error('Failed to load PDF pages:', err);
      setError('Could not load PDF pages for selection.');
    } finally {
      setPageThumbsLoading(false);
    }
  };

  const closePageModal = () => {
    setPageModalItem(null);
    setPageThumbs([]);
    setPageDraftSelection([]);
    setPageRangeInput('');
  };

  const toggleDraftPage = (pageNum) => {
    setPageDraftSelection((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b)
    );
  };

  const applyPageSelection = () => {
    if (!pageModalItem) return;
    const total = pageModalItem.pageCount || pageThumbs.length;
    const cleaned = pageDraftSelection.filter((p) => p >= 1 && p <= total);
    if (cleaned.length === 0) return;
    const isAll = cleaned.length === total;
    setFiles((prev) =>
      prev.map((f) =>
        f.id === pageModalItem.id
          ? { ...f, pageCount: total, selectedPages: isAll ? null : cleaned }
          : f
      )
    );
    clearResults();
    closePageModal();
  };

  const extractSelectedPagesAsJpgs = async () => {
    if (!pageModalItem || !window.pdfjsLib || pageDraftSelection.length === 0) return;
    const total = pageModalItem.pageCount || pageThumbs.length;
    const cleaned = pageDraftSelection
      .filter((p) => p >= 1 && p <= total)
      .sort((a, b) => a - b);
    if (cleaned.length === 0) return;

    const remainingSlots = Math.max(0, MAX_QUEUE_FILES - filesRef.current.length);
    if (remainingSlots === 0) {
      setError(`Queue is full (${MAX_QUEUE_FILES} files max). Remove a file first to extract pages.`);
      closePageModal();
      return;
    }

    const pagesToExtract = cleaned.slice(0, remainingSlots);
    const wasCapped = cleaned.length > remainingSlots;

    setIsExtractingJpgs(true);
    setExtractProgress(`Extracting 1 of ${pagesToExtract.length}...`);
    setError('');

    try {
      const buffer = await pageModalItem.file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
      const baseName = sanitizeFilename(pageModalItem.customName || pageModalItem.file.name) || 'document';
      const extractedItems = [];

      for (let i = 0; i < pagesToExtract.length; i++) {
        const pageNum = pagesToExtract[i];
        setExtractProgress(`Extracting page ${pageNum} (${i + 1}/${pagesToExtract.length})...`);
        const page = await pdf.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1.0 });
        const maxDim = Math.max(baseViewport.width, baseViewport.height);
        const safeScale = maxDim > 0 ? Math.min(2.0, 2200 / maxDim) : 1.8;
        const viewport = page.getViewport({ scale: Math.max(1.0, safeScale) });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;

        const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
        clearCanvas(canvas);

        const jpgFile = new File([jpgBlob], `${baseName}_p${pageNum}.jpg`, { type: 'image/jpeg' });
        extractedItems.push({
          id: Math.random().toString(36).substring(7),
          file: jpgFile,
          originalFile: null,
          isCropped: false,
          isEnhanced: false,
          isSignatureCleaned: false,
          extractedFromPdf: true,
          pageCount: null,
          selectedPages: null,
          customName: '',
          customKb: '',
          isPdf: false,
          isDataUrl: false,
          previewUrl: URL.createObjectURL(jpgFile)
        });
      }

      if (extractedItems.length > 0) {
        setFiles((prev) => {
          const idx = prev.findIndex((f) => f.id === pageModalItem.id);
          if (idx === -1) return [...prev, ...extractedItems].slice(0, MAX_QUEUE_FILES);
          const next = [...prev];
          next.splice(idx + 1, 0, ...extractedItems);
          return next.slice(0, MAX_QUEUE_FILES);
        });
        setSelectedFileId(extractedItems[0].id);
        clearResults();
        if (wasCapped) {
          setError(`Extracted first ${extractedItems.length} page(s) (queue limit is ${MAX_QUEUE_FILES} files).`);
        }
      }
      closePageModal();
    } catch (err) {
      console.error('Failed to extract PDF pages as JPGs:', err);
      setError('Could not extract PDF pages as JPG images. Please try again.');
    } finally {
      setIsExtractingJpgs(false);
      setExtractProgress('');
    }
  };

  const generatePdfThumbnail = useCallback(async (file, id) => {
    if (!window.pdfjsLib || pendingPdfThumbsRef.current.has(id)) return;
    pendingPdfThumbsRef.current.add(id);
    try {
      const buffer = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 0.45 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      clearCanvas(canvas);
      setFiles((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, previewUrl: dataUrl, isDataUrl: true, pageCount: pdf.numPages } : item
        )
      );
    } catch (err) {
      console.error('PDF preview thumbnail failed:', err);
    } finally {
      pendingPdfThumbsRef.current.delete(id);
    }
  }, []);

  // Generate Page-1 thumbnails for any PDFs added before pdf.js finished loading
  useEffect(() => {
    if (!pdfJsLoaded) return;
    files.forEach((item) => {
      if (item.isPdf && !item.previewUrl) {
        generatePdfThumbnail(item.file, item.id);
      }
    });
  }, [pdfJsLoaded, files, generatePdfThumbnail]);

  const clearResults = useCallback(() => {
    resultsRef.current.forEach((res) => {
      if (res.url) URL.revokeObjectURL(res.url);
    });
    setResultItems([]);
    setEditingResultId(null);
    setEditingResultValue('');
  }, []);

  const onDrop = useCallback((acceptedFiles) => {
    if (!acceptedFiles.length) return;
    setError('');
    clearResults();

    const mapped = acceptedFiles.map((file) => {
      const id = Math.random().toString(36).substring(7);
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      return {
        id,
        file,
        originalFile: null,
        isCropped: false,
        isEnhanced: false,
        isSignatureCleaned: false,
        extractedFromPdf: false,
        pageCount: null,
        selectedPages: null,
        customName: '',
        customKb: '',
        isPdf,
        isDataUrl: false,
        previewUrl: !isPdf && file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      };
    });

    setFiles((prev) => [...prev, ...mapped].slice(0, MAX_QUEUE_FILES));
    setSelectedFileId(mapped[mapped.length - 1].id);
  }, [clearResults]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp'],
      'application/pdf': ['.pdf']
    },
    maxFiles: 20,
    disabled: isProcessing
  });

  const startRenamingFile = (item) => {
    setEditingFileId(item.id);
    setEditingName(item.customName || stripExt(item.file.name));
  };

  const commitRenameFile = (id) => {
    const cleaned = sanitizeFilename(editingName);
    setFiles((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const origBase = stripExt(item.file.name);
        const nextCustom = !cleaned || cleaned === `PrepPrint_${origBase}` ? '' : cleaned;
        return { ...item, customName: nextCustom };
      })
    );
    setEditingFileId(null);
    setEditingName('');
  };

  const cancelRenameFile = () => {
    setEditingFileId(null);
    setEditingName('');
  };

  const updateFileTargetKb = (id, value) => {
    setFiles((prev) =>
      prev.map((item) => (item.id === id ? { ...item, customKb: value } : item))
    );
    clearResults();
  };

  const removeFile = (id) => {
    if (editingFileId === id) cancelRenameFile();
    if (selectedFileId === id) setSelectedFileId(null);
    const target = files.find((f) => f.id === id);
    if (target?.previewUrl && !target.isDataUrl) URL.revokeObjectURL(target.previewUrl);
    setFiles((prev) => prev.filter((f) => f.id !== id));
    clearResults();
  };

  const clearAllFiles = () => {
    files.forEach((f) => {
      if (f.previewUrl && !f.isDataUrl) URL.revokeObjectURL(f.previewUrl);
    });
    setFiles([]);
    setSelectedFileId(null);
    setCombinedName('');
    setMergeToSinglePdf(false);
    cancelRenameFile();
    clearResults();
    setError('');
  };

  const startRenamingResult = (res) => {
    setEditingResultId(res.id);
    setEditingResultValue(res.baseName);
  };

  const commitRenameResult = (id) => {
    const cleaned = sanitizeFilename(editingResultValue);
    setResultItems((prev) =>
      prev.map((res) =>
        res.id === id ? { ...res, baseName: cleaned || res.defaultBase } : res
      )
    );
    setEditingResultId(null);
    setEditingResultValue('');
  };

  const cancelRenameResult = () => {
    setEditingResultId(null);
    setEditingResultValue('');
  };

  const resolveFormatForFile = (file) => {
    if (outputFormat !== 'same') return outputFormat;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (ext === 'pdf' || file.type === 'application/pdf') return 'pdf';
    if (ext === 'png') return 'png';
    if (ext === 'jpeg') return 'jpeg';
    return 'jpg';
  };

  const renderFileToCanvases = async (item, wantsTransparentPng, onStep) => {
    if (!item.isPdf) {
      const tempUrl = item.previewUrl || URL.createObjectURL(item.file);
      try {
        const img = await loadImageElement(tempUrl);
        const canvas = wantsTransparentPng
          ? drawTransparentCanvas(img, img.width, img.height)
          : drawWhiteBackedCanvas(img, img.width, img.height);
        return [{ canvas, widthPt: img.width, heightPt: img.height }];
      } finally {
        if (!item.previewUrl) URL.revokeObjectURL(tempUrl);
      }
    }

    if (!window.pdfjsLib) {
      throw new Error('PDF engine is still loading. Please wait 2 seconds and try again.');
    }

    const arrayBuffer = await item.file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages = [];
    const pageList =
      item.selectedPages && item.selectedPages.length > 0
        ? item.selectedPages.filter((p) => p >= 1 && p <= pdf.numPages)
        : Array.from({ length: pdf.numPages }, (_, idx) => idx + 1);

    for (let idx = 0; idx < pageList.length; idx++) {
      const p = pageList[idx];
      onStep(`Reading ${item.file.name} (Page ${p} · ${idx + 1}/${pageList.length})...`);
      const page = await pdf.getPage(p);
      const baseViewport = page.getViewport({ scale: 1.0 });
      const renderViewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(renderViewport.width);
      canvas.height = Math.round(renderViewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;
      pages.push({ canvas, widthPt: baseViewport.width, heightPt: baseViewport.height });
    }
    return pages;
  };

  const canMergeToPdf =
    files.length > 1 &&
    (outputFormat === 'pdf' || (outputFormat === 'same' && files.every((f) => f.isPdf)));

  const handleCompress = async () => {
    if (files.length === 0) return;
    if (editingFileId) cancelRenameFile();

    const globalKb = Math.max(10, Number(targetKb) || 150);

    setIsProcessing(true);
    setError('');
    setProgressMsg('Preparing files...');
    clearResults();

    try {
      const generated = [];

      if (canMergeToPdf && mergeToSinglePdf) {
        // Combine all uploaded files into 1 single compressed PDF
        const allRendered = [];
        for (const item of files) {
          const rendered = await renderFileToCanvases(item, false, setProgressMsg);
          allRendered.push(...rendered);
        }

        const mergedBlob = await buildPdfFromCanvases(
          allRendered,
          globalKb * 1024,
          'Merged PDF',
          setProgressMsg
        );
        const defaultBase = `PrepPrint_Compressed_${files.length}files`;
        const chosenBase = sanitizeFilename(combinedName) || defaultBase;

        generated.push({
          id: 'merged-pdf',
          blob: mergedBlob,
          url: URL.createObjectURL(mergedBlob),
          thumbUrl: files[0]?.previewUrl || null,
          baseName: chosenBase,
          defaultBase,
          ext: 'pdf',
          origBytes: files.reduce((sum, f) => sum + f.file.size, 0),
          isImage: false
        });
      } else {
        // Process every uploaded file individually with its own target KB & custom name
        for (let fIdx = 0; fIdx < files.length; fIdx++) {
          const item = files[fIdx];
          const itemKb = Math.max(10, Number(item.customKb) || globalKb);
          const itemTargetBytes = itemKb * 1024;
          const fmt = resolveFormatForFile(item.file);
          const origBase = stripExt(item.file.name);
          const itemCustom = sanitizeFilename(item.customName);
          const itemBase = itemCustom || `PrepPrint_${origBase}`;

          if (fmt === 'pdf') {
            const renderedPages = await renderFileToCanvases(item, false, setProgressMsg);
            const pdfBlob = await buildPdfFromCanvases(
              renderedPages,
              itemTargetBytes,
              itemCustom || origBase,
              setProgressMsg
            );
            generated.push({
              id: `${item.id}-pdf`,
              blob: pdfBlob,
              url: URL.createObjectURL(pdfBlob),
              thumbUrl: item.previewUrl || null,
              baseName: itemBase,
              defaultBase: `PrepPrint_${origBase}`,
              ext: 'pdf',
              origBytes: item.file.size,
              isImage: false
            });
          } else {
            const imgFmt = fmt === 'png' ? 'png' : fmt === 'jpeg' ? 'jpeg' : 'jpg';
            const renderedPages = await renderFileToCanvases(item, imgFmt === 'png', setProgressMsg);

            for (let pIdx = 0; pIdx < renderedPages.length; pIdx++) {
              setProgressMsg(
                `Compressing ${itemCustom || origBase}${renderedPages.length > 1 ? ` (Page ${pIdx + 1})` : ''}...`
              );
              const { canvas } = renderedPages[pIdx];
              const imgBlob = await compressCanvasToTarget(canvas, imgFmt, itemTargetBytes);
              clearCanvas(canvas);

              const suffix = renderedPages.length > 1 ? `_page${pIdx + 1}` : '';
              generated.push({
                id: `${item.id}-p${pIdx}`,
                blob: imgBlob,
                url: URL.createObjectURL(imgBlob),
                thumbUrl: null,
                baseName: `${itemBase}${suffix}`,
                defaultBase: `PrepPrint_${origBase}${suffix}`,
                ext: imgFmt,
                origBytes: renderedPages.length === 1 ? item.file.size : null,
                isImage: true
              });
            }
          }
        }
      }

      setResultItems(generated);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Compression failed. Please try another file or format.');
    } finally {
      setIsProcessing(false);
      setProgressMsg('');
    }
  };

  const handleDownloadAllZip = async () => {
    if (resultItems.length < 2 || isZipping) return;
    setIsZipping(true);
    try {
      const zip = new JSZip();
      const usedNames = new Set();

      resultItems.forEach((res) => {
        const cleanBase = sanitizeFilename(res.baseName) || res.defaultBase || 'PrepPrint_File';
        let fileName = `${cleanBase}.${res.ext}`;
        let counter = 2;
        while (usedNames.has(fileName)) {
          fileName = `${cleanBase}_${counter}.${res.ext}`;
          counter++;
        }
        usedNames.add(fileName);
        zip.file(fileName, res.blob);
      });

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipUrl = URL.createObjectURL(zipBlob);
      const zipBase = sanitizeFilename(combinedName) || 'PrepPrint_Compressed_Files';

      const link = document.createElement('a');
      link.href = zipUrl;
      link.download = `${zipBase}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(zipUrl), 1500);
    } catch (err) {
      console.error(err);
      setError('Could not create ZIP archive. Please download files individually.');
    } finally {
      setIsZipping(false);
    }
  };

  const totalOriginalBytes = files.reduce((sum, f) => sum + f.file.size, 0);
  const totalOutputBytes = resultItems.reduce((sum, r) => sum + r.blob.size, 0);
  const savedPercent =
    resultItems.length > 0 && totalOriginalBytes > 0
      ? Math.round(((totalOriginalBytes - totalOutputBytes) / totalOriginalBytes) * 100)
      : null;

  const activeFile = files.find((f) => f.id === selectedFileId) || files[0] || null;
  const singleResult = resultItems.length === 1 ? resultItems[0] : null;

  const triggerPreviewBoxZoom = () => {
    if (singleResult) {
      const name = `${sanitizeFilename(singleResult.baseName) || singleResult.defaultBase}.${singleResult.ext}`;
      openZoomModal({
        title: name,
        subtitle: `Compressed · ${formatBytes(singleResult.blob.size)}`,
        src: singleResult.isImage ? singleResult.url : singleResult.thumbUrl,
        pdfSource: singleResult.isImage ? null : singleResult.blob
      });
    } else if (activeFile) {
      const name = activeFile.customName
        ? `${activeFile.customName}.${resolveFormatForFile(activeFile.file)}`
        : activeFile.file.name;
      openZoomModal({
        title: name,
        subtitle: `Original · ${formatBytes(activeFile.file.size)}`,
        src: activeFile.previewUrl,
        pdfSource: activeFile.isPdf ? activeFile.file : null
      });
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto mt-8 px-4 pb-12">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight flex items-center justify-center gap-2">
          <Zap className="text-blue-500 w-8 h-8" />
          Compressor &amp; Format Converter
        </h2>
        <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm sm:text-base">
          Shrink, crop &amp; convert between PDF, JPG, JPEG, and PNG instantly in your browser—zero server wait, 100% private.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN: Upload & Controls */}
        <div className="lg:col-span-2 space-y-4">
          <div
            {...getRootProps()}
            className={`h-44 border-2 border-dashed rounded-xl flex flex-col items-center justify-center p-6 cursor-pointer transition-all ${
              isDragActive
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                : 'border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/10 hover:border-blue-500 hover:bg-gray-100 dark:hover:bg-gray-800/40'
            }`}
          >
            <input {...getInputProps()} />
            <UploadCloud className={`w-10 h-10 mb-2 ${isDragActive ? 'text-blue-500' : 'text-gray-400'}`} />
            <p className="font-bold text-gray-700 dark:text-gray-200 text-center">
              Drag &amp; Drop PDF, JPG, JPEG, or PNG
            </p>
            <p className="text-xs text-gray-500 mt-1 text-center">
              Download each file individually or all together as a ZIP / merged PDF
            </p>
          </div>

          {/* 1-Click Exam Form Presets */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-500" />
              Quick Exam Form Presets
            </div>
            <div className="flex flex-wrap gap-2">
              {EXAM_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => {
                    setTargetKb(preset.kb);
                    setOutputFormat(preset.format);
                    clearResults();
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                    Number(targetKb) === preset.kb && outputFormat === preset.format
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-blue-400'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Format & Target KB Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 shadow-sm flex flex-col justify-between">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                Convert Output To
              </label>
              <select
                value={outputFormat}
                disabled={isProcessing}
                onChange={(e) => {
                  setOutputFormat(e.target.value);
                  clearResults();
                }}
                className="w-full px-3 py-2.5 text-sm font-bold border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 rounded-lg text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {OUTPUT_FORMATS.map((fmt) => (
                  <option key={fmt.value} value={fmt.value}>
                    {fmt.label}
                  </option>
                ))}
              </select>
              {outputFormat === 'png' && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1.5">
                  Tip: PNG is lossless—for tiny limits (under 150 KB), JPG stays sharper.
                </p>
              )}
            </div>

            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 shadow-sm flex flex-col justify-between">
              <div className="flex items-center gap-2 mb-2">
                <Settings2 className="w-4 h-4 text-blue-500" />
                <label className="text-xs font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Default Target Max Size
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="10"
                  max="20000"
                  value={targetKb}
                  disabled={isProcessing}
                  onChange={(e) => {
                    setTargetKb(e.target.value);
                    clearResults();
                  }}
                  className="flex-1 px-3 py-2 text-center text-lg font-black border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 rounded-lg text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
                <span className="text-sm font-bold text-gray-500">KB</span>
              </div>
            </div>
          </div>

          {/* Uploaded File Queue */}
          {files.length > 0 && (
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between pb-1 border-b border-gray-100 dark:border-gray-800">
                <span className="text-xs font-bold text-gray-500 uppercase">
                  Selected Files ({files.length}) · {formatBytes(totalOriginalBytes)}
                </span>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={clearAllFiles}
                  className="text-xs font-bold text-red-500 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear All
                </button>
              </div>

              {canMergeToPdf && (
                <div className="flex items-center justify-between gap-2 p-2.5 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-100 dark:border-blue-800/50">
                  <label htmlFor="mergeCompressedPdf" className="flex items-center gap-2 text-xs font-bold text-gray-700 dark:text-gray-200 cursor-pointer">
                    <input
                      id="mergeCompressedPdf"
                      type="checkbox"
                      checked={mergeToSinglePdf}
                      disabled={isProcessing}
                      onChange={(e) => {
                        setMergeToSinglePdf(e.target.checked);
                        clearResults();
                      }}
                      className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                    />
                    <Layers className="w-3.5 h-3.5 text-blue-500" />
                    <span>Merge all into 1 single PDF</span>
                  </label>
                  <span className="text-[11px] text-gray-500 dark:text-gray-400 hidden sm:inline">
                    {mergeToSinglePdf ? 'Combined PDF' : 'Separate downloads'}
                  </span>
                </div>
              )}

              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {files.map((item) => {
                  const isEditingThis = editingFileId === item.id;
                  const isSelected = activeFile?.id === item.id;
                  const targetExt = resolveFormatForFile(item.file);
                  const displayName = item.customName
                    ? `${item.customName}.${targetExt}`
                    : item.file.name;

                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedFileId(item.id)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs border cursor-pointer transition-all ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20'
                          : 'border-transparent bg-gray-50 dark:bg-gray-800/40 hover:border-gray-300 dark:hover:border-gray-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt=""
                            className="w-8 h-8 rounded object-cover border border-gray-200 dark:border-gray-700 bg-white flex-shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 flex items-center justify-center flex-shrink-0">
                            {item.isPdf ? (
                              <FileText className="w-4 h-4 text-blue-500" />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-emerald-500" />
                            )}
                          </div>
                        )}

                        {isEditingThis ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-1.5 flex-1 min-w-0"
                          >
                            <div className="flex items-center flex-1 bg-white dark:bg-gray-900 border border-blue-500 rounded-md overflow-hidden ring-2 ring-blue-500/20">
                              <input
                                type="text"
                                autoFocus
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                onBlur={() => commitRenameFile(item.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitRenameFile(item.id);
                                  if (e.key === 'Escape') cancelRenameFile();
                                }}
                                placeholder={`PrepPrint_${stripExt(item.file.name)}`}
                                className="flex-1 min-w-0 px-2 py-1 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                              />
                              <span className="px-2 py-1 text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-l border-gray-200 dark:border-gray-700 select-none">
                                .{targetExt}
                              </span>
                            </div>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => commitRenameFile(item.id)}
                              title="Save name"
                              className="p-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-col min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-gray-700 dark:text-gray-200 truncate">
                                {displayName}
                              </span>
                              {item.customName && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex-shrink-0">
                                  Renamed
                                </span>
                              )}
                              {item.isCropped && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex-shrink-0">
                                  Cropped
                                </span>
                              )}
                              {item.isEnhanced && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 flex-shrink-0">
                                  Enhanced
                                </span>
                              )}
                              {item.isSignatureCleaned && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex-shrink-0">
                                  Cleaned
                                </span>
                              )}
                              {item.extractedFromPdf && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex-shrink-0">
                                  JPG Page
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-gray-400">
                              {formatBytes(item.file.size)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1 flex-shrink-0"
                      >
                        {item.isPdf && !isEditingThis && (
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => openPageModal(item)}
                            title="Pick PDF pages or extract selected pages as individual JPGs"
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors flex items-center gap-1 ${
                              item.selectedPages
                                ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                                : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                            }`}
                          >
                            <Layers className="w-3 h-3" />
                            {item.selectedPages
                              ? `${item.selectedPages.length}/${item.pageCount || '?'}p`
                              : item.pageCount
                              ? `${item.pageCount}p · Extract JPG`
                              : 'Pages / JPG'}
                          </button>
                        )}
                        {!(canMergeToPdf && mergeToSinglePdf) && !isEditingThis && (
                          <div
                            title="Type custom target size in KB (leave blank to use default)"
                            className="flex items-center bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-md overflow-hidden focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500/30"
                          >
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={item.customKb}
                              disabled={isProcessing}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) =>
                                updateFileTargetKb(
                                  item.id,
                                  e.target.value.replace(/\D/g, '').slice(0, 5)
                                )
                              }
                              placeholder={String(targetKb)}
                              className="w-14 px-1.5 py-0.5 text-[11px] font-bold text-center bg-transparent text-gray-800 dark:text-gray-100 outline-none"
                            />
                            <span className="px-1.5 py-0.5 text-[10px] font-bold text-gray-400 bg-gray-100 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700 select-none">
                              KB
                            </span>
                          </div>
                        )}
                        {!item.isPdf && !isEditingThis && (
                          <>
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() => openSigModal(item)}
                              title="Cleaner (pure white background & crisp ink for docs & signatures)"
                              className="p-1 text-gray-400 hover:text-indigo-500 transition-colors"
                            >
                              <PenTool className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() => openEnhanceModal(item)}
                              title="Enhance document (Doc Clear / B&W / Color Boost)"
                              className="p-1 text-gray-400 hover:text-purple-500 transition-colors"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() => openCropModal(item)}
                              title="Crop image"
                              className="p-1 text-gray-400 hover:text-emerald-500 transition-colors"
                            >
                              <Crop className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {!isEditingThis && (
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => startRenamingFile(item)}
                            title="Rename file"
                            className="p-1 text-gray-400 hover:text-blue-500 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => removeFile(item.id)}
                          className="p-1 text-gray-400 hover:text-red-500"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {files.length > 1 && (
                <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center gap-2">
                  <span className="text-xs font-bold text-gray-500 dark:text-gray-400 flex-shrink-0">
                    {canMergeToPdf && mergeToSinglePdf ? 'Merged PDF Name:' : 'ZIP Bundle Name:'}
                  </span>
                  <div className="flex-1 flex items-center bg-gray-50 dark:bg-gray-950 border border-gray-300 dark:border-gray-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                    <input
                      type="text"
                      value={combinedName}
                      disabled={isProcessing}
                      onChange={(e) => setCombinedName(e.target.value)}
                      placeholder={
                        canMergeToPdf && mergeToSinglePdf
                          ? `PrepPrint_Compressed_${files.length}files`
                          : 'PrepPrint_Compressed_Files'
                      }
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                    />
                    <span className="px-2.5 py-1.5 text-[11px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-l border-gray-200 dark:border-gray-700 select-none">
                      {canMergeToPdf && mergeToSinglePdf ? '.pdf' : '.zip'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleCompress}
            disabled={files.length === 0 || isProcessing || (!pdfJsLoaded && files.some((f) => f.isPdf))}
            className="w-full py-3.5 font-bold rounded-xl transition-all bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:dark:bg-gray-800 text-white shadow-md flex justify-center items-center gap-2"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                {progressMsg || 'Compressing & Converting...'}
              </>
            ) : (
              <>
                <Zap className="w-5 h-5" />
                {resultItems.length > 0 ? 'Re-Compress with Updated Settings' : 'Compress & Convert Now'}
              </>
            )}
          </button>

          {error && <p className="text-red-500 text-sm font-bold text-center">{error}</p>}
        </div>

        {/* RIGHT COLUMN: Output Preview & Individual / Bulk Downloads */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-5 shadow-sm flex flex-col">
          <h3 className="text-sm font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-4 border-b border-gray-100 dark:border-gray-800 pb-2">
            Output &amp; Downloads
          </h3>

          <div className="flex-1 flex flex-col items-center justify-center">
            {files.length > 0 ? (
              <div className="w-full flex flex-col items-center space-y-4">
                {/* Preview box when idle or single output */}
                {resultItems.length <= 1 && (
                  <div className="w-full space-y-2">
                    <div
                      onClick={triggerPreviewBoxZoom}
                      title="Click to zoom & inspect"
                      className="group relative rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 flex flex-col items-center justify-center min-h-[176px] w-full p-3 text-center cursor-zoom-in hover:border-blue-500 transition-colors"
                    >
                      {singleResult?.isImage ? (
                        <img src={singleResult.url} alt="Compressed Output" className="max-h-48 object-contain" />
                      ) : singleResult ? (
                        singleResult.thumbUrl ? (
                          <div className="relative flex flex-col items-center">
                            <img src={singleResult.thumbUrl} alt="PDF Preview" className="max-h-44 object-contain rounded shadow-sm" />
                            <span className="mt-2 text-[11px] font-bold text-blue-600 dark:text-blue-400">Compressed PDF Ready</span>
                          </div>
                        ) : (
                          <>
                            <FileText className="w-16 h-16 text-blue-500 mb-2" />
                            <span className="text-xs font-bold text-gray-500">Compressed PDF Ready</span>
                          </>
                        )
                      ) : activeFile?.previewUrl ? (
                        <img src={activeFile.previewUrl} alt="Selected Preview" className="max-h-48 object-contain rounded shadow-sm" />
                      ) : (
                        <FileText className="w-16 h-16 text-blue-400 opacity-75" />
                      )}

                      {/* Quick Sign Clean, Crop, Extract & Zoom action pills */}
                      <div className="absolute bottom-2 right-2 flex flex-wrap justify-end items-center gap-1.5">
                        {!singleResult && activeFile && activeFile.isPdf && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openPageModal(activeFile);
                            }}
                            className="px-2 py-1 rounded-md bg-gray-900/75 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 backdrop-blur-sm transition-colors"
                          >
                            <Layers className="w-3 h-3" /> Extract JPGs
                          </button>
                        )}
                        {!singleResult && activeFile && !activeFile.isPdf && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSigModal(activeFile);
                              }}
                              className="px-2 py-1 rounded-md bg-gray-900/75 hover:bg-indigo-600 text-white text-[11px] font-bold flex items-center gap-1 backdrop-blur-sm transition-colors"
                            >
                              <PenTool className="w-3 h-3" /> Clean
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCropModal(activeFile);
                              }}
                              className="px-2 py-1 rounded-md bg-gray-900/75 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 backdrop-blur-sm transition-colors"
                            >
                              <Crop className="w-3 h-3" /> Crop
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerPreviewBoxZoom();
                          }}
                          className="px-2 py-1 rounded-md bg-gray-900/75 hover:bg-blue-600 text-white text-[11px] font-bold flex items-center gap-1 backdrop-blur-sm transition-colors"
                        >
                          <ZoomIn className="w-3 h-3" /> Zoom
                        </button>
                      </div>
                    </div>

                    {!singleResult && activeFile && (
                      <div className="text-center px-1">
                        <p className="text-xs font-bold text-gray-700 dark:text-gray-200 truncate">
                          {activeFile.customName
                            ? `${activeFile.customName}.${resolveFormatForFile(activeFile.file)}`
                            : activeFile.file.name}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          {formatBytes(activeFile.file.size)}
                          {files.length > 1 ? ' · Click any file to preview' : ''}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Overall size summary */}
                <div className="w-full space-y-1.5 text-xs font-bold px-1">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Original Total:</span>
                    <span className="text-gray-800 dark:text-gray-200">{formatBytes(totalOriginalBytes)}</span>
                  </div>
                  {resultItems.length > 0 && (
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500">Final Total:</span>
                      <span className="text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 px-2 py-0.5 rounded">
                        {formatBytes(totalOutputBytes)}
                        {savedPercent !== null && savedPercent > 0 && ` (-${savedPercent}%)`}
                      </span>
                    </div>
                  )}
                </div>

                {/* Single Output Download with inline rename */}
                {singleResult && (
                  <div className="w-full space-y-2.5">
                    <div className="w-full bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700 rounded-lg p-2">
                      {editingResultId === singleResult.id ? (
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center flex-1 min-w-0 bg-white dark:bg-gray-900 border border-blue-500 rounded-md overflow-hidden">
                            <input
                              type="text"
                              autoFocus
                              value={editingResultValue}
                              onChange={(e) => setEditingResultValue(e.target.value)}
                              onBlur={() => commitRenameResult(singleResult.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRenameResult(singleResult.id);
                                if (e.key === 'Escape') cancelRenameResult();
                              }}
                              placeholder={singleResult.defaultBase}
                              className="flex-1 min-w-0 px-2 py-1 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                            />
                            <span className="px-2 py-1 text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-l border-gray-200 dark:border-gray-700 select-none">
                              .{singleResult.ext}
                            </span>
                          </div>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => commitRenameResult(singleResult.id)}
                            title="Save filename"
                            className="p-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span
                            onClick={() => startRenamingResult(singleResult)}
                            title="Click to rename before downloading"
                            className="text-xs font-semibold text-gray-700 dark:text-gray-200 truncate cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                          >
                            {`${sanitizeFilename(singleResult.baseName) || singleResult.defaultBase}.${singleResult.ext}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => startRenamingResult(singleResult)}
                            title="Rename download file"
                            className="p-1 text-gray-400 hover:text-blue-500 flex-shrink-0 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        triggerExactDownload(
                          singleResult.blob,
                          `${sanitizeFilename(singleResult.baseName) || singleResult.defaultBase}.${singleResult.ext}`
                        )
                      }
                      className="w-full py-2.5 font-bold rounded-lg transition-all bg-green-600 hover:bg-green-700 text-white shadow-md flex justify-center items-center gap-2 text-sm"
                    >
                      <Download className="w-4 h-4" /> Download File
                    </button>
                  </div>
                )}

                {/* Multi-Output List: Zoom + Rename + Individual Download for EVERY file + Download All ZIP */}
                {resultItems.length > 1 && (
                  <div className="w-full space-y-3">
                    <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
                      {resultItems.map((res) => {
                        const downloadName = `${sanitizeFilename(res.baseName) || res.defaultBase}.${res.ext}`;
                        const isEditingThis = editingResultId === res.id;
                        const rowThumb = res.isImage ? res.url : res.thumbUrl;

                        return (
                          <div
                            key={res.id}
                            className="p-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/40 space-y-1.5"
                          >
                            {isEditingThis ? (
                              <div className="flex items-center gap-1">
                                <div className="flex items-center flex-1 min-w-0 bg-white dark:bg-gray-900 border border-blue-500 rounded overflow-hidden">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingResultValue}
                                    onChange={(e) => setEditingResultValue(e.target.value)}
                                    onBlur={() => commitRenameResult(res.id)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') commitRenameResult(res.id);
                                      if (e.key === 'Escape') cancelRenameResult();
                                    }}
                                    className="flex-1 min-w-0 px-2 py-1 text-[11px] font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                                  />
                                  <span className="px-1.5 py-1 text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-500 border-l border-gray-200 dark:border-gray-700 select-none">
                                    .{res.ext}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => commitRenameResult(res.id)}
                                  className="p-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-2">
                                <div
                                  onClick={() =>
                                    openZoomModal({
                                      title: downloadName,
                                      subtitle: `Compressed · ${formatBytes(res.blob.size)}`,
                                      src: rowThumb,
                                      pdfSource: res.isImage ? null : res.blob
                                    })
                                  }
                                  title="Click to zoom & inspect"
                                  className="flex items-center gap-2 min-w-0 flex-1 cursor-zoom-in"
                                >
                                  {rowThumb ? (
                                    <img
                                      src={rowThumb}
                                      alt={downloadName}
                                      className="w-8 h-8 rounded object-cover border border-gray-200 dark:border-gray-700 flex-shrink-0 bg-white"
                                    />
                                  ) : (
                                    <FileText className="w-5 h-5 text-blue-500 flex-shrink-0" />
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-gray-800 dark:text-gray-200 truncate">
                                      {downloadName}
                                    </p>
                                    <p className="text-[11px] font-semibold text-green-600 dark:text-green-400">
                                      {formatBytes(res.blob.size)}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openZoomModal({
                                        title: downloadName,
                                        subtitle: `Compressed · ${formatBytes(res.blob.size)}`,
                                        src: rowThumb,
                                        pdfSource: res.isImage ? null : res.blob
                                      })
                                    }
                                    title="Zoom & inspect"
                                    className="p-1.5 rounded text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
                                  >
                                    <ZoomIn className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startRenamingResult(res)}
                                    title="Rename file"
                                    className="p-1.5 rounded text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => triggerExactDownload(res.blob, downloadName)}
                                    title={`Download ${downloadName}`}
                                    className="p-1.5 rounded-md bg-green-600 hover:bg-green-700 text-white shadow-sm transition-colors"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={isZipping}
                      onClick={handleDownloadAllZip}
                      className="w-full py-2.5 font-bold rounded-lg transition-all bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-md flex justify-center items-center gap-2 text-sm"
                    >
                      {isZipping ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileArchive className="w-4 h-4" />
                      )}
                      Download All ({resultItems.length}) as ZIP
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center text-gray-400 dark:text-gray-600 space-y-2">
                <ImageIcon className="w-12 h-12 mx-auto opacity-50" />
                <p className="text-sm font-medium">Awaiting file...</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ZOOM LIGHTBOX MODAL */}
      {zoomTarget && (
        <div
          onClick={() => setZoomTarget(null)}
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-gray-950 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-gray-900 dark:text-white truncate">{zoomTarget.title}</h4>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">{zoomTarget.subtitle}</p>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {zoomTotalPages > 1 && (
                  <div className="flex items-center gap-1 mr-1 px-2 py-1 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200">
                    <button
                      type="button"
                      disabled={zoomPage <= 1 || zoomLoading}
                      onClick={() => { applyZoomTransform(1, 0, 0); setZoomPage((p) => Math.max(1, p - 1)); }}
                      className="p-0.5 hover:text-blue-500 disabled:opacity-30"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span>{zoomPage} / {zoomTotalPages}</span>
                    <button
                      type="button"
                      disabled={zoomPage >= zoomTotalPages || zoomLoading}
                      onClick={() => { applyZoomTransform(1, 0, 0); setZoomPage((p) => Math.min(zoomTotalPages, p + 1)); }}
                      className="p-0.5 hover:text-blue-500 disabled:opacity-30"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="flex items-center bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
                  <button
                    type="button"
                    disabled={zoomLevel <= 0.5}
                    onClick={() => applyZoomTransform(zoomTransformRef.current.scale / 1.25, zoomTransformRef.current.x, zoomTransformRef.current.y)}
                    title="Zoom out (-)"
                    className="p-1.5 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyZoomTransform(1, 0, 0)}
                    title="Reset zoom (0)"
                    className="px-2.5 py-1 text-xs font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 border-x border-gray-200 dark:border-gray-700 tabular-nums"
                  >
                    {Math.round(zoomLevel * 100)}%
                  </button>
                  <button
                    type="button"
                    disabled={zoomLevel >= 6}
                    onClick={() => applyZoomTransform(zoomTransformRef.current.scale * 1.25, zoomTransformRef.current.x, zoomTransformRef.current.y)}
                    title="Zoom in (+)"
                    className="p-1.5 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setZoomTarget(null)}
                  className="p-1.5 rounded-lg text-gray-500 hover:text-red-500 hover:bg-gray-200/60 dark:hover:bg-gray-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              ref={zoomViewportRef}
              onPointerDown={handleZoomPointerDown}
              onPointerMove={handleZoomPointerMove}
              onPointerUp={handleZoomPointerUp}
              onPointerCancel={handleZoomPointerUp}
              onDoubleClick={handleZoomDoubleClick}
              onTouchStart={handleZoomTouchStart}
              onTouchMove={handleZoomTouchMove}
              onTouchEnd={handleZoomTouchEnd}
              className={`relative flex-1 overflow-hidden bg-slate-100 dark:bg-slate-950 p-4 flex items-center justify-center min-h-[340px] sm:min-h-[460px] select-none touch-none ${
                zoomLevel > 1
                  ? isZoomPanning
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : 'cursor-zoom-in'
              }`}
            >
              {zoomLoading ? (
                <div className="flex items-center gap-2 text-sm font-bold text-gray-500">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                  Rendering sharp preview...
                </div>
              ) : zoomImgSrc ? (
                <img
                  src={zoomImgSrc}
                  alt={zoomTarget.title}
                  draggable={false}
                  className="rounded shadow-lg bg-white max-h-[72vh] max-w-full object-contain pointer-events-none will-change-transform"
                  style={{
                    transform: `translate3d(${zoomPan.x}px, ${zoomPan.y}px, 0) scale(${zoomLevel})`,
                    transformOrigin: 'center center',
                    transition: isZoomPanning ? 'none' : 'transform 60ms ease-out'
                  }}
                />
              ) : (
                <p className="text-sm text-gray-400">Preview unavailable for this file.</p>
              )}

              {zoomImgSrc && !zoomLoading && (
                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/65 backdrop-blur-sm text-[11px] font-medium text-white/90 whitespace-nowrap shadow-sm">
                  Scroll to zoom at cursor · Drag to pan · Double-click to {zoomLevel > 1.05 ? 'reset' : 'zoom'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* IMAGE CROP MODAL */}
      {cropModalItem && cropSourceUrl && (
        <div
          onClick={() => !isApplyingCrop && closeCropModal()}
          className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-gray-950 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Crop className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                <h4 className="text-sm font-bold text-gray-900 dark:text-white truncate">
                  Crop Image — {cropModalItem.file.name}
                </h4>
              </div>
              <button
                type="button"
                disabled={isApplyingCrop}
                onClick={closeCropModal}
                className="p-1.5 rounded-lg text-gray-500 hover:text-red-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Aspect Ratio Presets */}
            <div className="px-4 py-2.5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2 flex-wrap bg-white dark:bg-gray-950">
              <div className="flex items-center gap-1.5 flex-wrap">
                {CROP_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setCropAspect(preset.ratio);
                      setCropRect(buildCenteredCropRect(preset.ratio, cropImgDims.w, cropImgDims.h));
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-all ${
                      cropAspect === preset.ratio
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-emerald-500'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={resetCropForItem}
                className="text-xs font-bold text-gray-500 hover:text-blue-600 flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {cropModalItem.isCropped ? 'Restore Original' : 'Full Image'}
              </button>
            </div>

            {/* Interactive Crop Canvas Area */}
            <div className="flex-1 overflow-auto bg-slate-900 p-4 flex items-center justify-center select-none">
              <div
                ref={cropStageRef}
                className="relative inline-block max-w-full max-h-[58vh] touch-none"
              >
                <img
                  src={cropSourceUrl}
                  alt="Crop target"
                  draggable={false}
                  onLoad={(e) => {
                    const nw = e.currentTarget.naturalWidth || 1;
                    const nh = e.currentTarget.naturalHeight || 1;
                    setCropImgDims({ w: nw, h: nh });
                  }}
                  className="block max-w-full max-h-[58vh] object-contain pointer-events-none select-none"
                />

                {/* Dimmed backdrop outside crop region via large box-shadow */}
                <div
                  onPointerDown={(e) => handleCropPointerDown(e, 'move')}
                  className="absolute border-2 border-emerald-400 cursor-move touch-none"
                  style={{
                    left: `${cropRect.x}%`,
                    top: `${cropRect.y}%`,
                    width: `${cropRect.w}%`,
                    height: `${cropRect.h}%`,
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)'
                  }}
                >
                  {/* Subtle rule-of-thirds guide lines */}
                  <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-35">
                    {[...Array(9)].map((_, i) => (
                      <div key={i} className="border border-white/50" />
                    ))}
                  </div>

                  {/* 4 Corner Drag Handles */}
                  <div
                    onPointerDown={(e) => handleCropPointerDown(e, 'nw')}
                    className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-white border-2 border-emerald-500 shadow cursor-nwse-resize touch-none"
                  />
                  <div
                    onPointerDown={(e) => handleCropPointerDown(e, 'ne')}
                    className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-emerald-500 shadow cursor-nesw-resize touch-none"
                  />
                  <div
                    onPointerDown={(e) => handleCropPointerDown(e, 'sw')}
                    className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-white border-2 border-emerald-500 shadow cursor-nesw-resize touch-none"
                  />
                  <div
                    onPointerDown={(e) => handleCropPointerDown(e, 'se')}
                    className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-2 border-emerald-500 shadow cursor-nwse-resize touch-none"
                  />
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex items-center justify-between gap-3">
              <span className="text-[11px] text-gray-500 dark:text-gray-400">
                Drag corners to resize · Drag inside to move
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isApplyingCrop}
                  onClick={closeCropModal}
                  className="px-4 py-2 text-xs font-bold rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isApplyingCrop}
                  onClick={applyCrop}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isApplyingCrop ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Apply Crop
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DOCUMENT ENHANCER MODAL (100% Browser-Side, Zero Server Load) */}
      {enhanceModalItem && enhanceSourceUrl && (
        <div
          onClick={() => !isApplyingEnhance && closeEnhanceModal()}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                  <SlidersHorizontal className="w-4 h-4 text-purple-500" />
                  Enhance Document
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                  {enhanceModalItem.file.name}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isApplyingEnhance}
                  onClick={resetEnhanceForItem}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
                <button
                  type="button"
                  disabled={isApplyingEnhance}
                  onClick={closeEnhanceModal}
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 1-Tap Document Presets */}
            <div className="px-4 py-2.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mr-1">
                Preset:
              </span>
              {ENHANCE_PRESETS.map((preset) => {
                const isActive =
                  enhanceSettings.brightness === preset.settings.brightness &&
                  enhanceSettings.contrast === preset.settings.contrast &&
                  enhanceSettings.saturate === preset.settings.saturate &&
                  enhanceSettings.grayscale === preset.settings.grayscale;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setEnhanceSettings({ ...preset.settings })}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-all ${
                      isActive
                        ? 'bg-purple-600 text-white border-purple-600'
                        : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-purple-400'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Live Preview */}
            <div className="flex-1 overflow-auto bg-gray-950 flex items-center justify-center p-4 min-h-[240px]">
              <img
                src={enhanceSourceUrl}
                alt="Enhanced document preview"
                style={{ filter: buildEnhanceFilter(enhanceSettings) }}
                className="max-h-[45vh] max-w-full object-contain rounded shadow-lg bg-white transition-[filter] duration-100"
              />
            </div>

            {/* Fine-Tune Sliders */}
            <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                  <span>Brightness</span>
                  <span>{enhanceSettings.brightness}%</span>
                </div>
                <input
                  type="range"
                  min="60"
                  max="160"
                  value={enhanceSettings.brightness}
                  onChange={(e) =>
                    setEnhanceSettings((prev) => ({ ...prev, brightness: Number(e.target.value) }))
                  }
                  className="w-full accent-purple-600 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                  <span>Contrast</span>
                  <span>{enhanceSettings.contrast}%</span>
                </div>
                <input
                  type="range"
                  min="60"
                  max="220"
                  value={enhanceSettings.contrast}
                  onChange={(e) =>
                    setEnhanceSettings((prev) => ({ ...prev, contrast: Number(e.target.value) }))
                  }
                  className="w-full accent-purple-600 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                  <span>Saturation</span>
                  <span>{enhanceSettings.saturate}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="180"
                  value={enhanceSettings.saturate}
                  onChange={(e) =>
                    setEnhanceSettings((prev) => ({
                      ...prev,
                      saturate: Number(e.target.value),
                      grayscale: Number(e.target.value) === 0 ? 100 : 0
                    }))
                  }
                  className="w-full accent-purple-600 cursor-pointer"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isApplyingEnhance}
                onClick={closeEnhanceModal}
                className="px-4 py-2 text-xs font-bold rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isApplyingEnhance}
                onClick={applyEnhance}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-purple-600 hover:bg-purple-700 text-white shadow flex items-center gap-1.5 disabled:opacity-50"
              >
                {isApplyingEnhance ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                Apply Enhance
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SIGNATURE CLEANER MODAL (100% Browser-Side, Zero Server Load) */}
      {sigModalItem && sigSourceUrl && (
        <div
          onClick={() => !isApplyingSig && closeSigModal()}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                  <PenTool className="w-4 h-4 text-indigo-500" />
                  Document & Signature Cleaner
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                  {sigModalItem.file.name} · Removes paper shadows to pure white &amp; sharpens pen ink
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isApplyingSig}
                  onClick={resetSignatureForItem}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
                <button
                  type="button"
                  disabled={isApplyingSig}
                  onClick={closeSigModal}
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 1-Tap Signature Presets */}
            <div className="px-4 py-2.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mr-1">
                  Preset:
                </span>
                {SIGNATURE_PRESETS.map((preset) => {
                  const isActive =
                    sigSettings.paperClean === preset.settings.paperClean &&
                    sigSettings.inkDarkness === preset.settings.inkDarkness &&
                    sigSettings.inkMode === preset.settings.inkMode;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setSigCompareOriginal(false);
                        setSigSettings({ ...preset.settings });
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-all ${
                        isActive
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-indigo-400'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setSigCompareOriginal((v) => !v)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-colors ${
                  sigCompareOriginal
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-gray-400'
                }`}
              >
                {sigCompareOriginal ? 'Showing Original' : 'Compare Original'}
              </button>
            </div>

            {/* Live Canvas Preview */}
            <div className="flex-1 overflow-auto bg-gray-950 flex items-center justify-center p-4 min-h-[220px]">
              {!sigSourceImg ? (
                <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
              ) : (
                <canvas
                  ref={sigPreviewCanvasRef}
                  className="max-h-[44vh] max-w-full object-contain rounded shadow-lg bg-white border border-gray-700"
                />
              )}
            </div>

            {/* Fine-Tune Controls */}
            <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div>
                <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                  <span>Paper Whiten</span>
                  <span>{sigSettings.paperClean}%</span>
                </div>
                <input
                  type="range"
                  min="15"
                  max="90"
                  value={sigSettings.paperClean}
                  onChange={(e) => {
                    setSigCompareOriginal(false);
                    setSigSettings((prev) => ({ ...prev, paperClean: Number(e.target.value) }));
                  }}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                  <span>Ink Darkness</span>
                  <span>{sigSettings.inkDarkness}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={sigSettings.inkDarkness}
                  onChange={(e) => {
                    setSigCompareOriginal(false);
                    setSigSettings((prev) => ({ ...prev, inkDarkness: Number(e.target.value) }));
                  }}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                  Ink Style
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSigCompareOriginal(false);
                      setSigSettings((prev) => ({ ...prev, inkMode: 'original' }));
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                      sigSettings.inkMode === 'original'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                    }`}
                  >
                    Keep Blue/Ink
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSigCompareOriginal(false);
                      setSigSettings((prev) => ({ ...prev, inkMode: 'black' }));
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                      sigSettings.inkMode === 'black'
                        ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900 border-gray-900 dark:border-white'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                    }`}
                  >
                    Pure Black
                  </button>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex items-center justify-between gap-2">
              <span className="text-[11px] text-gray-500 dark:text-gray-400 hidden sm:inline">
                Tip: Works on signatures, handwritten notes, receipts & scanned pages.
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={isApplyingSig}
                  onClick={closeSigModal}
                  className="px-4 py-2 text-xs font-bold rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isApplyingSig || !sigSourceImg}
                  onClick={applySignatureClean}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isApplyingSig ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Apply Clean
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PDF PAGE PICKER / EXTRACTOR MODAL */}
      {pageModalItem && (
        <div
          onClick={() => !isExtractingJpgs && closePageModal()}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-500" />
                  Select or Extract PDF Pages
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                  {pageModalItem.file.name} · Keep selected pages in PDF, or extract them as separate JPG files
                </p>
              </div>
              <button
                type="button"
                disabled={isExtractingJpgs}
                onClick={closePageModal}
                className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Range & Select All Bar */}
            <div className="px-4 py-2.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                <input
                  type="text"
                  value={pageRangeInput}
                  onChange={(e) => setPageRangeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && pageRangeInput.trim()) {
                      const total = pageModalItem.pageCount || pageThumbs.length;
                      const parsed = parsePageRangeString(pageRangeInput, total);
                      if (parsed.length > 0) setPageDraftSelection(parsed);
                    }
                  }}
                  placeholder="Quick range: e.g. 1, 3, 5-8"
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg text-gray-800 dark:text-gray-100 outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    const total = pageModalItem.pageCount || pageThumbs.length;
                    const parsed = parsePageRangeString(pageRangeInput, total);
                    if (parsed.length > 0) setPageDraftSelection(parsed);
                  }}
                  className="px-2.5 py-1.5 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  Select
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const total = pageModalItem.pageCount || pageThumbs.length;
                    setPageDraftSelection(Array.from({ length: total }, (_, idx) => idx + 1));
                  }}
                  className="px-2.5 py-1.5 text-xs font-bold rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setPageDraftSelection([])}
                  className="px-2.5 py-1.5 text-xs font-bold rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Thumbnail Grid */}
            <div className="flex-1 overflow-y-auto p-4 bg-gray-100 dark:bg-gray-950/60">
              {pageThumbs.length === 0 && pageThumbsLoading ? (
                <div className="flex flex-col items-center justify-center py-12 text-gray-500">
                  <Loader2 className="w-7 h-7 animate-spin text-blue-500 mb-2" />
                  <p className="text-xs font-semibold">Loading PDF pages...</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {pageThumbs.map((thumb) => {
                    const isSelected = pageDraftSelection.includes(thumb.pageNum);
                    return (
                      <button
                        key={thumb.pageNum}
                        type="button"
                        onClick={() => toggleDraftPage(thumb.pageNum)}
                        className={`relative rounded-xl overflow-hidden border-2 transition-all bg-white dark:bg-gray-900 text-left ${
                          isSelected
                            ? 'border-blue-500 ring-2 ring-blue-500/30 shadow-md'
                            : 'border-gray-200 dark:border-gray-800 opacity-55 hover:opacity-90'
                        }`}
                      >
                        <img
                          src={thumb.src}
                          alt={`Page ${thumb.pageNum}`}
                          className="w-full h-36 object-contain bg-white p-1"
                        />
                        <div className="px-2 py-1 text-[11px] font-bold flex items-center justify-between bg-gray-50 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800">
                          <span className="text-gray-700 dark:text-gray-200">
                            Page {thumb.pageNum}
                          </span>
                          {isSelected && (
                            <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center">
                              <Check className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
                {isExtractingJpgs
                  ? extractProgress
                  : `${pageDraftSelection.length} of ${pageModalItem.pageCount || pageThumbs.length} pages selected`}
              </span>
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={isExtractingJpgs}
                  onClick={closePageModal}
                  className="px-3.5 py-2 text-xs font-bold rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pageDraftSelection.length === 0 || isExtractingJpgs}
                  onClick={extractSelectedPagesAsJpgs}
                  title="Convert each selected PDF page into a separate JPG in your file list so you can crop, clean signatures, or compress individually"
                  className="px-3.5 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isExtractingJpgs ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5" />
                  )}
                  {pageDraftSelection.length === 1
                    ? 'Extract as JPG'
                    : `Extract ${pageDraftSelection.length} JPGs`}
                </button>
                <button
                  type="button"
                  disabled={pageDraftSelection.length === 0 || isExtractingJpgs}
                  onClick={applyPageSelection}
                  title="Keep only the selected pages inside this PDF"
                  className="px-3.5 py-2 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  Keep in PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}