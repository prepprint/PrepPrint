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

  const fileInputRef = useRef(null);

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

  const movePage = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= pages.length || fromIdx === toIdx) return;
    setLastResultInfo('');
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const rotatePage = (id) => {
    setLastResultInfo('');
    setPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  };

  const duplicatePage = (idx) => {
    setLastResultInfo('');
    setPages((prev) => {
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
    setLastResultInfo('');
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const reverseAllPages = () => {
    setLastResultInfo('');
    setPages((prev) => [...prev].reverse());
  };

  const rotateAllPages = () => {
    setLastResultInfo('');
    setPages((prev) => prev.map((p) => ({ ...p, rotation: (p.rotation + 90) % 360 })));
  };

  const clearAll = () => {
    sourcesRef.current = {};
    sourceCountRef.current = 0;
    setPages([]);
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

          {/* Reorderable Page Thumbnail Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {pages.map((page, idx) => (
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
                    : 'border-gray-200 dark:border-slate-800 hover:border-blue-400'
                }`}
              >
                {/* Top Strip: New Page # & Source Badge */}
                <div className="px-2 py-1.5 bg-gray-50 dark:bg-slate-950/70 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-black text-gray-800 dark:text-gray-100">
                    <GripVertical className="w-3 h-3 text-gray-400" />#{idx + 1}
                  </span>
                  <span
                    title={`${page.sourceName} (Page ${page.origPageNum})`}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold truncate max-w-[115px] ${page.colorClass}`}
                  >
                    {page.sourceName}
                  </span>
                </div>

                {/* Thumbnail Preview */}
                <div className="h-40 bg-gray-100 dark:bg-slate-950 flex items-center justify-center p-2 overflow-hidden relative">
                  <img
                    src={page.thumbUrl}
                    alt={`Page ${idx + 1}`}
                    draggable={false}
                    style={{ transform: `rotate(${page.rotation}deg)` }}
                    className="max-h-full max-w-full object-contain rounded shadow-sm bg-white transition-transform duration-150 select-none pointer-events-none"
                  />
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
            ))}
          </div>

          <p className="text-center text-[11px] text-gray-500 dark:text-slate-400 pt-1">
            Tip: Drag any page card to reorder on desktop, or tap ← / → on mobile. Original PDF text and vector formulas stay 100% sharp.
          </p>
        </div>
      )}
    </div>
  );
}