import { useCallback, useState, useEffect, useRef, useMemo } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  UploadCloud, FileText, X, Loader2, CheckCircle, AlertCircle, Layers,
  ChevronUp, ChevronDown, Eye, Trash2, Scissors, Zap, Pencil, Check,
  ZoomIn, ZoomOut, RotateCcw, ChevronLeft, ChevronRight, GripVertical,
  Sparkles, Maximize2, Sun, Moon, SlidersHorizontal, Plus, StopCircle, Gamepad2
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
    id: 'pw-4up',
    label: 'PW Classic 4-Up',
    hint: '4/page · Left spiral · Dark→Light',
    settings: {
      nUp: 4, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'left', pageMargin: 10, slideGap: 0,
      showOutline: true, invertColors: true
    }
  },
  {
    id: 'dense-6up',
    label: 'Dense 6-Up Saver',
    hint: '6/page · Left spiral · Max ink save',
    settings: {
      nUp: 6, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'left', pageMargin: 8, slideGap: 0,
      showOutline: true, invertColors: true
    }
  },
  {
    id: 'micro-8up',
    label: 'Micro 8-Up Sheet',
    hint: '8/page · Full width · Revision sheet',
    settings: {
      nUp: 8, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'none', pageMargin: 6, slideGap: 0,
      showOutline: true, invertColors: true
    }
  },
  {
    id: 'large-2up',
    label: '2-Up Large Notes',
    hint: '2/page · Easy reading · Left spiral',
    settings: {
      nUp: 2, orientation: 'portrait', gridLayout: 'auto',
      gutterMargin: 'left', pageMargin: 10, slideGap: 0,
      showOutline: true, invertColors: true
    }
  },
  {
    id: 'clean-1up',
    label: '1-Up Clean Invert',
    hint: 'Full slide · Landscape · Dark→Light',
    settings: {
      nUp: 1, orientation: 'landscape', gridLayout: 'auto',
      gutterMargin: 'none', pageMargin: 6, slideGap: 0,
      showOutline: false, invertColors: true
    }
  }
];

const stripPdfExt = (name) => (name || '').replace(/\.pdf$/i, '');

