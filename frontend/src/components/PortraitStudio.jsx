import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  Scissors, UserSquare2, UploadCloud, Loader2, Download, Printer, Trash2,
  Camera, Type, ZoomIn, CheckCircle2, Sparkles, RotateCcw, Eye, EyeOff
} from 'lucide-react';
import { removeBackground } from '@imgly/background-removal';

const SHEET_SIZES = [
  { value: 'a4', label: 'A4 Sheet (25 Photos — Default)' },
  { value: '4x6', label: '4×6 Photo Paper (6 Photos)' },
  { value: 'letter', label: 'US Letter (25 Photos)' },
  { value: 'legal', label: 'Legal (35 Photos)' },
  { value: 'a5', label: 'A5 Booklet (12 Photos)' },
  { value: 'b5', label: 'B5 Sheet (20 Photos)' },
  { value: 'a3', label: 'A3 Large (56 Photos)' }
];

const EXAM_PHOTO_PRESETS = [
  {
    id: 'standard',
    label: 'Standard Passport (35×45 mm)',
    shortLabel: 'Standard 35×45',
    width: 413,
    height: 531,
    aspect: '35 / 45',
    maxKb: null,
    defaultDop: false,
    specNote: '35 × 45 mm · 413×531 px (300 DPI)'
  },
  {
    id: 'neet_passport',
    label: 'NEET Passport (35×45 mm · ≤200 KB)',
    shortLabel: 'NEET Passport',
    width: 413,
    height: 531,
    aspect: '35 / 45',
    maxKb: 200,
    defaultDop: true,
    specNote: 'NTA NEET · 35×45 mm · White BG · 10–200 KB'
  },
  {
    id: 'neet_postcard',
    label: 'NEET Postcard (4×6 in · ≤200 KB)',
    shortLabel: 'NEET Postcard 4×6',
    width: 600,
    height: 900,
    aspect: '4 / 6',
    maxKb: 200,
    defaultDop: true,
    specNote: 'NTA NEET Postcard · 4×6 in (600×900 px) · ≤200 KB'
  },
  {
    id: 'ssc',
    label: 'SSC (3.5×4.5 cm · ≤50 KB)',
    shortLabel: 'SSC (≤50 KB)',
    width: 350,
    height: 450,
    aspect: '35 / 45',
    maxKb: 50,
    defaultDop: false,
    specNote: 'SSC CGL/CHSL/GD · 3.5×4.5 cm · 20–50 KB'
  },
  {
    id: 'upsc',
    label: 'UPSC (350×350 px · ≤300 KB)',
    shortLabel: 'UPSC Square',
    width: 350,
    height: 350,
    aspect: '1 / 1',
    maxKb: 300,
    defaultDop: true,
    specNote: 'UPSC · 350×350 px Square · Name & Date · 20–300 KB'
  },
  {
    id: 'rrb',
    label: 'RRB / Railway (35×45 mm · ≤50 KB)',
    shortLabel: 'RRB (≤50 KB)',
    width: 350,
    height: 450,
    aspect: '35 / 45',
    maxKb: 50,
    defaultDop: true,
    specNote: 'Railway RRB · 35×45 mm · 20–50 KB'
  },
  {
    id: 'ibps',
    label: 'IBPS / Banking (200×230 px · ≤50 KB)',
    shortLabel: 'IBPS (≤50 KB)',
    width: 200,
    height: 230,
    aspect: '200 / 230',
    maxKb: 50,
    defaultDop: false,
    specNote: 'IBPS / SBI · 200×230 px · 20–50 KB'
  }
];

const revokeIfBlob = (url) => {
  if (url && typeof url === 'string' && url.startsWith('blob:')) {
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
};

const sanitizeName = (name) =>
  (name || '')
    .replace(/\.(png|jpe?g|pdf)$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const formatDateDDMMYYYY = (isoDate) => {
  if (!isoDate || !isoDate.includes('-')) return isoDate || '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
};

const canvasToBlob = (canvas, mimeType, quality) =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob || null), mimeType, quality);
  });

