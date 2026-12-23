import { useCallback, useState, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  UploadCloud,
  FileText,
  X,
  Loader2,
  CheckCircle,
  AlertCircle,
  Layers,
  ChevronUp,
  ChevronDown,
  Eye,
  Trash2,
  Scissors,
  Zap,
  Pencil,
  Check,
  SlidersHorizontal,
  Plus,
} from 'lucide-react';

const PORTRAIT_GRID_MAP = {
  1: [1, 1], 2: [2, 1], 3: [3, 1], 4: [2, 2],
  6: [3, 2], 8: [4, 2], 9: [3, 3], 12: [4, 3], 16: [4, 4]
};

const NUP_OPTIONS = [1, 2, 3, 4, 6, 8, 9, 12, 16];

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

const stripPdfExt = (name) => (name || '').replace(/\.pdf$/i, '');

const sanitizeFilename = (name) =>
  stripPdfExt(
    (name || '')
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  ).trim();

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
  const [watermark, setWatermark] = useState('Optimized by PrepPrint.in');
  const [isMerging, setIsMerging] = useState(false);
  const [mergedFilename, setMergedFilename] = useState('');
  const [invertColors, setInvertColors] = useState(true);
  const [showFineTune, setShowFineTune] = useState(false);

  const [editingFileId, setEditingFileId] = useState(null);
  const [editingName, setEditingName] = useState('');

  const API_BASE = (import.meta.env.VITE_API_URL || 'https://prepprint.onrender.com').replace(/\/$/, '');

  const [paperSize, setPaperSize] = useState('a4');
  const [nUp, setNUp] = useState(1);
  const [orientation, setOrientation] = useState('portrait');
  const [gridLayout, setGridLayout] = useState('auto');
  const [gutterMargin, setGutterMargin] = useState('none');
  const [pageMargin, setPageMargin] = useState(10);
  const [slideGap, setSlideGap] = useState(6);
  const [showOutline, setShowOutline] = useState(true);
  const [outlineColor, setOutlineColor] = useState('#000000');

  const [pdfJsLoaded, setPdfJsLoaded] = useState(false);
  const [pageMaps, setPageMaps] = useState({});
  const [fileAspects, setFileAspects] = useState({});
  const [activeModalFile, setActiveModalFile] = useState(null);

  const [splitStart, setSplitStart] = useState('');
  const [splitEnd, setSplitEnd] = useState('');

  const canvasRef = useRef(null);
  const [gameScore, setGameScore] = useState(0);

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

  useEffect(() => {
    if (!activeModalFile) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setActiveModalFile(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModalFile]);

  useEffect(() => {
    if (!isGlobalProcessing || !canvasRef.current) return;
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
      const point = e.touches ? e.touches[0] : e;
      if (e.buttons === 1 || e.type === 'touchmove') checkSliceInteraction(point.clientX, point.clientY);
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mousedown', handleMouseMove);
    canvas.addEventListener('touchmove', handleMouseMove, { passive: true });

    const gameLoop = () => {
      ctx.fillStyle = '#0B0C0E';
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
      canvas.removeEventListener('touchmove', handleMouseMove);
    };
  }, [isGlobalProcessing]);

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
          const viewport = page.getViewport({ scale: 0.3 });
          if (i === 1) {
            setFileAspects(prev => ({ ...prev, [id]: { w: viewport.width, h: viewport.height } }));
          }
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          canvas.height = viewport.height;
          canvas.width = viewport.width;
          await page.render({ canvasContext: context, viewport: viewport }).promise;
          const thumbDataUrl = canvas.toDataURL('image/jpeg', 0.65);
          canvas.width = 0;
          canvas.height = 0;
          pagesArray.push({ index: i - 1, displayNum: i, thumbnail: thumbDataUrl, keep: true });
        }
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
      return { id, file, customName: '', status: 'idle', progress: 0, statusText: 'Ready' };
    });
    setFiles(prev => [...prev, ...newFiles].slice(0, 25));
  }, [pdfJsLoaded]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/pdf': ['.pdf'] },
    maxFiles: 25,
    disabled: isGlobalProcessing || !pdfJsLoaded
  });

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
    setFiles(prev => prev.filter(f => f.id !== id));
    setPageMaps(prev => { const copy = { ...prev }; delete copy[id]; return copy; });
    setFileAspects(prev => { const copy = { ...prev }; delete copy[id]; return copy; });
  };

  const handleClearQueue = () => {
    setFiles([]);
    setPageMaps({});
    setFileAspects({});
    setMergedFilename('');
    setEditingFileId(null);
    setEditingName('');
    setActiveModalFile(null);
  };

  const moveFile = (index, direction) => {
    setFiles(prev => {
      const newFiles = [...prev];
      if (direction === 'up' && index > 0) [newFiles[index - 1], newFiles[index]] = [newFiles[index], newFiles[index - 1]];
      else if (direction === 'down' && index < newFiles.length - 1) [newFiles[index + 1], newFiles[index]] = [newFiles[index], newFiles[index + 1]];
      return newFiles;
    });
  };

  const togglePageSelection = (fileId, pageIndex) => {
    setPageMaps(prev => {
      const currentPages = prev[fileId] ? [...prev[fileId]] : [];
      currentPages[pageIndex] = { ...currentPages[pageIndex], keep: !currentPages[pageIndex].keep };
      return { ...prev, [fileId]: currentPages };
    });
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

  const processSingleFile = async (fileId, currentFile, customName) => {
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
    formData.append('page_margin', pageMargin);
    formData.append('slide_gap', slideGap);
    formData.append('show_outline', showOutline);
    formData.append('outline_color', outlineColor);

    const progressInterval = setInterval(() => {
      setFiles(prev => prev.map(f => (f.id === fileId && f.status === 'processing' && f.progress < 85) ? { ...f, progress: f.progress + 1 } : f));
    }, 600);

    try {
      const response = await fetch(`${API_BASE}/api/v1/process-pdf`, { method: 'POST', body: formData });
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
      updateFile({ status: 'error', progress: 0, statusText: err.message || 'Failed. Please retry.' });
    }
  };

  const processMergedFiles = async () => {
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
      const response = await fetch(`${API_BASE}/api/v1/merge-pdfs`, { method: 'POST', body: formData });
      clearInterval(progressInterval);
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Merge failed. Server may be waking up.');
      }

      const cleanedMerged = sanitizeFilename(mergedFilename);
      const mergedDownloadName = cleanedMerged ? `${cleanedMerged}.pdf` : 'PrepPrint_Merged.pdf';

      const blob = await response.blob();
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
      setFiles(prev => prev.map(f => ({ ...f, status: 'error', progress: 0, statusText: err.message || 'Merge failed.' })));
    }
  };

  const handleProcessAll = async () => {
    if (editingFileId) cancelRename();
    setGameScore(0);
    setIsGlobalProcessing(true);
    if (isMerging && files.length > 1) {
      await processMergedFiles();
    } else {
      const shouldReprocessAll = files.every(f => f.status === 'success');
      for (let i = 0; i < files.length; i++) {
        if (shouldReprocessAll || files[i].status === 'idle' || files[i].status === 'error') {
          await processSingleFile(files[i].id, files[i].file, files[i].customName);
        }
      }
    }
    setIsGlobalProcessing(false);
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
  const previewScale = 148 / Math.max(sheetW, sheetH);
  const previewWidthPx = Math.round(sheetW * previewScale);
  const previewHeightPx = Math.round(sheetH * previewScale);
  const previewMarginPx = Math.max(2, Math.round(pageMargin / 3.5));
  const previewGapPx = Math.round(slideGap / 2.5);

  const totalKeptPages = files.reduce((sum, f) => {
    const pages = pageMaps[f.id];
    if (!pages || pages.length === 0) return sum;
    return sum + pages.filter(p => p.keep).length;
  }, 0);
  const estimatedSheets = totalKeptPages > 0 ? Math.ceil(totalKeptPages / nUp) : 0;

  const primaryCtaLabel = allCompleted
    ? 'Re-Build with Current Settings'
    : isMerging && files.length > 1
      ? 'Merge & Build Print PDF'
      : invertColors
        ? 'Invert & Build Documents'
        : 'Build Print Documents';

  return (
    <div className="w-full">
      {/* 2-Column Studio Workbench: Documents Left, Sticky Print Inspector Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* LEFT COLUMN: Dropzone + File Queue + Primary Build Bar */}
        <div className="lg:col-span-7 space-y-4">
          {!pdfJsLoaded ? (
            <div className="min-h-[240px] rounded-2xl border border-paper-200 dark:border-studio-800 bg-white dark:bg-studio-900 flex flex-col items-center justify-center p-8 shadow-studio-sm">
              <Loader2 className="w-6 h-6 animate-spin text-brand-600 dark:text-blue-400 mb-3" />
              <span className="text-sm font-semibold text-ink dark:text-ink-dark">Initializing document engine…</span>
              <span className="text-xs text-ink-muted dark:text-ink-darkMuted mt-1">Preparing local PDF previewer</span>
            </div>
          ) : !hasFiles ? (
            <div
              {...getRootProps()}
              className={`group relative min-h-[280px] sm:min-h-[340px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center p-6 sm:p-10 cursor-pointer transition-all duration-150 ${
                isGlobalProcessing
                  ? 'opacity-50 pointer-events-none border-paper-300 dark:border-studio-700'
                  : isDragActive
                    ? 'border-brand-600 dark:border-blue-400 bg-brand-50/70 dark:bg-blue-950/30 scale-[0.995]'
                    : 'border-paper-300 dark:border-studio-700 bg-white dark:bg-studio-900 hover:border-brand-600/60 dark:hover:border-blue-400/60 hover:bg-paper-50/50 dark:hover:bg-studio-850/60 shadow-studio-sm'
              }`}
            >
              <input {...getInputProps()} />
              <div className="w-14 h-14 rounded-2xl bg-paper-100 dark:bg-studio-850 border border-paper-200 dark:border-studio-700 flex items-center justify-center mb-4 group-hover:scale-105 group-hover:border-brand-600/40 dark:group-hover:border-blue-400/40 transition-all">
                <UploadCloud className="w-6 h-6 text-brand-600 dark:text-blue-400" strokeWidth={2} />
              </div>
              <p className="text-base sm:text-lg font-bold tracking-[-0.02em] text-ink dark:text-ink-dark text-center">
                {isDragActive ? 'Release to add your PDFs' : 'Drop lecture PDFs here, or click to browse'}
              </p>
              <p className="text-xs sm:text-[13px] text-ink-muted dark:text-ink-darkMuted mt-1.5 text-center max-w-sm">
                Upload up to 25 PDFs at once. Slice unwanted pages, rename outputs, or merge chapters before printing.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-ink dark:bg-ink-dark text-white dark:text-studio-950 text-xs font-bold tracking-tight shadow-studio-sm group-hover:opacity-90 transition-opacity">
                <Plus className="w-3.5 h-3.5" />
                <span>Select PDF Files</span>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono text-[11px] text-ink-muted/80 dark:text-ink-darkMuted/80">
                <span>PDF only</span>
                <span>·</span>
                <span>Up to 25 files</span>
                <span>·</span>
                <span>Auto-deleted after download</span>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-studio-900 border border-paper-200 dark:border-studio-800 shadow-studio-sm overflow-hidden">
              {/* Queue Header Bar */}
              <div className="px-4 py-3 border-b border-paper-200 dark:border-studio-800 bg-paper-50/70 dark:bg-studio-850/60 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink dark:text-ink-dark">
                    Print Queue
                  </span>
                  <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-paper-100 dark:bg-studio-800 text-ink-muted dark:text-ink-darkMuted tnum">
                    {files.length}/25
                  </span>
                  {totalKeptPages > 0 && (
                    <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/60 tnum">
                      {totalKeptPages}p → {estimatedSheets} sheet{estimatedSheets === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                {files.length < 25 && (
                  <div
                    {...getRootProps()}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-paper-300 dark:border-studio-700 bg-white dark:bg-studio-900 hover:border-brand-600 dark:hover:border-blue-400 text-xs font-semibold text-ink dark:text-ink-dark cursor-pointer transition-colors ${
                      isGlobalProcessing ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <input {...getInputProps()} />
                    <Plus className="w-3.5 h-3.5 text-brand-600 dark:text-blue-400" />
                    <span>Add PDFs</span>
                  </div>
                )}
              </div>

              <div className="p-4 space-y-3">
                {/* Multi-file Merge Bar */}
                {files.length > 1 && (
                  <div className="p-3 rounded-xl bg-brand-50/60 dark:bg-blue-950/25 border border-brand-100 dark:border-blue-900/50 space-y-2.5">
                    <label
                      htmlFor="mergeToggle"
                      className="flex items-center gap-2.5 text-sm font-semibold text-ink dark:text-ink-dark cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        id="mergeToggle"
                        checked={isMerging}
                        onChange={(e) => setIsMerging(e.target.checked)}
                        disabled={isGlobalProcessing}
                        className="w-4 h-4 rounded accent-brand-600 cursor-pointer"
                      />
                      <Layers className="w-4 h-4 text-brand-600 dark:text-blue-400 shrink-0" />
                      <span>Merge all {files.length} files into a single PDF</span>
                    </label>
                    {isMerging && (
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pl-6">
                        <span className="text-xs font-medium text-ink-muted dark:text-ink-darkMuted shrink-0">
                          Output filename:
                        </span>
                        <div className="flex items-center flex-1 max-w-sm bg-white dark:bg-studio-900 border border-paper-300 dark:border-studio-700 rounded-lg overflow-hidden focus-within:border-brand-600 dark:focus-within:border-blue-400">
                          <input
                            type="text"
                            value={mergedFilename}
                            onChange={(e) => setMergedFilename(e.target.value)}
                            disabled={isGlobalProcessing}
                            placeholder="PrepPrint_Merged"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold bg-transparent text-ink dark:text-ink-dark outline-none"
                          />
                          <span className="px-2 py-1.5 font-mono text-[11px] font-semibold bg-paper-100 dark:bg-studio-850 text-ink-muted dark:text-ink-darkMuted border-l border-paper-200 dark:border-studio-800 select-none">
                            .pdf
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* File Items */}
                <div className="space-y-2">
                  {files.map((f, index) => {
                    const pagesData = pageMaps[f.id] || [];
                    const excludedCount = pagesData.filter(p => !p.keep).length;
                    const isEditingThis = editingFileId === f.id;
                    const displayName = f.customName ? `${f.customName}.pdf` : f.file.name;

                    return (
                      <div
                        key={f.id}
                        className="p-3 rounded-xl border border-paper-200/90 dark:border-studio-800 bg-paper-50/60 dark:bg-studio-850/40 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-3 overflow-hidden flex-1 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                                f.status === 'success'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                                  : f.status === 'error'
                                    ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400'
                                    : 'bg-white dark:bg-studio-900 border-paper-200 dark:border-studio-800 text-brand-600 dark:text-blue-400'
                              }`}
                            >
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="flex flex-col min-w-0 flex-1">
                              {isEditingThis ? (
                                <div className="flex items-center gap-1.5">
                                  <div className="flex items-center flex-1 max-w-sm bg-white dark:bg-studio-900 border border-brand-600 dark:border-blue-400 rounded-lg overflow-hidden">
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
                                      className="flex-1 min-w-0 px-2.5 py-1 text-xs font-semibold bg-transparent text-ink dark:text-ink-dark outline-none"
                                    />
                                    <span className="px-2 py-1 font-mono text-[11px] font-semibold bg-paper-100 dark:bg-studio-850 text-ink-muted dark:text-ink-darkMuted border-l border-paper-200 dark:border-studio-800 select-none">
                                      .pdf
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => commitRename(f.id)}
                                    title="Save name"
                                    className="p-1.5 rounded-lg bg-brand-600 text-white hover:bg-brand-700"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    onClick={() => f.status !== 'processing' && !isGlobalProcessing && startRenaming(f)}
                                    title="Click to rename output file"
                                    className="text-[13.5px] font-semibold text-ink dark:text-ink-dark truncate cursor-pointer hover:text-brand-600 dark:hover:text-blue-400 transition-colors"
                                  >
                                    <span className="font-mono text-xs mr-1.5 text-ink-muted dark:text-ink-darkMuted">
                                      {String(index + 1).padStart(2, '0')}
                                    </span>
                                    {displayName}
                                  </span>
                                  {f.customName && (
                                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand-50 dark:bg-blue-950/60 text-brand-600 dark:text-blue-400 shrink-0">
                                      Renamed
                                    </span>
                                  )}
                                </div>
                              )}
                              {pagesData.length > 0 && (
                                <span className="font-mono text-[11px] text-ink-muted dark:text-ink-darkMuted mt-0.5 tnum">
                                  {pagesData.length} pages
                                  {excludedCount > 0 && (
                                    <span className="text-amber-600 dark:text-amber-400">
                                      {' '}· {excludedCount} sliced out
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            {f.status !== 'processing' && !isGlobalProcessing && (
                              <>
                                {!isEditingThis && (
                                  <button
                                    type="button"
                                    onClick={() => startRenaming(f)}
                                    title="Rename output file"
                                    className="p-1.5 rounded-lg text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark hover:bg-paper-100 dark:hover:bg-studio-800 transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setActiveModalFile(f)}
                                  title="Slice & Pick Pages"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-ink-muted dark:text-ink-darkMuted hover:text-brand-600 dark:hover:text-blue-400 hover:bg-brand-50/70 dark:hover:bg-blue-950/40 transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Pages</span>
                                </button>
                                {files.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => moveFile(index, 'up')}
                                      disabled={index === 0}
                                      title="Move up"
                                      className="p-1 rounded-lg text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark disabled:opacity-25"
                                    >
                                      <ChevronUp className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => moveFile(index, 'down')}
                                      disabled={index === files.length - 1}
                                      title="Move down"
                                      className="p-1 rounded-lg text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark disabled:opacity-25"
                                    >
                                      <ChevronDown className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeFile(f.id)}
                                  title="Remove file"
                                  className="p-1.5 rounded-lg text-ink-muted dark:text-ink-darkMuted hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            {f.status === 'processing' && <Loader2 className="w-4 h-4 text-brand-600 dark:text-blue-400 animate-spin" />}
                            {f.status === 'success' && <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                            {f.status === 'error' && <AlertCircle className="w-4 h-4 text-red-500" />}
                          </div>
                        </div>

                        {f.status !== 'idle' && (
                          <div className="mt-2.5">
                            <div className="flex justify-between text-[11px] mb-1 text-ink-muted dark:text-ink-darkMuted font-mono tnum">
                              <span className={f.status === 'error' ? 'text-red-600 dark:text-red-400 font-semibold font-sans' : ''}>
                                {f.statusText}
                              </span>
                              <span>{f.progress}%</span>
                            </div>
                            <div className="w-full bg-paper-200 dark:bg-studio-800 rounded-full h-1.5 overflow-hidden">
                              <div
                                className={`h-1.5 rounded-full transition-all duration-300 ${
                                  f.status === 'error'
                                    ? 'bg-red-500'
                                    : f.status === 'success'
                                      ? 'bg-emerald-500'
                                      : 'bg-brand-600 dark:bg-blue-500'
                                }`}
                                style={{ width: `${f.progress}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Primary Build Action Bar */}
                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={handleProcessAll}
                    disabled={isGlobalProcessing || files.length === 0}
                    className="flex-1 py-3 px-5 font-bold text-sm tracking-[-0.01em] rounded-xl transition-all bg-brand-600 hover:bg-brand-700 text-white shadow-studio-sm active:scale-[0.99] disabled:opacity-50"
                  >
                    {primaryCtaLabel}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearQueue}
                    disabled={isGlobalProcessing || files.length === 0}
                    className="sm:w-auto px-4 py-3 font-semibold text-sm rounded-xl transition-all border border-paper-200 dark:border-studio-700 bg-white dark:bg-studio-900 text-ink-muted dark:text-ink-darkMuted hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-800 hover:bg-red-50/50 dark:hover:bg-red-950/20 disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Sticky Print Sheet Preview + Essential Controls + Collapsible Fine-Tuning */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-2xl bg-white dark:bg-studio-900 border border-paper-200 dark:border-studio-800 shadow-studio-sm overflow-hidden">
          {/* Live Paper Preview Stage */}
          <div className="p-4 sm:p-5 bg-studio-grid border-b border-paper-200 dark:border-studio-800 flex flex-col items-center">
            <div className="w-full flex items-center justify-between mb-3">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-ink-darkMuted">
                Live Sheet Preview
              </span>
              <span className="font-mono text-[11px] font-semibold text-ink dark:text-ink-dark bg-white/90 dark:bg-studio-900/90 px-2 py-0.5 rounded-md border border-paper-200 dark:border-studio-800 tnum">
                {selectedPaper.label} · {nUp}-Up
                {hasGridFlip ? ` (${previewCols}×${previewRows})` : ''}
              </span>
            </div>

            <div
              className="bg-white dark:bg-studio-950 border border-paper-300 dark:border-studio-700 shadow-studio-md rounded-sm transition-all duration-200 flex items-center justify-center relative overflow-hidden"
              style={{
                width: `${previewWidthPx}px`,
                height: `${previewHeightPx}px`,
                paddingTop: `${previewMarginPx}px`,
                paddingBottom: `${previewMarginPx}px`,
                paddingRight: `${previewMarginPx}px`,
                paddingLeft: gutterMargin === 'left' || gutterMargin === 'alternating' ? `${previewMarginPx + 10}px` : `${previewMarginPx}px`
              }}
            >
              {(gutterMargin === 'left' || gutterMargin === 'alternating') && (
                <div className="absolute left-1.5 top-0 bottom-0 w-1.5 border-r border-dashed border-paper-300 dark:border-studio-700 flex flex-col justify-around py-1.5">
                  {[...Array(7)].map((_, i) => (
                    <div key={i} className="w-1 h-1 rounded-full bg-paper-300 dark:bg-studio-700 mx-auto" />
                  ))}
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
                {[...Array(nUp)].map((_, idx) => (
                  <div
                    key={idx}
                    className={`rounded-[2px] flex items-center justify-center relative ${
                      invertColors
                        ? 'bg-paper-100/90 dark:bg-studio-850/80'
                        : 'bg-studio-900/85 dark:bg-studio-800'
                    }`}
                    style={{
                      border: showOutline ? `1.5px solid ${outlineColor}` : '1px dashed rgba(148, 163, 184, 0.45)'
                    }}
                  >
                    <span
                      className={`font-mono text-[9px] font-bold ${
                        invertColors
                          ? 'text-brand-600/80 dark:text-blue-400/80'
                          : 'text-white/80'
                      }`}
                    >
                      {idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Grid Flip Selector (only when rows !== cols) */}
            {hasGridFlip && (
              <div className="mt-3.5 inline-flex items-center p-0.5 rounded-lg bg-white/95 dark:bg-studio-900/95 border border-paper-200 dark:border-studio-800 shadow-studio-sm">
                {[
                  { id: 'auto', label: 'Auto Fit' },
                  { id: 'vertical', label: `${baseCols}×${baseRows}` },
                  { id: 'horizontal', label: `${baseRows}×${baseCols}` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isGlobalProcessing}
                    onClick={() => setGridLayout(opt.id)}
                    className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-semibold transition-all disabled:opacity-50 ${
                      gridLayout === opt.id
                        ? 'bg-ink dark:bg-ink-dark text-white dark:text-studio-950'
                        : 'text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {totalKeptPages > 0 && totalKeptPages > estimatedSheets && (
              <p className="mt-2.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tnum">
                Saves {totalKeptPages - estimatedSheets} print sheet{totalKeptPages - estimatedSheets === 1 ? '' : 's'} ({totalKeptPages}p → {estimatedSheets})
              </p>
            )}
          </div>

          {/* Essential Controls */}
          <div className="p-4 sm:p-5 space-y-4">
            {/* 1. Color Processing Segmented Toggle */}
            <div>
              <label className="block text-xs font-semibold text-ink-muted dark:text-ink-darkMuted mb-1.5">
                Ink &amp; Color Mode
              </label>
              <div className="grid grid-cols-2 p-1 rounded-xl bg-paper-100 dark:bg-studio-950 border border-paper-200/80 dark:border-studio-800">
                <button
                  type="button"
                  disabled={isGlobalProcessing}
                  onClick={() => setInvertColors(true)}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                    invertColors
                      ? 'bg-white dark:bg-studio-850 text-brand-600 dark:text-blue-400 shadow-studio-sm border border-paper-200/90 dark:border-studio-700'
                      : 'text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark border border-transparent'
                  }`}
                >
                  Dark → Light Ink Saver
                </button>
                <button
                  type="button"
                  disabled={isGlobalProcessing}
                  onClick={() => setInvertColors(false)}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                    !invertColors
                      ? 'bg-white dark:bg-studio-850 text-ink dark:text-ink-dark shadow-studio-sm border border-paper-200/90 dark:border-studio-700'
                      : 'text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark border border-transparent'
                  }`}
                >
                  Original Colors
                </button>
              </div>
            </div>

            {/* 2. Slides per Sheet (1-Click Tactile Grid) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-ink-muted dark:text-ink-darkMuted">
                  Slides per Sheet
                </label>
                <span className="font-mono text-[11px] font-medium text-ink-muted dark:text-ink-darkMuted tnum">
                  {nUp === 1 ? 'Full page' : `${nUp} slides / sheet`}
                </span>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-9 gap-1.5">
                {NUP_OPTIONS.map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={isGlobalProcessing}
                    onClick={() => setNUp(num)}
                    className={`py-2 rounded-lg font-mono text-xs font-bold border transition-all active:scale-[0.96] disabled:opacity-50 tnum ${
                      nUp === num
                        ? 'bg-brand-600 text-white border-brand-600 shadow-studio-sm'
                        : 'bg-paper-50 dark:bg-studio-950 text-ink dark:text-ink-dark border-paper-200 dark:border-studio-800 hover:border-paper-300 dark:hover:border-studio-700'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Orientation & Paper Size */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted dark:text-ink-darkMuted mb-1.5">
                  Orientation
                </label>
                <div className="grid grid-cols-2 p-1 rounded-xl bg-paper-100 dark:bg-studio-950 border border-paper-200/80 dark:border-studio-800">
                  <button
                    type="button"
                    disabled={isGlobalProcessing}
                    onClick={() => setOrientation('portrait')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      orientation === 'portrait'
                        ? 'bg-white dark:bg-studio-850 text-ink dark:text-ink-dark shadow-studio-sm border border-paper-200/90 dark:border-studio-700'
                        : 'text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark border border-transparent'
                    }`}
                  >
                    <span className="w-2.5 h-3.5 rounded-[2px] border-[1.5px] border-current opacity-75" />
                    <span>Portrait</span>
                  </button>
                  <button
                    type="button"
                    disabled={isGlobalProcessing}
                    onClick={() => setOrientation('landscape')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      orientation === 'landscape'
                        ? 'bg-white dark:bg-studio-850 text-ink dark:text-ink-dark shadow-studio-sm border border-paper-200/90 dark:border-studio-700'
                        : 'text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark border border-transparent'
                    }`}
                  >
                    <span className="w-3.5 h-2.5 rounded-[2px] border-[1.5px] border-current opacity-75" />
                    <span>Landscape</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted dark:text-ink-darkMuted mb-1.5">
                  Paper Size
                </label>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  disabled={isGlobalProcessing}
                  className="w-full h-[38px] px-3 text-xs font-semibold border border-paper-200 dark:border-studio-800 rounded-xl bg-paper-50 dark:bg-studio-950 text-ink dark:text-ink-dark outline-none focus:border-brand-600 dark:focus:border-blue-400 cursor-pointer transition-colors"
                >
                  {Object.entries(PAPER_SIZES).map(([key, info]) => (
                    <option key={key} value={key}>{info.desc}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. Collapsible Fine-Tune, Margins & Binding Drawer */}
            <div className="pt-1 border-t border-paper-200/80 dark:border-studio-800/80">
              <button
                type="button"
                onClick={() => setShowFineTune(!showFineTune)}
                aria-expanded={showFineTune}
                className="w-full flex items-center justify-between py-2 text-left group"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold text-ink dark:text-ink-dark">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-brand-600 dark:text-blue-400" />
                  <span>Margins, Binding &amp; Watermark</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  {!showFineTune && (
                    <span className="font-mono text-[10.5px] text-ink-muted dark:text-ink-darkMuted tnum">
                      {pageMargin}pt · {showOutline ? 'Outline' : 'No border'}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 text-ink-muted dark:text-ink-darkMuted transition-transform duration-150 ${
                      showFineTune ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              {showFineTune && (
                <div className="pt-2.5 space-y-4">
                  {/* Spiral Binding */}
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted dark:text-ink-darkMuted mb-1.5">
                      Spiral Binding Gutter
                    </label>
                    <div className="grid grid-cols-3 p-1 rounded-xl bg-paper-100 dark:bg-studio-950 border border-paper-200/80 dark:border-studio-800">
                      {[
                        { id: 'none', label: 'None' },
                        { id: 'left', label: 'Left' },
                        { id: 'alternating', label: '2-Sided' },
                      ].map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          disabled={isGlobalProcessing}
                          onClick={() => setGutterMargin(g.id)}
                          className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            gutterMargin === g.id
                              ? 'bg-white dark:bg-studio-850 text-ink dark:text-ink-dark shadow-studio-sm border border-paper-200/90 dark:border-studio-700'
                              : 'text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark border border-transparent'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Page Margin & Slide Gap Sliders */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-2.5 rounded-xl bg-paper-50 dark:bg-studio-950 border border-paper-200 dark:border-studio-800">
                      <div className="flex justify-between items-center text-[11px] font-semibold mb-1.5">
                        <span className="text-ink-muted dark:text-ink-darkMuted">Page Margin</span>
                        <span className="font-mono font-bold text-ink dark:text-ink-dark tnum">{pageMargin} pt</span>
                      </div>
                      <input
                        type="range" min="0" max="40" step="2" value={pageMargin}
                        disabled={isGlobalProcessing}
                        onChange={(e) => setPageMargin(Number(e.target.value))}
                        className="w-full h-1.5 bg-paper-200 dark:bg-studio-800 rounded-lg appearance-none cursor-pointer accent-brand-600"
                      />
                    </div>

                    <div className={`p-2.5 rounded-xl bg-paper-50 dark:bg-studio-950 border border-paper-200 dark:border-studio-800 ${nUp === 1 ? 'opacity-45' : ''}`}>
                      <div className="flex justify-between items-center text-[11px] font-semibold mb-1.5">
                        <span className="text-ink-muted dark:text-ink-darkMuted">Slide Gap</span>
                        <span className="font-mono font-bold text-ink dark:text-ink-dark tnum">{slideGap} pt</span>
                      </div>
                      <input
                        type="range" min="0" max="30" step="2" value={slideGap}
                        disabled={isGlobalProcessing || nUp === 1}
                        onChange={(e) => setSlideGap(Number(e.target.value))}
                        className="w-full h-1.5 bg-paper-200 dark:bg-studio-800 rounded-lg appearance-none cursor-pointer accent-brand-600 disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>

                  {/* Slide Outline & Color */}
                  <div className="p-3 rounded-xl bg-paper-50 dark:bg-studio-950 border border-paper-200 dark:border-studio-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-ink dark:text-ink-dark">Slide Border</span>
                      <button
                        type="button"
                        disabled={isGlobalProcessing}
                        onClick={() => setShowOutline(!showOutline)}
                        className={`px-2 py-0.5 rounded-md font-mono text-[10.5px] font-bold transition-colors ${
                          showOutline
                            ? 'bg-brand-600 text-white'
                            : 'bg-paper-200 dark:bg-studio-800 text-ink-muted dark:text-ink-darkMuted'
                        }`}
                      >
                        {showOutline ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <div className={`flex items-center gap-1.5 transition-opacity ${showOutline ? 'opacity-100' : 'opacity-30 pointer-events-none'}`}>
                      {OUTLINE_PRESETS.map(preset => (
                        <button
                          key={preset.value}
                          type="button"
                          title={preset.label}
                          disabled={isGlobalProcessing}
                          onClick={() => setOutlineColor(preset.value)}
                          className={`w-5 h-5 rounded-full border border-paper-300 dark:border-studio-700 transition-transform ${
                            outlineColor.toLowerCase() === preset.value
                              ? 'ring-2 ring-brand-600 ring-offset-1 ring-offset-paper-50 dark:ring-offset-studio-950 scale-105'
                              : 'hover:scale-105'
                          }`}
                          style={{ backgroundColor: preset.value }}
                        />
                      ))}
                      <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-paper-200 dark:border-studio-700 bg-white dark:bg-studio-900 text-[11px] font-semibold text-ink dark:text-ink-dark cursor-pointer hover:border-brand-600">
                        <span className="w-2.5 h-2.5 rounded-full border border-paper-300 inline-block" style={{ backgroundColor: outlineColor }} />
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

                  {/* Watermark Text */}
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted dark:text-ink-darkMuted mb-1.5">
                      Footer Watermark (leave empty for none)
                    </label>
                    <input
                      type="text"
                      value={watermark}
                      onChange={(e) => setWatermark(e.target.value)}
                      disabled={isGlobalProcessing}
                      placeholder="Optional footer text..."
                      className="w-full px-3 py-2 text-xs font-medium border border-paper-200 dark:border-studio-800 rounded-xl bg-paper-50 dark:bg-studio-950 text-ink dark:text-ink-dark outline-none focus:border-brand-600 dark:focus:border-blue-400 transition-colors"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Exam Rage Processing Modal */}
      {isGlobalProcessing && (
        <div className="fixed inset-0 z-50 bg-studio-950/85 backdrop-blur-md flex flex-col items-center justify-center p-4 select-none">
          <div className="w-full max-w-xl bg-studio-900 border border-studio-800 rounded-2xl shadow-studio-dark p-6 flex flex-col items-center">
            <div className="w-full flex justify-between items-center mb-4 pb-3 border-b border-studio-800">
              <div className="flex items-center space-x-2">
                <Zap className="w-4 h-4 text-amber-400" />
                <h3 className="font-bold text-ink-dark text-sm tracking-tight">Exam Rage · While Your PDF Builds</h3>
              </div>
              <div className="bg-studio-850 border border-studio-700 text-amber-400 font-mono text-xs font-bold px-3 py-1 rounded-lg tnum">
                SCORE: {gameScore}
              </div>
            </div>
            <div className="relative border border-studio-800 bg-studio-950 rounded-xl overflow-hidden cursor-crosshair w-full">
              <canvas ref={canvasRef} className="block w-full" />
            </div>
            <div className="w-full mt-5 space-y-2">
              <div className="flex justify-between text-[11px] font-mono text-ink-darkMuted px-1">
                <span>Compiling vector layout…</span>
                <span>Swipe to slice</span>
              </div>
              <div className="w-full bg-studio-950 border border-studio-800 rounded-full h-1.5 overflow-hidden">
                <div className="bg-brand-500 h-1.5 rounded-full animate-pulse" style={{ width: '75%' }} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Page Slicer Modal */}
      {activeModalFile && pageMaps[activeModalFile.id] && (
        <div
          onClick={() => setActiveModalFile(null)}
          className="fixed inset-0 z-[60] bg-studio-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl h-[86vh] bg-paper-50 dark:bg-studio-950 rounded-2xl flex flex-col shadow-2xl border border-paper-200 dark:border-studio-800 overflow-hidden"
          >
            <div className="p-4 border-b border-paper-200 dark:border-studio-800 flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-white dark:bg-studio-900">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-ink dark:text-ink-dark truncate">
                  {activeModalFile.customName ? `${activeModalFile.customName}.pdf` : activeModalFile.file.name}
                </h3>
                <p className="font-mono text-xs text-ink-muted dark:text-ink-darkMuted mt-0.5 tnum">
                  Keeping <span className="font-bold text-brand-600 dark:text-blue-400">{pageMaps[activeModalFile.id].filter(p => p.keep).length}</span> · Removing <span className="font-bold text-red-500">{pageMaps[activeModalFile.id].filter(p => !p.keep).length}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 bg-paper-50 dark:bg-studio-950 p-1.5 rounded-xl border border-paper-200 dark:border-studio-800 self-start md:self-auto">
                <div className="flex items-center space-x-1 text-xs text-ink-muted dark:text-ink-darkMuted font-semibold pl-1">
                  <Scissors className="w-3.5 h-3.5 text-brand-600 dark:text-blue-400" />
                  <span>Slice:</span>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="From"
                  value={splitStart}
                  onChange={(e) => setSplitStart(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-14 px-2 py-1 font-mono text-xs font-bold text-center border border-paper-300 dark:border-studio-700 bg-white dark:bg-studio-900 rounded-lg text-ink dark:text-ink-dark outline-none focus:border-brand-600"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="To"
                  value={splitEnd}
                  onChange={(e) => setSplitEnd(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-14 px-2 py-1 font-mono text-xs font-bold text-center border border-paper-300 dark:border-studio-700 bg-white dark:bg-studio-900 rounded-lg text-ink dark:text-ink-dark outline-none focus:border-brand-600"
                />
                <button
                  type="button"
                  onClick={applyRangeSplit}
                  className="px-2.5 py-1 text-xs font-bold text-white bg-brand-600 rounded-lg hover:bg-brand-700 transition-colors"
                >
                  Keep Range
                </button>
                <button
                  type="button"
                  onClick={keepAllPages}
                  className="px-2.5 py-1 text-xs font-semibold text-ink dark:text-ink-dark bg-paper-100 dark:bg-studio-800 rounded-lg hover:bg-paper-200 dark:hover:bg-studio-700 transition-colors"
                >
                  Keep All
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveModalFile(null)}
                className="px-4 py-2 bg-ink dark:bg-ink-dark text-white dark:text-studio-950 font-bold rounded-xl text-xs sm:text-sm shadow-studio-sm self-end md:self-auto"
              >
                Apply &amp; Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-studio-grid">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
                {pageMaps[activeModalFile.id].map((page, pIdx) => (
                  <div
                    key={pIdx}
                    onClick={() => togglePageSelection(activeModalFile.id, pIdx)}
                    className={`group relative border rounded-xl overflow-hidden cursor-pointer bg-white dark:bg-studio-900 select-none shadow-studio-sm transition-all duration-150 ${
                      page.keep
                        ? 'border-paper-200 dark:border-studio-800 hover:border-brand-600 dark:hover:border-blue-400'
                        : 'border-red-400 dark:border-red-800 ring-2 ring-red-500/70 opacity-60'
                    }`}
                  >
                    <div className="aspect-[3/4] flex items-center justify-center p-2 bg-paper-50 dark:bg-studio-950">
                      <img src={page.thumbnail} alt={`Page ${page.displayNum}`} className="max-h-full max-w-full object-contain pointer-events-none" />
                    </div>
                    <div className="px-2.5 py-2 border-t border-paper-200 dark:border-studio-800 flex justify-between items-center bg-white dark:bg-studio-900">
                      <span className="font-mono text-[11px] font-semibold text-ink-muted dark:text-ink-darkMuted tnum">
                        Page {page.displayNum}
                      </span>
                      {page.keep ? (
                        <div className="w-4 h-4 rounded-full border border-paper-300 dark:border-studio-700 flex items-center justify-center group-hover:border-brand-600">
                          <div className="w-2 h-2 rounded-full bg-transparent group-hover:bg-brand-600" />
                        </div>
                      ) : (
                        <div className="w-4 h-4 rounded-full bg-red-500 flex items-center justify-center">
                          <X className="w-2.5 h-2.5 text-white stroke-[4]" />
                        </div>
                      )}
                    </div>
                    {!page.keep && (
                      <div className="absolute inset-0 bg-red-500/10 flex flex-col items-center justify-center pointer-events-none">
                        <div className="bg-red-600 text-white font-mono font-bold text-[10px] px-2 py-1 rounded-md shadow flex items-center space-x-1">
                          <Trash2 className="w-3 h-3" />
                          <span>REMOVED</span>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}