const sanitizeFilename = (name) =>
  stripPdfExt(
    (name || '')
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  ).trim();

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));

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
  const [files, setFiles] = useState([]);
  const [isGlobalProcessing, setIsGlobalProcessing] = useState(false);
  const [isGameMinimized, setIsGameMinimized] = useState(false);
  const [watermark, setWatermark] = useState('Optimized by PrepPrint.in');
  const [isMerging, setIsMerging] = useState(false);
  const [mergedFilename, setMergedFilename] = useState('');
  const [invertColors, setInvertColors] = useState(true);
  const [whitenBg, setWhitenBg] = useState(true);
  const [showFineTune, setShowFineTune] = useState(false);

  const [editingFileId, setEditingFileId] = useState(null);
  const [editingName, setEditingName] = useState('');

  // Drag-and-drop queue reorder state
  const [draggedFileIdx, setDraggedFileIdx] = useState(null);
  const [dragOverFileIdx, setDragOverFileIdx] = useState(null);

  const API_BASE = (import.meta.env.VITE_API_URL || 'https://prepprint.onrender.com').replace(/\/$/, '');

  const [paperSize, setPaperSize] = useState('a4');
  const [nUp, setNUp] = useState(1);
  const [orientation, setOrientation] = useState('portrait');
  const [gridLayout, setGridLayout] = useState('auto');
  const [gutterMargin, setGutterMargin] = useState('none');
  const [pageMargin, setPageMargin] = useState(10);
  const [slideGap, setSlideGap] = useState(0);
  const [showOutline, setShowOutline] = useState(true);
  const [outlineColor, setOutlineColor] = useState('#000000');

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
    setModalInvertPreview(invertColors);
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

  // Layered keyboard shortcuts (Inspector -> Sheet Lightbox -> Slice Modal)
  useEffect(() => {
    if (!activeModalFile && !showSheetLightbox) return;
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
  }, [activeModalFile, inspectPageIdx, showSheetLightbox, pageMaps]);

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
        const typedarray = new Uint8Array(this.result);
        const pdf = await window.pdfjsLib.getDocument(typedarray).promise;
        const totalPages = pdf.numPages;
        const pagesArray = [];
        for (let i = 1; i <= totalPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 0.35 });
          if (i === 1) {
            setFileAspects(prev => ({ ...prev, [id]: { w: viewport.width, h: viewport.height } }));
          }
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          canvas.height = viewport.height;
          canvas.width = viewport.width;
          await page.render({ canvasContext: context, viewport: viewport }).promise;
          const thumbDataUrl = canvas.toDataURL('image/jpeg', 0.68);
          canvas.width = 0;
          canvas.height = 0;
          pagesArray.push({ index: i - 1, displayNum: i, thumbnail: thumbDataUrl, keep: true });
        }
        try { pdf.destroy(); } catch {}
        setPageMaps(prev => ({ ...prev, [id]: pagesArray }));
      };
      fileReader.readAsArrayBuffer(fileObj);
    } catch (err) {
      console.error("Error drawing client thumbnails:", err);
    }
  };

  const onDrop = useCallback((acceptedFiles) => {
    const newFiles = acceptedFiles.map(file => {
      const id = Math.random().toString(36).substring(7);
      generateThumbnails(file, id);
      return { id, file, customName: '', status: 'idle', progress: 0, statusText: 'Waiting in queue...' };
    });
    setFiles(prev => [...prev, ...newFiles].slice(0, 25));
  }, [pdfJsLoaded]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop, accept: { 'application/pdf': ['.pdf'] }, maxFiles: 25, disabled: isGlobalProcessing || !pdfJsLoaded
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
    setFiles([]);
    setPageMaps({});
    setFileAspects({});
    setMergedFilename('');
    setEditingFileId(null);
    setEditingName('');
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

  const processSingleFile = async (fileId, currentFile, customName, signal) => {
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

      const blob = await response.blob();
      if (isCancelledRef.current) return;

      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1500);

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
    files.forEach(f => formData.append('files', f.file));
    formData.append('watermark', watermark);
    formData.append('paper_size', paperSize);
    formData.append('n_up', nUp);
    formData.append('orientation', orientation);
    formData.append('grid_layout', gridLayout);
    formData.append('gutter_margin', gutterMargin);
    formData.append('invert_colors', invertColors);
    formData.append('whiten_bg', invertColors && whitenBg);
    formData.append('page_margin', pageMargin);
    formData.append('slide_gap', slideGap);
    formData.append('show_outline', showOutline);
    formData.append('outline_color', outlineColor);

    files.forEach(f => {
      const explicitPages = pageMaps[f.id] ? pageMaps[f.id].filter(p => p.keep).map(p => p.index).join(',') : '';
      formData.append('page_maps', explicitPages);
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

      const blob = await response.blob();
      if (isCancelledRef.current) return;

      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = mergedDownloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1500);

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
          await processSingleFile(files[i].id, files[i].file, files[i].customName, controller.signal);
        }
      }
    }

    abortControllerRef.current = null;
    setIsGlobalProcessing(false);
    setIsGameMinimized(false);
  };

  const hasFiles = files.length > 0;
  const allCompleted = hasFiles && files.every(f => f.status === 'success');

  const selectedPaper = PAPER_SIZES[paperSize] || PAPER_SIZES.a4;
  const [baseRows, baseCols] = PORTRAIT_GRID_MAP[nUp] || [1, 1];
  const hasGridFlip = baseRows !== baseCols;
  const isLandscapePreview = orientation === 'landscape';
  const sheetW = isLandscapePreview ? selectedPaper.h : selectedPaper.w;
  const sheetH = isLandscapePreview ? selectedPaper.w : selectedPaper.h;
  const activeAspect = (files[0] && fileAspects[files[0].id]) || { w: 16, h: 9 };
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
          collected.push(p);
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

  // Reusable Print Settings Panel (used cleanly in both Empty & Active Studio modes)
  const renderSettingsPanel = (isCompactHero = false) => (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-4 shadow-sm space-y-4">
      {/* Quick Presets */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-blue-500" />
            Quick Print Presets
          </span>
          {activePresetId && (
            <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">Preset Active</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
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

      {/* Pure White Background Toggle (removes dark-gray tint on inverted slides) */}
      <div
        onClick={() => !isGlobalProcessing && invertColors && setWhitenBg(!whitenBg)}
        className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-all ${
          !invertColors
            ? 'opacity-45 pointer-events-none border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50'
            : whitenBg
              ? 'cursor-pointer border-emerald-400/70 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-900/20'
              : 'cursor-pointer border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/30 hover:border-blue-400'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-gray-800 dark:text-white">Pure White Background</span>
            {invertColors && whitenBg && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">ON</span>
            )}
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
            Clears gray/navy tint from dark slides for cleaner, ink-free prints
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
    <div className="p-4 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-gray-200 dark:border-slate-800">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h4 className="text-xs font-black uppercase tracking-wider text-gray-500 dark:text-slate-400 flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-blue-500" />Live Print Sheet
            </h4>
            {invertColors && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                Ink Saver ON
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
                      style={{ filter: invertColors ? (whitenBg ? 'invert(1) hue-rotate(180deg) brightness(1.12) contrast(1.08)' : 'invert(1) hue-rotate(180deg)') : 'none' }}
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
      {/* EMPTY STATE: Upload-First Hero (zero scroll on phone, calm & focused on PC) */}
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
              className={`border-2 border-dashed rounded-2xl flex flex-col items-center justify-center px-6 py-10 sm:py-12 cursor-pointer transition-all ${
                isDragActive
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20 scale-[1.01]'
                  : 'border-blue-300 dark:border-blue-800/80 bg-gradient-to-b from-blue-50/50 to-white dark:from-blue-950/20 dark:to-gray-900 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-gray-800/50'
              }`}
            >
              <input {...getInputProps()} />
              <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3 shadow-sm">
                <UploadCloud className="w-6 h-6" />
              </div>
              <p className="text-base sm:text-lg font-bold text-gray-800 dark:text-white text-center">
                Tap to select or drop lecture PDFs
              </p>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 text-center mt-1">
                Up to 25 PDFs · Dark slides ➔ crisp printable white sheets
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300">
                  {nUp}-Up {selectedPaper.label}
                </span>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300">
                  {invertColors ? (whitenBg ? 'Dark ➔ Pure White' : 'Dark ➔ Light ON') : 'Original Colors'}
                </span>
                {gutterMargin !== 'none' && (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300">
                    Spiral Margin
                  </span>
                )}
              </div>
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
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-4 shadow-sm transition-colors">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-gray-800 dark:text-white">
                    Lecture Queue ({files.length}/25)
                  </h3>
                  {totalKeptPages > 0 && (
                    <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                      · {totalKeptPages} pages
                    </span>
                  )}
                </div>
                {files.length < 25 && pdfJsLoaded && !isGlobalProcessing && (
                  <div
                    {...getRootProps()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer transition-colors"
                  >
                    <input {...getInputProps()} />
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add PDFs</span>
                  </div>
                )}
              </div>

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
                  const displayName = f.customName ? `${f.customName}.pdf` : f.file.name;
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
                            ? 'opacity-50 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/30'
                            : 'border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/30'
                      }`}
                    >
                      <div className="flex justify-between items-center gap-2">
                        <div className="flex items-center space-x-2 overflow-hidden flex-1 min-w-0">
                          {files.length > 1 && (
                            <GripVertical
                              className={`w-4 h-4 flex-shrink-0 text-gray-400 hidden sm:block ${canDrag ? 'cursor-grab active:cursor-grabbing hover:text-blue-500' : 'opacity-30'}`}
                            />
                          )}
                          <FileText className={`w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0 ${f.status === 'success' ? 'text-green-500' : 'text-blue-500'}`} />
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
                                  onClick={() => f.status !== 'processing' && !isGlobalProcessing && startRenaming(f)}
                                  title="Click to rename output file"
                                  className="text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300 truncate cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                >
                                  <span className="font-bold mr-1.5 text-gray-400">{index + 1}.</span>
                                  {displayName}
                                </span>
                                {f.customName && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex-shrink-0">
                                    Renamed
                                  </span>
                                )}
                              </div>
                            )}
                            {pagesData.length > 0 && (
                              <span className="text-[11px] text-gray-400 mt-0.5">
                                {pagesData.length} pages {excludedCount > 0 && `(${excludedCount} sliced out)`}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center space-x-0.5 sm:space-x-1 flex-shrink-0">
                          {f.status !== 'processing' && !isGlobalProcessing && (
                            <>
                              {!isEditingThis && (
                                <button onClick={() => startRenaming(f)} title="Rename output file" className="p-1.5 rounded text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                              )}
                              <button onClick={() => openSliceModal(f)} title="Slice & Inspect Pages" className="p-1.5 rounded text-gray-500 dark:text-gray-300 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"><Eye className="w-4 h-4" /></button>
                              {files.length > 1 && (
                                <>
                                  <button onClick={() => moveFile(index, 'up')} disabled={index === 0} className="p-1 text-gray-400 hover:text-blue-500 disabled:opacity-30"><ChevronUp className="w-4 h-4" /></button>
                                  <button onClick={() => moveFile(index, 'down')} disabled={index === files.length - 1} className="p-1 text-gray-400 hover:text-blue-500 disabled:opacity-30"><ChevronDown className="w-4 h-4" /></button>
                                </>
                              )}
                              <button onClick={() => removeFile(f.id)} title="Remove file" className="p-1 text-gray-400 hover:text-red-500 transition-colors"><X className="w-4 h-4" /></button>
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

            {/* Desktop Primary CTA (Mobile gets sticky bar below so it's always reachable) */}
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
            <div className="bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border border-gray-200 dark:border-gray-800 rounded-2xl p-2.5 shadow-xl flex items-center gap-2">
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
                className="p-3 font-bold rounded-xl transition-all border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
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

      {/* Minimized Background Processing Banner (when user hides Exam Rage) */}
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
                            style={{ filter: invertColors ? (whitenBg ? 'invert(1) hue-rotate(180deg) brightness(1.12) contrast(1.08)' : 'invert(1) hue-rotate(180deg)') : 'none' }}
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

      {/* Page Slicing & Slide Inspection Modal */}
      {activeModalFile && pageMaps[activeModalFile.id] && (
        <div
          onClick={closeSliceModal}
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl h-[85vh] bg-white dark:bg-gray-950 rounded-2xl flex flex-col shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden animate-in fade-in zoom-in duration-150"
          >
            <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex flex-col gap-3 bg-gray-50 dark:bg-gray-900/50">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-gray-900 dark:text-white truncate">{activeModalFile.customName ? `${activeModalFile.customName}.pdf` : activeModalFile.file.name}</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    Keeping <span className="font-semibold text-blue-600">{currentModalPages.filter(p => p.keep).length}</span> pages · Deleting <span className="font-semibold text-red-500">{currentModalPages.filter(p => !p.keep).length}</span> pages · <span className="text-gray-400">Shift+Click for range</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-gray-900 p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 self-start md:self-auto">
                  <div className="flex items-center space-x-1 text-xs text-gray-500 font-medium pl-1"><Scissors className="w-3.5 h-3.5 text-blue-500" /><span>Slice:</span></div>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="From"
                    value={splitStart}
                    onChange={(e) => setSplitStart(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-14 px-2 py-1 text-xs font-bold text-center border border-gray-300 dark:border-gray-700 bg-transparent rounded text-gray-900 dark:text-white outline-none focus:border-blue-500"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="To"
                    value={splitEnd}
                    onChange={(e) => setSplitEnd(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-14 px-2 py-1 text-xs font-bold text-center border border-gray-300 dark:border-gray-700 bg-transparent rounded text-gray-900 dark:text-white outline-none focus:border-blue-500"
                  />
                  <button type="button" onClick={applyRangeSplit} className="px-2.5 py-1 text-xs font-bold text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors">Keep Range</button>
                  <button type="button" onClick={keepAllPages} className="px-2.5 py-1 text-xs font-bold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors">Keep All</button>
                </div>
                <button onClick={closeSliceModal} className="px-4 py-2 bg-gray-900 text-white dark:bg-white dark:text-gray-900 font-bold rounded-lg text-sm shadow self-end md:self-auto">Apply &amp; Close</button>
              </div>

              {/* Quick Student Slicing Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200/70 dark:border-gray-800/70">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={skipCoverPage}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-colors ${
                      !isCoverKept
                        ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 border-red-300 dark:border-red-800'
                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:border-blue-500'
                    }`}
                  >
                    {isCoverKept ? 'Skip Cover (P1)' : 'Restore Cover (P1)'}
                  </button>
                  <button
                    type="button"
                    onClick={invertPageSelection}
                    className="px-2.5 py-1 rounded-md text-xs font-bold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-blue-500 transition-colors"
                  >
                    Invert Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => keepOddOrEven('odd')}
                    className="px-2.5 py-1 rounded-md text-xs font-bold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-blue-500 transition-colors"
                  >
                    Keep Odd
                  </button>
                  <button
                    type="button"
                    onClick={() => keepOddOrEven('even')}
                    className="px-2.5 py-1 rounded-md text-xs font-bold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-blue-500 transition-colors"
                  >
                    Keep Even
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setModalInvertPreview(!modalInvertPreview)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold border flex items-center gap-1.5 transition-colors ${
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

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-gray-100/50 dark:bg-gray-900/20">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6">
                {currentModalPages.map((page, pIdx) => (
                  <div
                    key={pIdx}
                    onClick={(e) => togglePageSelection(activeModalFile.id, pIdx, e.shiftKey)}
                    className={`group relative border rounded-xl overflow-hidden cursor-pointer bg-white dark:bg-gray-900 select-none shadow-sm transition-all duration-200 hover:shadow-md ${page.keep ? 'border-gray-200 dark:border-gray-800 ring-2 ring-transparent hover:ring-blue-500' : 'border-red-300 dark:border-red-900 ring-2 ring-red-500 opacity-60'}`}
                  >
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
                        style={{ filter: modalInvertPreview ? (whitenBg ? 'invert(1) hue-rotate(180deg) brightness(1.12) contrast(1.08)' : 'invert(1) hue-rotate(180deg)') : 'none' }}
                      />
                    </div>
                    <div className="p-2 border-t border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50 dark:bg-gray-900">
                      <span className="text-xs font-bold text-gray-500 dark:text-gray-400">Page {page.displayNum}</span>
                      {page.keep ? (<div className="w-4 h-4 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center group-hover:border-blue-500"><div className="w-2 h-2 rounded-full bg-transparent group-hover:bg-blue-500"></div></div>) : (<div className="w-4 h-4 rounded-full bg-red-500 flex items-center justify-center"><X className="w-2.5 h-2.5 text-white stroke-[4]" /></div>)}
                    </div>
                    {!page.keep && (<div className="absolute inset-0 bg-red-500/10 backdrop-blur-[0.5px] flex flex-col items-center justify-center pointer-events-none"><div className="bg-red-600 text-white font-black text-xs px-2 py-1 rounded shadow flex items-center space-x-1"><Trash2 className="w-3 h-3" /><span>DELETING</span></div></div>)}
                  </div>
                ))}
              </div>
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
                filter: modalInvertPreview ? (whitenBg ? 'invert(1) hue-rotate(180deg) brightness(1.12) contrast(1.08)' : 'invert(1) hue-rotate(180deg)') : 'none'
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