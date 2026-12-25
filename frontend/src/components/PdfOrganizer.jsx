import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { PDFDocument, degrees } from 'pdf-lib';
import {
  UploadCloud,
  FileText,
  Download,
  Loader2,
  Trash2,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Copy,
  ArrowLeftRight,
  Plus,
  Layers,
  CheckCircle2,
  AlertCircle,
  GripVertical,
  Eye,
  X,
  ZoomIn,
  ZoomOut,
  CheckSquare,
  Square,
  Undo2,
} from 'lucide-react';

const SOURCE_BADGE_COLORS = [
  'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300',
];

const sanitizePdfName = (name) =>
  (name || '')
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const formatBytes = (bytes) => {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

const clearCanvas = (canvas) => {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
};

const imageFileToJpegBytes = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        async (blob) => {
          clearCanvas(canvas);
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          if (!blob) return reject(new Error('Could not convert image.'));
          resolve(await blob.arrayBuffer());
        },
        'image/jpeg',
        0.92
      );
    };
    img.onerror = () => {
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });

export default function PdfOrganizer() {
  // Store source files by sourceId so multiple pages share 1 ArrayBuffer in memory
  const sourcesRef = useRef({});
  const sourceCountRef = useRef(0);

  const [pages, setPages] = useState([]);
  const [pdfJsLoaded, setPdfJsLoaded] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('');
  const [isBuilding, setIsBuilding] = useState(false);
  const [outputName, setOutputName] = useState('');
  const [lastResultInfo, setLastResultInfo] = useState('');
  const [error, setError] = useState('');
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  // Multi-select & 1-step Undo state
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [lastSelectedIdx, setLastSelectedIdx] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);

  // High-res Page Preview Lightbox state (cursor-anchored zoom + pan + pinch)
  const [previewIdx, setPreviewIdx] = useState(null);
  const [previewSrc, setPreviewSrc] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 });
  const [isPreviewPanning, setIsPreviewPanning] = useState(false);

  const fileInputRef = useRef(null);
  const previewViewportRef = useRef(null);
  const previewTransformRef = useRef({ scale: 1, x: 0, y: 0 });
  const previewPanDragRef = useRef(null);
  const previewPinchRef = useRef(null);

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
  }, []);

  const ingestFiles = useCallback(async (acceptedFiles) => {
    if (!acceptedFiles || acceptedFiles.length === 0) return;
    setError('');
    setLastResultInfo('');
    setIsLoadingFiles(true);

    try {
      for (const file of acceptedFiles) {
        const isPdf =
          file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const isImage =
          file.type.startsWith('image/') ||
          /\.(jpe?g|png|webp)$/i.test(file.name);

        if (!isPdf && !isImage) continue;

        const sourceId = `src_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const colorIdx = sourceCountRef.current % SOURCE_BADGE_COLORS.length;
        sourceCountRef.current += 1;

        if (isPdf) {
          if (!window.pdfjsLib) {
            setError('PDF preview engine is still loading — please wait a second and try again.');
            continue;
          }
          setLoadingMsg(`Reading ${file.name}...`);
          const rawBytes = new Uint8Array(await file.arrayBuffer());
          sourcesRef.current[sourceId] = {
            kind: 'pdf',
            name: file.name,
            bytes: rawBytes,
            colorClass: SOURCE_BADGE_COLORS[colorIdx],
          };

          // Pass a copy to pdf.js so pdf.js worker never detaches our stored buffer
          const pdf = await window.pdfjsLib.getDocument({ data: rawBytes.slice() }).promise;
          const total = pdf.numPages;
          const batch = [];

          for (let p = 1; p <= total; p++) {
            setLoadingMsg(`Rendering ${file.name} (${p}/${total})...`);
            const page = await pdf.getPage(p);
            const baseVp = page.getViewport({ scale: 1.0 });
            const scale = Math.min(0.45, 260 / Math.max(baseVp.width, baseVp.height, 1));
            const viewport = page.getViewport({ scale: Math.max(0.18, scale) });

            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(viewport.width));
            canvas.height = Math.max(1, Math.round(viewport.height));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport }).promise;
            const thumbUrl = canvas.toDataURL('image/jpeg', 0.72);
            clearCanvas(canvas);

            batch.push({
              id: `${sourceId}_p${p}_${Math.random().toString(36).slice(2, 6)}`,
              sourceId,
              sourceName: file.name,
              colorClass: SOURCE_BADGE_COLORS[colorIdx],
              kind: 'pdf',
              pageIndex: p - 1, // 0-based for pdf-lib
              origPageNum: p,
              rotation: 0,
              thumbUrl,
            });
          }

          setPages((prev) => [...prev, ...batch]);
        } else if (isImage) {
          setLoadingMsg(`Adding image ${file.name}...`);
          const thumbUrl = await new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
              const maxDim = 260;
              const ratio = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(img.width * ratio));
              canvas.height = Math.max(1, Math.round(img.height * ratio));
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
              clearCanvas(canvas);
              setTimeout(() => URL.revokeObjectURL(url), 1500);
              resolve(dataUrl);
            };
            img.onerror = () => {
              setTimeout(() => URL.revokeObjectURL(url), 1500);
              reject(new Error('Could not read image.'));
            };
            img.src = url;
          });

          sourcesRef.current[sourceId] = {
            kind: 'image',
            name: file.name,
            file,
            colorClass: SOURCE_BADGE_COLORS[colorIdx],
          };

          setPages((prev) => [
            ...prev,
            {
              id: `${sourceId}_img_${Math.random().toString(36).slice(2, 6)}`,
              sourceId,
              sourceName: file.name,
              colorClass: SOURCE_BADGE_COLORS[colorIdx],
              kind: 'image',
              pageIndex: 0,
              origPageNum: 1,
              rotation: 0,
              thumbUrl,
            },
          ]);
        }
      }
    } catch (err) {
      console.error('Failed to load file:', err);
      setError('Could not read one of the files. Make sure it is not password-protected.');
    } finally {
      setIsLoadingFiles(false);
      setLoadingMsg('');
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: ingestFiles,
    accept: {
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp'],
    },
    disabled: isLoadingFiles || isBuilding,
  });

  const applyPreviewTransform = useCallback((nextScale, nextX = 0, nextY = 0) => {
    const clamped = Math.max(0.5, Math.min(6, Number(nextScale.toFixed(3))));
    const finalX = clamped <= 1 ? 0 : nextX;
    const finalY = clamped <= 1 ? 0 : nextY;
    previewTransformRef.current = { scale: clamped, x: finalX, y: finalY };
    setPreviewZoom(clamped);
    setPreviewPan({ x: finalX, y: finalY });
  }, []);

  const zoomPreviewAtPoint = useCallback((nextScale, clientX, clientY) => {
    const vp = previewViewportRef.current;
    const { scale: oldScale, x: oldX, y: oldY } = previewTransformRef.current;
    const clamped = Math.max(0.5, Math.min(6, Number(nextScale.toFixed(3))));
    if (!vp || clamped <= 1) {
      applyPreviewTransform(clamped, 0, 0);
      return;
    }
    const rect = vp.getBoundingClientRect();
    const px = clientX - rect.left - rect.width / 2;
    const py = clientY - rect.top - rect.height / 2;
    const ratio = clamped / oldScale;
    applyPreviewTransform(clamped, px - (px - oldX) * ratio, py - (py - oldY) * ratio);
  }, [applyPreviewTransform]);

  const previewPage = previewIdx !== null ? pages[previewIdx] || null : null;

  // Render high-res preview on demand when Lightbox opens or page changes
  useEffect(() => {
    if (!previewPage) {
      setPreviewSrc(null);
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    let objectUrlToRevoke = null;

    const loadHighRes = async () => {
      const src = sourcesRef.current[previewPage.sourceId];
      if (!src) {
        setPreviewSrc(previewPage.thumbUrl);
        return;
      }

      if (previewPage.kind === 'image') {
        objectUrlToRevoke = URL.createObjectURL(src.file);
        if (!cancelled) {
          setPreviewSrc(objectUrlToRevoke);
          setPreviewLoading(false);
        }
        return;
      }

      if (!window.pdfjsLib) {
        setPreviewSrc(previewPage.thumbUrl);
        return;
      }

      setPreviewLoading(true);
      try {
        const pdf = await window.pdfjsLib.getDocument({ data: src.bytes.slice() }).promise;
        if (cancelled) return;
        const page = await pdf.getPage(previewPage.origPageNum);
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        clearCanvas(canvas);
        if (!cancelled) setPreviewSrc(dataUrl);
      } catch (err) {
        console.error('High-res preview failed:', err);
        if (!cancelled) setPreviewSrc(previewPage.thumbUrl);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };

    loadHighRes();
    return () => {
      cancelled = true;
      if (objectUrlToRevoke) setTimeout(() => URL.revokeObjectURL(objectUrlToRevoke), 1500);
    };
  }, [previewPage?.id]);

  // Cursor-anchored mouse-wheel zoom inside Lightbox
  useEffect(() => {
    if (previewIdx === null) return;
    const vp = previewViewportRef.current;
    if (!vp) return;
    const onWheel = (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      zoomPreviewAtPoint(previewTransformRef.current.scale * factor, e.clientX, e.clientY);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [previewIdx, previewSrc, zoomPreviewAtPoint]);

  // Keyboard shortcuts inside Lightbox
  useEffect(() => {
    if (previewIdx === null) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setPreviewIdx(null);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        applyPreviewTransform(1, 0, 0);
        setPreviewIdx((i) => (i !== null ? Math.max(0, i - 1) : null));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        applyPreviewTransform(1, 0, 0);
        setPreviewIdx((i) => (i !== null ? Math.min(pages.length - 1, i + 1) : null));
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyPreviewTransform(previewTransformRef.current.scale * 1.25, previewTransformRef.current.x, previewTransformRef.current.y);
      } else if (e.key === '-') {
        e.preventDefault();
        applyPreviewTransform(previewTransformRef.current.scale / 1.25, previewTransformRef.current.x, previewTransformRef.current.y);
      } else if (e.key === '0') {
        e.preventDefault();
        applyPreviewTransform(1, 0, 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewIdx, pages.length, applyPreviewTransform]);

  const openPagePreview = (idx) => {
    applyPreviewTransform(1, 0, 0);
    setPreviewIdx(idx);
  };

  const handlePreviewPointerDown = (e) => {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    if (previewTransformRef.current.scale <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPreviewPanning(true);
    previewPanDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: previewTransformRef.current.x,
      originY: previewTransformRef.current.y,
    };
  };

  const handlePreviewPointerMove = (e) => {
    const drag = previewPanDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    applyPreviewTransform(
      previewTransformRef.current.scale,
      drag.originX + (e.clientX - drag.startX),
      drag.originY + (e.clientY - drag.startY)
    );
  };

  const handlePreviewPointerUp = (e) => {
    if (previewPanDragRef.current && previewPanDragRef.current.pointerId === e.pointerId) {
      previewPanDragRef.current = null;
      setIsPreviewPanning(false);
    }
  };

  const handlePreviewTouchStart = (e) => {
    if (e.touches.length === 2) {
      const [t1, t2] = e.touches;
      previewPinchRef.current = {
        startDist: Math.max(1, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)),
        startScale: previewTransformRef.current.scale,
      };
      previewPanDragRef.current = null;
      setIsPreviewPanning(false);
    }
  };

  const handlePreviewTouchMove = (e) => {
    if (e.touches.length === 2 && previewPinchRef.current) {
      e.preventDefault();
      const [t1, t2] = e.touches;
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      zoomPreviewAtPoint(
        previewPinchRef.current.startScale * (dist / previewPinchRef.current.startDist),
        midX,
        midY
      );
    }
  };

  const handlePreviewTouchEnd = (e) => {
    if (e.touches.length < 2) previewPinchRef.current = null;
  };

  const commitPages = (updater) => {
    setLastResultInfo('');
    setPages((prev) => {
      setUndoSnapshot(prev);
      return updater(prev);
    });
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    setPages(undoSnapshot);
    setUndoSnapshot(null);
    setSelectedIds(new Set());
    setLastResultInfo('');
  };

  const toggleSelectPage = (id, idx, shiftKey) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastSelectedIdx !== null && lastSelectedIdx !== idx) {
        const start = Math.min(lastSelectedIdx, idx);
        const end = Math.max(lastSelectedIdx, idx);
        for (let i = start; i <= end; i++) {
          if (pages[i]) next.add(pages[i].id);
        }
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setLastSelectedIdx(idx);
  };

  const selectAllPages = () => {
    setSelectedIds(new Set(pages.map((p) => p.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setLastSelectedIdx(null);
  };

  const rotateSelectedPages = () => {
    if (selectedIds.size === 0) return;
    commitPages((prev) =>
      prev.map((p) => (selectedIds.has(p.id) ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  };

  const duplicateSelectedPages = () => {
    if (selectedIds.size === 0) return;
    commitPages((prev) => {
      const next = [];
      prev.forEach((p) => {
        next.push(p);
        if (selectedIds.has(p.id)) {
          next.push({
            ...p,
            id: `${p.sourceId}_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          });
        }
      });
      return next;
    });
    clearSelection();
  };

  const deleteSelectedPages = () => {
    if (selectedIds.size === 0) return;
    commitPages((prev) => prev.filter((p) => !selectedIds.has(p.id)));
    clearSelection();
    setPreviewIdx(null);
  };

  const movePage = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= pages.length || fromIdx === toIdx) return;
    commitPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const rotatePage = (id) => {
    commitPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  };

  const duplicatePage = (idx) => {
    commitPages((prev) => {
      const target = prev[idx];
      if (!target) return prev;
      const copy = {
        ...target,
        id: `${target.sourceId}_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const deletePage = (id) => {
    commitPages((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (previewIdx !== null) {
        if (next.length === 0) setPreviewIdx(null);
        else if (previewIdx >= next.length) setPreviewIdx(next.length - 1);
      }
      return next;
    });
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const reverseAllPages = () => {
    commitPages((prev) => [...prev].reverse());
  };

  const rotateAllPages = () => {
    commitPages((prev) => prev.map((p) => ({ ...p, rotation: (p.rotation + 90) % 360 })));
  };

  const clearAll = () => {
    sourcesRef.current = {};
    sourceCountRef.current = 0;
    setPages([]);
    setSelectedIds(new Set());
    setUndoSnapshot(null);
    setPreviewIdx(null);
    setLastResultInfo('');
    setError('');
  };

  const handleBuildPdf = async () => {
    if (pages.length === 0) return;
    setIsBuilding(true);
    setError('');
    setLastResultInfo('');

    try {
      const mergedPdf = await PDFDocument.create();
      const loadedPdfDocs = {};

      for (const item of pages) {
        const src = sourcesRef.current[item.sourceId];
        if (!src) continue;

        if (item.kind === 'pdf') {
          if (!loadedPdfDocs[item.sourceId]) {
            loadedPdfDocs[item.sourceId] = await PDFDocument.load(src.bytes, {
              ignoreEncryption: true,
            });
          }
          const srcDoc = loadedPdfDocs[item.sourceId];
          const [copiedPage] = await mergedPdf.copyPages(srcDoc, [item.pageIndex]);
          if (item.rotation) {
            const currentAngle = copiedPage.getRotation().angle || 0;
            copiedPage.setRotation(degrees((currentAngle + item.rotation) % 360));
          }
          mergedPdf.addPage(copiedPage);
        } else if (item.kind === 'image') {
          const isPng =
            src.file.type === 'image/png' || src.file.name.toLowerCase().endsWith('.png');
          let embedded;
          if (isPng) {
            embedded = await mergedPdf.embedPng(await src.file.arrayBuffer());
          } else if (
            src.file.type === 'image/jpeg' ||
            /\.jpe?g$/i.test(src.file.name)
          ) {
            embedded = await mergedPdf.embedJpg(await src.file.arrayBuffer());
          } else {
            const jpgBytes = await imageFileToJpegBytes(src.file);
            embedded = await mergedPdf.embedJpg(jpgBytes);
          }

          // Standard A4 page (595.28 x 841.89 pt)
          const pageW = 595.28;
          const pageH = 841.89;
          const margin = 20;
          const page = mergedPdf.addPage([pageW, pageH]);
          const scale = Math.min(
            (pageW - margin * 2) / embedded.width,
            (pageH - margin * 2) / embedded.height
          );
          const drawW = embedded.width * scale;
          const drawH = embedded.height * scale;
          page.drawImage(embedded, {
            x: (pageW - drawW) / 2,
            y: (pageH - drawH) / 2,
            width: drawW,
            height: drawH,
          });
          if (item.rotation) {
            page.setRotation(degrees(item.rotation % 360));
          }
        }
      }

      const pdfBytes = await mergedPdf.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const customBase = sanitizePdfName(outputName);
      link.download = `${customBase || `PrepPrint_Merged_${pages.length}pages`}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);

      setLastResultInfo(`Downloaded ${pages.length} page${pages.length === 1 ? '' : 's'} · ${formatBytes(blob.size)}`);
    } catch (err) {
      console.error('PDF merge failed:', err);
      setError('Could not build the merged PDF. One of the source PDFs may be encrypted or damaged.');
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 py-6 pb-20">
      {/* Header */}
      <div className="text-center mb-6">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold mb-2">
          <Layers className="w-3.5 h-3.5" />
          100% Browser-Side · Zero Server Upload · Lossless Vector Quality
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tracking-tight">
          PDF Merge &amp; Page Reorder
        </h1>
        <p className="mt-1.5 text-sm text-gray-600 dark:text-slate-400 max-w-2xl mx-auto">
          Combine multiple PDFs or images, drag pages into any order, rotate sideways scans, or delete unwanted pages—all locally in your browser.
        </p>
      </div>

      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-300 text-xs font-bold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError('')} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Dropzone (Full size when empty, compact add bar when pages exist) */}
      {pages.length === 0 ? (
        <div
          {...getRootProps()}
          className={`w-full rounded-2xl border-2 border-dashed p-10 sm:p-14 text-center cursor-pointer transition-all ${
            isDragActive
              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
              : 'border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-blue-400'
          }`}
        >
          <input {...getInputProps()} />
          {isLoadingFiles ? (
            <div className="flex flex-col items-center">
              <Loader2 className="w-10 h-10 text-blue-600 animate-spin mb-3" />
              <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                {loadingMsg || 'Loading pages...'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="w-14 h-14 rounded-2xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
                <UploadCloud className="w-7 h-7" />
              </div>
              <p className="text-base font-extrabold text-gray-900 dark:text-white">
                Drop PDFs or images here to merge &amp; reorder
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                Supports multiple PDF files + JPG / PNG / WebP cover pages {!pdfJsLoaded && '· Loading PDF engine...'}
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold shadow-sm">
                <Plus className="w-4 h-4" /> Select Files
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Action Toolbar */}
          <div className="rounded-2xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) ingestFiles(Array.from(e.target.files));
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={isLoadingFiles || isBuilding}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Add PDFs / Images
              </button>
              <button
                type="button"
                disabled={isLoadingFiles || isBuilding || pages.length < 2}
                onClick={reverseAllPages}
                title="Reverse page order (useful for back-to-front scans)"
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" /> Reverse
              </button>
              <button
                type="button"
                disabled={isLoadingFiles || isBuilding}
                onClick={rotateAllPages}
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
              >
                <RotateCw className="w-3.5 h-3.5" /> Rotate All
              </button>
              {undoSnapshot && (
                <button
                  type="button"
                  disabled={isLoadingFiles || isBuilding}
                  onClick={handleUndo}
                  title="Undo last page change"
                  className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Undo
                </button>
              )}
              <button
                type="button"
                disabled={isLoadingFiles || isBuilding}
                onClick={clearAll}
                className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <div className="flex items-center bg-gray-50 dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                <input
                  type="text"
                  value={outputName}
                  onChange={(e) => setOutputName(e.target.value)}
                  placeholder={`PrepPrint_Merged_${pages.length}pages`}
                  className="w-44 sm:w-52 px-2.5 py-1.5 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                />
                <span className="px-2 py-1.5 text-[10px] font-bold bg-gray-100 dark:bg-slate-800 text-gray-500 border-l border-gray-200 dark:border-slate-700 select-none">
                  .pdf
                </span>
              </div>
              <button
                type="button"
                disabled={isBuilding || isLoadingFiles || pages.length === 0}
                onClick={handleBuildPdf}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm flex items-center gap-1.5 disabled:opacity-50"
              >
                {isBuilding ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Building PDF...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" /> Merge &amp; Download ({pages.length}p)
                  </>
                )}
              </button>
            </div>
          </div>

          {isLoadingFiles && (
            <div className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{loadingMsg || 'Adding pages...'}</span>
            </div>
          )}

          {lastResultInfo && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{lastResultInfo}</span>
            </div>
          )}

          {/* Multi-Select Batch Action Bar */}
          {selectedIds.size > 0 && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/90 dark:bg-blue-950/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-blue-800 dark:text-blue-200">
                <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{selectedIds.size} of {pages.length} selected</span>
                <button
                  type="button"
                  onClick={selectedIds.size === pages.length ? clearSelection : selectAllPages}
                  className="ml-1 underline text-[11px] font-bold text-blue-700 dark:text-blue-300"
                >
                  {selectedIds.size === pages.length ? 'Clear' : 'Select All'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={rotateSelectedPages}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-gray-800 dark:text-gray-200 hover:bg-blue-100/60 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5" /> Rotate
                </button>
                <button
                  type="button"
                  onClick={duplicateSelectedPages}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-gray-800 dark:text-gray-200 hover:bg-blue-100/60 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicate
                </button>
                <button
                  type="button"
                  onClick={deleteSelectedPages}
                  className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete ({selectedIds.size})
                </button>
              </div>
            </div>
          )}

          {/* Reorderable Page Thumbnail Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {pages.map((page, idx) => {
              const isSelected = selectedIds.has(page.id);
              return (
              <div
                key={page.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverIndex !== idx) setDragOverIndex(idx);
                }}
                onDragLeave={() => {
                  if (dragOverIndex === idx) setDragOverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null && dragIndex !== idx) {
                    movePage(dragIndex, idx);
                  }
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                className={`group rounded-xl border-2 bg-white dark:bg-slate-900 overflow-hidden shadow-sm transition-all flex flex-col cursor-grab active:cursor-grabbing ${
                  dragOverIndex === idx
                    ? 'border-blue-500 ring-2 ring-blue-500/30 scale-[1.02]'
                    : dragIndex === idx
                    ? 'opacity-40 border-gray-300 dark:border-slate-700'
                    : isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/25'
                    : 'border-gray-200 dark:border-slate-800 hover:border-blue-400'
                }`}
              >
                {/* Top Strip: Select Checkbox, New Page # & Source Badge */}
                <div className="px-2 py-1.5 bg-gray-50 dark:bg-slate-950/70 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectPage(page.id, idx, e.shiftKey);
                      }}
                      title="Select page (Shift+Click for range)"
                      className={`p-0.5 rounded transition-colors ${
                        isSelected
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-gray-400 hover:text-blue-500'
                      }`}
                    >
                      {isSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                    </button>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-black text-gray-800 dark:text-gray-100">
                      <GripVertical className="w-3 h-3 text-gray-400" />#{idx + 1}
                    </span>
                  </div>
                  <span
                    title={`${page.sourceName} (Page ${page.origPageNum})`}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold truncate max-w-[100px] ${page.colorClass}`}
                  >
                    {page.sourceName}
                  </span>
                </div>

                {/* Thumbnail Preview (Click to open full-page zoomable preview) */}
                <div
                  onClick={() => openPagePreview(idx)}
                  title="Click to inspect full page"
                  className="h-40 bg-gray-100 dark:bg-slate-950 flex items-center justify-center p-2 overflow-hidden relative cursor-zoom-in"
                >
                  <img
                    src={page.thumbUrl}
                    alt={`Page ${idx + 1}`}
                    draggable={false}
                    style={{ transform: `rotate(${page.rotation}deg)` }}
                    className="max-h-full max-w-full object-contain rounded shadow-sm bg-white transition-transform duration-150 select-none pointer-events-none"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openPagePreview(idx);
                    }}
                    title="Inspect full page"
                    className="absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-black/60 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-blue-600"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {page.rotation !== 0 && (
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-gray-900/75 text-white text-[9px] font-bold">
                      {page.rotation}°
                    </span>
                  )}
                </div>

                {/* Controls Bar */}
                <div className="px-1.5 py-1.5 border-t border-gray-200 dark:border-slate-800 flex items-center justify-between gap-0.5 bg-white dark:bg-slate-900">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePage(idx, idx - 1)}
                      title="Move earlier"
                      className="p-1 rounded text-gray-500 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-slate-800 disabled:opacity-25"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pages.length - 1}
                      onClick={() => movePage(idx, idx + 1)}
                      title="Move later"
                      className="p-1 rounded text-gray-500 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-slate-800 disabled:opacity-25"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => rotatePage(page.id)}
                      title="Rotate 90° clockwise"
                      className="p-1 rounded text-gray-500 hover:text-indigo-600 hover:bg-gray-100 dark:hover:bg-slate-800"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicatePage(idx)}
                      title="Duplicate page"
                      className="p-1 rounded text-gray-500 hover:text-emerald-600 hover:bg-gray-100 dark:hover:bg-slate-800"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePage(page.id)}
                      title="Remove page"
                      className="p-1 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>

          <p className="text-center text-[11px] text-gray-500 dark:text-slate-400 pt-1">
            Tip: Click any page to zoom &amp; inspect, Shift+Click checkboxes for batch actions, or drag cards to reorder.
          </p>
        </div>
      )}

      {/* HIGH-RES PAGE PREVIEW LIGHTBOX */}
      {previewPage && (
        <div
          onClick={() => setPreviewIdx(null)}
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-950 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-gray-900 dark:text-white truncate">
                  Page #{previewIdx + 1} of {pages.length} · {previewPage.sourceName}
                </h4>
                <p className="text-[11px] text-gray-500 dark:text-slate-400">
                  Original page {previewPage.origPageNum}
                  {previewPage.rotation ? ` · Rotated ${previewPage.rotation}°` : ''}
                </p>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {pages.length > 1 && (
                  <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-200">
                    <button
                      type="button"
                      disabled={previewIdx <= 0}
                      onClick={() => {
                        applyPreviewTransform(1, 0, 0);
                        setPreviewIdx((i) => Math.max(0, i - 1));
                      }}
                      className="p-0.5 hover:text-blue-500 disabled:opacity-30"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="tabular-nums">{previewIdx + 1} / {pages.length}</span>
                    <button
                      type="button"
                      disabled={previewIdx >= pages.length - 1}
                      onClick={() => {
                        applyPreviewTransform(1, 0, 0);
                        setPreviewIdx((i) => Math.min(pages.length - 1, i + 1));
                      }}
                      className="p-0.5 hover:text-blue-500 disabled:opacity-30"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="flex items-center bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg overflow-hidden">
                  <button
                    type="button"
                    disabled={previewZoom <= 0.5}
                    onClick={() => applyPreviewTransform(previewTransformRef.current.scale / 1.25, previewTransformRef.current.x, previewTransformRef.current.y)}
                    title="Zoom out (-)"
                    className="p-1.5 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 disabled:opacity-30"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreviewTransform(1, 0, 0)}
                    title="Reset zoom (0)"
                    className="px-2 py-1 text-xs font-black text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-700 border-x border-gray-200 dark:border-slate-700 tabular-nums"
                  >
                    {Math.round(previewZoom * 100)}%
                  </button>
                  <button
                    type="button"
                    disabled={previewZoom >= 6}
                    onClick={() => applyPreviewTransform(previewTransformRef.current.scale * 1.25, previewTransformRef.current.x, previewTransformRef.current.y)}
                    title="Zoom in (+)"
                    className="p-1.5 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 disabled:opacity-30"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => rotatePage(previewPage.id)}
                  title="Rotate 90° clockwise"
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200 hover:text-indigo-600"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deletePage(previewPage.id)}
                  title="Delete this page"
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewIdx(null)}
                  className="p-1.5 rounded-lg text-gray-500 hover:text-red-500 hover:bg-gray-200/60 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              ref={previewViewportRef}
              onPointerDown={handlePreviewPointerDown}
              onPointerMove={handlePreviewPointerMove}
              onPointerUp={handlePreviewPointerUp}
              onPointerCancel={handlePreviewPointerUp}
              onDoubleClick={(e) => {
                if (previewTransformRef.current.scale > 1.05) {
                  applyPreviewTransform(1, 0, 0);
                } else {
                  zoomPreviewAtPoint(2.5, e.clientX, e.clientY);
                }
              }}
              onTouchStart={handlePreviewTouchStart}
              onTouchMove={handlePreviewTouchMove}
              onTouchEnd={handlePreviewTouchEnd}
              className={`relative flex-1 overflow-hidden bg-slate-100 dark:bg-slate-950 p-4 flex items-center justify-center min-h-[340px] sm:min-h-[480px] select-none touch-none ${
                previewZoom > 1
                  ? isPreviewPanning
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : 'cursor-zoom-in'
              }`}
            >
              {previewLoading ? (
                <div className="flex items-center gap-2 text-sm font-bold text-gray-500">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                  Rendering sharp page preview...
                </div>
              ) : previewSrc ? (
                <img
                  src={previewSrc}
                  alt={`Page ${previewIdx + 1}`}
                  draggable={false}
                  className="rounded shadow-lg bg-white max-h-[74vh] max-w-full object-contain pointer-events-none will-change-transform"
                  style={{
                    transform: `translate3d(${previewPan.x}px, ${previewPan.y}px, 0) scale(${previewZoom}) rotate(${previewPage.rotation}deg)`,
                    transformOrigin: 'center center',
                    transition: isPreviewPanning ? 'none' : 'transform 60ms ease-out',
                  }}
                />
              ) : null}

              {previewSrc && !previewLoading && (
                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/65 backdrop-blur-sm text-[11px] font-medium text-white/90 whitespace-nowrap shadow-sm">
                  Scroll to zoom at cursor · Drag to pan · ←/→ switch pages
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}