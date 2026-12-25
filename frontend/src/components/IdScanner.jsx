import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  UploadCloud, LayoutTemplate, Copy, FileText, Loader2, Trash2, Printer, Plus, X,
  RotateCw, Crop, Scissors, ArrowLeftRight, Check, RotateCcw, Camera, CreditCard, ZoomIn, ZoomOut
} from 'lucide-react';

const PAPER_SIZES = {
  a4: { label: 'A4 (210 × 297 mm)', w: 595.28, h: 841.89 },
  letter: { label: 'US Letter (8.5 × 11 in)', w: 612.0, h: 792.0 },
  legal: { label: 'Legal (8.5 × 14 in)', w: 612.0, h: 1008.0 },
  a5: { label: 'A5 (148 × 210 mm)', w: 419.53, h: 595.28 },
  b5: { label: 'B5 (176 × 250 mm)', w: 498.90, h: 708.66 },
  a3: { label: 'A3 (297 × 420 mm)', w: 841.89, h: 1190.55 }
};

const CROP_PRESETS = [
  { label: 'ID Card (85.6×54)', ratio: 85.6 / 54 },
  { label: 'Free', ratio: null },
  { label: 'Passport (35×45)', ratio: 35 / 45 },
  { label: 'Square (1:1)', ratio: 1 }
];

const sanitizeFilename = (name) =>
  (name || '')
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const loadImageElement = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });

const canvasToBlob = (canvas, mimeType, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Image encoding failed.'))),
      mimeType,
      quality
    );
  });

const clearCanvas = (canvas) => {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
};

