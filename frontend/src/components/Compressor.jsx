import { useCallback, useState, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import {
  UploadCloud, Image as ImageIcon, FileText, Download,
  Loader2, Zap, Settings2, Trash2, X, FileArchive, Sparkles, Pencil, Check, Layers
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

const buildPdfFromCanvases = async (renderedPages, targetBytes, label, onProgress) => {
  const pdfDoc = await PDFDocument.create();
  const totalPages = renderedPages.length;
  // Reserve ~10% for PDF object overhead
  const perPageBudget = Math.max(6 * 1024, Math.floor((targetBytes * 0.9) / totalPages));

  for (let i = 0; i < totalPages; i++) {
    onProgress(`Compressing ${label}${totalPages > 1 ? ` (${i + 1}/${totalPages})` : ''}...`);
    const { canvas, widthPt, heightPt } = renderedPages[i];
    const jpgBlob = await compressCanvasToTarget(canvas, 'jpg', perPageBudget);
    clearCanvas(canvas);

    const jpgBytes = await jpgBlob.arrayBuffer();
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
  return new Blob([pdfBytes], { type: 'application/pdf' });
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
          item.id === id ? { ...item, previewUrl: dataUrl, isDataUrl: true } : item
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
        customName: '',
        customKb: '',
        isPdf,
        isDataUrl: false,
        previewUrl: !isPdf && file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      };
    });

    setFiles((prev) => [...prev, ...mapped].slice(0, 20));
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
      URL.revokeObjectURL(zipUrl);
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
                            </div>
                            <span className="text-[11px] text-gray-400">
                              {formatBytes(item.file.size)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 flex-shrink-0"
                      >
                        {!(canMergeToPdf && mergeToSinglePdf) && !isEditingThis && (
                          <div
                            title="Custom target size for this file (leave blank to use default)"
                            className="flex items-center bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-md overflow-hidden focus-within:border-blue-500"
                          >
                            <input
                              type="number"
                              min="10"
                              max="20000"
                              value={item.customKb}
                              disabled={isProcessing}
                              onChange={(e) => updateFileTargetKb(item.id, e.target.value)}
                              placeholder={String(targetKb)}
                              className="w-12 px-1.5 py-0.5 text-[11px] font-bold text-center bg-transparent text-gray-800 dark:text-gray-100 outline-none"
                            />
                            <span className="px-1.5 py-0.5 text-[10px] font-bold text-gray-400 bg-gray-100 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700 select-none">
                              KB
                            </span>
                          </div>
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
                  <div className="w-full space-y-1.5">
                    <div className="relative rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 flex flex-col items-center justify-center min-h-[168px] w-full p-3 text-center">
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

                    <a
                      href={singleResult.url}
                      download={`${sanitizeFilename(singleResult.baseName) || singleResult.defaultBase}.${singleResult.ext}`}
                      className="w-full py-2.5 font-bold rounded-lg transition-all bg-green-600 hover:bg-green-700 text-white shadow-md flex justify-center items-center gap-2 text-sm"
                    >
                      <Download className="w-4 h-4" /> Download File
                    </a>
                  </div>
                )}

                {/* Multi-Output List: Individual Download for EVERY file + Download All ZIP */}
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
                                <div className="flex items-center gap-2 min-w-0 flex-1">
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
                                    <p
                                      onClick={() => startRenamingResult(res)}
                                      title="Click to rename"
                                      className="text-xs font-bold text-gray-800 dark:text-gray-200 truncate cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                                    >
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
                                    onClick={() => startRenamingResult(res)}
                                    title="Rename file"
                                    className="p-1.5 rounded text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <a
                                    href={res.url}
                                    download={downloadName}
                                    title={`Download ${downloadName}`}
                                    className="p-1.5 rounded-md bg-green-600 hover:bg-green-700 text-white shadow-sm transition-colors"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </a>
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
    </div>
  );
}