// Binary-search JPEG quality so exam photos strictly stay <= maxKb at exact pixel dimensions
const encodeCanvasUnderKb = async (canvas, maxKb) => {
  const strictLimit = Math.max(1024, Math.floor(maxKb * 1024) - 256);
  const fullBlob = await canvasToBlob(canvas, 'image/jpeg', 0.94);
  if (!fullBlob || fullBlob.size <= strictLimit) return fullBlob;

  let lo = 0.1;
  let hi = 0.92;
  let best = null;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2;
    const b = await canvasToBlob(canvas, 'image/jpeg', mid);
    if (!b) break;
    if (b.size <= strictLimit) {
      best = b;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best || (await canvasToBlob(canvas, 'image/jpeg', 0.1));
};

export default function PortraitStudio() {
  const [assets, setAssets] = useState([]);
  const [activeAssetId, setActiveAssetId] = useState(null);

  const [mode, setMode] = useState('passport');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [examPresetId, setExamPresetId] = useState('neet_passport');
  const [paperSize, setPaperSize] = useState('a4');
  const [outputName, setOutputName] = useState('');

  // Passport Framing + Optional Indian Exam Name & DOP Strip (100% browser-side)
  const [photoZoom, setPhotoZoom] = useState(100);
  const [photoOffsetX, setPhotoOffsetX] = useState(0);
  const [photoOffsetY, setPhotoOffsetY] = useState(0);
  const [showFaceGuide, setShowFaceGuide] = useState(true);
  const [isDraggingFrame, setIsDraggingFrame] = useState(false);
  const [showNameDate, setShowNameDate] = useState(true);
  const [showDopPrefix, setShowDopPrefix] = useState(true);
  const [candidateName, setCandidateName] = useState('');
  const [photoDate, setPhotoDate] = useState(() => {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}-${mm}-${d.getFullYear()}`;
  });
  const [lastSavedInfo, setLastSavedInfo] = useState('');

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [error, setError] = useState('');

  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const cameraInputRef = useRef(null);
  const passportFrameRef = useRef(null);
  const frameDragRef = useRef(null);

  const API_BASE = (import.meta.env.VITE_API_URL || 'https://prepprint.onrender.com').replace(/\/$/, '');

  const activeExamPreset =
    EXAM_PHOTO_PRESETS.find((p) => p.id === examPresetId) || EXAM_PHOTO_PRESETS[0];

  useEffect(() => {
    fetch(API_BASE).catch(() => {});

    return () => {
      assetsRef.current.forEach((asset) => {
        revokeIfBlob(asset.originalUrl);
        revokeIfBlob(asset.processedUrl);
      });
    };
  }, [API_BASE]);

  const colors = [
    {
      name: 'Transparent',
      value: 'transparent',
      class:
        'bg-gray-200 bg-[url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAAXNSR0IArs4c6QAAACVJREFUKFNjZCASMDKgAoho4M+fP/9x6sQqwCXHqGKUg8jQAAA1qAo0c42n+QAAAABJRU5ErkJggg==")]'
    },
    { name: 'White (NEET/NTA)', value: '#ffffff', class: 'bg-white border-2 border-gray-300' },
    { name: 'Sky Blue', value: '#bae6fd', class: 'bg-sky-200 border border-sky-300' },
    { name: 'Passport Blue', value: '#3b82f6', class: 'bg-blue-500' },
    { name: 'Visa Red', value: '#ef4444', class: 'bg-red-500' },
    { name: 'Studio Grey', value: '#e2e8f0', class: 'bg-slate-200' }
  ];

  const addFiles = useCallback(
    (incomingFiles) => {
      if (!incomingFiles || incomingFiles.length === 0) return;
      setError('');
      setLastSavedInfo('');
      const newAssets = incomingFiles.map((file) => ({
        id: Math.random().toString(36).substring(7),
        file,
        name: file.name,
        originalUrl: URL.createObjectURL(file),
        processedUrl: null,
        usingOriginal: false
      }));

      setAssets((prev) => {
        const updated = [...prev, ...newAssets];
        if (!activeAssetId && updated.length > 0) setActiveAssetId(updated[0].id);
        return updated;
      });
    },
    [activeAssetId]
  );

  const { getRootProps, getInputProps } = useDropzone({
    onDrop: addFiles,
    accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.heic'] }
  });

  const activeAsset = assets.find((a) => a.id === activeAssetId);
  const activeDisplayUrl = activeAsset
    ? activeAsset.processedUrl || (activeAsset.usingOriginal ? activeAsset.originalUrl : null)
    : null;

  // Smooth mouse-wheel zoom inside the exam photo frame
  useEffect(() => {
    const frame = passportFrameRef.current;
    if (!frame || mode !== 'passport' || !activeDisplayUrl) return;
    const onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 6 : -6;
      setPhotoZoom((z) => Math.max(85, Math.min(200, z + delta)));
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  }, [mode, activeDisplayUrl]);

  const resetFraming = () => {
    setPhotoZoom(100);
    setPhotoOffsetX(0);
    setPhotoOffsetY(0);
  };

  const handleFramePointerDown = (e) => {
    if (!passportFrameRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = passportFrameRef.current.getBoundingClientRect();
    setIsDraggingFrame(true);
    frameDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      frameW: Math.max(1, rect.width),
      frameH: Math.max(1, rect.height),
      origX: photoOffsetX,
      origY: photoOffsetY
    };
  };

  const handleFramePointerMove = (e) => {
    const drag = frameDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dxPct = ((e.clientX - drag.startX) / drag.frameW) * 100;
    const dyPct = ((e.clientY - drag.startY) / drag.frameH) * 100;
    setPhotoOffsetX(Math.max(-25, Math.min(25, Math.round(drag.origX + dxPct))));
    setPhotoOffsetY(Math.max(-25, Math.min(25, Math.round(drag.origY + dyPct))));
  };

  const handleFramePointerUp = (e) => {
    if (frameDragRef.current && frameDragRef.current.pointerId === e.pointerId) {
      frameDragRef.current = null;
      setIsDraggingFrame(false);
    }
  };

  const handleSelectExamPreset = (presetId) => {
    const preset = EXAM_PHOTO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setExamPresetId(preset.id);
    setBgColor('#ffffff');
    setShowNameDate(preset.defaultDop);
    setLastSavedInfo('');
  };

  const handleDeleteAsset = (assetToDelete) => {
    revokeIfBlob(assetToDelete.originalUrl);
    revokeIfBlob(assetToDelete.processedUrl);
    setAssets((prev) => {
      const remaining = prev.filter((a) => a.id !== assetToDelete.id);
      if (activeAssetId === assetToDelete.id) {
        setActiveAssetId(remaining.length > 0 ? remaining[0].id : null);
      }
      return remaining;
    });
  };

  const useOriginalPhotoDirectly = () => {
    if (!activeAsset) return;
    setError('');
    setAssets((prev) =>
      prev.map((a) => (a.id === activeAssetId ? { ...a, usingOriginal: true } : a))
    );
  };

  // Browser AI Background Removal Engine
  const processActiveImage = async () => {
    if (!activeAsset || activeAsset.processedUrl) return;

    setIsProcessing(true);
    setError('');
    setProgressPercent(0);
    setProgressText('Waking up AI Engine...');

    try {
      const blob = await removeBackground(activeAsset.file, {
        progress: (key, current, total) => {
          if (key.includes('fetch')) {
            setProgressText('Downloading Secure AI Model (One-time)...');
            setProgressPercent(total > 0 ? Math.round((current / total) * 100) : 0);
          } else {
            setProgressText('Extracting Subject...');
            setProgressPercent(100);
          }
        }
      });

      const resultUrl = URL.createObjectURL(blob);

      setAssets((prev) =>
        prev.map((a) =>
          a.id === activeAssetId ? { ...a, processedUrl: resultUrl, usingOriginal: false } : a
        )
      );
    } catch (err) {
      console.error(err);
      setError('AI background removal failed. You can also click "Use Original Photo" to frame & add DOP directly.');
    } finally {
      setIsProcessing(false);
    }
  };

  const formattedDateLine = photoDate.trim()
    ? showDopPrefix
      ? `DOP: ${photoDate.trim()}`
      : photoDate.trim()
    : '';

  // Render final image at exact exam dimensions + optional Name & DOP strip + strict exam KB ceiling
  const generateCombinedImage = async (mimeType = 'image/png', enforceExamKb = false) => {
    return new Promise((resolve) => {
      if (!activeDisplayUrl) return resolve(null);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const img = new Image();
      img.onload = async () => {
        if (mode === 'passport') {
          const targetW = activeExamPreset.width;
          const targetH = activeExamPreset.height;
          canvas.width = targetW;
          canvas.height = targetH;

          const fillBg = bgColor === 'transparent' ? '#ffffff' : bgColor;
          ctx.fillStyle = fillBg;
          ctx.fillRect(0, 0, targetW, targetH);

          // Cover-fit image into exact exam aspect ratio with user zoom & vertical offset
          const baseScale = Math.max(targetW / img.width, targetH / img.height);
          const finalScale = baseScale * (photoZoom / 100);
          const drawW = img.width * finalScale;
          const drawH = img.height * finalScale;
          const dx = (targetW - drawW) / 2 + (photoOffsetX / 100) * targetW;
          const dy = (targetH - drawH) / 2 + (photoOffsetY / 100) * targetH;

          ctx.drawImage(img, dx, dy, drawW, drawH);

          // Optional Indian Exam Name & DOP Strip (proportional to targetW/targetH)
          const hasName = Boolean(candidateName.trim());
          const hasDate = Boolean(formattedDateLine);
          if (showNameDate && (hasName || hasDate)) {
            const stripH = Math.round(targetH * (hasName && hasDate ? 0.145 : 0.09));
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, targetH - stripH, targetW, stripH);
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = Math.max(1, Math.round(targetW / 200));
            ctx.beginPath();
            ctx.moveTo(0, targetH - stripH);
            ctx.lineTo(targetW, targetH - stripH);
            ctx.stroke();

            ctx.fillStyle = '#0f172a';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const padX = Math.max(12, Math.round(targetW * 0.04));

            if (hasName && hasDate) {
              const nameFontPx = Math.max(11, Math.round(targetW * 0.052));
              const dateFontPx = Math.max(10, Math.round(targetW * 0.044));
              ctx.font = `bold ${nameFontPx}px Arial, sans-serif`;
              ctx.fillText(
                candidateName.trim().toUpperCase(),
                targetW / 2,
                targetH - stripH * 0.67,
                targetW - padX
              );
              ctx.font = `bold ${dateFontPx}px Arial, sans-serif`;
              ctx.fillText(
                formattedDateLine,
                targetW / 2,
                targetH - stripH * 0.28,
                targetW - padX
              );
            } else {
              const singleFontPx = Math.max(11, Math.round(targetW * 0.05));
              ctx.font = `bold ${singleFontPx}px Arial, sans-serif`;
              ctx.fillText(
                (hasName ? candidateName.trim().toUpperCase() : formattedDateLine),
                targetW / 2,
                targetH - stripH / 2,
                targetW - padX
              );
            }
          }
        } else {
          canvas.width = img.width;
          canvas.height = img.height;
          if (bgColor !== 'transparent') {
            ctx.fillStyle = bgColor;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          } else if (mimeType === 'image/jpeg') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          ctx.drawImage(img, 0, 0);
        }

        let blob = null;
        if (mimeType === 'image/jpeg' && enforceExamKb && mode === 'passport' && activeExamPreset.maxKb) {
          blob = await encodeCanvasUnderKb(canvas, activeExamPreset.maxKb);
        } else {
          blob = await canvasToBlob(canvas, mimeType, 0.95);
        }

        canvas.width = 0;
        canvas.height = 0;
        resolve(blob);
      };
      img.onerror = () => resolve(null);
      img.src = activeDisplayUrl;
    });
  };

  const handleDownloadImage = async (format = 'jpg') => {
    const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
    const blob = await generateCombinedImage(mimeType, format === 'jpg');
    if (!blob) return;
    const dlBlob = new Blob([blob], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(dlBlob);
    const link = document.createElement('a');
    link.href = url;
    const origBase = activeAsset.name.replace(/\.[^/.]+$/, '');
    const customBase = sanitizeName(outputName);
    const prefix =
      mode === 'passport'
        ? `PrepPrint_${activeExamPreset.id}`
        : 'PrepPrint_Cutout';
    link.download = `${customBase || `${prefix}_${origBase}`}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    const kb = (blob.size / 1024).toFixed(1);
    setLastSavedInfo(
      mode === 'passport'
        ? `Saved ${activeExamPreset.width}×${activeExamPreset.height} px · ${kb} KB (.${format})`
        : `Saved ${kb} KB (.${format})`
    );
  };

  const handleDownloadSheet = async () => {
    setIsProcessing(true);
    setError('');
    setProgressPercent(0);
    setProgressText(`Compiling ${paperSize.toUpperCase()} PDF Sheet...`);
    const blob = await generateCombinedImage('image/jpeg', false);
    if (!blob) {
      setIsProcessing(false);
      return;
    }

    const formData = new FormData();
    formData.append('file', blob, 'passport.jpg');
    formData.append('paper_size', paperSize);

    try {
      const res = await fetch(`${API_BASE}/api/v1/studio/passport-sheet`, {
        method: 'POST',
        body: formData
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Server is waking up or busy. Please try again.');
      }

      const pdfBlob = await res.blob();
      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = url;
      const origBase = activeAsset.name.replace(/\.[^/.]+$/, '');
      const customBase = sanitizeName(outputName);
      link.download = `${customBase || `PrepPrint_${paperSize.toUpperCase()}_PassportSheet_${origBase}`}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Error generating passport print sheet.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col p-4 md:p-6 pb-24">
      <div className="flex flex-col items-center mb-8 text-center">
        <h2 className="text-3xl font-black text-gray-900 dark:text-white flex items-center justify-center mb-4">
          Pro Cutout &amp; Exam Photo Studio
        </h2>

        <div className="flex bg-gray-200 dark:bg-slate-800 p-1 rounded-xl shadow-inner max-w-sm w-full">
          <button
            type="button"
            onClick={() => {
              setMode('passport');
              setBgColor('#ffffff');
            }}
            className={`flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-bold transition-all ${
              mode === 'passport'
                ? 'bg-white dark:bg-slate-700 shadow text-blue-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <UserSquare2 className="w-4 h-4 mr-2" /> Passport / Exam
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('cutout');
              setBgColor('transparent');
            }}
            className={`flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-bold transition-all ${
              mode === 'cutout'
                ? 'bg-white dark:bg-slate-700 shadow text-blue-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Scissors className="w-4 h-4 mr-2" /> Freeform Cutout
          </button>
        </div>
      </div>

      {error && (
        <p className="text-red-500 text-xs font-bold text-center mb-4 bg-red-50 dark:bg-red-900/20 py-2 px-3 rounded-lg border border-red-200 dark:border-red-800">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Photo Batch Queue */}
        <div className="lg:col-span-3 lg:sticky lg:top-24 flex flex-col bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm max-h-[660px]">
          <div
            {...getRootProps()}
            className="p-4 border-b border-dashed border-gray-300 dark:border-slate-700 bg-blue-50/50 dark:bg-blue-900/10 cursor-pointer hover:bg-blue-50 transition-colors text-center"
          >
            <input {...getInputProps()} />
            <UploadCloud className="w-6 h-6 text-blue-500 mx-auto mb-1" />
            <span className="text-xs font-bold text-blue-600">Upload Photos (Batch)</span>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(Array.from(e.target.files));
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="mx-2 mt-2 py-1.5 px-2.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70 hover:border-blue-400 text-[11px] font-bold text-gray-700 dark:text-gray-200 flex items-center justify-center gap-1.5 transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-blue-500" /> Take Selfie / Photo
          </button>

          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {assets.length === 0 && (
              <p className="text-center text-xs text-gray-400 mt-4 font-bold">No photos uploaded yet.</p>
            )}
            {assets.map((asset) => (
              <div
                key={asset.id}
                onClick={() => setActiveAssetId(asset.id)}
                className={`relative flex items-center p-2 rounded-lg cursor-pointer transition-all ${
                  activeAssetId === asset.id
                    ? 'bg-blue-100 dark:bg-slate-800 ring-2 ring-blue-500'
                    : 'hover:bg-gray-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <img
                  src={asset.processedUrl || asset.originalUrl}
                  className="w-12 h-12 object-cover rounded shadow-sm mr-3 bg-white"
                  alt="thumb"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-gray-700 dark:text-gray-200 truncate">{asset.name}</p>
                  <p className="text-[10px] text-gray-500">
                    {asset.processedUrl ? 'BG Removed' : asset.usingOriginal ? 'Original Ready' : 'Tap to Prepare'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteAsset(asset);
                  }}
                  aria-label="Delete photo"
                  className="p-1 text-red-400 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT COLUMN: Studio Canvas + Controls */}
        <div className="lg:col-span-9 flex flex-col gap-6">
          {!activeAsset ? (
            <div className="flex items-center justify-center h-64 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border-2 border-dashed border-gray-200 dark:border-slate-800 text-gray-400 font-bold">
              Select or drop a photo to begin.
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row gap-6 bg-white dark:bg-slate-900 p-4 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-800">
              <div className="flex-1 flex flex-col items-center justify-center bg-gray-100 dark:bg-slate-950 rounded-xl overflow-hidden relative min-h-[420px] p-4">
                {isProcessing && (
                  <div className="absolute inset-0 bg-white/90 dark:bg-slate-900/90 z-50 flex flex-col items-center justify-center backdrop-blur-md px-8">
                    <Loader2 className="w-12 h-12 text-blue-600 animate-spin mb-6" />
                    <span className="font-bold text-blue-600 tracking-wide text-sm uppercase mb-4 text-center">
                      {progressText}
                    </span>
                    <div className="w-full max-w-xs bg-gray-200 dark:bg-slate-700 rounded-full h-2.5 mb-1 overflow-hidden">
                      <div
                        className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                        style={{ width: `${progressPercent}%` }}
                      ></div>
                    </div>
                    {progressPercent > 0 && (
                      <span className="text-xs text-gray-500 font-bold">{progressPercent}%</span>
                    )}
                  </div>
                )}

                {!activeDisplayUrl ? (
                  <div className="relative w-full h-full flex flex-col items-center justify-center p-6">
                    <img
                      src={activeAsset.originalUrl}
                      className="max-h-[460px] object-contain opacity-50 blur-sm mb-6"
                      alt="Original"
                    />
                    <div className="absolute z-10 flex flex-col items-center gap-3">
                      <button
                        type="button"
                        onClick={processActiveImage}
                        disabled={isProcessing}
                        className="px-7 py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-base rounded-full shadow-2xl transition-transform hover:scale-105 flex items-center gap-2.5"
                      >
                        <Scissors className="w-5 h-5" /> Remove Background (AI)
                      </button>
                      <button
                        type="button"
                        onClick={useOriginalPhotoDirectly}
                        disabled={isProcessing}
                        className="px-5 py-2 bg-white/95 dark:bg-slate-900/95 hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-800 dark:text-gray-100 font-bold text-xs rounded-full shadow-lg border border-gray-300 dark:border-slate-700 transition-colors"
                      >
                        Already clean BG? Skip &amp; Add Name / DOP Directly →
                      </button>
                    </div>
                  </div>
                ) : mode === 'passport' ? (
                  /* Exact Exam Preset Live Frame Preview (Drag to Position + Wheel Zoom + Face Guide) */
                  <div className="flex flex-col items-center">
                    <div
                      ref={passportFrameRef}
                      onPointerDown={handleFramePointerDown}
                      onPointerMove={handleFramePointerMove}
                      onPointerUp={handleFramePointerUp}
                      onPointerCancel={handleFramePointerUp}
                      onDoubleClick={resetFraming}
                      title="Drag to position · Scroll wheel to zoom · Double-click to reset"
                      className={`relative overflow-hidden shadow-2xl border-2 border-gray-300 dark:border-slate-700 rounded-sm select-none touch-none ${
                        isDraggingFrame ? 'cursor-grabbing' : 'cursor-grab'
                      }`}
                      style={{
                        width: activeExamPreset.aspect === '1 / 1' ? '260px' : '250px',
                        aspectRatio: activeExamPreset.aspect,
                        backgroundColor: bgColor === 'transparent' ? '#ffffff' : bgColor
                      }}
                    >
                      <img
                        src={activeDisplayUrl}
                        alt="Exam Photo Preview"
                        draggable={false}
                        className="w-full h-full object-cover select-none pointer-events-none will-change-transform"
                        style={{
                          transform: `translate(${photoOffsetX}%, ${photoOffsetY}%) scale(${photoZoom / 100})`,
                          transformOrigin: 'center center',
                          transition: isDraggingFrame ? 'none' : 'transform 60ms ease-out'
                        }}
                      />

                      {/* Subtle NTA / UPSC Head & Eye Alignment Guide (Preview-only, never exported) */}
                      {showFaceGuide && (
                        <svg
                          viewBox="0 0 100 128"
                          preserveAspectRatio="none"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          <line x1="50" y1="6" x2="50" y2="112" stroke="rgba(37, 99, 235, 0.35)" strokeWidth="0.6" strokeDasharray="2 2" />
                          <line x1="18" y1="45" x2="82" y2="45" stroke="rgba(37, 99, 235, 0.45)" strokeWidth="0.6" strokeDasharray="2 2" />
                          <ellipse cx="50" cy="48" rx="26" ry="33" fill="none" stroke="rgba(37, 99, 235, 0.65)" strokeWidth="0.9" strokeDasharray="3 2" />
                          <path d="M 14 106 Q 50 86 86 106" fill="none" stroke="rgba(37, 99, 235, 0.45)" strokeWidth="0.8" strokeDasharray="3 2" />
                        </svg>
                      )}

                      {showNameDate && (candidateName.trim() || formattedDateLine) && (
                        <div className="absolute bottom-0 inset-x-0 bg-white border-t border-gray-300 py-1.5 px-2 text-center leading-tight pointer-events-none">
                          {candidateName.trim() && (
                            <p className="text-[11px] font-black text-slate-900 uppercase truncate">
                              {candidateName.trim()}
                            </p>
                          )}
                          {formattedDateLine && (
                            <p className="text-[10px] font-bold text-slate-800">{formattedDateLine}</p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Quick Frame Controls: Guide Toggle + Reset + Live Spec Pass */}
                    <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2.5">
                      <button
                        type="button"
                        onClick={() => setShowFaceGuide((v) => !v)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border flex items-center gap-1 transition-colors ${
                          showFaceGuide
                            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                            : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border-gray-200 dark:border-slate-700'
                        }`}
                      >
                        {showFaceGuide ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        Face Guide {showFaceGuide ? 'On' : 'Off'}
                      </button>
                      {(photoZoom !== 100 || photoOffsetX !== 0 || photoOffsetY !== 0) && (
                        <button
                          type="button"
                          onClick={resetFraming}
                          className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-slate-700 hover:border-blue-400 flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" /> Reset
                        </button>
                      )}
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        {activeExamPreset.width}×{activeExamPreset.height}px
                        {activeExamPreset.maxKb ? ` · ≤${activeExamPreset.maxKb} KB` : ''}
                      </span>
                    </div>

                    <span className="text-[11px] text-gray-500 dark:text-slate-400 mt-1.5 text-center">
                      Drag photo to align · Scroll wheel to zoom · {activeExamPreset.specNote}
                    </span>
                    {!activeAsset.processedUrl && (
                      <button
                        type="button"
                        onClick={processActiveImage}
                        disabled={isProcessing}
                        className="mt-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 text-[11px] font-bold border border-blue-200 dark:border-blue-800 hover:bg-blue-100 flex items-center gap-1"
                      >
                        <Scissors className="w-3 h-3" /> Remove Background with AI
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    className="relative flex items-center justify-center w-full h-full min-h-[380px] transition-colors duration-300 rounded-lg overflow-hidden"
                    style={{ backgroundColor: bgColor === 'transparent' ? 'transparent' : bgColor }}
                  >
                    {bgColor === 'transparent' && (
                      <div className="absolute inset-0 opacity-20 bg-[url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAAXNSR0IArs4c6QAAACVJREFUKFNjZCASMDKgAoho4M+fP/9x6sQqwCXHqGKUg8jQAAA1qAo0c42n+QAAAABJRU5ErkJggg==')]"></div>
                    )}
                    <img
                      src={activeDisplayUrl}
                      className="max-h-[480px] object-contain relative z-10 drop-shadow-xl"
                      alt="Cutout"
                    />
                  </div>
                )}
              </div>

              {/* Right Controls Panel */}
              <div className="w-full lg:w-80 flex flex-col gap-4">
                {/* 1-Tap Indian Exam Presets */}
                {mode === 'passport' && (
                  <div className={!activeDisplayUrl ? 'opacity-30 pointer-events-none' : ''}>
                    <h3 className="text-xs font-black text-gray-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-blue-500" /> Exam Photo Preset
                    </h3>
                    <div className="grid grid-cols-2 gap-1.5">
                      {EXAM_PHOTO_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectExamPreset(preset.id)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border text-left transition-all truncate ${
                            examPresetId === preset.id
                              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                              : 'bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-700 hover:border-blue-400'
                          }`}
                          title={preset.label}
                        >
                          {preset.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className={!activeDisplayUrl ? 'opacity-30 pointer-events-none' : ''}>
                  <h3 className="text-xs font-black text-gray-500 uppercase tracking-wider mb-2">
                    Background Color
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {colors.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        title={c.name}
                        onClick={() => setBgColor(c.value)}
                        className={`w-8 h-8 rounded-full transition-transform ${c.class} ${
                          bgColor === c.value ? 'ring-4 ring-blue-500 scale-110' : 'hover:scale-110 shadow-sm'
                        }`}
                      />
                    ))}
                    <label
                      title="Pick custom color"
                      className="w-8 h-8 rounded-full border-2 border-dashed border-gray-400 flex items-center justify-center text-[10px] font-bold text-gray-500 cursor-pointer hover:border-blue-500"
                    >
                      +
                      <input
                        type="color"
                        value={bgColor === 'transparent' ? '#ffffff' : bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {/* Passport Framing + Indian Exam Name & DOP Strip */}
                {mode === 'passport' && (
                  <div
                    className={`space-y-3 pt-3 border-t border-gray-200 dark:border-slate-700 ${
                      !activeDisplayUrl ? 'opacity-30 pointer-events-none' : ''
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300">
                        <span className="flex items-center gap-1">
                          <ZoomIn className="w-3.5 h-3.5 text-blue-500" /> Framing Zoom
                        </span>
                        <span>{photoZoom}%</span>
                      </div>
                      <input
                        type="range"
                        min="85"
                        max="200"
                        value={photoZoom}
                        onChange={(e) => setPhotoZoom(Number(e.target.value))}
                        className="w-full h-1.5 bg-gray-200 dark:bg-slate-700 rounded-lg accent-blue-600 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300">
                        <span>Position (Left / Right)</span>
                        <span className="tabular-nums">{photoOffsetX > 0 ? `+${photoOffsetX}%` : `${photoOffsetX}%`}</span>
                      </div>
                      <input
                        type="range"
                        min="-25"
                        max="25"
                        value={photoOffsetX}
                        onChange={(e) => setPhotoOffsetX(Number(e.target.value))}
                        className="w-full h-1.5 bg-gray-200 dark:bg-slate-700 rounded-lg accent-blue-600 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300">
                        <span>Head Position (Up / Down)</span>
                        <span className="tabular-nums">{photoOffsetY > 0 ? `+${photoOffsetY}%` : `${photoOffsetY}%`}</span>
                      </div>
                      <input
                        type="range"
                        min="-25"
                        max="25"
                        value={photoOffsetY}
                        onChange={(e) => setPhotoOffsetY(Number(e.target.value))}
                        className="w-full h-1.5 bg-gray-200 dark:bg-slate-700 rounded-lg accent-blue-600 cursor-pointer"
                      />
                    </div>

                    <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/50 space-y-2">
                      <label className="flex items-center justify-between cursor-pointer">
                        <span className="text-xs font-bold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                          <Type className="w-3.5 h-3.5" /> Name &amp; Date of Photo (DOP)
                        </span>
                        <input
                          type="checkbox"
                          checked={showNameDate}
                          onChange={(e) => setShowNameDate(e.target.checked)}
                          className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                        />
                      </label>
                      {showNameDate && (
                        <div className="space-y-1.5 pt-1">
                          <input
                            type="text"
                            value={candidateName}
                            onChange={(e) => setCandidateName(e.target.value)}
                            placeholder="Candidate Full Name"
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 rounded-lg text-gray-900 dark:text-white outline-none focus:border-blue-500"
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={photoDate}
                              onChange={(e) => setPhotoDate(e.target.value)}
                              placeholder="DD-MM-YYYY"
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 rounded-lg text-gray-900 dark:text-white outline-none focus:border-blue-500"
                            />
                            <input
                              type="date"
                              title="Pick date from calendar"
                              onChange={(e) => {
                                if (e.target.value) setPhotoDate(formatDateDDMMYYYY(e.target.value));
                              }}
                              className="w-9 px-1 py-1 text-xs bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 rounded-lg text-gray-700 dark:text-gray-200 cursor-pointer"
                            />
                          </div>
                          <label className="flex items-center gap-2 text-[11px] font-semibold text-blue-800 dark:text-blue-300 cursor-pointer pt-0.5">
                            <input
                              type="checkbox"
                              checked={showDopPrefix}
                              onChange={(e) => setShowDopPrefix(e.target.checked)}
                              className="w-3.5 h-3.5 accent-blue-600 rounded cursor-pointer"
                            />
                            <span>Add &ldquo;DOP:&rdquo; prefix before date</span>
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Export & Print Controls */}
                <div
                  className={`pt-3 border-t border-gray-200 dark:border-slate-700 flex flex-col gap-2.5 ${
                    !activeDisplayUrl ? 'opacity-30 pointer-events-none' : ''
                  }`}
                >
                  <div className="flex items-center bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                    <input
                      type="text"
                      value={outputName}
                      onChange={(e) => setOutputName(e.target.value)}
                      placeholder={
                        mode === 'passport'
                          ? `PrepPrint_${activeExamPreset.id}`
                          : 'PrepPrint_Cutout'
                      }
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadImage('jpg')}
                      className="py-2.5 px-2 bg-gray-900 dark:bg-white dark:text-gray-900 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 hover:opacity-90"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {mode === 'passport' && activeExamPreset.maxKb
                          ? `JPG (≤${activeExamPreset.maxKb} KB)`
                          : 'Save JPG'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadImage('png')}
                      className="py-2.5 px-2 bg-gray-100 dark:bg-slate-800 border border-gray-300 dark:border-slate-700 text-gray-800 dark:text-gray-200 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 hover:bg-gray-200 dark:hover:bg-slate-700"
                    >
                      <Download className="w-4 h-4 shrink-0" /> Save PNG
                    </button>
                  </div>

                  {lastSavedInfo && (
                    <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> {lastSavedInfo}
                    </p>
                  )}

                  {mode === 'passport' && (
                    <>
                      <div className="pt-1">
                        <label className="block text-[11px] font-black text-gray-500 uppercase tracking-wider mb-1">
                          Print Paper Size (35×45 mm Grid)
                        </label>
                        <select
                          value={paperSize}
                          onChange={(e) => setPaperSize(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-bold bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg text-gray-800 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          {SHEET_SIZES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={handleDownloadSheet}
                        className="w-full py-3 bg-green-600 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-green-700 shadow-md"
                      >
                        <Printer className="w-5 h-5" /> Export {paperSize.toUpperCase()} Sheet
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}