const buildCenteredCropRect = (ratio, imgW, imgH) => {
  if (!ratio || !imgW || !imgH) return { x: 6, y: 6, w: 88, h: 88 };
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

export default function IdScanner() {
  const [assets, setAssets] = useState([]);
  const [gridFormat, setGridFormat] = useState('1x2');
  const [paperSize, setPaperSize] = useState('a4');
  const [cardSizeMode, setCardSizeMode] = useState('cr80'); // 'cr80' (True ID 85.6x54mm) | 'fit'
  const [cutGuides, setCutGuides] = useState('dashed'); // 'dashed' | 'solid' | 'none'
  const [outputName, setOutputName] = useState('');
  const [selectedAssets, setSelectedAssets] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [sheetZoom, setSheetZoom] = useState(100);
  const [dragSlotIdx, setDragSlotIdx] = useState(null);
  const [dragOverSlotIdx, setDragOverSlotIdx] = useState(null);
  const sheetViewportRef = useRef(null);

  // Quick Crop Modal State (images only, 100% browser-side)
  const [cropAsset, setCropAsset] = useState(null);
  const [cropSourceUrl, setCropSourceUrl] = useState(null);
  const [cropImgDims, setCropImgDims] = useState({ w: 1, h: 1 });
  const [cropAspect, setCropAspect] = useState(85.6 / 54);
  const [cropRect, setCropRect] = useState({ x: 6, y: 6, w: 88, h: 88 });
  const [isApplyingCrop, setIsApplyingCrop] = useState(false);
  const cropStageRef = useRef(null);
  const cropDragRef = useRef(null);
  const cameraInputRef = useRef(null);

  const assetsRef = useRef(assets);
  assetsRef.current = assets;

  const API_BASE = (import.meta.env.VITE_API_URL || 'https://prepprint.onrender.com').replace(/\/$/, '');

  const [cols, rows] = gridFormat.split('x').map(Number);
  const totalSlots = cols * rows;
  const selectedPaper = PAPER_SIZES[paperSize] || PAPER_SIZES.a4;

  // 1. Wake up Render & load PDF.js for thumbnails
  useEffect(() => {
    fetch(API_BASE).catch(() => {});

    if (!window.pdfjsLib) {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.onload = () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      };
      document.body.appendChild(script);
    }

    return () => {
      assetsRef.current.forEach((asset) => {
        if (asset.previewUrl && asset.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(asset.previewUrl);
        }
      });
    };
  }, [API_BASE]);

  // Close crop modal with Escape key
  useEffect(() => {
    if (!cropAsset) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isApplyingCrop) closeCropModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cropAsset, isApplyingCrop]);

  // 2. Handle Bulk Uploads (Images + PDFs)
  const addUploadedFiles = useCallback(async (incomingFiles) => {
    if (!incomingFiles || incomingFiles.length === 0) return;
    setError('');
    for (const file of incomingFiles) {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      const id = Math.random().toString(36).substring(7);
      let previewUrl = null;

      if (isPdf && window.pdfjsLib) {
        try {
          const arrayBuffer = await file.arrayBuffer();
          const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          const page = await pdf.getPage(1);
          const viewport = page.getViewport({ scale: 0.6 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          previewUrl = canvas.toDataURL('image/jpeg', 0.72);
          clearCanvas(canvas);
        } catch (err) {
          console.error('PDF preview generation failed:', err);
        }
      } else if (!isPdf) {
        previewUrl = URL.createObjectURL(file);
      }

      setAssets((prev) => [
        ...prev,
        {
          id,
          file,
          originalFile: null,
          isPdf,
          isCropped: false,
          previewUrl,
          name: file.name
        }
      ]);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: addUploadedFiles,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg', '.webp'],
      'application/pdf': ['.pdf']
    }
  });

  // 3. Rotate 90° Clockwise (100% Browser-Side)
  const rotateAsset90 = async (asset) => {
    if (asset.isPdf || !asset.previewUrl) return;
    try {
      const img = await loadImageElement(asset.previewUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d');
      const isPng = asset.file.type === 'image/png' || asset.name.toLowerCase().endsWith('.png');
      if (!isPng) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);

      const mimeType = isPng ? 'image/png' : 'image/jpeg';
      const blob = await canvasToBlob(canvas, mimeType, 0.95);
      clearCanvas(canvas);

      const rotatedFile = new File([blob], asset.name, { type: mimeType });
      const newUrl = URL.createObjectURL(rotatedFile);

      setAssets((prev) =>
        prev.map((a) => {
          if (a.id !== asset.id) return a;
          if (a.previewUrl && a.previewUrl.startsWith('blob:')) URL.revokeObjectURL(a.previewUrl);
          return {
            ...a,
            originalFile: a.originalFile || a.file,
            file: rotatedFile,
            previewUrl: newUrl
          };
        })
      );
    } catch (err) {
      console.error('Rotate failed:', err);
      setError('Could not rotate image.');
    }
  };

  // 4. Quick Crop Modal Handlers
  const openCropModal = (asset) => {
    if (asset.isPdf) return;
    const url = URL.createObjectURL(asset.file);
    setCropSourceUrl(url);
    setCropAsset(asset);
    setCropAspect(85.6 / 54);
    setCropRect({ x: 6, y: 6, w: 88, h: 88 });
  };

  const closeCropModal = () => {
    if (cropSourceUrl) URL.revokeObjectURL(cropSourceUrl);
    setCropSourceUrl(null);
    setCropAsset(null);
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
      const minSize = 10;

      if (drag.mode === 'move') {
        const nextX = Math.max(0, Math.min(100 - s.w, s.x + dxPct));
        const nextY = Math.max(0, Math.min(100 - s.h, s.y + dyPct));
        setCropRect({ x: nextX, y: nextY, w: s.w, h: s.h });
        return;
      }

      const k = cropAspect ? cropAspect * (cropImgDims.h / cropImgDims.w) : null;
      let { x, y, w, h } = s;

      if (!k) {
        if (drag.mode.includes('e')) w = Math.max(minSize, Math.min(100 - s.x, s.w + dxPct));
        if (drag.mode.includes('s')) h = Math.max(minSize, Math.min(100 - s.y, s.h + dyPct));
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
        if (drag.mode === 'se') {
          let newW = Math.max(minSize, Math.min(100 - s.x, s.w + dxPct));
          let newH = newW / k;
          if (s.y + newH > 100) {
            newH = 100 - s.y;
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
          setCropRect({ x: right - newW, y: s.y, w: newW, h: newH });
        } else if (drag.mode === 'ne') {
          const bottom = s.y + s.h;
          let newW = Math.max(minSize, Math.min(100 - s.x, s.w + dxPct));
          let newH = newW / k;
          if (bottom - newH < 0) {
            newH = bottom;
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
    if (!cropAsset || !cropSourceUrl) return;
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
      const isPng = cropAsset.file.type === 'image/png' || cropAsset.name.toLowerCase().endsWith('.png');
      if (!isPng) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, sw, sh);
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const mimeType = isPng ? 'image/png' : 'image/jpeg';
      const blob = await canvasToBlob(canvas, mimeType, 0.95);
      clearCanvas(canvas);

      const croppedFile = new File([blob], cropAsset.name, { type: mimeType });
      const newUrl = URL.createObjectURL(croppedFile);

      setAssets((prev) =>
        prev.map((a) => {
          if (a.id !== cropAsset.id) return a;
          if (a.previewUrl && a.previewUrl.startsWith('blob:')) URL.revokeObjectURL(a.previewUrl);
          return {
            ...a,
            originalFile: a.originalFile || a.file,
            file: croppedFile,
            previewUrl: newUrl,
            isCropped: true
          };
        })
      );
      closeCropModal();
    } catch (err) {
      console.error('Crop failed:', err);
      setError('Could not crop image.');
    } finally {
      setIsApplyingCrop(false);
    }
  };

  const resetAssetToOriginal = () => {
    if (!cropAsset?.originalFile) {
      setCropAspect(null);
      setCropRect({ x: 0, y: 0, w: 100, h: 100 });
      return;
    }
    const orig = cropAsset.originalFile;
    const restoredUrl = URL.createObjectURL(orig);
    setAssets((prev) =>
      prev.map((a) => {
        if (a.id !== cropAsset.id) return a;
        if (a.previewUrl && a.previewUrl.startsWith('blob:')) URL.revokeObjectURL(a.previewUrl);
        return {
          ...a,
          file: orig,
          previewUrl: restoredUrl,
          isCropped: false
        };
      })
    );
    closeCropModal();
  };

  // 5. Grid Management Actions
  const handleGridFormatChange = (e) => {
    const nextFormat = e.target.value;
    const [nextCols, nextRows] = nextFormat.split('x').map(Number);
    const nextTotal = nextCols * nextRows;
    setGridFormat(nextFormat);
    setSelectedAssets((prev) => prev.slice(0, nextTotal));
    setError('');
  };

  const removeAssetFromPool = (id) => {
    const target = assets.find((a) => a.id === id);
    if (target && target.previewUrl && target.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(target.previewUrl);
    }
    setAssets((prev) => prev.filter((a) => a.id !== id));
    setSelectedAssets((prev) => prev.filter((assetId) => assetId !== id));
  };

  const addToPage = (assetId) => {
    if (selectedAssets.length < totalSlots) {
      setSelectedAssets((prev) => [...prev, assetId]);
      setError('');
    }
  };

  const fillEntirePage = (assetId) => {
    setSelectedAssets(Array(totalSlots).fill(assetId));
    setError('');
  };

  const removeFromPage = (index) => {
    setSelectedAssets((prev) => {
      const newArr = [...prev];
      newArr.splice(index, 1);
      return newArr;
    });
  };

  const swapSlotWithNext = (index) => {
    setSelectedAssets((prev) => {
      if (prev.length < 2) return prev;
      const nextIdx = (index + 1) % prev.length;
      const copy = [...prev];
      [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
      return copy;
    });
  };

  const swapTwoSlots = (fromIdx, toIdx) => {
    if (fromIdx === null || toIdx === null || fromIdx === toIdx) return;
    setSelectedAssets((prev) => {
      if (fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[fromIdx], copy[toIdx]] = [copy[toIdx], copy[fromIdx]];
      return copy;
    });
  };

  const fillFrontAndBack = () => {
    if (assets.length < 2 || totalSlots < 2) return;
    const frontId = assets[0].id;
    const backId = assets[1].id;
    const filled = Array.from({ length: totalSlots }, (_, idx) => (idx % 2 === 0 ? frontId : backId));
    setSelectedAssets(filled);
    setError('');
  };

  // Smooth mouse-wheel zoom on live sheet preview
  useEffect(() => {
    const vp = sheetViewportRef.current;
    if (!vp) return;
    const onWheel = (e) => {
      if (!e.ctrlKey && Math.abs(e.deltaY) < 4) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      setSheetZoom((z) => Math.max(75, Math.min(180, z + delta)));
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, []);

  // 6. Send to Python Engine
  const handleGeneratePDF = async () => {
    if (selectedAssets.length === 0) return;
    setIsGenerating(true);
    setError('');

    const formData = new FormData();
    formData.append('grid_format', gridFormat);
    formData.append('paper_size', paperSize);
    formData.append('card_size_mode', cardSizeMode);
    formData.append('cut_guides', cutGuides);

    selectedAssets.forEach((assetId, index) => {
      const asset = assets.find((a) => a.id === assetId);
      if (asset) {
        formData.append(`file_${index}`, asset.file);
      }
    });

    try {
      const response = await fetch(`${API_BASE}/api/v1/scan/generate-id-layout`, {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          const errData = await response.json();
          throw new Error(errData.error || 'Layout generation failed.');
        }
        throw new Error('Server is waking up or busy. Please wait a moment and try again.');
      }

      const cleanedName = sanitizeFilename(outputName);
      const downloadName = cleanedName
        ? `${cleanedName}.pdf`
        : `PrepPrint_ID_Layout_${paperSize.toUpperCase()}.pdf`;

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1500);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to generate PDF. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Compute live CR80 preview card percentages relative to selected paper size
  const cr80GapPt = 18;
  const cr80MarginPt = 20;
  const cr80AvailW = selectedPaper.w - 2 * cr80MarginPt;
  const cr80AvailH = selectedPaper.h - 2 * cr80MarginPt;
  const cr80Scale = Math.min(
    1,
    (cr80AvailW - (cols - 1) * cr80GapPt) / (cols * 242.65),
    (cr80AvailH - (rows - 1) * cr80GapPt) / (rows * 153.07)
  );
  const cr80SlotWPct = ((242.65 * cr80Scale) / cr80AvailW) * 100;
  const cr80SlotHPct = ((153.07 * cr80Scale) / cr80AvailH) * 100;

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-6 flex flex-col pb-24">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-2xl font-black text-gray-900 dark:text-white flex items-center">
          <LayoutTemplate className="w-6 h-6 text-blue-500 mr-2" />
          Smart ID Card &amp; Grid Builder
        </h2>
        <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
          Upload Aadhaar, PAN, or ID cards—crop, rotate, lock to true wallet size (85.6 × 54 mm), and print with scissor cut guides.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Asset Pool */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 flex flex-col bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm max-h-[760px]">
          <div className="p-4 border-b border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-800/50 flex justify-between items-center">
            <h3 className="font-bold text-sm text-gray-700 dark:text-gray-300">1. Upload IDs or PDFs</h3>
            <span className="text-xs font-bold text-blue-500 bg-blue-50 dark:bg-blue-900/30 px-2 py-1 rounded">
              {assets.length} {assets.length === 1 ? 'File' : 'Files'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Dropzone + Mobile Camera Capture */}
            <div className="space-y-2">
              <div
                {...getRootProps()}
                className={`p-5 border-2 border-dashed rounded-xl flex flex-col items-center justify-center cursor-pointer transition-colors ${
                  isDragActive
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                    : 'border-gray-300 dark:border-slate-700 hover:border-blue-400 hover:bg-gray-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <input {...getInputProps()} />
                <UploadCloud className="w-8 h-8 text-gray-400 mb-2" />
                <p className="text-sm font-bold text-gray-600 dark:text-gray-300 text-center">
                  Drop Images or PDFs here
                </p>
                <p className="text-xs text-gray-400 mt-1">Aadhaar, PAN, Voter ID, or Admit Card</p>
              </div>

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) addUploadedFiles(Array.from(e.target.files));
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="w-full py-2 px-3 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70 hover:border-blue-400 text-xs font-bold text-gray-700 dark:text-gray-200 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-blue-500" />
                Snap Photo with Camera (Mobile)
              </button>
            </div>

            {/* Asset Gallery */}
            <div className="grid grid-cols-2 gap-3">
              {assets.map((asset) => (
                <div
                  key={asset.id}
                  className="relative group border border-gray-200 dark:border-slate-700 rounded-lg overflow-hidden bg-gray-50 dark:bg-slate-800"
                >
                  <div className="aspect-[4/3] flex items-center justify-center p-2 bg-white dark:bg-slate-950 relative">
                    {asset.previewUrl ? (
                      <img
                        src={asset.previewUrl}
                        alt="Thumbnail"
                        className="max-h-full max-w-full object-contain shadow-sm"
                      />
                    ) : (
                      <FileText className="w-12 h-12 text-blue-400" />
                    )}
                    {asset.isCropped && (
                      <span className="absolute bottom-1 left-1 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white shadow">
                        Cropped
                      </span>
                    )}
                  </div>
                  <div className="p-2 bg-white dark:bg-slate-900 border-t border-gray-200 dark:border-slate-700 flex flex-col gap-1.5">
                    <p className="text-[10px] font-medium text-gray-500 truncate">{asset.name}</p>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => addToPage(asset.id)}
                        disabled={selectedAssets.length >= totalSlots}
                        className="flex-1 flex items-center justify-center text-[10px] font-bold py-1 bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 disabled:opacity-50 rounded transition-colors"
                      >
                        <Plus className="w-3 h-3 mr-0.5" /> Add
                      </button>
                      <button
                        type="button"
                        onClick={() => fillEntirePage(asset.id)}
                        className="flex-1 flex items-center justify-center text-[10px] font-bold py-1 bg-purple-50 text-purple-600 hover:bg-purple-100 dark:bg-purple-900/30 dark:text-purple-400 rounded transition-colors"
                      >
                        <Copy className="w-3 h-3 mr-0.5" /> Fill
                      </button>
                    </div>
                    {!asset.isPdf && (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => openCropModal(asset)}
                          className="flex-1 flex items-center justify-center text-[10px] font-bold py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400 rounded transition-colors"
                        >
                          <Crop className="w-3 h-3 mr-0.5" /> Crop
                        </button>
                        <button
                          type="button"
                          onClick={() => rotateAsset90(asset)}
                          className="flex-1 flex items-center justify-center text-[10px] font-bold py-1 bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-slate-800 dark:text-gray-300 rounded transition-colors"
                        >
                          <RotateCw className="w-3 h-3 mr-0.5" /> 90°
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeAssetFromPool(asset.id)}
                    aria-label="Remove asset"
                    className="absolute top-1 right-1 p-1.5 bg-white/90 dark:bg-slate-900/90 rounded text-red-500 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shadow"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Sheet Builder */}
        <div className="lg:col-span-7 flex flex-col bg-slate-100 dark:bg-slate-950/50 rounded-2xl border-2 border-dashed border-gray-200 dark:border-slate-800 p-4 lg:p-6">
          {/* Top Controls */}
          <div className="flex flex-col gap-3 mb-4 bg-white dark:bg-slate-900 p-3.5 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider flex-shrink-0">Layout:</span>
                <select
                  value={gridFormat}
                  onChange={handleGridFormatChange}
                  className="flex-1 px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="1x1">1x1 (Single Card)</option>
                  <option value="1x2">1x2 (Front &amp; Back - Stacked)</option>
                  <option value="2x1">2x1 (Front &amp; Back - Side by Side)</option>
                  <option value="2x2">2x2 (4 Copies)</option>
                  <option value="1x3">1x3 (3 Copies Vertical)</option>
                  <option value="2x3">2x3 (6 Copies)</option>
                  <option value="2x4">2x4 (8 Copies — Full A4 IDs)</option>
                  <option value="3x3">3x3 (9 Copies)</option>
                </select>
              </div>

              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider flex-shrink-0">Paper:</span>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  className="flex-1 px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {Object.entries(PAPER_SIZES).map(([key, info]) => (
                    <option key={key} value={key}>{info.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Card Size Lock + Scissor Cut Guides */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-slate-800/70 p-1 rounded-lg border border-gray-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setCardSizeMode('cr80')}
                  className={`flex-1 py-1.5 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                    cardSizeMode === 'cr80'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-slate-700'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" /> True ID (85.6×54mm)
                </button>
                <button
                  type="button"
                  onClick={() => setCardSizeMode('fit')}
                  className={`flex-1 py-1.5 px-2 rounded-md text-[11px] font-bold transition-all ${
                    cardSizeMode === 'fit'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-slate-700'
                  }`}
                >
                  Fill Grid Cell
                </button>
              </div>

              <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-slate-800/70 p-1 rounded-lg border border-gray-200 dark:border-slate-700">
                <span className="text-[10px] font-bold text-gray-500 pl-1.5 flex items-center gap-1">
                  <Scissors className="w-3 h-3" /> Cut:
                </span>
                {[
                  { id: 'dashed', label: 'Dashed' },
                  { id: 'solid', label: 'Solid' },
                  { id: 'none', label: 'None' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCutGuides(opt.id)}
                    className={`flex-1 py-1.5 px-2 rounded-md text-[11px] font-bold transition-all ${
                      cutGuides === opt.id
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Output Filename + Clear Sheet */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <div className="flex items-center flex-1 bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                <input
                  type="text"
                  value={outputName}
                  onChange={(e) => setOutputName(e.target.value)}
                  placeholder={`PrepPrint_ID_Layout_${paperSize.toUpperCase()}`}
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                />
                <span className="px-2.5 py-1.5 text-[11px] font-bold bg-gray-200/70 dark:bg-slate-900 text-gray-500 dark:text-gray-400 border-l border-gray-300 dark:border-slate-700 select-none">
                  .pdf
                </span>
              </div>
              {assets.length >= 2 && totalSlots >= 2 && (
                <button
                  type="button"
                  onClick={fillFrontAndBack}
                  title="Alternate first two uploaded images (Front & Back) across all slots"
                  className="px-3 py-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 border border-blue-200 dark:border-blue-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Fill Front + Back
                </button>
              )}
              {selectedAssets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedAssets([])}
                  className="px-3 py-1.5 text-xs font-bold text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 border border-red-200 dark:border-red-900/40 rounded-lg transition-colors whitespace-nowrap"
                >
                  Clear Sheet
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleGeneratePDF}
              disabled={isGenerating || selectedAssets.length === 0}
              className="w-full px-6 py-2.5 bg-green-600 hover:bg-green-700 text-white font-black rounded-lg shadow-md transition-all flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Printer className="w-4 h-4 mr-2" />}
              Generate {paperSize.toUpperCase()} Print PDF
            </button>
          </div>

          {error && (
            <p className="text-red-500 text-xs font-bold text-center mb-4 bg-red-50 dark:bg-red-900/20 py-2 px-3 rounded-lg border border-red-200 dark:border-red-800">
              {error}
            </p>
          )}

          {/* Live Sheet Visualizer Canvas */}
          <div className="flex-1 flex flex-col items-center justify-center">
            <div className="mb-3 flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-xl border border-gray-200 dark:border-slate-800 shadow-sm">
              <button
                type="button"
                disabled={sheetZoom <= 75}
                onClick={() => setSheetZoom((z) => Math.max(75, z - 15))}
                title="Zoom out preview"
                className="p-1 text-gray-600 dark:text-slate-300 hover:text-blue-600 disabled:opacity-30"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSheetZoom(100)}
                title="Reset preview zoom"
                className="px-1.5 text-[11px] font-black text-gray-700 dark:text-slate-200 tabular-nums hover:text-blue-600"
              >
                {sheetZoom}%
              </button>
              <button
                type="button"
                disabled={sheetZoom >= 180}
                onClick={() => setSheetZoom((z) => Math.min(180, z + 15))}
                title="Zoom in preview"
                className="p-1 text-gray-600 dark:text-slate-300 hover:text-blue-600 disabled:opacity-30"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              ref={sheetViewportRef}
              className="w-full overflow-auto flex justify-center py-2"
            >
            <div
              className="w-full bg-white border border-gray-300 shadow-2xl relative p-4 flex flex-col transition-all duration-150 shrink-0"
              style={{
                maxWidth: `${Math.round(384 * (sheetZoom / 100))}px`,
                aspectRatio: `${selectedPaper.w} / ${selectedPaper.h}`
              }}
            >
              {cardSizeMode === 'cr80' ? (
                <div className="w-full h-full flex flex-col items-center justify-start pt-2">
                  <div
                    className="grid gap-2.5 justify-items-center"
                    style={{
                      width: '100%',
                      gridTemplateColumns: `repeat(${cols}, minmax(0, ${cr80SlotWPct}%))`,
                      justifyContent: 'center'
                    }}
                  >
                    {[...Array(totalSlots)].map((_, i) => {
                      const assetId = selectedAssets[i];
                      const asset = assetId ? assets.find((a) => a.id === assetId) : null;
                      const borderStyle =
                        cutGuides === 'dashed'
                          ? 'border-dashed border-gray-400'
                          : cutGuides === 'solid'
                          ? 'border-solid border-gray-300'
                          : 'border-transparent';

                      return (
                        <div
                          key={i}
                          draggable={Boolean(asset)}
                          onDragStart={() => asset && setDragSlotIdx(i)}
                          onDragOver={(e) => {
                            if (dragSlotIdx !== null && asset) {
                              e.preventDefault();
                              if (dragOverSlotIdx !== i) setDragOverSlotIdx(i);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverSlotIdx === i) setDragOverSlotIdx(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (dragSlotIdx !== null && dragSlotIdx !== i && asset) {
                              swapTwoSlots(dragSlotIdx, i);
                            }
                            setDragSlotIdx(null);
                            setDragOverSlotIdx(null);
                          }}
                          onDragEnd={() => {
                            setDragSlotIdx(null);
                            setDragOverSlotIdx(null);
                          }}
                          style={{ width: '100%', aspectRatio: '85.6 / 54' }}
                          className={`relative rounded-sm flex items-center justify-center overflow-hidden border p-0.5 transition-all ${
                            dragOverSlotIdx === i
                              ? 'ring-2 ring-blue-500 border-blue-500 scale-[1.02]'
                              : asset
                              ? `${borderStyle} bg-white shadow-sm cursor-grab active:cursor-grabbing`
                              : 'border-dashed border-gray-300 bg-gray-50'
                          }`}
                        >
                          {asset ? (
                            <>
                              {asset.previewUrl ? (
                                <img
                                  src={asset.previewUrl}
                                  className="w-full h-full object-contain"
                                  alt={`Slot ${i + 1}`}
                                />
                              ) : (
                                <FileText className="w-7 h-7 text-blue-500" />
                              )}
                              <div className="absolute top-0.5 right-0.5 flex items-center gap-0.5">
                                {selectedAssets.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => swapSlotWithNext(i)}
                                    title="Swap slot order"
                                    className="bg-white/90 rounded-full p-1 shadow text-blue-600 hover:bg-blue-50 transition-colors"
                                  >
                                    <ArrowLeftRight className="w-2.5 h-2.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeFromPage(i)}
                                  aria-label="Remove from slot"
                                  className="bg-white/90 rounded-full p-1 shadow text-red-500 hover:bg-red-50 transition-colors"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            </>
                          ) : (
                            <span className="text-[9px] font-bold text-gray-400">
                              {totalSlots === 2 ? (i === 0 ? 'FRONT' : 'BACK') : `SLOT ${i + 1}`}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div
                  className="w-full h-full grid gap-2"
                  style={{
                    gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`
                  }}
                >
                  {[...Array(totalSlots)].map((_, i) => {
                    const assetId = selectedAssets[i];
                    const asset = assetId ? assets.find((a) => a.id === assetId) : null;
                    const borderStyle =
                      cutGuides === 'dashed'
                        ? 'border-dashed border-gray-400'
                        : cutGuides === 'solid'
                        ? 'border-solid border-gray-300'
                        : 'border-transparent';

                    return (
                      <div
                        key={i}
                        draggable={Boolean(asset)}
                        onDragStart={() => asset && setDragSlotIdx(i)}
                        onDragOver={(e) => {
                          if (dragSlotIdx !== null && asset) {
                            e.preventDefault();
                            if (dragOverSlotIdx !== i) setDragOverSlotIdx(i);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverSlotIdx === i) setDragOverSlotIdx(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragSlotIdx !== null && dragSlotIdx !== i && asset) {
                            swapTwoSlots(dragSlotIdx, i);
                          }
                          setDragSlotIdx(null);
                          setDragOverSlotIdx(null);
                        }}
                        onDragEnd={() => {
                          setDragSlotIdx(null);
                          setDragOverSlotIdx(null);
                        }}
                        className={`relative rounded flex items-center justify-center overflow-hidden border p-1 transition-all ${
                          dragOverSlotIdx === i
                            ? 'ring-2 ring-blue-500 border-blue-500 scale-[1.02]'
                            : asset
                            ? `${borderStyle} bg-white shadow-sm cursor-grab active:cursor-grabbing`
                            : 'border-dashed border-gray-300 bg-gray-50'
                        }`}
                      >
                        {asset ? (
                          <>
                            {asset.previewUrl ? (
                              <img
                                src={asset.previewUrl}
                                className="w-full h-full object-contain"
                                alt={`Slot ${i + 1}`}
                              />
                            ) : (
                              <FileText className="w-8 h-8 text-blue-500" />
                            )}
                            <div className="absolute top-1 right-1 flex items-center gap-1">
                              {selectedAssets.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => swapSlotWithNext(i)}
                                  title="Swap slot order"
                                  className="bg-white/90 rounded-full p-1 shadow text-blue-600 hover:bg-blue-50 transition-colors"
                                >
                                  <ArrowLeftRight className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeFromPage(i)}
                                aria-label="Remove from slot"
                                className="bg-white/90 rounded-full p-1 shadow text-red-500 hover:bg-red-50 transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </>
                        ) : (
                          <span className="text-[10px] font-bold text-gray-400">
                            {totalSlots === 2 ? (i === 0 ? 'FRONT' : 'BACK') : `SLOT ${i + 1}`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            </div>
            <p className="text-[11px] text-gray-400 mt-3 text-center">
              {cardSizeMode === 'cr80'
                ? `True CR80 Wallet Size (85.6 × 54 mm) on ${selectedPaper.label} · Drag cards to swap · Scroll to zoom`
                : `Fill Grid Cell mode on ${selectedPaper.label} · Drag cards to swap · Scroll to zoom`}
            </p>
          </div>
        </div>
      </div>

      {/* QUICK CROP MODAL (100% Browser-Side) */}
      {cropAsset && cropSourceUrl && (
        <div
          onClick={() => !isApplyingCrop && closeCropModal()}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Crop className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                <h4 className="text-sm font-bold text-gray-900 dark:text-white truncate">
                  Crop ID Card — {cropAsset.name}
                </h4>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isApplyingCrop}
                  onClick={resetAssetToOriginal}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
                <button
                  type="button"
                  disabled={isApplyingCrop}
                  onClick={closeCropModal}
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Aspect Ratio Presets */}
            <div className="px-4 py-2.5 border-b border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-950/50 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mr-1">
                Ratio:
              </span>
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
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-slate-700 hover:border-emerald-400'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Crop Stage */}
            <div className="flex-1 overflow-auto bg-gray-950 flex items-center justify-center p-4 min-h-[260px] select-none">
              <div ref={cropStageRef} className="relative inline-block max-w-full">
                <img
                  src={cropSourceUrl}
                  alt="Crop preview"
                  draggable={false}
                  onLoad={(e) => {
                    const w = e.currentTarget.naturalWidth || 1;
                    const h = e.currentTarget.naturalHeight || 1;
                    setCropImgDims({ w, h });
                    setCropRect(buildCenteredCropRect(85.6 / 54, w, h));
                  }}
                  className="max-h-[55vh] max-w-full block pointer-events-none select-none"
                />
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
                  {/* Subtle 3x3 alignment grid for straightening ID card edges */}
                  <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                    <div className="border-r border-b border-white/25" />
                    <div className="border-r border-b border-white/25" />
                    <div className="border-b border-white/25" />
                    <div className="border-r border-b border-white/25" />
                    <div className="border-r border-b border-white/25" />
                    <div className="border-b border-white/25" />
                    <div className="border-r border-white/25" />
                    <div className="border-r border-white/25" />
                    <div />
                  </div>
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

            <div className="px-4 py-3 border-t border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900 flex items-center justify-between gap-3">
              <span className="text-[11px] text-gray-500 dark:text-gray-400">
                Drag corners to trim edges · Drag inside to move
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isApplyingCrop}
                  onClick={closeCropModal}
                  className="px-4 py-2 text-xs font-bold rounded-lg border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isApplyingCrop}
                  onClick={applyCrop}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isApplyingCrop ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Apply Crop
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}