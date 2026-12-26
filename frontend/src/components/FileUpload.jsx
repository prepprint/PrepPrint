import { useCallback, useState, useEffect, useRef, useMemo } from 'react';
import { useDropzone } from 'react-dropzone';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  UploadCloud, FileText, X, Loader2, CheckCircle, AlertCircle, Layers,
  ChevronUp, ChevronDown, Trash2, Scissors, Zap, Pencil, Check,
  ZoomIn, ZoomOut, RotateCcw, ChevronLeft, ChevronRight, GripVertical,
  Sparkles, Maximize2, Sun, Moon, SlidersHorizontal, Plus, StopCircle,
  Gamepad2, FilePlus2, ImagePlus
} from 'lucide-react';

const PORTRAIT_GRID_MAP = {
  1: [1, 1], 2: [2, 1], 3: [3, 1], 4: [2, 2],
  6: [3, 2], 8: [4, 2], 9: [3, 3], 12: [4, 3], 16: [4, 4]
};

const PAPER_SIZES = {
  a4: { label: 'A4', desc: 'A4 (210 × 297 mm)', w: 595.28, h: 841.89 },
  letter: { label: 'US Letter', desc: 'US Letter (8.5 × 11 in)', w: 612.0, h: 792.0 },
  legal: { label: 'Legal', desc: 'Legal / Foolscap (8.5 × 14 in)', w: 612.0, h: 1008.0 },
  a5: { label: 'A5', desc: 'A5 (148 × 210 mm — Booklet)', w: 419.53, h: 595.28 },
  b5: { label: 'B5', desc: 'B5 (176 × 250 mm — Notebook)', w: 498.90, h: 708.66 },
  a3: { label: 'A3', desc: 'A3 (297 × 420 mm — Large)', w: 841.89, h: 1190.55 }
};

const OUTLINE_PRESETS = [
  { label: 'Black', value: '#000000' },
  { label: 'Gray', value: '#64748b' },
  { label: 'Blue', value: '#2563eb' },
  { label: 'Red', value: '#dc2626' }
];

const PRINT_PRESETS = [
  {
    id: 'standard-4up',
    label: '4-Up Standard',
    hint: '4/page · Full width · Best for everyday lectures',
    settings: {
      nUp: 4, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'none', pageMargin: 8, slideGap: 0,
      showOutline: true, invertColors: true, whitenBg: true
    }
  },
  {
    id: 'saver-6up',
    label: '6-Up Saver',
    hint: '6/page · Full width · Max paper & ink saving',
    settings: {
      nUp: 6, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'none', pageMargin: 6, slideGap: 0,
      showOutline: true, invertColors: true, whitenBg: true
    }
  },
  {
    id: 'big-2up',
    label: '2-Up Big Notes',
    hint: '2/page · Full width · Great for dense diagrams',
    settings: {
      nUp: 2, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'none', pageMargin: 8, slideGap: 0,
      showOutline: true, invertColors: true, whitenBg: true
    }
  },
  {
    id: 'spiral-4up',
    label: '4-Up Spiral',
    hint: '4/page · Left spiral margin · For chapter binding',
    settings: {
      nUp: 4, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'left', pageMargin: 8, slideGap: 0,
      showOutline: true, invertColors: true, whitenBg: true
    }
  },
  {
    id: 'cheat-8up',
    label: '8-Up Cheat Sheet',
    hint: '8/page · Full width · Last-day revision & formulas',
    settings: {
      nUp: 8, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'none', pageMargin: 6, slideGap: 0,
      showOutline: true, invertColors: true, whitenBg: true
    }
  }
];

const MM_TO_PT = 2.83464567;
const PREFS_STORAGE_KEY = 'prepprint_smart_printer_prefs_v1';

const DEFAULT_PRINT_PREFS = {
  paperSize: 'a4',
  nUp: 1,
  orientation: 'portrait',
  gridLayout: 'auto',
  gutterMargin: 'none',
  pageMargin: 10,
  slideGap: 0,
  showOutline: true,
  outlineColor: '#000000',
  invertColors: true,
  whitenBg: true,
  watermark: 'Optimized by PrepPrint.in'
};

function loadSavedPrintPrefs() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    const validOrientations = ['portrait', 'landscape'];
    const validGridLayouts = ['auto', 'vertical', 'horizontal'];
    const validGutters = ['none', 'left', 'alternating'];
    const hexOk = typeof parsed.outlineColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.outlineColor);

    return {
      paperSize: PAPER_SIZES[parsed.paperSize] ? parsed.paperSize : DEFAULT_PRINT_PREFS.paperSize,
      nUp: PORTRAIT_GRID_MAP[Number(parsed.nUp)] ? Number(parsed.nUp) : DEFAULT_PRINT_PREFS.nUp,
      orientation: validOrientations.includes(parsed.orientation) ? parsed.orientation : DEFAULT_PRINT_PREFS.orientation,
      gridLayout: validGridLayouts.includes(parsed.gridLayout) ? parsed.gridLayout : DEFAULT_PRINT_PREFS.gridLayout,
      gutterMargin: validGutters.includes(parsed.gutterMargin) ? parsed.gutterMargin : DEFAULT_PRINT_PREFS.gutterMargin,
      pageMargin: Number.isFinite(Number(parsed.pageMargin)) ? Math.min(40, Math.max(0, Number(parsed.pageMargin))) : DEFAULT_PRINT_PREFS.pageMargin,
      slideGap: Number.isFinite(Number(parsed.slideGap)) ? Math.min(30, Math.max(0, Number(parsed.slideGap))) : DEFAULT_PRINT_PREFS.slideGap,
      showOutline: typeof parsed.showOutline === 'boolean' ? parsed.showOutline : DEFAULT_PRINT_PREFS.showOutline,
      outlineColor: hexOk ? parsed.outlineColor : DEFAULT_PRINT_PREFS.outlineColor,
      invertColors: typeof parsed.invertColors === 'boolean' ? parsed.invertColors : DEFAULT_PRINT_PREFS.invertColors,
      whitenBg: typeof parsed.whitenBg === 'boolean' ? parsed.whitenBg : DEFAULT_PRINT_PREFS.whitenBg,
      watermark: typeof parsed.watermark === 'string' ? parsed.watermark.slice(0, 80) : DEFAULT_PRINT_PREFS.watermark
    };
  } catch {
    return null;
  }
}

const stripPdfExt = (name) => (name || '').replace(/\.pdf$/i, '');

const sanitizeFilename = (name) =>
  stripPdfExt(
    (name || '')
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  ).trim();

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));

// Keep text safe for PDF StandardFonts WinAnsi encoding
const toPdfSafeText = (str) =>
  (str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');

function wrapTextLines(text, font, fontSize, maxWidth) {
  const safe = toPdfSafeText(text);
  const paragraphs = safe.split('\n');
  const lines = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(test, fontSize) <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

async function normalizeImageToJpegDataUrl(fileOrDataUrl, maxDim = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
        canvas.width = 0;
        canvas.height = 0;
        resolve({ jpegUrl, width: w, height: h });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Could not load image'));
    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl;
    } else {
      const reader = new FileReader();
      reader.onload = () => { img.src = reader.result; };
      reader.onerror = () => reject(new Error('Could not read image'));
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
}

async function buildDividerPdfAsset({ title, subtitle, style, pageW, pageH, imageDataUrl }) {
  const safeW = clamp(Number(pageW) || 960, 140, 2835);
  const safeH = clamp(Number(pageH) || 540, 140, 2835);

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([safeW, safeH]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // Pure white base
  page.drawRectangle({ x: 0, y: 0, width: safeW, height: safeH, color: rgb(1, 1, 1) });

  const padX = Math.max(28, safeW * 0.08);
  const padY = Math.max(28, safeH * 0.08);
  const contentW = safeW - padX * 2;

  if (style === 'framed') {
    page.drawRectangle({
      x: padX * 0.55,
      y: padY * 0.55,
      width: safeW - padX * 1.1,
      height: safeH - padY * 1.1,
      borderColor: rgb(0.15, 0.25, 0.45),
      borderWidth: 2
    });
    page.drawRectangle({
      x: padX * 0.65,
      y: padY * 0.65,
      width: safeW - padX * 1.3,
      height: safeH - padY * 1.3,
      borderColor: rgb(0.75, 0.80, 0.88),
      borderWidth: 0.75
    });
  } else {
    // Subtle top accent bar
    page.drawRectangle({
      x: padX,
      y: safeH - padY * 0.65,
      width: Math.min(110, contentW * 0.28),
      height: 4,
      color: rgb(0.15, 0.39, 0.92)
    });
  }

  const baseScale = Math.min(safeW, safeH) / 540;
  const titleSize = clamp(Math.round(30 * baseScale), 16, 44);
  const subSize = clamp(Math.round(15 * baseScale), 10, 22);

  const titleLines = wrapTextLines(title || 'Section Divider', fontBold, titleSize, contentW).slice(0, 4);
  const subLines = subtitle ? wrapTextLines(subtitle, fontReg, subSize, contentW).slice(0, 8) : [];

  const titleLineH = titleSize * 1.25;
  const subLineH = subSize * 1.4;
  const textBlockH = titleLines.length * titleLineH + (subLines.length ? 12 + subLines.length * subLineH : 0);

  let cursorY;
  if (style === 'lined' || imageDataUrl) {
    cursorY = safeH - padY - titleSize;
  } else {
    // Center vertically for minimal & framed cards without image
    cursorY = safeH / 2 + textBlockH / 2 - titleSize * 0.75;
  }

  for (const line of titleLines) {
    if (line) {
      const lineW = fontBold.widthOfTextAtSize(line, titleSize);
      const drawX = style === 'lined' ? padX : (safeW - lineW) / 2;
      page.drawText(line, {
        x: Math.max(padX, drawX),
        y: cursorY,
        size: titleSize,
        font: fontBold,
        color: rgb(0.08, 0.11, 0.18)
      });
    }
    cursorY -= titleLineH;
  }

  if (subLines.length > 0) {
    cursorY -= 6;
    for (const line of subLines) {
      if (line) {
        const lineW = fontReg.widthOfTextAtSize(line, subSize);
        const drawX = style === 'lined' ? padX : (safeW - lineW) / 2;
        page.drawText(line, {
          x: Math.max(padX, drawX),
          y: cursorY,
          size: subSize,
          font: fontReg,
          color: rgb(0.35, 0.40, 0.48)
        });
      }
      cursorY -= subLineH;
    }
  }

  // Optional embedded image below text
  let loadedImgForThumb = null;
  if (imageDataUrl) {
    try {
      const base64 = imageDataUrl.split(',')[1];
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const embeddedImg = await pdfDoc.embedJpg(bytes);
      const availH = Math.max(60, cursorY - padY - 12);
      const availW = contentW;
      const scale = Math.min(availW / embeddedImg.width, availH / embeddedImg.height);
      const drawW = embeddedImg.width * scale;
      const drawH = embeddedImg.height * scale;
      const imgX = (safeW - drawW) / 2;
      const imgY = padY + (availH - drawH) / 2;
      page.drawImage(embeddedImg, { x: imgX, y: imgY, width: drawW, height: drawH });
      loadedImgForThumb = { dataUrl: imageDataUrl, x: imgX, y: imgY, w: drawW, h: drawH };
    } catch (err) {
      console.error('Divider image embed error:', err);
    }
  } else if (style === 'lined') {
    const lineGap = clamp(Math.round(24 * baseScale), 16, 32);
    let ly = cursorY - 14;
    while (ly > padY + 8) {
      page.drawLine({
        start: { x: padX, y: ly },
        end: { x: safeW - padX, y: ly },
        thickness: 0.65,
        color: rgb(0.82, 0.86, 0.91)
      });
      ly -= lineGap;
    }
  }

  const pdfBytes = await pdfDoc.save();
  const cleanTitle = sanitizeFilename(title || 'Divider') || 'Divider';
  const pdfFile = new File([pdfBytes], `Divider_${cleanTitle}.pdf`, { type: 'application/pdf' });

  // Render an instant lightweight thumbnail on an offscreen canvas for Live Preview
  const thumbScale = 260 / Math.max(safeW, safeH);
  const tw = Math.max(60, Math.round(safeW * thumbScale));
  const th = Math.max(60, Math.round(safeH * thumbScale));
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, tw, th);

  if (style === 'framed') {
    ctx.strokeStyle = '#264073';
    ctx.lineWidth = 2;
    ctx.strokeRect(tw * 0.05, th * 0.05, tw * 0.9, th * 0.9);
  } else {
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(tw * 0.08, th * 0.06, Math.min(36, tw * 0.25), 3);
  }

  const tFont = Math.max(9, Math.round(titleSize * thumbScale));
  const sFont = Math.max(7, Math.round(subSize * thumbScale));
  ctx.fillStyle = '#141c2e';
  ctx.font = `bold ${tFont}px sans-serif`;
  ctx.textAlign = style === 'lined' ? 'left' : 'center';
  const tx = style === 'lined' ? tw * 0.08 : tw / 2;
  let ty = (style === 'lined' || imageDataUrl) ? th * 0.18 : th * 0.45;
  titleLines.slice(0, 2).forEach((line) => {
    ctx.fillText(line, tx, ty, tw * 0.84);
    ty += tFont * 1.25;
  });

  if (subLines.length > 0) {
    ctx.fillStyle = '#59667a';
    ctx.font = `${sFont}px sans-serif`;
    subLines.slice(0, 2).forEach((line) => {
      ctx.fillText(line, tx, ty + 2, tw * 0.84);
      ty += sFont * 1.3;
    });
  }

  if (loadedImgForThumb) {
    await new Promise((res) => {
      const im = new Image();
      im.onload = () => {
        const dx = loadedImgForThumb.x * thumbScale;
        const dw = loadedImgForThumb.w * thumbScale;
        const dh = loadedImgForThumb.h * thumbScale;
        const dy = th - (loadedImgForThumb.y * thumbScale) - dh;
        ctx.drawImage(im, dx, dy, dw, dh);
        res();
      };
      im.onerror = () => res();
      im.src = loadedImgForThumb.dataUrl;
    });
  } else if (style === 'lined') {
    ctx.strokeStyle = '#d1dbe8';
    ctx.lineWidth = 1;
    for (let y = ty + 10; y < th - 12; y += 11) {
      ctx.beginPath();
      ctx.moveTo(tw * 0.08, y);
      ctx.lineTo(tw * 0.92, y);
      ctx.stroke();
    }
  }

  const thumbUrl = canvas.toDataURL('image/jpeg', 0.8);
  canvas.width = 0;
  canvas.height = 0;

  return { pdfFile, thumbUrl, w: safeW, h: safeH };
}

async function buildImagePdfAsset(file, pageW, pageH) {
  const safeW = clamp(Number(pageW) || 595.28, 140, 2835);
  const safeH = clamp(Number(pageH) || 841.89, 140, 2835);
  const { jpegUrl } = await normalizeImageToJpegDataUrl(file, 1600);
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([safeW, safeH]);
  page.drawRectangle({ x: 0, y: 0, width: safeW, height: safeH, color: rgb(1, 1, 1) });

  const base64 = jpegUrl.split(',')[1];
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const embeddedImg = await pdfDoc.embedJpg(bytes);

  const margin = Math.min(safeW, safeH) * 0.04;
  const availW = safeW - margin * 2;
  const availH = safeH - margin * 2;
  const scale = Math.min(availW / embeddedImg.width, availH / embeddedImg.height);
  const drawW = embeddedImg.width * scale;
  const drawH = embeddedImg.height * scale;
  page.drawImage(embeddedImg, {
    x: (safeW - drawW) / 2,
    y: (safeH - drawH) / 2,
    width: drawW,
    height: drawH
  });

  const pdfBytes = await pdfDoc.save();
  return { pdfBytes, thumbs: [jpegUrl] };
}

async function renderPdfBytesThumbnails(pdfBytes) {
  if (!window.pdfjsLib) return [];
  const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes.slice(0)) }).promise;
  const thumbs = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 0.35 });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = vp.width;
    canvas.height = vp.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    thumbs.push(canvas.toDataURL('image/jpeg', 0.68));
    canvas.width = 0;
    canvas.height = 0;
  }
  try { pdf.destroy(); } catch {}
  return thumbs;
}

