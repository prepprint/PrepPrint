import { useCallback, useState, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import {
  UploadCloud, Image as ImageIcon, FileText, Download,
  Loader2, Zap, Settings2, Trash2, X, FileArchive, Sparkles, Pencil, Check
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

const stripExt = (name) => (name || '').replace(/\.[^/.]+$/, '');

const sanitizeFilename = (name) =>
  (name || '')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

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

// Smart binary-search compression to hit targetBytes at highest visual quality
const compressCanvasToTarget = async (sourceCanvas, format, targetBytes) => {
  const isPng = format === 'png';
  const mimeType = isPng ? 'image/png' : 'image/jpeg';

  if (isPng) {
    let bestBlob = await canvasToBlob(sourceCanvas, mimeType);
    if (bestBlob.size <= targetBytes) return bestBlob;

    let scale = 0.85;
    while (bestBlob.size > targetBytes && scale >= 0.2) {
      const scaled = drawTransparentCanvas(
        sourceCanvas,
        sourceCanvas.width * scale,
        sourceCanvas.height * scale
      );
      bestBlob = await canvasToBlob(scaled, mimeType);
      clearCanvas(scaled);
      scale -= 0.1;
    }
    return bestBlob;
  }

  // JPEG / JPG: binary search quality between 0.12 and 0.95
  let workCanvas = sourceCanvas;
  let ownsWorkCanvas = false;

  const tryQualitySearch = async (canvas) => {
    const highBlob = await canvasToBlob(canvas, mimeType, 0.94);
    if (highBlob.size <= targetBytes) return highBlob;

    let low = 0.12;
    let high = 0.94;
    let best = null;

    for (let step = 0; step < 6; step++) {
      const mid = (low + high) / 2;
      const candidate = await canvasToBlob(canvas, mimeType, mid);
      if (candidate.size <= targetBytes) {
        best = candidate;
        low = mid;
      } else {
        high = mid;
      }
    }
    return best || (await canvasToBlob(canvas, mimeType, 0.12));
  };

  let resultBlob = await tryQualitySearch(workCanvas);

  // If even low JPEG quality exceeds targetBytes, step down dimensions smoothly
  let scale = 0.82;
  while (resultBlob.size > targetBytes && scale >= 0.2) {
    if (ownsWorkCanvas) clearCanvas(workCanvas);
    workCanvas = drawWhiteBackedCanvas(
      sourceCanvas,
      sourceCanvas.width * scale,
      sourceCanvas.height * scale
    );
    ownsWorkCanvas = true;
    resultBlob = await tryQualitySearch(workCanvas);
    scale -= 0.12;
  }

  if (ownsWorkCanvas) clearCanvas(workCanvas);
  return resultBlob;
};

export default function Compressor() {
  const [files, setFiles] = useState([]);
  const [targetKb, setTargetKb] = useState(150);
  const [outputFormat, setOutputFormat] = useState('same');
  const [combinedName, setCombinedName] = useState('');
  const [pdfJsLoaded, setPdfJsLoaded] = useState(false);

  const [editingFileId, setEditingFileId] = useState(null);
  const [editingName, setEditingName] = useState('');

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [resultBlob, setResultBlob] = useState(null);
  const [resultUrl, setResultUrl] = useState(null);
  const [resultBaseName, setResultBaseName] = useState('');
  const [resultDefaultBase, setResultDefaultBase] = useState('');
  const [resultExt, setResultExt] = useState('');
  const [resultIsZip, setResultIsZip] = useState(false);
  const [isEditingResultName, setIsEditingResultName] = useState(false);
  const [error, setError] = useState('');

  const filesRef = useRef(files);
  filesRef.current = files;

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
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  useEffect(() => {
    return () => {
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [resultUrl]);

  const clearResult = () => {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setResultBlob(null);
    setResultUrl(null);
    setResultBaseName('');
    setResultDefaultBase('');
    setResultExt('');
    setResultIsZip(false);
    setIsEditingResultName(false);
  };

  const onDrop = useCallback((acceptedFiles) => {
    if (!acceptedFiles.length) return;
    setError('');
    clearResult();

    const mapped = acceptedFiles.map((file) => ({
      id: Math.random().toString(36).substring(7),
      file,
      customName: '',
      isPdf: file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'),
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null
    }));

    setFiles((prev) => [...prev, ...mapped].slice(0, 20));
  }, [resultUrl]);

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

  const removeFile = (id) => {
    if (editingFileId === id) cancelRenameFile();
    const target = files.find((f) => f.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    setFiles((prev) => prev.filter((f) => f.id !== id));
    clearResult();
  };

  const clearAllFiles = () => {
    files.forEach((f) => {
      if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
    });
    setFiles([]);
    setCombinedName('');
    cancelRenameFile();
    clearResult();
    setError('');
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

    for (let p = 1; p <= pdf.numPages; p++) {
      onStep(`Reading ${item.file.name} (Page ${p}/${pdf.numPages})...`);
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

  const handleCompress = async () => {
    if (files.length === 0) return;
    if (editingFileId) cancelRenameFile();

    const safeKb = Math.max(10, Number(targetKb) || 150);
    const targetBytes = safeKb * 1024;

    setIsProcessing(true);
    setError('');
    setProgressMsg('Preparing files...');
    clearResult();

    try {
      const firstFormat = resolveFormatForFile(files[0].file);
      const targetIsPdf =
        outputFormat === 'pdf' ||
        (outputFormat === 'same' && files.every((f) => f.isPdf));

      if (targetIsPdf) {
        // Build a single compressed PDF from 1 or more images / PDFs
        const pdfDoc = await PDFDocument.create();
        const allRendered = [];

        for (const item of files) {
          const rendered = await renderFileToCanvases(item, false, setProgressMsg);
          allRendered.push(...rendered);
        }

        const totalPages = allRendered.length;
        // Reserve ~10% for PDF object overhead
        const perPageBudget = Math.max(6 * 1024, Math.floor((targetBytes * 0.9) / totalPages));

        for (let i = 0; i < totalPages; i++) {
          setProgressMsg(`Compressing page ${i + 1} of ${totalPages}...`);
          const { canvas, widthPt, heightPt } = allRendered[i];
          const jpgBlob = await compressCanvasToTarget(canvas, 'jpg', perPageBudget);
          clearCanvas(canvas);

          const jpgBytes = await jpgBlob.arrayBuffer();
          const embedded = await pdfDoc.embedJpg(jpgBytes);

          // Fit onto standard A4 width if huge photo, otherwise preserve PDF page dimensions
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

        setProgressMsg('Finalizing compressed PDF...');
        const pdfBytes = await pdfDoc.save();
        const finalBlob = new Blob([pdfBytes], { type: 'application/pdf' });

        const origBase = stripExt(files[0].file.name);
        const defaultBase =
          files.length > 1
            ? `PrepPrint_Compressed_${files.length}files`
            : `PrepPrint_${origBase}`;
        const chosenBase =
          files.length > 1
            ? sanitizeFilename(combinedName) || defaultBase
            : sanitizeFilename(files[0].customName) || defaultBase;

        setResultBlob(finalBlob);
        setResultUrl(URL.createObjectURL(finalBlob));
        setResultBaseName(chosenBase);
        setResultDefaultBase(defaultBase);
        setResultExt('pdf');
        setResultIsZip(false);
      } else {
        // Image output: JPG, JPEG, or PNG (single file direct download, multiple pages/files as ZIP)
        const outputs = [];

        for (let fIdx = 0; fIdx < files.length; fIdx++) {
          const item = files[fIdx];
          const fmt = outputFormat === 'same' ? resolveFormatForFile(item.file) : outputFormat;
          const imgFmt = fmt === 'pdf' ? 'jpg' : fmt;
          const origBase = stripExt(item.file.name);
          const itemCustom = sanitizeFilename(item.customName);
          const itemBase = itemCustom || `PrepPrint_${origBase}`;

          const renderedPages = await renderFileToCanvases(item, imgFmt === 'png', setProgressMsg);

          for (let pIdx = 0; pIdx < renderedPages.length; pIdx++) {
            setProgressMsg(
              `Compressing ${itemCustom || origBase}${renderedPages.length > 1 ? ` (Page ${pIdx + 1})` : ''}...`
            );
            const { canvas } = renderedPages[pIdx];
            const imgBlob = await compressCanvasToTarget(canvas, imgFmt, targetBytes);
            clearCanvas(canvas);

            const suffix = renderedPages.length > 1 ? `_page${pIdx + 1}` : '';
            outputs.push({
              baseName: `${itemBase}${suffix}`,
              defaultBase: `PrepPrint_${origBase}${suffix}`,
              ext: imgFmt,
              name: `${itemBase}${suffix}.${imgFmt}`,
              blob: imgBlob
            });
          }
        }

        if (outputs.length === 1) {
          setResultBlob(outputs[0].blob);
          setResultUrl(URL.createObjectURL(outputs[0].blob));
          setResultBaseName(outputs[0].baseName);
          setResultDefaultBase(outputs[0].defaultBase);
          setResultExt(outputs[0].ext);
          setResultIsZip(false);
        } else {
          setProgressMsg(`Packing ${outputs.length} images into ZIP...`);
          const zip = new JSZip();
          const usedNames = new Set();
          outputs.forEach((out) => {
            let uniqueName = out.name;
            let counter = 2;
            while (usedNames.has(uniqueName)) {
              uniqueName = `${out.baseName}_${counter}.${out.ext}`;
              counter++;
            }
            usedNames.add(uniqueName);
            zip.file(uniqueName, out.blob);
          });
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          const defaultZipBase = `PrepPrint_Compressed_${firstFormat.toUpperCase()}`;
          const chosenZipBase =
            files.length > 1
              ? sanitizeFilename(combinedName) || defaultZipBase
              : sanitizeFilename(files[0].customName) || defaultZipBase;

          setResultBlob(zipBlob);
          setResultUrl(URL.createObjectURL(zipBlob));
          setResultBaseName(chosenZipBase);
          setResultDefaultBase(defaultZipBase);
          setResultExt('zip');
          setResultIsZip(true);
        }
      }
    } catch (err) {
      console.error(err);
      setError(err.message || 'Compression failed. Please try another file or format.');
    } finally {
      setIsProcessing(false);
      setProgressMsg('');
    }
  };

  const totalOriginalBytes = files.reduce((sum, f) => sum + f.file.size, 0);
  const savedPercent =
    resultBlob && totalOriginalBytes > 0
      ? Math.round(((totalOriginalBytes - resultBlob.size) / totalOriginalBytes) * 100)
      : null;

  const isPreviewableImage =
    resultUrl && !resultIsZip && resultBlob && resultBlob.type.startsWith('image/');

  const combinedIsPdf =
    outputFormat === 'pdf' ||
    (outputFormat === 'same' && files.length > 0 && files.every((f) => f.isPdf));

  const finalDownloadFilename = `${sanitizeFilename(resultBaseName) || resultDefaultBase || 'PrepPrint_Output'}.${resultExt || 'pdf'}`;

  return (
    <div className="w-full max-w-5xl mx-auto mt-8 px-4 pb-12">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight flex items-center justify-center gap-2">
          <Zap className="text-blue-500 w-8 h-8" />
          Compressor &amp; Format Converter
        </h2>
        <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm sm:text-base">
          Shrink &amp; convert between PDF, JPG, JPEG, and PNG instantly in your browser—zero server wait, 100% private.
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
              Drop multiple images to merge them into one compressed PDF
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
                    clearResult();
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
                  clearResult();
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
                  Target Max Size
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
                    clearResult();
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

              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {files.map((item) => {
                  const isEditingThis = editingFileId === item.id;
                  const targetExt = resolveFormatForFile(item.file);
                  const displayName = item.customName
                    ? `${item.customName}.${targetExt}`
                    : item.file.name;

                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800/40 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {item.isPdf ? (
                          <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                        ) : (
                          <ImageIcon className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                        )}

                        {isEditingThis ? (
                          <div className="flex items-center gap-1.5 flex-1 min-w-0">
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
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              onClick={() => !isProcessing && startRenamingFile(item)}
                              title="Click to rename"
                              className="font-semibold text-gray-700 dark:text-gray-200 truncate cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                            >
                              {displayName}
                            </span>
                            {item.customName && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex-shrink-0">
                                Renamed
                              </span>
                            )}
                            <span className="text-gray-400 flex-shrink-0">
                              ({formatBytes(item.file.size)})
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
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
                    {combinedIsPdf ? 'Combined PDF Name:' : 'Output ZIP Name:'}
                  </span>
                  <div className="flex-1 flex items-center bg-gray-50 dark:bg-gray-950 border border-gray-300 dark:border-gray-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                    <input
                      type="text"
                      value={combinedName}
                      disabled={isProcessing}
                      onChange={(e) => setCombinedName(e.target.value)}
                      placeholder={combinedIsPdf ? `PrepPrint_Compressed_${files.length}files` : 'PrepPrint_Compressed'}
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                    />
                    <span className="px-2.5 py-1.5 text-[11px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-l border-gray-200 dark:border-gray-700 select-none">
                      {combinedIsPdf ? '.pdf' : '.zip'}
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
                {resultBlob ? 'Re-Compress with Updated Settings' : 'Compress & Convert Now'}
              </>
            )}
          </button>

          {error && <p className="text-red-500 text-sm font-bold text-center">{error}</p>}
        </div>

        {/* RIGHT COLUMN: Output Preview & Download */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-5 shadow-sm flex flex-col">
          <h3 className="text-sm font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-4 border-b border-gray-100 dark:border-gray-800 pb-2">
            Output Preview
          </h3>

          <div className="flex-1 flex flex-col items-center justify-center">
            {files.length > 0 ? (
              <div className="w-full flex flex-col items-center space-y-4">
                <div className="relative rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 flex flex-col items-center justify-center min-h-[160px] w-full p-3 text-center">
                  {resultIsZip ? (
                    <>
                      <FileArchive className="w-16 h-16 text-amber-500 mb-2" />
                      <span className="text-xs font-bold text-gray-500">Multi-Image ZIP Ready</span>
                    </>
                  ) : isPreviewableImage ? (
                    <img src={resultUrl} alt="Compressed Output" className="max-h-48 object-contain" />
                  ) : resultBlob && resultBlob.type === 'application/pdf' ? (
                    <>
                      <FileText className="w-16 h-16 text-blue-500 mb-2" />
                      <span className="text-xs font-bold text-gray-500">Compressed PDF Ready</span>
                    </>
                  ) : files[0].previewUrl ? (
                    <img src={files[0].previewUrl} alt="Original Preview" className="max-h-48 object-contain opacity-80" />
                  ) : (
                    <FileText className="w-16 h-16 text-blue-400 opacity-75" />
                  )}
                </div>

                <div className="w-full space-y-1.5 text-xs font-bold px-1">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Original:</span>
                    <span className="text-gray-800 dark:text-gray-200">{formatBytes(totalOriginalBytes)}</span>
                  </div>
                  {resultBlob && (
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500">Final Size:</span>
                      <span className="text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 px-2 py-0.5 rounded">
                        {formatBytes(resultBlob.size)}
                        {savedPercent !== null && savedPercent > 0 && ` (-${savedPercent}%)`}
                      </span>
                    </div>
                  )}
                </div>

                {resultUrl && (
                  <div className="w-full space-y-2.5">
                    {/* Instant Post-Compression Rename */}
                    <div className="w-full bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700 rounded-lg p-2">
                      {isEditingResultName ? (
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center flex-1 min-w-0 bg-white dark:bg-gray-900 border border-blue-500 rounded-md overflow-hidden">
                            <input
                              type="text"
                              autoFocus
                              value={resultBaseName}
                              onChange={(e) => setResultBaseName(e.target.value)}
                              onBlur={() => {
                                const cleaned = sanitizeFilename(resultBaseName);
                                setResultBaseName(cleaned || resultDefaultBase);
                                setIsEditingResultName(false);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  const cleaned = sanitizeFilename(resultBaseName);
                                  setResultBaseName(cleaned || resultDefaultBase);
                                  setIsEditingResultName(false);
                                }
                                if (e.key === 'Escape') {
                                  setIsEditingResultName(false);
                                }
                              }}
                              placeholder={resultDefaultBase}
                              className="flex-1 min-w-0 px-2 py-1 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                            />
                            <span className="px-2 py-1 text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-l border-gray-200 dark:border-gray-700 select-none">
                              .{resultExt}
                            </span>
                          </div>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              const cleaned = sanitizeFilename(resultBaseName);
                              setResultBaseName(cleaned || resultDefaultBase);
                              setIsEditingResultName(false);
                            }}
                            title="Save filename"
                            className="p-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span
                            onClick={() => setIsEditingResultName(true)}
                            title="Click to rename before downloading"
                            className="text-xs font-semibold text-gray-700 dark:text-gray-200 truncate cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                          >
                            {finalDownloadFilename}
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsEditingResultName(true)}
                            title="Rename download file"
                            className="p-1 text-gray-400 hover:text-blue-500 flex-shrink-0 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <a
                      href={resultUrl}
                      download={finalDownloadFilename}
                      className="w-full py-2.5 font-bold rounded-lg transition-all bg-green-600 hover:bg-green-700 text-white shadow-md flex justify-center items-center gap-2 text-sm"
                    >
                      <Download className="w-4 h-4" /> Download {resultIsZip ? 'ZIP' : 'File'}
                    </a>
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
    </div>
  );
}