function resolveGridDimensions(nUp, orientation, gridLayout, sheetW, sheetH, pageMargin, slideGap, gutterMargin, refW, refH) {
  const [baseRows, baseCols] = PORTRAIT_GRID_MAP[nUp] || [1, 1];
  if (baseRows === baseCols) return [baseRows, baseCols];

  if (gridLayout === 'vertical') return [baseRows, baseCols];
  if (gridLayout === 'horizontal') return [baseCols, baseRows];

  const availW = gutterMargin === 'none' ? sheetW : sheetW - 36;
  const printableW = Math.max(20, availW - 2 * pageMargin);
  const printableH = Math.max(20, sheetH - 2 * pageMargin);
  const safeRefW = refW > 0 ? refW : 16;
  const safeRefH = refH > 0 ? refH : 9;

  const calcScale = (r, c) => {
    const cw = Math.max(10, (printableW - (c - 1) * slideGap) / c);
    const ch = Math.max(10, (printableH - (r - 1) * slideGap) / r);
    return Math.min(cw / safeRefW, ch / safeRefH);
  };

  const scaleV = calcScale(baseRows, baseCols);
  const scaleH = calcScale(baseCols, baseRows);

  if (Math.abs(scaleV - scaleH) < 1e-6) {
    return orientation === 'landscape' ? [baseCols, baseRows] : [baseRows, baseCols];
  }
  return scaleV > scaleH ? [baseRows, baseCols] : [baseCols, baseRows];
}

export function FileUpload() {
  const initialPrefsRef = useRef(undefined);
  if (initialPrefsRef.current === undefined) {
    initialPrefsRef.current = loadSavedPrintPrefs();
  }
  const initPrefs = initialPrefsRef.current || DEFAULT_PRINT_PREFS;

  const [files, setFiles] = useState([]);
  const filesCountRef = useRef(0);
  const [hasSavedPrefs, setHasSavedPrefs] = useState(Boolean(initialPrefsRef.current));
  const [isGlobalProcessing, setIsGlobalProcessing] = useState(false);
  const [isGameMinimized, setIsGameMinimized] = useState(false);
  const [watermark, setWatermark] = useState(initPrefs.watermark);
  const [isMerging, setIsMerging] = useState(false);
  const [mergedFilename, setMergedFilename] = useState('');
  const [invertColors, setInvertColors] = useState(initPrefs.invertColors);
  const [whitenBg, setWhitenBg] = useState(initPrefs.whitenBg);
  const [showFineTune, setShowFineTune] = useState(false);

  // Batch Intro/Outro cleaner flags
  const [autoSkipFirst, setAutoSkipFirst] = useState(false);
  const [autoSkipLast, setAutoSkipLast] = useState(false);
  const autoSkipRef = useRef({ first: false, last: false });

  // Editable Divider Page Modal state
  const [showDividerModal, setShowDividerModal] = useState(false);
  const [editingDividerId, setEditingDividerId] = useState(null);
  const [divTitle, setDivTitle] = useState('');
  const [divSubtitle, setDivSubtitle] = useState('');
  const [divStyle, setDivStyle] = useState('minimal');
  const [divSizeMode, setDivSizeMode] = useState('match');
  const [divCustomWmm, setDivCustomWmm] = useState('210');
  const [divCustomHmm, setDivCustomHmm] = useState('297');
  const [divImageUrl, setDivImageUrl] = useState('');
  const [divImageName, setDivImageName] = useState('');
  const [divInsertAfter, setDivInsertAfter] = useState('end');
  const [divSaving, setDivSaving] = useState(false);
  // When set, inserts pages directly INSIDE a specific PDF at insertAtIndex (0 = before P1, N = after PN)
  const [pageInsertTarget, setPageInsertTarget] = useState(null);
  const [insertTab, setInsertTab] = useState('document'); // 'document' | 'divider'
  const [insertStagedItems, setInsertStagedItems] = useState([]); // [{ id, name, type, pdfBytes, thumbs }]
  const [insertExtracting, setInsertExtracting] = useState(false);
  const [insertSkipInvert, setInsertSkipInvert] = useState(true);
  const [divError, setDivError] = useState('');

  const [editingFileId, setEditingFileId] = useState(null);
  const [editingName, setEditingName] = useState('');

  // Drag-and-drop queue reorder state
  const [draggedFileIdx, setDraggedFileIdx] = useState(null);
  const [dragOverFileIdx, setDragOverFileIdx] = useState(null);

  const API_BASE = (import.meta.env.VITE_API_URL || 'https://prepprint.onrender.com').replace(/\/$/, '');

  const [paperSize, setPaperSize] = useState(initPrefs.paperSize);
  const [nUp, setNUp] = useState(initPrefs.nUp);
  const [orientation, setOrientation] = useState(initPrefs.orientation);
  const [gridLayout, setGridLayout] = useState(initPrefs.gridLayout);
  const [gutterMargin, setGutterMargin] = useState(initPrefs.gutterMargin);
  const [pageMargin, setPageMargin] = useState(initPrefs.pageMargin);
  const [slideGap, setSlideGap] = useState(initPrefs.slideGap);
  const [showOutline, setShowOutline] = useState(initPrefs.showOutline);
  const [outlineColor, setOutlineColor] = useState(initPrefs.outlineColor);

  const [pdfJsLoaded, setPdfJsLoaded] = useState(false);
  const [pageMaps, setPageMaps] = useState({});
  const [fileAspects, setFileAspects] = useState({});
  const [activeModalFile, setActiveModalFile] = useState(null);
  const [modalInvertPreview, setModalInvertPreview] = useState(true);
  const [lastClickedPageIdx, setLastClickedPageIdx] = useState(null);

  // AbortController for instant zero-overhead cancellation
  const abortControllerRef = useRef(null);
  const isCancelledRef = useRef(false);

  // Expanded Sheet Preview Lightbox
  const [showSheetLightbox, setShowSheetLightbox] = useState(false);
  const [sheetZoom, setSheetZoom] = useState(1);
  const [sheetPan, setSheetPan] = useState({ x: 0, y: 0 });
  const sheetViewportRef = useRef(null);
  const sheetZoomRef = useRef(1);
  const sheetPanRef = useRef({ x: 0, y: 0 });
  const sheetDragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  // High-Res Slide Inspector inside Slice Modal
  const [inspectPageIdx, setInspectPageIdx] = useState(null);
  const [inspectHighResUrl, setInspectHighResUrl] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectZoom, setInspectZoom] = useState(1);
  const [inspectPan, setInspectPan] = useState({ x: 0, y: 0 });
  const inspectViewportRef = useRef(null);
  const inspectZoomRef = useRef(1);
  const inspectPanRef = useRef({ x: 0, y: 0 });
  const inspectDragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const inspectPinchRef = useRef({ active: false, startDist: 0, startZoom: 1 });
  const activePdfDocRef = useRef({ fileId: null, pdf: null });

  const [splitStart, setSplitStart] = useState('');
  const [splitEnd, setSplitEnd] = useState('');

  const canvasRef = useRef(null);
  const [gameScore, setGameScore] = useState(0);

  useEffect(() => { sheetZoomRef.current = sheetZoom; }, [sheetZoom]);
  useEffect(() => { sheetPanRef.current = sheetPan; }, [sheetPan]);
  useEffect(() => { inspectZoomRef.current = inspectZoom; }, [inspectZoom]);
  useEffect(() => { inspectPanRef.current = inspectPan; }, [inspectPan]);
  useEffect(() => { autoSkipRef.current = { first: autoSkipFirst, last: autoSkipLast }; }, [autoSkipFirst, autoSkipLast]);
  useEffect(() => { filesCountRef.current = files.length; }, [files.length]);

  // Persist last-used print settings locally in browser (zero server overhead)
  const prefsDidMountRef = useRef(false);
  useEffect(() => {
    if (!prefsDidMountRef.current) {
      prefsDidMountRef.current = true;
      return;
    }
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({
        paperSize, nUp, orientation, gridLayout, gutterMargin,
        pageMargin, slideGap, showOutline, outlineColor,
        invertColors, whitenBg, watermark
      }));
      setHasSavedPrefs(true);
    } catch {}
  }, [paperSize, nUp, orientation, gridLayout, gutterMargin, pageMargin, slideGap, showOutline, outlineColor, invertColors, whitenBg, watermark]);

  const resetPrintPreferences = () => {
    if (isGlobalProcessing) return;
    setPaperSize(DEFAULT_PRINT_PREFS.paperSize);
    setNUp(DEFAULT_PRINT_PREFS.nUp);
    setOrientation(DEFAULT_PRINT_PREFS.orientation);
    setGridLayout(DEFAULT_PRINT_PREFS.gridLayout);
    setGutterMargin(DEFAULT_PRINT_PREFS.gutterMargin);
    setPageMargin(DEFAULT_PRINT_PREFS.pageMargin);
    setSlideGap(DEFAULT_PRINT_PREFS.slideGap);
    setShowOutline(DEFAULT_PRINT_PREFS.showOutline);
    setOutlineColor(DEFAULT_PRINT_PREFS.outlineColor);
    setInvertColors(DEFAULT_PRINT_PREFS.invertColors);
    setWhitenBg(DEFAULT_PRINT_PREFS.whitenBg);
    setWatermark(DEFAULT_PRINT_PREFS.watermark);
    try { window.localStorage.removeItem(PREFS_STORAGE_KEY); } catch {}
    setHasSavedPrefs(false);
  };

  useEffect(() => {
    // Silent wake-up ping to prevent Render cold starts
    fetch(API_BASE).catch(() => {});

    if (window.pdfjsLib) {
      setPdfJsLoaded(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.async = true;
    script.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      setPdfJsLoaded(true);
    };
    document.body.appendChild(script);
  }, [API_BASE]);

  // Lock background page scroll while Exam Rage overlay is visible on phone/PC
  useEffect(() => {
    if (!isGlobalProcessing || isGameMinimized) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isGlobalProcessing, isGameMinimized]);

  const openSliceModal = (fileItem) => {
    setActiveModalFile(fileItem);
    setModalInvertPreview(fileItem.isDivider ? false : invertColors);
    setLastClickedPageIdx(null);
    setInspectPageIdx(null);
    setInspectHighResUrl(null);
  };

  const closeSliceModal = () => {
    setInspectPageIdx(null);
    setInspectHighResUrl(null);
    setActiveModalFile(null);
    setLastClickedPageIdx(null);
    if (activePdfDocRef.current.pdf) {
      try { activePdfDocRef.current.pdf.destroy(); } catch {}
      activePdfDocRef.current = { fileId: null, pdf: null };
    }
  };

  // Batch Auto-Skip First / Last Page toggles across all non-divider PDFs
  const toggleBatchSkipFirst = () => {
    const next = !autoSkipFirst;
    setAutoSkipFirst(next);
    setPageMaps(prev => {
      const updated = { ...prev };
      files.forEach(f => {
        if (f.isDivider) return;
        const pages = updated[f.id];
        if (!pages || pages.length < 2) return;
        const copy = [...pages];
        copy[0] = { ...copy[0], keep: !next };
        updated[f.id] = copy;
      });
      return updated;
    });
  };

  const toggleBatchSkipLast = () => {
    const next = !autoSkipLast;
    setAutoSkipLast(next);
    setPageMaps(prev => {
      const updated = { ...prev };
      files.forEach(f => {
        if (f.isDivider) return;
        const pages = updated[f.id];
        if (!pages || pages.length < 2) return;
        const copy = [...pages];
        copy[copy.length - 1] = { ...copy[copy.length - 1], keep: !next };
        updated[f.id] = copy;
      });
      return updated;
    });
  };

  // Open Divider Modal (Queue level: create new or edit existing divider)
  const openDividerModal = (existingItem = null) => {
    setPageInsertTarget(null);
    setInsertTab('divider');
    setInsertStagedItems([]);
    setInsertExtracting(false);
    setInsertSkipInvert(true);
    setDivError('');
    if (existingItem && existingItem.dividerConfig) {
      const c = existingItem.dividerConfig;
      setEditingDividerId(existingItem.id);
      setDivTitle(c.title || '');
      setDivSubtitle(c.subtitle || '');
      setDivStyle(c.style || 'minimal');
      setDivSizeMode(c.sizeMode || 'match');
      setDivCustomWmm(String(c.customWmm || '210'));
      setDivCustomHmm(String(c.customHmm || '297'));
      setDivImageUrl(c.imageDataUrl || '');
      setDivImageName(c.imageName || '');
      setDivInsertAfter('end');
    } else {
      setEditingDividerId(null);
      setDivTitle('');
      setDivSubtitle('');
      setDivStyle('minimal');
      setDivSizeMode('match');
      setDivCustomWmm('210');
      setDivCustomHmm('297');
      setDivImageUrl('');
      setDivImageName('');
      setDivInsertAfter(files.length > 0 ? files[files.length - 1].id : 'end');
    }
    setShowDividerModal(true);
  };

  // Open Insert Modal targeted directly BETWEEN pages of a PDF (Smallpdf-style '+' button)
  const openInsertBetweenPages = (fileItem, insertAtIndex, defaultTab = 'document') => {
    setEditingDividerId(null);
    setPageInsertTarget({ fileId: fileItem.id, insertAtIndex });
    setInsertTab(defaultTab);
    setInsertStagedItems([]);
    setInsertExtracting(false);
    setInsertSkipInvert(false);
    setDivError('');
    setDivTitle('');
    setDivSubtitle('');
    setDivStyle('minimal');
    setDivSizeMode('match');
    setDivCustomWmm('210');
    setDivCustomHmm('297');
    setDivImageUrl('');
    setDivImageName('');
    setShowDividerModal(true);
  };

  // Immediately extract all pages/images when user selects PDF, JPG, JPEG, PNG, WebP, etc.
  const handleStageInsertFiles = async (fileList) => {
    const picked = Array.from(fileList || []);
    if (picked.length === 0) return;
    setDivError('');
    setInsertExtracting(true);
    try {
      const targetPdfItem = pageInsertTarget
        ? files.find(f => f.id === pageInsertTarget.fileId)
        : files.find(f => !f.isDivider && fileAspects[f.id]);
      const matchedAspect = (targetPdfItem && fileAspects[targetPdfItem.id]) || { w: 595.28, h: 841.89 };

      const newlyStaged = [];
      for (const file of picked) {
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        const isImg = (file.type && file.type.startsWith('image/')) || /\.(jpe?g|png|webp|bmp|gif|jfif)$/i.test(file.name);
        if (!isPdf && !isImg) {
          setDivError(`Skipped "${file.name}" — please pick PDF, JPG, JPEG, PNG, or WebP files.`);
          continue;
        }
        try {
          if (isPdf) {
            const rawBuf = await file.arrayBuffer();
            const pdfBytes = new Uint8Array(rawBuf);
            // Validate pdf-lib can read it before staging
            await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
            const thumbs = await renderPdfBytesThumbnails(pdfBytes);
            if (!thumbs.length) throw new Error('No pages found in PDF.');
            newlyStaged.push({
              id: `stg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              name: file.name,
              type: 'pdf',
              pdfBytes,
              thumbs
            });
          } else {
            const imgAsset = await buildImagePdfAsset(file, matchedAspect.w, matchedAspect.h);
            newlyStaged.push({
              id: `stg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              name: file.name,
              type: 'image',
              pdfBytes: imgAsset.pdfBytes,
              thumbs: imgAsset.thumbs
            });
          }
        } catch (fileErr) {
          console.error('Error extracting file for insert:', file.name, fileErr);
          setDivError(`Could not read "${file.name}". If it's password-locked, unlock it first.`);
        }
      }
      if (newlyStaged.length > 0) {
        setInsertStagedItems(prev => {
          if (prev.length === 0) {
            const hasPdf = newlyStaged.some(item => item.type === 'pdf');
            // Auto-invert PDFs (usually dark coaching slides); keep original colors for image-only uploads
            setInsertSkipInvert(!hasPdf);
          }
          return [...prev, ...newlyStaged];
        });
      }
    } finally {
      setInsertExtracting(false);
    }
  };

  const removeStagedInsertItem = (stageId) => {
    setInsertStagedItems(prev => prev.filter(item => item.id !== stageId));
  };

  const handleDividerImageChange = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const { jpegUrl } = await normalizeImageToJpegDataUrl(file, 1400);
      setDivImageUrl(jpegUrl);
      setDivImageName(file.name);
    } catch (err) {
      console.error('Could not load divider image:', err);
    }
    e.target.value = '';
  };

  const handleSaveDivider = async () => {
    if (divSaving || insertExtracting) return;
    if (pageInsertTarget && insertTab === 'document' && insertStagedItems.length === 0) return;
    setDivError('');
    setDivSaving(true);
    try {
      // Determine target PDF dimensions in points
      const targetPdfItem = pageInsertTarget
        ? files.find(f => f.id === pageInsertTarget.fileId)
        : files.find(f => !f.isDivider && fileAspects[f.id]);
      const matchedAspect = (targetPdfItem && fileAspects[targetPdfItem.id]) || { w: 960, h: 540 };

      let targetW = matchedAspect.w;
      let targetH = matchedAspect.h;
      if (divSizeMode === 'a4') {
        targetW = 595.28;
        targetH = 841.89;
      } else if (divSizeMode === 'slide16x9') {
        targetW = 960;
        targetH = 540;
      } else if (divSizeMode === 'custom') {
        const wMm = clamp(parseFloat(divCustomWmm) || 210, 50, 1000);
        const hMm = clamp(parseFloat(divCustomHmm) || 297, 50, 1000);
        targetW = wMm * MM_TO_PT;
        targetH = hMm * MM_TO_PT;
      }

      // CASE A: Splice pages directly BETWEEN pages inside an existing PDF (Smallpdf-style)
      if (pageInsertTarget && targetPdfItem) {
        const baseBytes = await targetPdfItem.file.arrayBuffer();
        const baseDoc = await PDFDocument.load(baseBytes, { ignoreEncryption: true });
        const insertAt = clamp(pageInsertTarget.insertAtIndex, 0, baseDoc.getPageCount());
        let cursor = insertAt;
        const insertedEntries = [];

        if (insertTab === 'document' && insertStagedItems.length > 0) {
          for (const item of insertStagedItems) {
            const insertDoc = await PDFDocument.load(item.pdfBytes, { ignoreEncryption: true });
            const copiedPages = await baseDoc.copyPages(insertDoc, insertDoc.getPageIndices());
            copiedPages.forEach((cp, idx) => {
              baseDoc.insertPage(cursor, cp);
              cursor += 1;
              insertedEntries.push({
                index: 0,
                displayNum: 1,
                thumbnail: item.thumbs[idx] || item.thumbs[0] || '',
                keep: true,
                skipInvert: insertSkipInvert,
                isInserted: true
              });
            });
          }
        } else {
          const finalTitle = divTitle.trim() || 'Section Notes';
          const built = await buildDividerPdfAsset({
            title: finalTitle,
            subtitle: divSubtitle.trim(),
            style: divStyle,
            pageW: targetW,
            pageH: targetH,
            imageDataUrl: divImageUrl || ''
          });
          const dividerBytes = new Uint8Array(await built.pdfFile.arrayBuffer());
          const insertDoc = await PDFDocument.load(dividerBytes, { ignoreEncryption: true });
          const [cp] = await baseDoc.copyPages(insertDoc, [0]);
          baseDoc.insertPage(cursor, cp);
          insertedEntries.push({
            index: 0,
            displayNum: 1,
            thumbnail: built.thumbUrl,
            keep: true,
            skipInvert: true,
            isInserted: true
          });
        }

        const mergedBytes = await baseDoc.save();
        const updatedFile = new File([mergedBytes], targetPdfItem.file.name, { type: 'application/pdf' });

        // Reset cached pdf.js handle so Slide Inspector reads the newly spliced pages
        if (activePdfDocRef.current.fileId === targetPdfItem.id && activePdfDocRef.current.pdf) {
          try { activePdfDocRef.current.pdf.destroy(); } catch {}
          activePdfDocRef.current = { fileId: null, pdf: null };
        }

        setFiles(prev => prev.map(f => (
          f.id === targetPdfItem.id
            ? { ...f, file: updatedFile, status: 'idle', progress: 0, statusText: 'Waiting in queue...' }
            : f
        )));
        setActiveModalFile(prev => (prev && prev.id === targetPdfItem.id ? { ...prev, file: updatedFile } : prev));

        setPageMaps(prev => {
          const existing = prev[targetPdfItem.id] ? [...prev[targetPdfItem.id]] : [];
          existing.splice(insertAt, 0, ...insertedEntries);
          const reindexed = existing.map((p, i) => ({ ...p, index: i, displayNum: i + 1 }));
          return { ...prev, [targetPdfItem.id]: reindexed };
        });

        setShowDividerModal(false);
        setPageInsertTarget(null);
        setInsertStagedItems([]);
        return;
      }

      // CASE B: Insert or Edit a standalone Divider PDF item in the Lecture Queue
      const finalTitle = divTitle.trim() || 'Chapter Divider';
      const { pdfFile, thumbUrl, w, h } = await buildDividerPdfAsset({
        title: finalTitle,
        subtitle: divSubtitle.trim(),
        style: divStyle,
        pageW: targetW,
        pageH: targetH,
        imageDataUrl: divImageUrl || ''
      });

      const dividerConfig = {
        title: finalTitle,
        subtitle: divSubtitle.trim(),
        style: divStyle,
        sizeMode: divSizeMode,
        customWmm: divCustomWmm,
        customHmm: divCustomHmm,
        imageDataUrl: divImageUrl || '',
        imageName: divImageName || ''
      };

      const targetId = editingDividerId || `div_${Math.random().toString(36).substring(2, 9)}`;

      setPageMaps(prev => ({
        ...prev,
        [targetId]: [{ index: 0, displayNum: 1, thumbnail: thumbUrl, keep: true, skipInvert: true }]
      }));
      setFileAspects(prev => ({ ...prev, [targetId]: { w, h } }));

      if (editingDividerId) {
        setFiles(prev => prev.map(f => (
          f.id === editingDividerId
            ? { ...f, file: pdfFile, customName: finalTitle, dividerConfig, status: 'idle', progress: 0, statusText: 'Waiting in queue...' }
            : f
        )));
      } else {
        const newItem = {
          id: targetId,
          file: pdfFile,
          customName: finalTitle,
          isDivider: true,
          dividerConfig,
          status: 'idle',
          progress: 0,
          statusText: 'Waiting in queue...'
        };
        setFiles(prev => {
          if (prev.length >= 25) return prev;
          const next = [...prev];
          if (divInsertAfter === 'start') {
            next.unshift(newItem);
          } else if (divInsertAfter === 'end') {
            next.push(newItem);
          } else {
            const idx = next.findIndex(item => item.id === divInsertAfter);
            if (idx >= 0) next.splice(idx + 1, 0, newItem);
            else next.push(newItem);
          }
          return next;
        });
        setIsMerging(true);
      }

      setShowDividerModal(false);
      setEditingDividerId(null);
    } catch (err) {
      console.error('Failed to insert page/divider:', err);
      setDivError(err?.message || 'Could not insert pages. Please try a different file.');
    } finally {
      setDivSaving(false);
    }
  };

  // Render high-res page on demand when inspecting a slide in the Slice Modal
  useEffect(() => {
    if (inspectPageIdx === null || !activeModalFile || !window.pdfjsLib) return;
    let cancelled = false;
    setInspectLoading(true);
    setInspectZoom(1);
    setInspectPan({ x: 0, y: 0 });

    const loadHighResPage = async () => {
      try {
        let pdf = activePdfDocRef.current.fileId === activeModalFile.id ? activePdfDocRef.current.pdf : null;
        if (!pdf) {
          if (activePdfDocRef.current.pdf) {
            try { activePdfDocRef.current.pdf.destroy(); } catch {}
          }
          const arrayBuffer = await activeModalFile.file.arrayBuffer();
          pdf = await window.pdfjsLib.getDocument(new Uint8Array(arrayBuffer)).promise;
          if (cancelled) {
            try { pdf.destroy(); } catch {}
            return;
          }
          activePdfDocRef.current = { fileId: activeModalFile.id, pdf };
        }

        const page = await pdf.getPage(inspectPageIdx + 1);
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        canvas.width = 0;
        canvas.height = 0;

        if (!cancelled) {
          setInspectHighResUrl(dataUrl);
          setInspectLoading(false);
        }
      } catch (err) {
        console.error('Error rendering high-res slide preview:', err);
        if (!cancelled) setInspectLoading(false);
      }
    };

    loadHighResPage();
    return () => { cancelled = true; };
  }, [inspectPageIdx, activeModalFile]);

  // Cursor-anchored mouse-wheel zoom for Slide Inspector Lightbox
  useEffect(() => {
    const el = inspectViewportRef.current;
    if (!el || inspectPageIdx === null) return;

    const handleWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;

      const prevZoom = inspectZoomRef.current;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const nextZoom = clamp(prevZoom * factor, 0.75, 5);
      if (Math.abs(nextZoom - prevZoom) < 0.001) return;

      const prevPan = inspectPanRef.current;
      const ratio = nextZoom / prevZoom;
      const nextX = cx - (cx - prevPan.x) * ratio;
      const nextY = cy - (cy - prevPan.y) * ratio;

      setInspectZoom(nextZoom);
      setInspectPan(nextZoom <= 1.01 ? { x: 0, y: 0 } : { x: nextX, y: nextY });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [inspectPageIdx]);

  // Cursor-anchored mouse-wheel zoom for Expanded Sheet Preview Lightbox
  useEffect(() => {
    const el = sheetViewportRef.current;
    if (!el || !showSheetLightbox) return;

    const handleWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;

      const prevZoom = sheetZoomRef.current;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const nextZoom = clamp(prevZoom * factor, 0.75, 4);
      if (Math.abs(nextZoom - prevZoom) < 0.001) return;

      const prevPan = sheetPanRef.current;
      const ratio = nextZoom / prevZoom;
      const nextX = cx - (cx - prevPan.x) * ratio;
      const nextY = cy - (cy - prevPan.y) * ratio;

      setSheetZoom(nextZoom);
      setSheetPan(nextZoom <= 1.01 ? { x: 0, y: 0 } : { x: nextX, y: nextY });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [showSheetLightbox]);

  // Layered keyboard shortcuts (Inspector -> Sheet Lightbox -> Divider Modal -> Slice Modal)
  useEffect(() => {
    if (!activeModalFile && !showSheetLightbox && !showDividerModal) return;
    const onKeyDown = (e) => {
      if (inspectPageIdx !== null && activeModalFile) {
        const total = (pageMaps[activeModalFile.id] || []).length;
        if (e.key === 'Escape') {
          e.preventDefault();
          setInspectPageIdx(null);
          setInspectHighResUrl(null);
        } else if (e.key === 'ArrowRight' && inspectPageIdx < total - 1) {
          e.preventDefault();
          setInspectPageIdx(p => p + 1);
        } else if (e.key === 'ArrowLeft' && inspectPageIdx > 0) {
          e.preventDefault();
          setInspectPageIdx(p => p - 1);
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          setInspectZoom(z => clamp(z * 1.25, 0.75, 5));
        } else if (e.key === '-') {
          e.preventDefault();
          setInspectZoom(z => {
            const nz = clamp(z / 1.25, 0.75, 5);
            if (nz <= 1.01) setInspectPan({ x: 0, y: 0 });
            return nz;
          });
        } else if (e.key === '0') {
          e.preventDefault();
          setInspectZoom(1);
          setInspectPan({ x: 0, y: 0 });
        }
        return;
      }

      if (showDividerModal && e.key === 'Escape') {
        setShowDividerModal(false);
        setPageInsertTarget(null);
        return;
      }

      if (showSheetLightbox) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setShowSheetLightbox(false);
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          setSheetZoom(z => clamp(z * 1.25, 0.75, 4));
        } else if (e.key === '-') {
          e.preventDefault();
          setSheetZoom(z => {
            const nz = clamp(z / 1.25, 0.75, 4);
            if (nz <= 1.01) setSheetPan({ x: 0, y: 0 });
            return nz;
          });
        } else if (e.key === '0') {
          e.preventDefault();
          setSheetZoom(1);
          setSheetPan({ x: 0, y: 0 });
        }
        return;
      }

      if (activeModalFile && e.key === 'Escape') {
        closeSliceModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModalFile, inspectPageIdx, showSheetLightbox, showDividerModal, pageMaps]);

  // Exam Rage Canvas Mini-Game (pauses cleanly when minimized, touch-locked on mobile)
  useEffect(() => {
    if (!isGlobalProcessing || isGameMinimized || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let animationFrameId;
    canvas.width = 500;
    canvas.height = 300;

    let items = [], particles = [], splats = [], combos = [], slashTrail = [];
    const targetEmojis = ['⏰', '🧮', '📚', '📝', '✏️'];
    let scoreCounter = 0, sliceTimestamps = [];

    class TargetItem {
      constructor() {
        this.x = Math.random() * (canvas.width * 0.6) + canvas.width * 0.2;
        this.y = canvas.height + 20;
        this.vx = (Math.random() - 0.5) * 3;
        this.vy = -(Math.random() * 3 + 7);
        this.gravity = 0.16;
        this.rotation = Math.random() * Math.PI;
        this.vRot = (Math.random() - 0.5) * 0.08;
        this.emoji = targetEmojis[Math.floor(Math.random() * targetEmojis.length)];
        this.radius = 20;
        this.isSliced = false;
        this.color = ['#3b82f6', '#ec4899', '#10b981', '#f59e0b', '#8b5cf6'][Math.floor(Math.random() * 5)];
      }
      update() { this.vy += this.gravity; this.x += this.vx; this.y += this.vy; this.rotation += this.vRot; }
      draw() {
        ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.rotation);
        ctx.font = '28px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (this.isSliced) { ctx.globalAlpha = 0.4; ctx.fillText(this.emoji, -12, -4); ctx.fillText(this.emoji, 12, 4); }
        else { ctx.fillText(this.emoji, 0, 0); }
        ctx.restore();
      }
    }

    class NeonSplat {
      constructor(x, y, color) { this.x = x; this.y = y; this.color = color; this.radius = Math.random() * 12 + 10; this.alpha = 0.5; }
      update() { this.alpha -= 0.006; }
      draw() { ctx.save(); ctx.globalAlpha = this.alpha; ctx.fillStyle = this.color; ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    }

    class FloatingCombo {
      constructor(x, y, count) { this.x = x; this.y = y - 15; this.count = count; this.alpha = 1.0; }
      update() { this.y -= 1; this.alpha -= 0.03; }
      draw() { ctx.save(); ctx.globalAlpha = this.alpha; ctx.font = 'bold 18px sans-serif'; ctx.fillStyle = '#f59e0b'; ctx.textAlign = 'center'; ctx.fillText(`${this.count}x COMBO!`, this.x, this.y); ctx.restore(); }
    }

    class BurstParticle {
      constructor(x, y, color) { this.x = x; this.y = y; this.vx = (Math.random() - 0.5) * 6; this.vy = (Math.random() - 0.5) * 6; this.alpha = 1; this.decay = Math.random() * 0.05 + 0.03; this.size = Math.random() * 3 + 2; this.color = color; }
      update() { this.x += this.vx; this.y += this.vy; this.alpha -= this.decay; }
      draw() { ctx.save(); ctx.globalAlpha = this.alpha; ctx.fillStyle = this.color; ctx.fillRect(this.x, this.y, this.size, this.size); ctx.restore(); }
    }

    const checkSliceInteraction = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      const mouseX = ((clientX - rect.left) / rect.width) * canvas.width;
      const mouseY = ((clientY - rect.top) / rect.height) * canvas.height;
      slashTrail.push({ x: mouseX, y: mouseY, alpha: 1.0 });
      const now = Date.now();
      let slicedThisFrame = 0, lastX = mouseX, lastY = mouseY;

      items.forEach(item => {
        if (!item.isSliced) {
          if (Math.abs(item.x - mouseX) < item.radius + 8 && Math.abs(item.y - mouseY) < item.radius + 8) {
            item.isSliced = true; slicedThisFrame++; lastX = item.x; lastY = item.y; sliceTimestamps.push(now);
            splats.push(new NeonSplat(item.x, item.y, item.color));
            for (let i = 0; i < 8; i++) particles.push(new BurstParticle(item.x, item.y, item.color));
          }
        }
      });

      if (slicedThisFrame > 0) {
        sliceTimestamps = sliceTimestamps.filter(t => now - t < 600);
        if (sliceTimestamps.length >= 3) { combos.push(new FloatingCombo(lastX, lastY, sliceTimestamps.length)); scoreCounter += 25; }
        else { scoreCounter += 10; }
        setGameScore(scoreCounter);
      }
    };

    const handleMouseMove = (e) => {
      if (e.buttons === 1 || e.type === 'mousedown') {
        checkSliceInteraction(e.clientX, e.clientY);
      }
    };

    const handleTouch = (e) => {
      if (e.cancelable) e.preventDefault();
      const point = e.touches && e.touches[0];
      if (point) checkSliceInteraction(point.clientX, point.clientY);
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mousedown', handleMouseMove);
    canvas.addEventListener('touchstart', handleTouch, { passive: false });
    canvas.addEventListener('touchmove', handleTouch, { passive: false });

    const gameLoop = () => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      splats.forEach((s, idx) => { s.update(); s.draw(); if (s.alpha <= 0) splats.splice(idx, 1); });
      if (Math.random() < 0.025 && items.length < 4) items.push(new TargetItem());
      items.forEach((item, index) => { item.update(); item.draw(); if (item.y > canvas.height + 30) items.splice(index, 1); });
      particles.forEach((p, idx) => { p.update(); p.draw(); if (p.alpha <= 0) particles.splice(idx, 1); });
      combos.forEach((c, idx) => { c.update(); c.draw(); if (c.alpha <= 0) combos.splice(idx, 1); });
      if (slashTrail.length > 1) {
        ctx.save(); ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.strokeStyle = '#3b82f6'; ctx.beginPath(); ctx.moveTo(slashTrail[0].x, slashTrail[0].y);
        for (let k = 1; k < slashTrail.length; k++) ctx.lineTo(slashTrail[k].x, slashTrail[k].y);
        ctx.stroke(); ctx.restore();
      }
      slashTrail.forEach((node, idx) => { node.alpha -= 0.12; if (node.alpha <= 0) slashTrail.splice(idx, 1); });
      animationFrameId = requestAnimationFrame(gameLoop);
    };

    gameLoop();

    return () => {
      cancelAnimationFrame(animationFrameId);
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mousedown', handleMouseMove);
      canvas.removeEventListener('touchstart', handleTouch);
      canvas.removeEventListener('touchmove', handleTouch);
    };
  }, [isGlobalProcessing, isGameMinimized]);

  const generateThumbnails = async (fileObj, id) => {
    if (!window.pdfjsLib) return;
    try {
      const fileReader = new FileReader();
      fileReader.onload = async function () {
        try {
          const typedarray = new Uint8Array(this.result);
          const pdf = await window.pdfjsLib.getDocument({ data: typedarray }).promise;
          const totalPages = pdf.numPages;
          const pagesArray = [];
          for (let i = 1; i <= totalPages; i++) {
            const page = await pdf.getPage(i);
            if (i === 1) {
              // Store true unscaled PDF points so Divider "Match Uploaded PDF" uses exact dimensions
              const trueVp = page.getViewport({ scale: 1.0 });
              setFileAspects(prev => ({ ...prev, [id]: { w: trueVp.width, h: trueVp.height } }));
            }
            const viewport = page.getViewport({ scale: 0.35 });
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: context, viewport: viewport }).promise;
            const thumbDataUrl = canvas.toDataURL('image/jpeg', 0.68);
            canvas.width = 0;
            canvas.height = 0;

            let keep = true;
            if (totalPages >= 2) {
              if (i === 1 && autoSkipRef.current.first) keep = false;
              if (i === totalPages && autoSkipRef.current.last) keep = false;
            }
            pagesArray.push({ index: i - 1, displayNum: i, thumbnail: thumbDataUrl, keep });
          }
          try { pdf.destroy(); } catch {}
          setPageMaps(prev => ({ ...prev, [id]: pagesArray }));
        } catch (renderErr) {
          console.error('Error rendering PDF thumbnails:', renderErr);
          setFiles(prev => prev.map(f => (
            f.id === id ? { ...f, status: 'error', statusText: 'Could not read PDF (may be corrupted or locked).' } : f
          )));
        }
      };
      fileReader.readAsArrayBuffer(fileObj);
    } catch (err) {
      console.error("Error drawing client thumbnails:", err);
    }
  };

  const onDrop = useCallback(async (acceptedFiles) => {
    const remainingSlots = Math.max(0, 25 - filesCountRef.current);
    const filesToProcess = acceptedFiles.slice(0, remainingSlots);
    const newItems = [];
    for (const file of filesToProcess) {
      const id = `f_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const isImg = (file.type && file.type.startsWith('image/')) || /\.(jpe?g|png|webp|bmp|gif|jfif)$/i.test(file.name);
      if (isPdf) {
        generateThumbnails(file, id);
        newItems.push({ id, file, customName: '', isDivider: false, status: 'idle', progress: 0, statusText: 'Waiting in queue...' });
      } else if (isImg) {
        try {
          const { pdfBytes, thumbs } = await buildImagePdfAsset(file, 595.28, 841.89);
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'Image';
          const pdfFile = new File([pdfBytes], `${baseName}.pdf`, { type: 'application/pdf' });
          setPageMaps(prev => ({
            ...prev,
            [id]: [{ index: 0, displayNum: 1, thumbnail: thumbs[0] || '', keep: true, skipInvert: true, isInserted: true }]
          }));
          setFileAspects(prev => ({ ...prev, [id]: { w: 595.28, h: 841.89 } }));
          newItems.push({ id, file: pdfFile, customName: '', isDivider: false, status: 'idle', progress: 0, statusText: 'Waiting in queue...' });
        } catch (err) {
          console.error('Failed to convert dropped image to PDF:', file.name, err);
        }
      }
    }
    if (newItems.length > 0) {
      setFiles(prev => [...prev, ...newItems].slice(0, 25));
    }
  }, [pdfJsLoaded]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg', '.jfif'],
      'image/png': ['.png'],
      'image/webp': ['.webp'],
      'image/bmp': ['.bmp'],
      'image/gif': ['.gif']
    },
    maxFiles: 25,
    disabled: isGlobalProcessing || !pdfJsLoaded
  });

  const applyPrintPreset = (preset) => {
    if (isGlobalProcessing) return;
    const s = preset.settings;
    setNUp(s.nUp);
    setOrientation(s.orientation);
    setGridLayout(s.gridLayout);
    setGutterMargin(s.gutterMargin);
    setPageMargin(s.pageMargin);
    setSlideGap(s.slideGap);
    setShowOutline(s.showOutline);
    setInvertColors(s.invertColors);
    if (typeof s.whitenBg === 'boolean') setWhitenBg(s.whitenBg);
  };

  const activePresetId = useMemo(() => {
    const match = PRINT_PRESETS.find(({ settings: s }) => (
      nUp === s.nUp &&
      orientation === s.orientation &&
      gridLayout === s.gridLayout &&
      gutterMargin === s.gutterMargin &&
      pageMargin === s.pageMargin &&
      slideGap === s.slideGap &&
      showOutline === s.showOutline &&
      invertColors === s.invertColors
    ));
    return match ? match.id : null;
  }, [nUp, orientation, gridLayout, gutterMargin, pageMargin, slideGap, showOutline, invertColors]);

  const startRenaming = (fileItem) => {
    setEditingFileId(fileItem.id);
    setEditingName(fileItem.customName || stripPdfExt(fileItem.file.name));
  };

  const commitRename = (fileId) => {
    const cleaned = sanitizeFilename(editingName);
    setFiles(prev => prev.map(f => {
      if (f.id !== fileId) return f;
      const origBase = stripPdfExt(f.file.name);
      const nextCustom = !cleaned || cleaned === `PrepPrint_${origBase}` ? '' : cleaned;
      return { ...f, customName: nextCustom };
    }));
    setEditingFileId(null);
    setEditingName('');
  };

  const cancelRename = () => {
    setEditingFileId(null);
    setEditingName('');
  };

  const removeFile = (id) => {
    if (editingFileId === id) cancelRename();
    if (activeModalFile?.id === id) closeSliceModal();
    setFiles(prev => prev.filter(f => f.id !== id));
    setPageMaps(prev => { const copy = { ...prev }; delete copy[id]; return copy; });
    setFileAspects(prev => { const copy = { ...prev }; delete copy[id]; return copy; });
  };

  const handleClearQueue = () => {
    closeSliceModal();
    setShowSheetLightbox(false);
    setShowDividerModal(false);
    setFiles([]);
    setPageMaps({});
    setFileAspects({});
    setMergedFilename('');
    setEditingFileId(null);
    setEditingName('');
    setAutoSkipFirst(false);
    setAutoSkipLast(false);
  };

  const moveFile = (index, direction) => {
    setFiles(prev => {
      const newFiles = [...prev];
      if (direction === 'up' && index > 0) [newFiles[index - 1], newFiles[index]] = [newFiles[index], newFiles[index - 1]];
      else if (direction === 'down' && index < newFiles.length - 1) [newFiles[index + 1], newFiles[index]] = [newFiles[index], newFiles[index + 1]];
      return newFiles;
    });
  };

  const reorderFile = (fromIdx, toIdx) => {
    if (fromIdx === null || toIdx === null || fromIdx === toIdx) return;
    setFiles(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const togglePageSelection = (fileId, pageIndex, shiftKey = false) => {
    setPageMaps(prev => {
      const currentPages = prev[fileId] ? [...prev[fileId]] : [];
      if (!currentPages[pageIndex]) return prev;

      if (shiftKey && lastClickedPageIdx !== null && lastClickedPageIdx !== pageIndex && currentPages[lastClickedPageIdx]) {
        const targetKeep = !currentPages[pageIndex].keep;
        const start = Math.min(lastClickedPageIdx, pageIndex);
        const end = Math.max(lastClickedPageIdx, pageIndex);
        for (let i = start; i <= end; i++) {
          currentPages[i] = { ...currentPages[i], keep: targetKeep };
        }
      } else {
        currentPages[pageIndex] = { ...currentPages[pageIndex], keep: !currentPages[pageIndex].keep };
      }
      return { ...prev, [fileId]: currentPages };
    });
    setLastClickedPageIdx(pageIndex);
  };

  const applyRangeSplit = () => {
    if (!activeModalFile || !splitStart || !splitEnd) return;
    const start = parseInt(splitStart);
    const end = parseInt(splitEnd);
    if (isNaN(start) || isNaN(end) || start > end) return;
    setPageMaps(prev => {
      const currentPages = prev[activeModalFile.id] ? [...prev[activeModalFile.id]] : [];
      const updatedPages = currentPages.map(page => ({ ...page, keep: page.displayNum >= start && page.displayNum <= end }));
      return { ...prev, [activeModalFile.id]: updatedPages };
    });
    setSplitStart('');
    setSplitEnd('');
  };

  const keepAllPages = () => {
    if (!activeModalFile) return;
    setPageMaps(prev => {
      const currentPages = prev[activeModalFile.id] ? [...prev[activeModalFile.id]] : [];
      return { ...prev, [activeModalFile.id]: currentPages.map(page => ({ ...page, keep: true })) };
    });
  };

  const skipCoverPage = () => {
    if (!activeModalFile) return;
    setPageMaps(prev => {
      const currentPages = prev[activeModalFile.id] ? [...prev[activeModalFile.id]] : [];
      if (currentPages.length === 0) return prev;
      currentPages[0] = { ...currentPages[0], keep: !currentPages[0].keep };
      return { ...prev, [activeModalFile.id]: currentPages };
    });
  };

  const skipLastPage = () => {
    if (!activeModalFile) return;
    setPageMaps(prev => {
      const currentPages = prev[activeModalFile.id] ? [...prev[activeModalFile.id]] : [];
      if (currentPages.length < 2) return prev;
      const last = currentPages.length - 1;
      currentPages[last] = { ...currentPages[last], keep: !currentPages[last].keep };
      return { ...prev, [activeModalFile.id]: currentPages };
    });
  };

  const invertPageSelection = () => {
    if (!activeModalFile) return;
    setPageMaps(prev => {
      const currentPages = prev[activeModalFile.id] ? [...prev[activeModalFile.id]] : [];
      return { ...prev, [activeModalFile.id]: currentPages.map(page => ({ ...page, keep: !page.keep })) };
    });
  };

  const keepOddOrEven = (mode) => {
    if (!activeModalFile) return;
    setPageMaps(prev => {
      const currentPages = prev[activeModalFile.id] ? [...prev[activeModalFile.id]] : [];
      return {
        ...prev,
        [activeModalFile.id]: currentPages.map(page => ({
          ...page,
          keep: mode === 'odd' ? page.displayNum % 2 === 1 : page.displayNum % 2 === 0
        }))
      };
    });
  };

  const handleCancelProcessing = () => {
    isCancelledRef.current = true;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGlobalProcessing(false);
    setIsGameMinimized(false);
    setFiles(prev => prev.map(f => (
      f.status === 'processing'
        ? { ...f, status: 'idle', progress: 0, statusText: 'Cancelled — ready to adjust settings' }
        : f
    )));
  };

  const processSingleFile = async (fileId, currentFile, customName, isDivider, signal) => {
    const updateFile = (updates) => setFiles(prev => prev.map(f => f.id === fileId ? { ...f, ...updates } : f));

    const filePages = pageMaps[fileId];
    if (filePages && filePages.length > 0 && filePages.every(p => !p.keep)) {
      updateFile({ status: 'error', progress: 0, statusText: 'All pages deleted — keep at least 1 page.' });
      return;
    }

    updateFile({ status: 'processing', progress: 15, statusText: 'Uploading...' });

    const explicitPages = filePages ? filePages.filter(p => p.keep).map(p => p.index).join(',') : '';
    const formData = new FormData();
    formData.append('file', currentFile);
    formData.append('watermark', watermark);
    formData.append('pages_to_keep', explicitPages);
    formData.append('paper_size', paperSize);
    formData.append('n_up', nUp);
    formData.append('orientation', orientation);
    formData.append('grid_layout', gridLayout);
    formData.append('gutter_margin', gutterMargin);
    formData.append('invert_colors', invertColors);
    formData.append('whiten_bg', invertColors && whitenBg);
    const skipInvertPages = filePages ? filePages.filter(p => p.keep && p.skipInvert).map(p => p.index).join(',') : '';
    formData.append('skip_invert', isDivider ? 'true' : 'false');
    formData.append('skip_invert_pages', skipInvertPages);
    formData.append('page_margin', pageMargin);
    formData.append('slide_gap', slideGap);
    formData.append('show_outline', showOutline);
    formData.append('outline_color', outlineColor);

    const progressInterval = setInterval(() => {
      setFiles(prev => prev.map(f => (f.id === fileId && f.status === 'processing' && f.progress < 85) ? { ...f, progress: f.progress + 1 } : f));
    }, 600);

    try {
      const response = await fetch(`${API_BASE}/api/v1/process-pdf`, { method: 'POST', body: formData, signal });
      clearInterval(progressInterval);
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Server busy or waking up. Try again.');
      }

      const cleanedCustom = sanitizeFilename(customName);
      const downloadName = cleanedCustom
        ? `${cleanedCustom}.pdf`
        : `PrepPrint_${stripPdfExt(currentFile.name)}.pdf`;

      const rawBlob = await response.blob();
      if (isCancelledRef.current) return;
      if (!rawBlob || rawBlob.size === 0) {
        throw new Error('Server returned an empty PDF. Please try again.');
      }
      const pdfBlob = rawBlob.type === 'application/pdf' ? rawBlob : new Blob([rawBlob], { type: 'application/pdf' });

      const downloadUrl = window.URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 4000);

      updateFile({ status: 'success', progress: 100, statusText: 'Complete!' });
    } catch (err) {
      clearInterval(progressInterval);
      if (err.name === 'AbortError' || isCancelledRef.current) {
        updateFile({ status: 'idle', progress: 0, statusText: 'Cancelled — ready to adjust settings' });
      } else {
        updateFile({ status: 'error', progress: 0, statusText: err.message || 'Failed. Please retry.' });
      }
    }
  };

  const processMergedFiles = async (signal) => {
    const hasAnyPage = files.some(f => {
      const fp = pageMaps[f.id];
      return !fp || fp.length === 0 || fp.some(p => p.keep);
    });
    if (!hasAnyPage) {
      setFiles(prev => prev.map(f => ({ ...f, status: 'error', progress: 0, statusText: 'Keep at least 1 page to merge.' })));
      return;
    }

    setFiles(prev => prev.map(f => ({ ...f, status: 'processing', progress: 15, statusText: 'Processing...' })));

    const formData = new FormData();
    const skipInvertIndices = [];
    files.forEach((f, idx) => {
      formData.append('files', f.file);
      if (f.isDivider) skipInvertIndices.push(idx);
    });
    formData.append('watermark', watermark);
    formData.append('paper_size', paperSize);
    formData.append('n_up', nUp);
    formData.append('orientation', orientation);
    formData.append('grid_layout', gridLayout);
    formData.append('gutter_margin', gutterMargin);
    formData.append('invert_colors', invertColors);
    formData.append('whiten_bg', invertColors && whitenBg);
    formData.append('skip_invert_indices', skipInvertIndices.join(','));
    formData.append('page_margin', pageMargin);
    formData.append('slide_gap', slideGap);
    formData.append('show_outline', showOutline);
    formData.append('outline_color', outlineColor);

    files.forEach(f => {
      const fp = pageMaps[f.id] || [];
      const kept = fp.filter(p => p.keep);
      const explicitPages = fp.length > 0 && kept.length === 0 ? 'none' : kept.map(p => p.index).join(',');
      const skipPages = kept.filter(p => p.skipInvert).map(p => p.index).join(',');
      formData.append('page_maps', explicitPages);
      formData.append('skip_invert_page_maps', skipPages);
    });

    const progressInterval = setInterval(() => {
      setFiles(prev => prev.map(f => (f.status === 'processing' && f.progress < 85) ? { ...f, progress: f.progress + 1, statusText: 'Compiling layout...' } : f));
    }, 800);

    try {
      const response = await fetch(`${API_BASE}/api/v1/merge-pdfs`, { method: 'POST', body: formData, signal });
      clearInterval(progressInterval);
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Merge failed. Server may be waking up.');
      }

      const cleanedMerged = sanitizeFilename(mergedFilename);
      const mergedDownloadName = cleanedMerged ? `${cleanedMerged}.pdf` : 'PrepPrint_Merged.pdf';

      const rawBlob = await response.blob();
      if (isCancelledRef.current) return;
      if (!rawBlob || rawBlob.size === 0) {
        throw new Error('Server returned an empty PDF. Please try again.');
      }
      const pdfBlob = rawBlob.type === 'application/pdf' ? rawBlob : new Blob([rawBlob], { type: 'application/pdf' });

      const downloadUrl = window.URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = mergedDownloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 4000);

      setFiles(prev => prev.map(f => ({ ...f, status: 'success', progress: 100, statusText: 'Merged!' })));
    } catch (err) {
      clearInterval(progressInterval);
      if (err.name === 'AbortError' || isCancelledRef.current) {
        setFiles(prev => prev.map(f => ({ ...f, status: 'idle', progress: 0, statusText: 'Cancelled — ready to adjust settings' })));
      } else {
        setFiles(prev => prev.map(f => ({ ...f, status: 'error', progress: 0, statusText: err.message || 'Merge failed.' })));
      }
    }
  };

  const handleProcessAll = async () => {
    if (editingFileId) cancelRename();
    isCancelledRef.current = false;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setGameScore(0);
    setIsGameMinimized(false);
    setIsGlobalProcessing(true);

    if (isMerging && files.length > 1) {
      await processMergedFiles(controller.signal);
    } else {
      const shouldReprocessAll = files.every(f => f.status === 'success');
      for (let i = 0; i < files.length; i++) {
        if (isCancelledRef.current) break;
        if (shouldReprocessAll || files[i].status === 'idle' || files[i].status === 'error') {
          await processSingleFile(files[i].id, files[i].file, files[i].customName, Boolean(files[i].isDivider), controller.signal);
          if (i < files.length - 1 && !isCancelledRef.current) {
            await new Promise(res => setTimeout(res, 350));
          }
        }
      }
    }

    abortControllerRef.current = null;
    setIsGlobalProcessing(false);
    setIsGameMinimized(false);
  };

  const hasFiles = files.length > 0;
  const hasRealPdfs = files.some(f => !f.isDivider);
  const allCompleted = hasFiles && files.every(f => f.status === 'success');

  const selectedPaper = PAPER_SIZES[paperSize] || PAPER_SIZES.a4;
  const [baseRows, baseCols] = PORTRAIT_GRID_MAP[nUp] || [1, 1];
  const hasGridFlip = baseRows !== baseCols;
  const isLandscapePreview = orientation === 'landscape';
  const sheetW = isLandscapePreview ? selectedPaper.h : selectedPaper.w;
  const sheetH = isLandscapePreview ? selectedPaper.w : selectedPaper.h;
  const firstAspectHolder = files.find(f => !f.isDivider && fileAspects[f.id]) || files[0];
  const activeAspect = (firstAspectHolder && fileAspects[firstAspectHolder.id]) || { w: 16, h: 9 };
  const [previewRows, previewCols] = resolveGridDimensions(
    nUp, orientation, gridLayout, sheetW, sheetH, pageMargin, slideGap, gutterMargin, activeAspect.w, activeAspect.h
  );
  const previewScale = 116 / Math.max(sheetW, sheetH);
  const previewWidthPx = Math.round(sheetW * previewScale);
  const previewHeightPx = Math.round(sheetH * previewScale);
  const previewMarginPx = Math.max(2, Math.round(pageMargin / 4));
  const previewGapPx = Math.round(slideGap / 3);

  const largeScale = 520 / Math.max(sheetW, sheetH);
  const largeWidthPx = Math.round(sheetW * largeScale);
  const largeHeightPx = Math.round(sheetH * largeScale);
  const largeMarginPx = Math.max(4, Math.round(pageMargin * largeScale));
  const largeGapPx = Math.round(slideGap * largeScale);
  const largeGutterPx = Math.round(36 * largeScale);

  const previewSlides = useMemo(() => {
    const collected = [];
    const sourceFiles = isMerging ? files : files.slice(0, 1);
    for (const f of sourceFiles) {
      const pages = pageMaps[f.id];
      if (!pages) continue;
      for (const p of pages) {
        if (p.keep) {
          collected.push({ ...p, isDivider: Boolean(f.isDivider || p.skipInvert) });
          if (collected.length >= nUp) return collected;
        }
      }
    }
    return collected;
  }, [files, pageMaps, nUp, isMerging]);

  const totalKeptPages = files.reduce((sum, f) => {
    const pages = pageMaps[f.id];
    if (!pages || pages.length === 0) return sum;
    return sum + pages.filter(p => p.keep).length;
  }, 0);
  const estimatedSheets = totalKeptPages > 0 ? Math.ceil(totalKeptPages / nUp) : 0;
  const paperSavedPct = totalKeptPages > 0 && totalKeptPages > estimatedSheets
    ? Math.round(((totalKeptPages - estimatedSheets) / totalKeptPages) * 100)
    : 0;

  const currentModalPages = activeModalFile ? (pageMaps[activeModalFile.id] || []) : [];
  const inspectedPage = inspectPageIdx !== null ? currentModalPages[inspectPageIdx] : null;
  const isCoverKept = currentModalPages.length > 0 ? currentModalPages[0].keep : true;
  const isLastKept = currentModalPages.length > 1 ? currentModalPages[currentModalPages.length - 1].keep : true;

  const slidePreviewFilter = (isDivider = false, useInvert = invertColors) => {
    if (isDivider || !useInvert) return 'none';
    return whitenBg
      ? 'invert(1) hue-rotate(180deg) brightness(1.12) contrast(1.08)'
      : 'invert(1) hue-rotate(180deg)';
  };

  // Pointer drag handlers for Inspector Lightbox
  const handleInspectPointerDown = (e) => {
    if (inspectZoom <= 1.01) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    inspectDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: inspectPan.x,
      origY: inspectPan.y
    };
  };

  const handleInspectPointerMove = (e) => {
    if (!inspectDragRef.current.active) return;
    setInspectPan({
      x: inspectDragRef.current.origX + (e.clientX - inspectDragRef.current.startX),
      y: inspectDragRef.current.origY + (e.clientY - inspectDragRef.current.startY)
    });
  };

  const handleInspectPointerUp = () => {
    inspectDragRef.current.active = false;
  };

  const handleInspectTouchStart = (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      inspectPinchRef.current = {
        active: true,
        startDist: Math.hypot(dx, dy) || 1,
        startZoom: inspectZoomRef.current
      };
    }
  };

  const handleInspectTouchMove = (e) => {
    if (inspectPinchRef.current.active && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy) || 1;
      const nextZoom = clamp(inspectPinchRef.current.startZoom * (dist / inspectPinchRef.current.startDist), 0.75, 5);
      setInspectZoom(nextZoom);
      if (nextZoom <= 1.01) setInspectPan({ x: 0, y: 0 });
    }
  };

  const handleInspectTouchEnd = (e) => {
    if (e.touches.length < 2) inspectPinchRef.current.active = false;
  };

  // Pointer drag handlers for Expanded Sheet Lightbox
  const handleSheetPointerDown = (e) => {
    if (sheetZoom <= 1.01) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    sheetDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: sheetPan.x,
      origY: sheetPan.y
    };
  };

  const handleSheetPointerMove = (e) => {
    if (!sheetDragRef.current.active) return;
    setSheetPan({
      x: sheetDragRef.current.origX + (e.clientX - sheetDragRef.current.startX),
      y: sheetDragRef.current.origY + (e.clientY - sheetDragRef.current.startY)
    });
  };

  const handleSheetPointerUp = () => {
    sheetDragRef.current.active = false;
  };

  // Reusable Print Settings Panel
  const renderSettingsPanel = (isCompactHero = false) => (
    <div className="bg-white dark:bg-slate-900/70 border border-gray-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-4">
      {/* Quick Presets */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-blue-500" />
            Quick Print Presets
          </span>
          <div className="flex items-center gap-2">
            {activePresetId && (
              <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">Preset Active</span>
            )}
            {hasSavedPrefs && (
              <button
                type="button"
                disabled={isGlobalProcessing}
                onClick={resetPrintPreferences}
                title="Your last-used settings are restored automatically. Click to reset to defaults."
                className="text-[10px] font-bold text-gray-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PRINT_PRESETS.map(preset => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.hint}
                disabled={isGlobalProcessing}
                onClick={() => applyPrintPreset(preset)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap transition-all disabled:opacity-50 ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-gray-50 dark:bg-gray-800/70 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Core 4 Controls: 2x2 on mobile & sidebar, 4-col in empty hero on PC */}
      <div className={`grid grid-cols-2 ${isCompactHero ? 'lg:grid-cols-4' : ''} gap-3`}>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">Slides per Page</label>
          <select
            value={nUp} onChange={(e) => setNUp(parseInt(e.target.value))} disabled={isGlobalProcessing}
            className="w-full px-2.5 py-2 text-xs sm:text-sm font-medium border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="1">1 Slide / page</option>
            <option value="2">2 Slides / page</option>
            <option value="3">3 Slides (Notes)</option>
            <option value="4">4 Slides / page</option>
            <option value="6">6 Slides / page</option>
            <option value="8">8 Slides / page</option>
            <option value="9">9 Slides / page</option>
            <option value="12">12 Slides / page</option>
            <option value="16">16 Slides / page</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">Color Mode</label>
          <button
            type="button"
            disabled={isGlobalProcessing}
            onClick={() => setInvertColors(!invertColors)}
            className={`w-full flex items-center justify-between px-2.5 py-2 border rounded-lg cursor-pointer transition-all disabled:opacity-50 ${
              invertColors
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                : 'border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300'
            }`}
          >
            <span className="text-xs sm:text-sm font-semibold truncate">{invertColors ? 'Dark ➔ Light' : 'Original'}</span>
            <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${invertColors ? 'border-blue-600' : 'border-gray-400'}`}>
              {invertColors && <div className="w-2 h-2 rounded-full bg-blue-600" />}
            </div>
          </button>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">Paper Size</label>
          <select
            value={paperSize} onChange={(e) => setPaperSize(e.target.value)} disabled={isGlobalProcessing}
            className="w-full px-2.5 py-2 text-xs sm:text-sm font-medium border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            {Object.entries(PAPER_SIZES).map(([key, info]) => (
              <option key={key} value={key}>{info.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">Orientation</label>
          <select
            value={orientation} onChange={(e) => setOrientation(e.target.value)} disabled={isGlobalProcessing}
            className="w-full px-2.5 py-2 text-xs sm:text-sm font-medium border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
          >
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </div>
      </div>

      {/* Pure White Background Toggle */}
      <div
        onClick={() => !isGlobalProcessing && invertColors && setWhitenBg(!whitenBg)}
        className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-all ${
          !invertColors
            ? 'opacity-45 pointer-events-none border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900/40'
            : whitenBg
              ? 'cursor-pointer border-emerald-500/40 dark:border-emerald-500/35 bg-emerald-50/60 dark:bg-emerald-950/25'
              : 'cursor-pointer border-gray-200 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-800/30 hover:border-blue-400'
        }`}
      >
        <div className="min-w-0">
          <span className="block text-xs font-bold text-gray-800 dark:text-white">Pure White Background</span>
          <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
            Removes gray tint for ink-free prints
          </p>
        </div>
        <button
          type="button"
          disabled={isGlobalProcessing || !invertColors}
          aria-pressed={invertColors && whitenBg}
          className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${
            invertColors && whitenBg ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              invertColors && whitenBg ? 'translate-x-4' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Collapsible Fine-Tune Layout & Watermark Drawer */}
      <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
        <button
          type="button"
          onClick={() => setShowFineTune(!showFineTune)}
          className="w-full flex items-center justify-between gap-2 text-left group"
        >
          <div className="min-w-0">
            <span className="text-xs font-bold text-gray-700 dark:text-gray-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center gap-1.5 transition-colors">
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-500" />
              Fine-Tune Layout &amp; Watermark
            </span>
            {!showFineTune && (
              <p className="text-[11px] text-gray-400 truncate mt-0.5">
                {gutterMargin === 'none' ? 'No spiral' : `${gutterMargin === 'left' ? 'Left' : 'Alternating'} spiral`} · {pageMargin}pt margin{nUp > 1 ? ` · ${slideGap}pt gap` : ''} · Outline {showOutline ? 'ON' : 'OFF'}
              </p>
            )}
          </div>
          <span className="p-1 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-500 group-hover:text-blue-500 flex-shrink-0">
            {showFineTune ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {showFineTune && (
          <div className={`mt-3 grid grid-cols-1 ${isCompactHero ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-1'} gap-3 pt-2`}>
            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Spiral Binding Margin</label>
              <select
                value={gutterMargin} onChange={(e) => setGutterMargin(e.target.value)} disabled={isGlobalProcessing}
                className="w-full px-2.5 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer text-xs sm:text-sm"
              >
                <option value="none">None (Full Width)</option>
                <option value="left">Left Spiral Margin</option>
                <option value="alternating">Alternating (Double-Sided)</option>
              </select>
            </div>

            <div className="p-2.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50/50 dark:bg-gray-800/40">
              <div className="flex justify-between items-center text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                <span>Page Margins</span>
                <span className="text-blue-600 dark:text-blue-400 font-bold">{pageMargin} pt</span>
              </div>
              <input
                type="range" min="0" max="40" step="2" value={pageMargin}
                disabled={isGlobalProcessing}
                onChange={(e) => setPageMargin(Number(e.target.value))}
                className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
              <div className="flex justify-between text-[10px] text-gray-400 mt-0.5">
                <span>0 pt (Edge)</span>
                <span>40 pt (Wide)</span>
              </div>
            </div>

            <div className={`p-2.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50/50 dark:bg-gray-800/40 ${nUp === 1 ? 'opacity-50' : ''}`}>
              <div className="flex justify-between items-center text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                <span>Gap Between Slides</span>
                <span className="text-blue-600 dark:text-blue-400 font-bold">{slideGap} pt</span>
              </div>
              <input
                type="range" min="0" max="30" step="2" value={slideGap}
                disabled={isGlobalProcessing || nUp === 1}
                onChange={(e) => setSlideGap(Number(e.target.value))}
                className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-600 disabled:cursor-not-allowed"
              />
              <div className="flex justify-between text-[10px] text-gray-400 mt-0.5">
                <span>0 pt (Touch)</span>
                <span>30 pt (Spaced)</span>
              </div>
            </div>

            <div className="p-2.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50/50 dark:bg-gray-800/40 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">Slide Outline</span>
                <button
                  type="button"
                  disabled={isGlobalProcessing}
                  onClick={() => setShowOutline(!showOutline)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${showOutline ? 'bg-blue-600 text-white' : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}
                >
                  {showOutline ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className={`flex items-center justify-between gap-1.5 transition-opacity ${showOutline ? 'opacity-100' : 'opacity-30 pointer-events-none'}`}>
                <div className="flex items-center gap-1.5">
                  {OUTLINE_PRESETS.map(preset => (
                    <button
                      key={preset.value}
                      type="button"
                      title={preset.label}
                      disabled={isGlobalProcessing}
                      onClick={() => setOutlineColor(preset.value)}
                      className={`w-5 h-5 rounded-full border-2 border-gray-400 dark:border-gray-500 transition-transform ${outlineColor.toLowerCase() === preset.value ? 'ring-2 ring-blue-500 scale-110' : 'hover:scale-110'}`}
                      style={{ backgroundColor: preset.value }}
                    />
                  ))}
                </div>
                <label className="flex items-center gap-1 px-2 py-0.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-[11px] font-bold text-gray-700 dark:text-gray-200 cursor-pointer hover:border-blue-500">
                  <span className="w-3 h-3 rounded-full border border-gray-400 inline-block" style={{ backgroundColor: outlineColor }} />
                  <span>Custom</span>
                  <input
                    type="color"
                    value={outlineColor}
                    disabled={isGlobalProcessing}
                    onChange={(e) => setOutlineColor(e.target.value)}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className={isCompactHero ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Watermark Text</label>
              <input
                type="text" value={watermark} onChange={(e) => setWatermark(e.target.value)} disabled={isGlobalProcessing}
                placeholder="Leave blank for no watermark"
                className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 transition-all"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // Reusable Live Print Sheet Preview Card
  const renderLiveSheetPreview = () => (
    <div className="p-4 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-gray-200 dark:border-slate-800">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h4 className="text-xs font-black uppercase tracking-wider text-gray-500 dark:text-slate-400 flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-blue-500" />Live Print Sheet
            </h4>
            {invertColors && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                {whitenBg ? 'Pure White BG' : 'Ink Saver ON'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-1">
            <span className="font-bold text-gray-700 dark:text-slate-200">{selectedPaper.label}</span> ({isLandscapePreview ? 'Landscape' : 'Portrait'}) · <span className="font-bold text-blue-600 dark:text-blue-400">{nUp}-Up</span>
            {hasGridFlip && ` (${previewCols}×${previewRows}${gridLayout === 'auto' ? ' Auto' : ''})`}
          </p>
          {totalKeptPages > 0 && (
            <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {totalKeptPages} page{totalKeptPages === 1 ? '' : 's'} ➔ {estimatedSheets} sheet{estimatedSheets === 1 ? '' : 's'}
              {totalKeptPages > estimatedSheets && ` (${paperSavedPct}% less paper)`}
            </p>
          )}
          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
            {hasGridFlip && (
              <>
                <button
                  type="button"
                  disabled={isGlobalProcessing}
                  onClick={() => setGridLayout('auto')}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all disabled:opacity-50 ${
                    gridLayout === 'auto'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:border-blue-500'
                  }`}
                >
                  Auto
                </button>
                <button
                  type="button"
                  disabled={isGlobalProcessing}
                  onClick={() => setGridLayout('vertical')}
                  title={`${baseCols} across × ${baseRows} down`}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all disabled:opacity-50 ${
                    gridLayout === 'vertical'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:border-blue-500'
                  }`}
                >
                  {baseCols}×{baseRows}
                </button>
                <button
                  type="button"
                  disabled={isGlobalProcessing}
                  onClick={() => setGridLayout('horizontal')}
                  title={`${baseRows} across × ${baseCols} down`}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all disabled:opacity-50 ${
                    gridLayout === 'horizontal'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:border-blue-500'
                  }`}
                >
                  {baseRows}×{baseCols}
                </button>
              </>
            )}
            <button
              type="button"
              disabled={isGlobalProcessing}
              onClick={() => {
                setSheetZoom(1);
                setSheetPan({ x: 0, y: 0 });
                setShowSheetLightbox(true);
              }}
              className="px-2.5 py-1 rounded-md text-[11px] font-bold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-all flex items-center gap-1 disabled:opacity-50"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Inspect</span>
            </button>
          </div>
        </div>

        {/* Clickable Sheet Miniature */}
        <button
          type="button"
          disabled={isGlobalProcessing}
          onClick={() => {
            setSheetZoom(1);
            setSheetPan({ x: 0, y: 0 });
            setShowSheetLightbox(true);
          }}
          title="Click to inspect full print sheet"
          className="group flex-shrink-0 bg-white border border-gray-300 dark:border-slate-600 shadow-md rounded transition-all duration-200 flex items-center justify-center relative overflow-hidden hover:ring-2 hover:ring-blue-500 cursor-zoom-in"
          style={{
            width: `${previewWidthPx}px`,
            height: `${previewHeightPx}px`,
            paddingTop: `${previewMarginPx}px`,
            paddingBottom: `${previewMarginPx}px`,
            paddingRight: `${previewMarginPx}px`,
            paddingLeft: gutterMargin === 'left' || gutterMargin === 'alternating' ? `${previewMarginPx + 8}px` : `${previewMarginPx}px`
          }}
        >
          {(gutterMargin === 'left' || gutterMargin === 'alternating') && (
            <div className="absolute left-1 top-0 bottom-0 w-1.5 border-r border-dashed border-gray-300 flex flex-col justify-around py-1">
              {[...Array(6)].map((_, i) => <div key={i} className="w-1 h-1 rounded-full bg-gray-300 mx-auto" />)}
            </div>
          )}
          <div
            className="w-full h-full grid transition-all duration-200"
            style={{
              gap: nUp === 1 ? '0px' : `${previewGapPx}px`,
              gridTemplateColumns: `repeat(${previewCols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${previewRows}, minmax(0, 1fr))`
            }}
          >
            {[...Array(nUp)].map((_, idx) => {
              const realSlide = previewSlides[idx];
              return (
                <div
                  key={idx}
                  className={`rounded-[2px] flex items-center justify-center relative overflow-hidden ${realSlide ? 'bg-white' : 'bg-blue-500/15'}`}
                  style={{
                    border: showOutline ? `1px solid ${outlineColor}` : '1px dashed rgba(148, 163, 184, 0.4)'
                  }}
                >
                  {realSlide ? (
                    <img
                      src={realSlide.thumbnail}
                      alt={`Slide ${realSlide.displayNum}`}
                      className="w-full h-full object-contain pointer-events-none"
                      style={{ filter: slidePreviewFilter(realSlide.isDivider, invertColors) }}
                    />
                  ) : (
                    <span className="text-[8px] font-black text-blue-600/70">{idx + 1}</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="absolute inset-0 bg-blue-600/0 group-hover:bg-blue-600/10 transition-colors flex items-center justify-center">
            <div className="opacity-0 group-hover:opacity-100 transition-opacity bg-gray-900/80 text-white p-1 rounded-full shadow">
              <ZoomIn className="w-3.5 h-3.5" />
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="w-full max-w-5xl mx-auto mt-4 sm:mt-6 px-4 pb-8">
      {/* EMPTY STATE: Upload-First Hero */}
      {!hasFiles ? (
        <div className="space-y-4">
          {!pdfJsLoaded ? (
            <div className="h-44 border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-2xl flex items-center justify-center p-6 bg-gray-50 dark:bg-gray-900/40">
              <Loader2 className="w-6 h-6 animate-spin text-blue-500 mr-2" />
              <span className="text-sm font-medium text-gray-500">Initializing document workspace...</span>
            </div>
          ) : (
            <div
              {...getRootProps()}
              className={`border-2 border-dashed rounded-2xl flex flex-col items-center justify-center px-5 py-7 sm:py-10 cursor-pointer transition-all ${
                isDragActive
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/25 scale-[1.01]'
                  : 'border-blue-300/80 dark:border-blue-800/70 bg-gradient-to-b from-blue-50/60 to-white dark:from-slate-900/80 dark:to-slate-900/50 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-slate-900/90'
              }`}
            >
              <input {...getInputProps()} />
              <div className="w-11 h-11 rounded-2xl bg-blue-100 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-2.5">
                <UploadCloud className="w-6 h-6" />
              </div>
              <p className="text-base sm:text-lg font-bold text-gray-900 dark:text-white text-center">
                Drop lecture PDFs or Images here
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400 text-center mt-1">
                PDF, JPG, PNG, WebP · Up to 25 files · Dark slides ➔ crisp white print sheets
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors">
                <Plus className="w-4 h-4" />
                Select PDFs or Images
              </span>
            </div>
          )}

          {renderSettingsPanel(true)}
        </div>
      ) : (
        /* ACTIVE WORKSPACE: Clean 2-column Studio on PC, effortless top-to-bottom flow on Phone */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column (PC) / Top Section (Mobile): Queue + Live Sheet Preview + Primary CTA */}
          <div className="lg:col-span-7 space-y-4">
            {/* Uploaded PDF Queue Card */}
            <div className="bg-white dark:bg-slate-900/70 border border-gray-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm transition-colors">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-gray-800 dark:text-white">
                    Lecture Queue ({files.length}/25)
                  </h3>
                  {totalKeptPages > 0 && (
                    <span className="text-[11px] font-semibold text-gray-500 dark:text-slate-400">
                      · {totalKeptPages} pages
                    </span>
                  )}
                </div>
                {files.length < 25 && pdfJsLoaded && !isGlobalProcessing && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openDividerModal(null)}
                      title="Insert a custom chapter divider or notes page between PDFs"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-indigo-200/70 dark:border-indigo-800/60 transition-colors"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      <span>Divider</span>
                    </button>
                    <div
                      {...getRootProps()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200/70 dark:border-blue-800/60 cursor-pointer transition-colors"
                    >
                      <input {...getInputProps()} />
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Files</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick 1-Tap Intro/Outro Cleaner for Coaching PDFs */}
              {hasRealPdfs && !isGlobalProcessing && (
                <div className="mb-3 flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-gray-100 dark:border-slate-800">
                  <span className="text-[11px] font-semibold text-gray-500 dark:text-slate-400 mr-1">
                    Quick Clean:
                  </span>
                  <button
                    type="button"
                    onClick={toggleBatchSkipFirst}
                    title="Skip Page 1 (teacher intro/cover) on all PDFs"
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                      autoSkipFirst
                        ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 border-red-300 dark:border-red-800'
                        : 'bg-gray-50 dark:bg-slate-800/60 text-gray-600 dark:text-slate-300 border-gray-200 dark:border-slate-700 hover:border-blue-400'
                    }`}
                  >
                    {autoSkipFirst ? '✓ Skipping Page 1' : 'Skip Page 1 (Intro)'}
                  </button>
                  <button
                    type="button"
                    onClick={toggleBatchSkipLast}
                    title="Skip last page (Thank You slide) on all PDFs"
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                      autoSkipLast
                        ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 border-red-300 dark:border-red-800'
                        : 'bg-gray-50 dark:bg-slate-800/60 text-gray-600 dark:text-slate-300 border-gray-200 dark:border-slate-700 hover:border-blue-400'
                    }`}
                  >
                    {autoSkipLast ? '✓ Skipping Last Page' : 'Skip Last (Thank You)'}
                  </button>
                </div>
              )}

              {files.length > 1 && (
                <div className="mb-3 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-100 dark:border-blue-800/50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center">
                      <input type="checkbox" id="mergeToggle" checked={isMerging} onChange={(e) => setIsMerging(e.target.checked)} disabled={isGlobalProcessing} className="w-4 h-4 text-blue-600 rounded cursor-pointer" />
                      <label htmlFor="mergeToggle" className="ml-2.5 text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 cursor-pointer flex items-center"><Layers className="w-4 h-4 mr-1.5 text-blue-500" />Merge all into 1 PDF</label>
                    </div>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400 hidden sm:inline">Drag rows to reorder</span>
                  </div>
                  {isMerging && (
                    <div className="flex items-center gap-2 pl-6">
                      <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 flex-shrink-0">Name:</span>
                      <div className="flex-1 flex items-center max-w-sm bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-800 rounded-md overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                        <input
                          type="text"
                          value={mergedFilename}
                          onChange={(e) => setMergedFilename(e.target.value)}
                          disabled={isGlobalProcessing}
                          placeholder="PrepPrint_Merged"
                          className="flex-1 min-w-0 px-2.5 py-1 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                        />
                        <span className="px-2 py-1 text-[11px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-l border-gray-200 dark:border-gray-700 select-none">.pdf</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2.5">
                {files.map((f, index) => {
                  const pagesData = pageMaps[f.id] || [];
                  const excludedCount = pagesData.filter(p => !p.keep).length;
                  const isEditingThis = editingFileId === f.id;
                  const displayName = f.customName ? (f.isDivider ? f.customName : `${f.customName}.pdf`) : f.file.name;
                  const canDrag = files.length > 1 && !isGlobalProcessing && f.status !== 'processing' && !isEditingThis;
                  const isDragTarget = dragOverFileIdx === index && draggedFileIdx !== null && draggedFileIdx !== index;

                  return (
                    <div
                      key={f.id}
                      draggable={canDrag}
                      onDragStart={() => { if (canDrag) setDraggedFileIdx(index); }}
                      onDragOver={(e) => {
                        if (draggedFileIdx === null) return;
                        e.preventDefault();
                        if (dragOverFileIdx !== index) setDragOverFileIdx(index);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        reorderFile(draggedFileIdx, index);
                        setDraggedFileIdx(null);
                        setDragOverFileIdx(null);
                      }}
                      onDragEnd={() => {
                        setDraggedFileIdx(null);
                        setDragOverFileIdx(null);
                      }}
                      className={`p-3 border rounded-xl transition-all ${
                        isDragTarget
                          ? 'border-blue-500 ring-2 ring-blue-500/30 bg-blue-50/50 dark:bg-blue-900/20'
                          : draggedFileIdx === index
                            ? 'opacity-50 border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/30'
                            : f.isDivider
                              ? 'border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/20'
                              : 'border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-800/35'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-2 overflow-hidden flex-1 min-w-0">
                          {files.length > 1 && (
                            <GripVertical
                              className={`w-4 h-4 flex-shrink-0 text-gray-400 hidden sm:block ${canDrag ? 'cursor-grab active:cursor-grabbing hover:text-blue-500' : 'opacity-30'}`}
                            />
                          )}
                          {f.isDivider ? (
                            <FilePlus2 className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0 text-indigo-500" />
                          ) : (
                            <FileText className={`w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0 ${f.status === 'success' ? 'text-green-500' : 'text-blue-500'}`} />
                          )}
                          <div className="flex flex-col min-w-0 flex-1">
                            {isEditingThis ? (
                              <div className="flex items-center gap-1.5">
                                <div className="flex items-center flex-1 max-w-sm bg-white dark:bg-gray-900 border border-blue-500 rounded-md overflow-hidden ring-2 ring-blue-500/20">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingName}
                                    onChange={(e) => setEditingName(e.target.value)}
                                    onBlur={() => commitRename(f.id)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') commitRename(f.id);
                                      if (e.key === 'Escape') cancelRename();
                                    }}
                                    placeholder={`PrepPrint_${stripPdfExt(f.file.name)}`}
                                    className="flex-1 min-w-0 px-2 py-1 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                                  />
                                  <span className="px-2 py-1 text-[11px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-l border-gray-200 dark:border-gray-700 select-none">.pdf</span>
                                </div>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => commitRename(f.id)}
                                  title="Save name"
                                  className="p-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  onClick={() => f.status !== 'processing' && !isGlobalProcessing && (f.isDivider ? openDividerModal(f) : startRenaming(f))}
                                  title={f.isDivider ? 'Click to edit divider page' : 'Click to rename output file'}
                                  className="text-xs sm:text-sm font-medium text-gray-800 dark:text-gray-200 truncate cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                >
                                  <span className="font-bold mr-1.5 text-gray-400">{index + 1}.</span>
                                  {displayName}
                                </span>
                                {f.isDivider ? (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 flex-shrink-0">
                                    Divider
                                  </span>
                                ) : f.customName && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex-shrink-0">
                                    Renamed
                                  </span>
                                )}
                              </div>
                            )}
                            {pagesData.length > 0 && (
                              <span className="text-[11px] text-gray-400 mt-0.5">
                                {f.isDivider
                                  ? 'Custom separator page · Won\'t invert'
                                  : `${pagesData.length} pages${excludedCount > 0 ? ` · ${excludedCount} removed` : ''}`}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-1 flex-shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-gray-200/60 dark:border-slate-700/50">
                          {f.status !== 'processing' && !isGlobalProcessing && (
                            <>
                              {f.isDivider ? (
                                <button
                                  type="button"
                                  onClick={() => openDividerModal(f)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-200 dark:hover:bg-indigo-900/60 transition-colors"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit Page</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={pagesData.length === 0}
                                  onClick={() => openSliceModal(f)}
                                  title="Visually remove ads, cover, or insert PDFs/images between pages"
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors disabled:opacity-60 ${
                                    excludedCount > 0
                                      ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                      : 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800/70 hover:bg-blue-50 dark:hover:bg-blue-900/30'
                                  }`}
                                >
                                  {pagesData.length === 0 ? (
                                    <>
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                      <span>Loading...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Scissors className="w-3 h-3" />
                                      <span>{excludedCount > 0 ? `Slice (${excludedCount} cut)` : 'Slice & Insert'}</span>
                                    </>
                                  )}
                                </button>
                              )}

                              <div className="flex items-center space-x-0.5">
                                {!f.isDivider && !isEditingThis && (
                                  <button onClick={() => startRenaming(f)} title="Rename output file" className="p-1.5 rounded text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                                )}
                                {files.length > 1 && (
                                  <>
                                    <button onClick={() => moveFile(index, 'up')} disabled={index === 0} title="Move up" className="p-1 text-gray-400 hover:text-blue-500 disabled:opacity-30"><ChevronUp className="w-4 h-4" /></button>
                                    <button onClick={() => moveFile(index, 'down')} disabled={index === files.length - 1} title="Move down" className="p-1 text-gray-400 hover:text-blue-500 disabled:opacity-30"><ChevronDown className="w-4 h-4" /></button>
                                  </>
                                )}
                                <button onClick={() => removeFile(f.id)} title="Remove" className="p-1 text-gray-400 hover:text-red-500 transition-colors"><X className="w-4 h-4" /></button>
                              </div>
                            </>
                          )}
                          {f.status === 'processing' && <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />}
                          {f.status === 'success' && <CheckCircle className="w-4 h-4 text-green-500" />}
                          {f.status === 'error' && <AlertCircle className="w-4 h-4 text-red-500" />}
                        </div>
                      </div>
                      {f.status !== 'idle' && (
                        <div className="mt-2">
                          <div className="flex justify-between text-[11px] mb-1 text-gray-500 dark:text-gray-400">
                            <span className={f.status === 'error' ? 'text-red-500 font-semibold' : ''}>{f.statusText}</span>
                            <span>{f.progress}%</span>
                          </div>
                          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
                            <div className="bg-blue-600 h-1.5 rounded-full transition-all duration-300" style={{ width: `${f.progress}%` }}></div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Live Print Sheet Preview */}
            {renderLiveSheetPreview()}

            {/* Desktop Primary CTA */}
            <div className="hidden lg:flex gap-3">
              <button
                onClick={handleProcessAll}
                disabled={isGlobalProcessing || files.length === 0}
                className="flex-1 py-3 px-4 font-bold rounded-xl transition-all bg-blue-600 hover:bg-blue-700 text-white shadow-md disabled:opacity-50"
              >
                {allCompleted ? 'Re-Build with Current Settings' : 'Invert & Build Documents'}
              </button>
              <button
                type="button"
                onClick={handleClearQueue}
                disabled={isGlobalProcessing || files.length === 0}
                className="px-4 py-3 font-bold rounded-xl transition-all border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-red-50 hover:text-red-600 hover:border-red-300 dark:hover:bg-red-900/20 dark:hover:text-red-400 dark:hover:border-red-800 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          {/* Right Column (PC, Sticky) / Below Preview (Mobile): Print Settings */}
          <div className="lg:col-span-5 lg:sticky lg:top-4 space-y-4">
            {renderSettingsPanel(false)}
          </div>

          {/* Mobile Sticky Bottom Action Bar */}
          <div className="lg:hidden sticky bottom-3 z-30 col-span-1">
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-gray-200 dark:border-slate-800 rounded-2xl p-2.5 shadow-xl flex items-center gap-2">
              <button
                onClick={handleProcessAll}
                disabled={isGlobalProcessing || files.length === 0}
                className="flex-1 py-3 px-4 font-bold text-sm rounded-xl transition-all bg-blue-600 hover:bg-blue-700 text-white shadow-md disabled:opacity-50"
              >
                {allCompleted ? 'Re-Build Documents' : 'Invert & Build PDF'}
              </button>
              <button
                type="button"
                onClick={handleClearQueue}
                disabled={isGlobalProcessing || files.length === 0}
                title="Clear Queue"
                className="p-3 font-bold rounded-xl transition-all border border-gray-300 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Insert / Edit Custom Divider Page Modal (Native Bottom Sheet on Mobile) */}
      {showDividerModal && (
        <div
          onClick={() => { setShowDividerModal(false); setPageInsertTarget(null); }}
          className="fixed inset-0 z-[65] bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[92vh] sm:max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border-t sm:border border-gray-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-slate-700 mx-auto sm:hidden" />
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <FilePlus2 className="w-4 h-4 text-indigo-500" />
                  {pageInsertTarget
                    ? (pageInsertTarget.insertAtIndex === 0 ? 'Insert Before Page 1' : `Insert After Page ${pageInsertTarget.insertAtIndex}`)
                    : (editingDividerId ? 'Edit Divider Page' : 'Insert Divider / Notes Page')}
                </h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                  {pageInsertTarget
                    ? 'Add a custom notes/divider page or splice another PDF/image right here'
                    : 'Stays pure white with original image colors even when Dark ➔ Light is ON'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setShowDividerModal(false); setPageInsertTarget(null); }}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pageInsertTarget && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-gray-100 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => { setInsertTab('document'); setDivError(''); }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                    insertTab === 'document'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                      : 'text-gray-600 dark:text-slate-300 hover:text-gray-900'
                  }`}
                >
                  Add PDF / Images
                </button>
                <button
                  type="button"
                  onClick={() => { setInsertTab('divider'); setDivError(''); }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                    insertTab === 'divider'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                      : 'text-gray-600 dark:text-slate-300 hover:text-gray-900'
                  }`}
                >
                  Custom Divider / Notes
                </button>
              </div>
            )}

            {divError && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-600 dark:text-red-300">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{divError}</span>
              </div>
            )}

            <div className="space-y-3">
              {pageInsertTarget && insertTab === 'document' ? (
                <>
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (e.dataTransfer?.files?.length) handleStageInsertFiles(e.dataTransfer.files);
                    }}
                  >
                    <label className="flex flex-col items-center justify-center gap-1.5 px-4 py-5 rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-700/80 bg-indigo-50/40 dark:bg-indigo-950/20 hover:border-indigo-500 cursor-pointer transition-colors">
                      {insertExtracting ? (
                        <>
                          <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
                          <span className="text-xs font-bold text-indigo-600 dark:text-indigo-300">Extracting pages &amp; thumbnails...</span>
                        </>
                      ) : (
                        <>
                          <UploadCloud className="w-6 h-6 text-indigo-500" />
                          <span className="text-xs font-bold text-gray-800 dark:text-white text-center">
                            {insertStagedItems.length > 0 ? 'Add more PDFs or Images' : 'Drop or pick any PDF, JPG, JPEG, PNG, or WebP'}
                          </span>
                          <span className="text-[11px] text-gray-500 dark:text-slate-400 text-center">
                            Select 1 or multiple files — PDF pages extract immediately below
                          </span>
                        </>
                      )}
                      <input
                        type="file"
                        multiple
                        accept="application/pdf,.pdf,image/*"
                        disabled={insertExtracting}
                        onChange={(e) => {
                          if (e.target.files?.length) handleStageInsertFiles(e.target.files);
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {insertStagedItems.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-700 dark:text-slate-200">
                          Ready to insert ({insertStagedItems.reduce((sum, it) => sum + it.thumbs.length, 0)} page{insertStagedItems.reduce((sum, it) => sum + it.thumbs.length, 0) === 1 ? '' : 's'})
                        </span>
                        <button
                          type="button"
                          onClick={() => setInsertStagedItems([])}
                          className="text-[11px] font-bold text-red-500 hover:underline"
                        >
                          Clear all
                        </button>
                      </div>

                      <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                        {insertStagedItems.map((item) => (
                          <div key={item.id} className="p-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50/70 dark:bg-slate-800/40 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {item.type === 'pdf' ? (
                                  <FileText className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
                                ) : (
                                  <ImagePlus className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                                )}
                                <span className="text-xs font-bold text-gray-800 dark:text-white truncate">{item.name}</span>
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 flex-shrink-0">
                                  {item.thumbs.length}p
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeStagedInsertItem(item.id)}
                                title="Remove file"
                                className="p-1 rounded text-gray-400 hover:text-red-500"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="flex items-center gap-2 overflow-x-auto pb-1">
                              {item.thumbs.map((thumb, tIdx) => (
                                <div key={tIdx} className="relative flex-shrink-0 w-16 rounded-md overflow-hidden border border-gray-200 dark:border-slate-700 bg-white">
                                  <img
                                    src={thumb}
                                    alt={`${item.name} page ${tIdx + 1}`}
                                    className="w-full h-16 object-contain"
                                    style={{ filter: slidePreviewFilter(insertSkipInvert, modalInvertPreview) }}
                                  />
                                  <span className="block text-center text-[9px] font-bold text-gray-500 bg-gray-50 dark:bg-slate-900 border-t border-gray-100 dark:border-slate-800">
                                    P{tIdx + 1}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2.5 p-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-800/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={insertSkipInvert}
                      onChange={(e) => setInsertSkipInvert(e.target.checked)}
                      className="w-4 h-4 text-indigo-600 rounded"
                    />
                    <span className="text-xs font-semibold text-gray-700 dark:text-slate-200">
                      Keep original colors <span className="text-gray-400 font-normal">(auto-OFF for PDFs, auto-ON for images)</span>
                    </span>
                  </label>
                </>
              ) : (
                <>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1">Heading / Chapter Title</label>
                <input
                  type="text"
                  value={divTitle}
                  onChange={(e) => setDivTitle(e.target.value)}
                  placeholder="e.g., Lecture 04 — Electrostatics"
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1">Subtitle / Short Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={divSubtitle}
                  onChange={(e) => setDivSubtitle(e.target.value)}
                  placeholder="e.g., Important derivations, PYQ formulas, NCERT highlights..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1">Page Style</label>
                  <select
                    value={divStyle}
                    onChange={(e) => setDivStyle(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="minimal">Minimal Clean</option>
                    <option value="framed">Framed Chapter Card</option>
                    <option value="lined">Lined Notes Page</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1">Page Size</label>
                  <select
                    value={divSizeMode}
                    onChange={(e) => setDivSizeMode(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="match">Match Uploaded PDF (Default)</option>
                    <option value="a4">A4 Portrait (210 × 297 mm)</option>
                    <option value="slide16x9">16:9 Slide (Widescreen)</option>
                    <option value="custom">Custom Size (mm)</option>
                  </select>
                </div>
              </div>

              {divSizeMode === 'custom' && (
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-gray-50 dark:bg-slate-800/50 border border-gray-200 dark:border-slate-700">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 dark:text-slate-400 mb-1">Width (mm)</label>
                    <input
                      type="number"
                      min="50"
                      max="1000"
                      value={divCustomWmm}
                      onChange={(e) => setDivCustomWmm(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 dark:text-slate-400 mb-1">Height (mm)</label>
                    <input
                      type="number"
                      min="50"
                      max="1000"
                      value={divCustomHmm}
                      onChange={(e) => setDivCustomHmm(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              )}

              {/* Optional Image */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1">Optional Image (Diagram / Formula / Logo)</label>
                {divImageUrl ? (
                  <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/40">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img src={divImageUrl} alt="Divider attachment" className="w-10 h-10 object-cover rounded-lg border border-gray-200 dark:border-slate-700" />
                      <span className="text-xs font-medium text-gray-700 dark:text-slate-200 truncate">{divImageName || 'Attached image'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setDivImageUrl(''); setDivImageName(''); }}
                      className="px-2 py-1 rounded-md text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-gray-300 dark:border-slate-700 bg-gray-50/70 dark:bg-slate-800/30 hover:border-indigo-500 cursor-pointer text-xs font-semibold text-gray-600 dark:text-slate-300 transition-colors">
                    <ImagePlus className="w-4 h-4 text-indigo-500" />
                    <span>Add JPG / PNG Image (Optional)</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleDividerImageChange} className="sr-only" />
                  </label>
                )}
              </div>

              {!pageInsertTarget && !editingDividerId && files.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1">Insert Position</label>
                  <select
                    value={divInsertAfter}
                    onChange={(e) => setDivInsertAfter(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="start">At the very beginning (Cover)</option>
                    {files.map((item, idx) => (
                      <option key={item.id} value={item.id}>
                        After {idx + 1}. {item.customName || item.file.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => { setShowDividerModal(false); setPageInsertTarget(null); }}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={divSaving || insertExtracting || (pageInsertTarget && insertTab === 'document' && insertStagedItems.length === 0)}
                onClick={handleSaveDivider}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50 flex items-center gap-1.5"
              >
                {divSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {pageInsertTarget
                    ? (insertTab === 'document'
                        ? (insertStagedItems.length > 0 ? `Insert ${insertStagedItems.reduce((sum, it) => sum + it.thumbs.length, 0)} Page${insertStagedItems.reduce((sum, it) => sum + it.thumbs.length, 0) === 1 ? '' : 's'} Here` : 'Insert Pages Here')
                        : 'Insert Divider Here')
                    : (editingDividerId ? 'Save Changes' : 'Insert Divider Page')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exam Rage Mini-Game Overlay while Render Processes (Touch-Locked + Hide Game + Instant Cancel) */}
      {isGlobalProcessing && !isGameMinimized && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex flex-col items-center justify-center p-4 select-none overflow-hidden touch-none">
          <div className="w-full max-w-xl bg-slate-900/80 border border-slate-800 rounded-2xl shadow-2xl p-4 sm:p-6 flex flex-col items-center backdrop-blur-sm">
            <div className="w-full flex items-center justify-between gap-2 mb-3 pb-3 border-b border-slate-800">
              <div className="flex items-center space-x-2 min-w-0">
                <Zap className="w-4 h-4 text-blue-500 animate-bounce flex-shrink-0" />
                <h3 className="font-extrabold text-slate-200 text-xs sm:text-sm tracking-wide uppercase truncate">Exam Rage</h3>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <div className="bg-blue-500/15 text-blue-400 text-xs font-black px-2.5 py-1 rounded-lg tracking-wider">
                  SCORE: {gameScore}
                </div>
                <button
                  type="button"
                  onClick={() => setIsGameMinimized(true)}
                  title="Hide game and wait in background"
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors"
                >
                  Hide Game
                </button>
              </div>
            </div>

            <div className="relative border border-slate-800/80 bg-slate-950 rounded-xl overflow-hidden cursor-crosshair shadow-inner w-full touch-none">
              <canvas ref={canvasRef} className="block w-full touch-none" />
            </div>

            <div className="w-full mt-4 space-y-3">
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] text-slate-400 font-bold px-1 tracking-wide">
                  <span>Inverting Document Color Space...</span>
                  <span className="text-blue-400">Swipe to slice</span>
                </div>
                <div className="w-full bg-slate-950 border border-slate-800 rounded-full h-2 p-0.5 overflow-hidden">
                  <div className="bg-gradient-to-r from-blue-500 to-indigo-600 h-1 rounded-full animate-pulse" style={{ width: '75%' }}></div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCancelProcessing}
                  className="px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  <span>Cancel Processing</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Minimized Background Processing Banner */}
      {isGlobalProcessing && isGameMinimized && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md bg-slate-900 text-white border border-slate-700 rounded-2xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2 className="w-4 h-4 text-blue-400 animate-spin flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">Building your PDF...</p>
              <p className="text-[11px] text-slate-400 truncate">Inverting &amp; arranging slides</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => setIsGameMinimized(false)}
              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 transition-colors"
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>Play</span>
            </button>
            <button
              type="button"
              onClick={handleCancelProcessing}
              className="px-2.5 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-300 text-xs font-bold transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Expanded Live Print Sheet Preview Lightbox */}
      {showSheetLightbox && (
        <div
          onClick={() => setShowSheetLightbox(false)}
          className="fixed inset-0 z-[65] bg-slate-950/85 backdrop-blur-md flex flex-col p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 pb-3 text-white"
          >
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-blue-400" />
              <span className="text-sm font-bold">
                Sheet 1 Preview · {selectedPaper.label} ({isLandscapePreview ? 'Landscape' : 'Portrait'}) · {nUp}-Up
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setInvertColors(!invertColors)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  invertColors ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                {invertColors ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{invertColors ? 'Dark ➔ Light ON' : 'Original Colors'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSheetZoom(z => {
                  const nz = clamp(z / 1.25, 0.75, 4);
                  if (nz <= 1.01) setSheetPan({ x: 0, y: 0 });
                  return nz;
                })}
                title="Zoom out"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-slate-300 w-12 text-center">{Math.round(sheetZoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setSheetZoom(z => clamp(z * 1.25, 0.75, 4))}
                title="Zoom in"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => { setSheetZoom(1); setSheetPan({ x: 0, y: 0 }); }}
                title="Reset zoom"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowSheetLightbox(false)}
                className="ml-1 px-3 py-1.5 rounded-lg bg-white text-gray-900 font-bold text-xs hover:bg-gray-200"
              >
                Close
              </button>
            </div>
          </div>

          <div
            ref={sheetViewportRef}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={handleSheetPointerDown}
            onPointerMove={handleSheetPointerMove}
            onPointerUp={handleSheetPointerUp}
            onPointerCancel={handleSheetPointerUp}
            onDoubleClick={() => {
              if (sheetZoom > 1.05) {
                setSheetZoom(1);
                setSheetPan({ x: 0, y: 0 });
              } else {
                setSheetZoom(2);
              }
            }}
            className={`flex-1 w-full max-w-5xl mx-auto rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden flex items-center justify-center relative select-none touch-none ${
              sheetZoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
            }`}
          >
            <div
              style={{
                transform: `translate(${sheetPan.x}px, ${sheetPan.y}px) scale(${sheetZoom})`,
                transformOrigin: 'center center'
              }}
              className="transition-transform duration-75"
            >
              <div
                className="bg-white shadow-2xl rounded-sm relative overflow-hidden flex items-center justify-center"
                style={{
                  width: `${largeWidthPx}px`,
                  height: `${largeHeightPx}px`,
                  paddingTop: `${largeMarginPx}px`,
                  paddingBottom: `${largeMarginPx}px`,
                  paddingRight: `${largeMarginPx}px`,
                  paddingLeft: gutterMargin === 'left' || gutterMargin === 'alternating'
                    ? `${largeMarginPx + largeGutterPx}px`
                    : `${largeMarginPx}px`
                }}
              >
                {(gutterMargin === 'left' || gutterMargin === 'alternating') && (
                  <div
                    className="absolute left-0 top-0 bottom-0 border-r border-dashed border-gray-300 bg-gray-50/70 flex flex-col justify-around py-3 items-center"
                    style={{ width: `${largeGutterPx}px` }}
                  >
                    {[...Array(10)].map((_, i) => (
                      <div key={i} className="w-2 h-2 rounded-full bg-gray-300" />
                    ))}
                  </div>
                )}
                <div
                  className="w-full h-full grid"
                  style={{
                    gap: nUp === 1 ? '0px' : `${largeGapPx}px`,
                    gridTemplateColumns: `repeat(${previewCols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${previewRows}, minmax(0, 1fr))`
                  }}
                >
                  {[...Array(nUp)].map((_, idx) => {
                    const realSlide = previewSlides[idx];
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-center relative overflow-hidden ${realSlide ? 'bg-white' : 'bg-blue-50'}`}
                        style={{
                          border: showOutline ? `1.5px solid ${outlineColor}` : '1px dashed rgba(148, 163, 184, 0.4)'
                        }}
                      >
                        {realSlide ? (
                          <img
                            src={realSlide.thumbnail}
                            alt={`Slide ${realSlide.displayNum}`}
                            className="w-full h-full object-contain pointer-events-none"
                            style={{ filter: slidePreviewFilter(realSlide.isDivider, invertColors) }}
                          />
                        ) : (
                          <span className="text-sm font-black text-blue-500/60">Slide {idx + 1}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
                {watermark && (
                  <div className="absolute bottom-1 right-2 text-[8px] font-semibold text-gray-400 pointer-events-none">
                    {watermark}
                  </div>
                )}
              </div>
            </div>
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-950/80 text-[11px] text-slate-300 pointer-events-none">
              Scroll to zoom at cursor · Drag to pan · Double-click to toggle 200%
            </div>
          </div>
        </div>
      )}

      {/* Visual Page Slicing & Ad/Slide Removal Modal (Full-Height Sheet on Mobile) */}
      {activeModalFile && pageMaps[activeModalFile.id] && (
        <div
          onClick={closeSliceModal}
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl h-[94vh] sm:h-[85vh] bg-white dark:bg-gray-950 rounded-t-2xl sm:rounded-2xl flex flex-col shadow-2xl border-t sm:border border-gray-100 dark:border-gray-800 overflow-hidden animate-in fade-in zoom-in duration-150"
          >
            <div className="p-3 sm:p-4 border-b border-gray-200 dark:border-gray-800 flex flex-col gap-2.5 bg-gray-50 dark:bg-gray-900/50">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-white truncate">{activeModalFile.customName ? `${activeModalFile.customName}.pdf` : activeModalFile.file.name}</h3>
                    <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      Tap slide to remove · Keeping <span className="font-semibold text-blue-600">{currentModalPages.filter(p => p.keep).length}</span> · Removing <span className="font-semibold text-red-500">{currentModalPages.filter(p => !p.keep).length}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeSliceModal}
                    title="Close"
                    className="md:hidden p-1.5 rounded-lg bg-gray-200/80 dark:bg-gray-800 text-gray-600 dark:text-gray-300 flex-shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5 bg-white dark:bg-gray-900 p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 overflow-x-auto">
                  <div className="flex items-center space-x-1 text-xs text-gray-500 font-medium pl-1 flex-shrink-0"><Scissors className="w-3.5 h-3.5 text-blue-500" /><span className="hidden sm:inline">Range:</span></div>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="From"
                    value={splitStart}
                    onChange={(e) => setSplitStart(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-12 sm:w-14 px-1.5 py-1 text-xs font-bold text-center border border-gray-300 dark:border-gray-700 bg-transparent rounded text-gray-900 dark:text-white outline-none focus:border-blue-500 flex-shrink-0"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="To"
                    value={splitEnd}
                    onChange={(e) => setSplitEnd(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-12 sm:w-14 px-1.5 py-1 text-xs font-bold text-center border border-gray-300 dark:border-gray-700 bg-transparent rounded text-gray-900 dark:text-white outline-none focus:border-blue-500 flex-shrink-0"
                  />
                  <button type="button" onClick={applyRangeSplit} className="px-2.5 py-1 text-xs font-bold text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors whitespace-nowrap flex-shrink-0">Keep Range</button>
                  <button type="button" onClick={keepAllPages} className="px-2.5 py-1 text-xs font-bold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors whitespace-nowrap flex-shrink-0">Keep All</button>
                </div>
                <button onClick={closeSliceModal} className="hidden md:inline-flex px-4 py-2 bg-gray-900 text-white dark:bg-white dark:text-gray-900 font-bold rounded-lg text-sm shadow flex-shrink-0">Apply &amp; Close</button>
              </div>

              {/* Quick Student Slicing Actions (Single-row swipeable on phone, wrapped on PC) */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-200/70 dark:border-gray-800/70">
                <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto pb-0.5 flex-1">
                  <button
                    type="button"
                    onClick={() => openInsertBetweenPages(activeModalFile, 0, 'document')}
                    title="Insert a PDF, image, or divider page before Page 1"
                    className="px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap flex-shrink-0 border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Before P1</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openInsertBetweenPages(activeModalFile, currentModalPages.length, 'document')}
                    title="Append any PDF, JPG, PNG, or divider page at the end"
                    className="px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap flex-shrink-0 border border-indigo-300 dark:border-indigo-700 bg-indigo-600 text-white hover:bg-indigo-700 flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add PDF / Images</span>
                  </button>
                  <button
                    type="button"
                    onClick={skipCoverPage}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap flex-shrink-0 border transition-colors ${
                      !isCoverKept
                        ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 border-red-300 dark:border-red-800'
                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:border-blue-500'
                    }`}
                  >
                    {isCoverKept ? 'Skip P1 (Intro)' : 'Restore P1'}
                  </button>
                  {currentModalPages.length > 1 && (
                    <button
                      type="button"
                      onClick={skipLastPage}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap flex-shrink-0 border transition-colors ${
                        !isLastKept
                          ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 border-red-300 dark:border-red-800'
                          : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:border-blue-500'
                      }`}
                    >
                      {isLastKept ? 'Skip Last (Outro)' : 'Restore Last'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={invertPageSelection}
                    className="px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap flex-shrink-0 border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-blue-500 transition-colors"
                  >
                    Invert Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => keepOddOrEven('odd')}
                    className="px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap flex-shrink-0 border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-blue-500 transition-colors"
                  >
                    Keep Odd
                  </button>
                  <button
                    type="button"
                    onClick={() => keepOddOrEven('even')}
                    className="px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap flex-shrink-0 border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-blue-500 transition-colors"
                  >
                    Keep Even
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setModalInvertPreview(!modalInvertPreview)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold border flex items-center gap-1.5 transition-colors whitespace-nowrap flex-shrink-0 ${
                    modalInvertPreview
                      ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                      : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:border-blue-500'
                  }`}
                >
                  {modalInvertPreview ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{modalInvertPreview ? 'Preview: Dark ➔ Light' : 'Preview: Original'}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:px-8 sm:py-6 bg-gray-100/50 dark:bg-gray-900/20">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6">
                {currentModalPages.map((page, pIdx) => (
                  <div key={pIdx} className="relative group/slot">
                    <div
                      onClick={(e) => togglePageSelection(activeModalFile.id, pIdx, e.shiftKey)}
                      className={`group relative border rounded-xl overflow-hidden cursor-pointer bg-white dark:bg-gray-900 select-none shadow-sm transition-all duration-200 hover:shadow-md ${page.keep ? 'border-gray-200 dark:border-gray-800 ring-2 ring-transparent hover:ring-blue-500' : 'border-red-300 dark:border-red-900 ring-2 ring-red-500 opacity-60'}`}
                    >
                      {page.isInserted && (
                        <span className="absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-black uppercase tracking-wide shadow">
                          Added
                        </span>
                      )}
                      <button
                        type="button"
                        title="Inspect full slide"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectPageIdx(pIdx);
                        }}
                        className="absolute top-2 right-2 z-10 p-1.5 rounded-lg bg-gray-900/75 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-blue-600 transition-all shadow"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <div className="aspect-[3/4] flex items-center justify-center p-2 bg-gray-50 dark:bg-gray-900/50">
                        <img
                          src={page.thumbnail}
                          alt={`Page ${page.displayNum}`}
                          className="max-h-full max-w-full object-contain pointer-events-none"
                          style={{ filter: slidePreviewFilter(Boolean(activeModalFile.isDivider || page.skipInvert), modalInvertPreview) }}
                        />
                      </div>
                      <div className="p-2 border-t border-gray-100 dark:border-gray-800 flex justify-between items-center gap-1 bg-gray-50 dark:bg-gray-900">
                        <span className="text-xs font-bold text-gray-500 dark:text-gray-400">Page {page.displayNum}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            title={`Insert page or PDF after Page ${page.displayNum}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openInsertBetweenPages(activeModalFile, pIdx + 1);
                            }}
                            className="sm:hidden px-2 py-1 rounded-md bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-black flex items-center gap-0.5 active:scale-95 transition-transform"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add</span>
                          </button>
                          {page.keep ? (<div className="w-4 h-4 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center group-hover:border-blue-500"><div className="w-2 h-2 rounded-full bg-transparent group-hover:bg-blue-500"></div></div>) : (<div className="w-4 h-4 rounded-full bg-red-500 flex items-center justify-center"><X className="w-2.5 h-2.5 text-white stroke-[4]" /></div>)}
                        </div>
                      </div>
                      {!page.keep && (<div className="absolute inset-0 bg-red-500/10 backdrop-blur-[0.5px] flex flex-col items-center justify-center pointer-events-none"><div className="bg-red-600 text-white font-black text-xs px-2 py-1 rounded shadow flex items-center space-x-1"><Trash2 className="w-3 h-3" /><span>DELETING</span></div></div>)}
                    </div>

                    {/* Smallpdf-style '+' insertion button centered right between pages on desktop */}
                    <button
                      type="button"
                      title={`Insert PDF, image, or divider after Page ${page.displayNum}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openInsertBetweenPages(activeModalFile, pIdx + 1, 'document');
                      }}
                      className="hidden sm:flex items-center justify-center w-7 h-7 rounded-full bg-white dark:bg-slate-800 border-2 border-indigo-500 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 hover:scale-110 shadow-md absolute left-full ml-3 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 opacity-90 group-hover/slot:opacity-100 hover:opacity-100 transition-all"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Sticky Thumb-Friendly Mobile Footer */}
            <div className="md:hidden p-3 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 flex items-center justify-between gap-3">
              <div className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                <span className="text-blue-600 dark:text-blue-400 font-bold">{currentModalPages.filter(p => p.keep).length}</span> kept
                {currentModalPages.filter(p => !p.keep).length > 0 && (
                  <> · <span className="text-red-500 font-bold">{currentModalPages.filter(p => !p.keep).length}</span> cut</>
                )}
              </div>
              <button
                type="button"
                onClick={closeSliceModal}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md"
              >
                Apply &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* High-Res Cursor-Anchored Slide Inspector Lightbox */}
      {inspectPageIdx !== null && activeModalFile && inspectedPage && (
        <div
          onClick={() => { setInspectPageIdx(null); setInspectHighResUrl(null); }}
          className="fixed inset-0 z-[70] bg-slate-950/90 backdrop-blur-md flex flex-col p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 pb-3 text-white"
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold">
                Page {inspectedPage.displayNum} of {currentModalPages.length}
              </span>
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${inspectedPage.keep ? 'bg-blue-600/30 text-blue-300' : 'bg-red-600/30 text-red-300'}`}>
                {inspectedPage.keep ? 'Keeping' : 'Deleting'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => togglePageSelection(activeModalFile.id, inspectPageIdx)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  inspectedPage.keep
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {inspectedPage.keep ? 'Mark as Delete' : 'Restore Page'}
              </button>
              <button
                type="button"
                onClick={() => setModalInvertPreview(!modalInvertPreview)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1"
              >
                {modalInvertPreview ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-blue-300" />}
                <span>{modalInvertPreview ? 'Inverted' : 'Original'}</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectZoom(z => {
                  const nz = clamp(z / 1.25, 0.75, 5);
                  if (nz <= 1.01) setInspectPan({ x: 0, y: 0 });
                  return nz;
                })}
                title="Zoom out"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-slate-300 w-12 text-center">{Math.round(inspectZoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setInspectZoom(z => clamp(z * 1.25, 0.75, 5))}
                title="Zoom in"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => { setInspectZoom(1); setInspectPan({ x: 0, y: 0 }); }}
                title="Reset zoom"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => { setInspectPageIdx(null); setInspectHighResUrl(null); }}
                className="ml-1 px-3 py-1.5 rounded-lg bg-white text-gray-900 font-bold text-xs hover:bg-gray-200"
              >
                Close
              </button>
            </div>
          </div>

          <div
            ref={inspectViewportRef}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={handleInspectPointerDown}
            onPointerMove={handleInspectPointerMove}
            onPointerUp={handleInspectPointerUp}
            onPointerCancel={handleInspectPointerUp}
            onTouchStart={handleInspectTouchStart}
            onTouchMove={handleInspectTouchMove}
            onTouchEnd={handleInspectTouchEnd}
            onDoubleClick={() => {
              if (inspectZoom > 1.05) {
                setInspectZoom(1);
                setInspectPan({ x: 0, y: 0 });
              } else {
                setInspectZoom(2.2);
              }
            }}
            className={`flex-1 w-full max-w-6xl mx-auto rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden flex items-center justify-center relative select-none touch-none ${
              inspectZoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
            }`}
          >
            {inspectPageIdx > 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setInspectPageIdx(p => p - 1); }}
                className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-slate-950/80 hover:bg-blue-600 text-white shadow-lg transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {inspectPageIdx < currentModalPages.length - 1 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setInspectPageIdx(p => p + 1); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-slate-950/80 hover:bg-blue-600 text-white shadow-lg transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}

            {inspectLoading && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-slate-950/85 text-xs font-bold text-blue-300 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Rendering sharp preview...</span>
              </div>
            )}

            <img
              src={inspectHighResUrl || inspectedPage.thumbnail}
              alt={`Page ${inspectedPage.displayNum}`}
              draggable={false}
              className="max-h-[75vh] max-w-[90%] object-contain rounded shadow-2xl pointer-events-none transition-transform duration-75"
              style={{
                transform: `translate(${inspectPan.x}px, ${inspectPan.y}px) scale(${inspectZoom})`,
                transformOrigin: 'center center',
                filter: slidePreviewFilter(Boolean(activeModalFile.isDivider || inspectedPage.skipInvert), modalInvertPreview)
              }}
            />

            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-950/80 text-[11px] text-slate-300 pointer-events-none">
              Scroll to zoom at cursor · Drag to pan · ←/→ switch pages
            </div>
          </div>
        </div>
      )}
    </div>
  );
}