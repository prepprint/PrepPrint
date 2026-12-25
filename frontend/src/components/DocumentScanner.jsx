import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { Stage, Layer, Image as KonvaImage, Rect, Transformer } from 'react-konva';
import useImage from 'use-image';
import {
  UploadCloud, Crop, Image as ImageIcon, Check,
  Trash2, SlidersHorizontal, RotateCw,
  ZoomIn, ZoomOut, Maximize, MousePointer2, LayoutDashboard, Loader2,
  CopyPlus, LayoutTemplate, Undo2, Download, Copy, CreditCard, AlertCircle,
  Camera, ChevronUp, ChevronDown
} from 'lucide-react';

const PAPER_SIZES = {
  a4: { label: 'A4 (210 × 297 mm)', w: 595.28, h: 841.89 },
  letter: { label: 'US Letter (8.5 × 11 in)', w: 612.0, h: 792.0 },
  legal: { label: 'Legal (8.5 × 14 in)', w: 612.0, h: 1008.0 },
  a5: { label: 'A5 (148 × 210 mm)', w: 419.53, h: 595.28 },
  b5: { label: 'B5 (176 × 250 mm)', w: 498.90, h: 708.66 },
  a3: { label: 'A3 (297 × 420 mm)', w: 841.89, h: 1190.55 }
};

const DraggableAsset = ({ shapeProps, isSelected, onSelect, onChange }) => {
  const shapeRef = useRef();
  const trRef = useRef();
  const [image] = useImage(shapeProps.url);

  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current]);
      trRef.current.getLayer().batchDraw();
    }
  }, [isSelected]);

  return (
    <React.Fragment>
      <KonvaImage
        onClick={onSelect}
        onTap={onSelect}
        ref={shapeRef}
        {...shapeProps}
        image={image}
        draggable
        onDragEnd={(e) => {
          onChange({ ...shapeProps, x: e.target.x(), y: e.target.y() });
        }}
        onTransformEnd={() => {
          const node = shapeRef.current;
          const scaleX = node.scaleX();
          const scaleY = node.scaleY();
          node.scaleX(1);
          node.scaleY(1);
          onChange({
            ...shapeProps,
            x: node.x(),
            y: node.y(),
            width: Math.max(5, node.width() * scaleX),
            height: Math.max(5, node.height() * scaleY),
            rotation: node.rotation()
          });
        }}
      />
      {isSelected && (
        <Transformer
          ref={trRef}
          boundBoxFunc={(oldBox, newBox) => (newBox.width < 20 || newBox.height < 20 ? oldBox : newBox)}
        />
      )}
    </React.Fragment>
  );
};

const processPixelMatrix = (imgSrc, adjs) => {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);

      // Illumination-flattening Document Cleaner mode (pure #FFFFFF background + crisp ink)
      if ((adjs.paperClean || 0) > 0) {
        ctx.drawImage(img, 0, 0, w, h);

        const bgW = Math.max(8, Math.min(48, Math.round(w / 14)));
        const bgH = Math.max(8, Math.min(48, Math.round(h / 14)));
        const smallCanvas = document.createElement('canvas');
        smallCanvas.width = bgW;
        smallCanvas.height = bgH;
        const smallCtx = smallCanvas.getContext('2d', { willReadFrequently: true });
        smallCtx.drawImage(canvas, 0, 0, bgW, bgH);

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

        const imageData = ctx.getImageData(0, 0, w, h);
        const bgData = bgCtx.getImageData(0, 0, w, h).data;
        const px = imageData.data;

        const paperClean = Math.max(0, Math.min(100, adjs.paperClean || 58));
        const inkDarkness = Math.max(0, Math.min(100, adjs.inkDarkness ?? 65));
        const pureBlack = Boolean(adjs.pureBlack) || (adjs.grayscale || 0) >= 50;

        const whitePoint = 248 - paperClean * 0.92;
        const softBand = 28;
        const darkGamma = 1 + (inkDarkness / 100) * 1.9;

        for (let i = 0; i < px.length; i += 4) {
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
            const t = Math.max(0, Math.min(1, (whitePoint - lum) / softBand));
            const inkWeight = t * t * (3 - 2 * t);
            if (pureBlack) {
              const gray = 255 * Math.pow(lum / 255, darkGamma * 1.15);
              const finalGray = Math.round(255 - inkWeight * (255 - gray));
              px[i] = finalGray;
              px[i + 1] = finalGray;
              px[i + 2] = finalGray;
            } else {
              const dr = 255 * Math.pow(nr / 255, darkGamma);
              const dg = 255 * Math.pow(ng / 255, darkGamma);
              const db = 255 * Math.pow(nb / 255, darkGamma);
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

        ctx.putImageData(imageData, 0, 0);
        smallCanvas.width = 0; smallCanvas.height = 0;
        bgCanvas.width = 0; bgCanvas.height = 0;
        const outUrl = canvas.toDataURL('image/jpeg', 0.92);
        canvas.width = 0; canvas.height = 0;
        resolve(outUrl);
        return;
      }

      ctx.filter = `brightness(${adjs.brightness}%) contrast(${adjs.contrast}%) saturate(${adjs.saturation}%) grayscale(${adjs.grayscale}%)`;
      ctx.drawImage(img, 0, 0, w, h);

      if (adjs.shadowRemoval > 0 || adjs.sharpness > 0) {
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;
        const shadowBoost = 1 + adjs.shadowRemoval / 100;

        for (let i = 0; i < data.length; i += 4) {
          if (adjs.shadowRemoval > 0) {
            const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
            if (avg > 180 && avg < 250) {
              data[i] = Math.min(255, data[i] * shadowBoost);
              data[i + 1] = Math.min(255, data[i + 1] * shadowBoost);
              data[i + 2] = Math.min(255, data[i + 2] * shadowBoost);
            }
          }
          if (adjs.sharpness > 0) {
            const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
            if (avg < 100) {
              const harden = 1 - adjs.sharpness / 200;
              data[i] *= harden;
              data[i + 1] *= harden;
              data[i + 2] *= harden;
            }
          }
        }
        ctx.putImageData(imageData, 0, 0);
      }
      const outUrl = canvas.toDataURL('image/jpeg', 0.92);
      canvas.width = 0; canvas.height = 0;
      resolve(outUrl);
    };
    img.src = imgSrc;
  });
};

const clientFallbackCrop = (imgSrc, corners) => {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const xs = corners.map((c) => c.x);
      const ys = corners.map((c) => c.y);
      const minX = (Math.min(...xs) / 100) * img.width;
      const maxX = (Math.max(...xs) / 100) * img.width;
      const minY = (Math.min(...ys) / 100) * img.height;
      const maxY = (Math.max(...ys) / 100) * img.height;
      const cropWidth = Math.max(10, maxX - minX);
      const cropHeight = Math.max(10, maxY - minY);

      canvas.width = cropWidth;
      canvas.height = cropHeight;
      ctx.drawImage(img, minX, minY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
      resolve(canvas.toDataURL('image/jpeg', 0.95));
    };
    img.src = imgSrc;
  });
};

const revokeIfBlob = (url) => {
  if (url && typeof url === 'string' && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
};

const sanitizeExportName = (name) =>
  (name || '')
    .replace(/\.(pdf|zip)$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export default function DocumentScanner() {
  const [assets, setAssets] = useState([]);
  const [activeAssetId, setActiveAssetId] = useState(null);

  const [isUploading, setIsUploading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanningCanvas, setIsPanningCanvas] = useState(false);
  const [paperSize, setPaperSize] = useState('a4');
  const [exportName, setExportName] = useState('');

  const [globalMode, setGlobalMode] = useState('scanner');
  const [activeTab, setActiveTab] = useState('crop');

  const containerRef = useRef(null);
  const canvasViewportRef = useRef(null);
  const viewTransformRef = useRef({ zoom: 100, x: 0, y: 0 });
  const canvasPanDragRef = useRef(null);
  const stageRef = useRef(null);
  const cameraInputRef = useRef(null);
  const assetsRef = useRef(assets);
  assetsRef.current = assets;

  const API_BASE = (import.meta.env.VITE_API_URL || 'https://prepprint.onrender.com').replace(/\/$/, '');

  const defaultCorners = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const [corners, setCorners] = useState(defaultCorners);
  const [draggingPoint, setDraggingPoint] = useState(null);
  const [magnifier, setMagnifier] = useState({
    show: false,
    x: 0,
    y: 0,
    bgW: 0,
    bgH: 0,
    bgPosX: 0,
    bgPosY: 0,
    label: ''
  });

  const defaultAdjustments = { brightness: 100, contrast: 100, saturation: 100, grayscale: 0, sharpness: 0, shadowRemoval: 0, paperClean: 0, inkDarkness: 65, pureBlack: false };
  const [splitPos, setSplitPos] = useState(50);
  const [isDraggingSplitter, setIsDraggingSplitter] = useState(false);

  const [canvasObjects, setCanvasObjects] = useState([]);
  const [selectedObjectId, setSelectedObjectId] = useState(null);

  const selectedPaper = PAPER_SIZES[paperSize] || PAPER_SIZES.a4;
  const stageW = Math.round(selectedPaper.w);
  const stageH = Math.round(selectedPaper.h);

  useEffect(() => {
    fetch(API_BASE).catch(() => {});

    if (!window.pdfjsLib) {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.onload = () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      };
      document.body.appendChild(script);
    }

    return () => {
      assetsRef.current.forEach((a) => {
        revokeIfBlob(a.previewUrl);
        revokeIfBlob(a.croppedUrl);
        revokeIfBlob(a.processedUrl);
      });
    };
  }, [API_BASE]);

  const applyCanvasTransform = useCallback((nextZoom, nextX = 0, nextY = 0) => {
    const clampedZoom = Math.max(50, Math.min(400, Math.round(nextZoom)));
    const finalX = clampedZoom <= 100 ? 0 : nextX;
    const finalY = clampedZoom <= 100 ? 0 : nextY;
    viewTransformRef.current = { zoom: clampedZoom, x: finalX, y: finalY };
    setZoom(clampedZoom);
    setPan({ x: finalX, y: finalY });
  }, []);

  // Cursor-anchored mouse-wheel zoom on center canvas viewport
  useEffect(() => {
    const vp = canvasViewportRef.current;
    if (!vp) return;
    const onWheel = (e) => {
      e.preventDefault();
      const { zoom: oldZoom, x: oldX, y: oldY } = viewTransformRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = Math.max(50, Math.min(400, Math.round(oldZoom * factor)));
      if (nextZoom <= 100) {
        applyCanvasTransform(nextZoom, 0, 0);
        return;
      }
      const rect = vp.getBoundingClientRect();
      const px = e.clientX - rect.left - rect.width / 2;
      const py = e.clientY - rect.top - rect.height / 2;
      const ratio = nextZoom / oldZoom;
      const newX = px - (px - oldX) * ratio;
      const newY = py - (py - oldY) * ratio;
      applyCanvasTransform(nextZoom, newX, newY);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [assets.length, globalMode, applyCanvasTransform]);

  useEffect(() => {
    if (activeAssetId) {
      const asset = assets.find((a) => a.id === activeAssetId);
      if (asset && asset.corners) setCorners(asset.corners);
    }
  }, [activeAssetId, assets]);

  const onDrop = useCallback(async (acceptedFiles) => {
    setIsUploading(true);
    setError('');
    try {
      for (const file of acceptedFiles) {
        const isPdf = file.type === 'application/pdf';
        if (isPdf && window.pdfjsLib) {
          const arrayBuffer = await file.arrayBuffer();
          const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const viewport = page.getViewport({ scale: 1.5 });
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;

            const previewUrl = canvas.toDataURL('image/jpeg', 0.85);
            setAssets((prev) => {
              const newAssets = [
                ...prev,
                {
                  id: Math.random().toString(36).substring(7),
                  file,
                  previewUrl,
                  processedUrl: previewUrl,
                  croppedUrl: null,
                  corners: defaultCorners,
                  adjustments: { ...defaultAdjustments },
                  name: `Page ${pageNum}`
                }
              ];
              if (prev.length === 0 && pageNum === 1) setTimeout(() => setActiveAssetId(newAssets[0].id), 0);
              return newAssets;
            });
          }
        } else {
          const previewUrl = URL.createObjectURL(file);
          setAssets((prev) => {
            const newAssets = [
              ...prev,
              {
                id: Math.random().toString(36).substring(7),
                file,
                previewUrl,
                processedUrl: previewUrl,
                croppedUrl: null,
                corners: defaultCorners,
                adjustments: { ...defaultAdjustments },
                name: file.name
              }
            ];
            if (prev.length === 0) setTimeout(() => setActiveAssetId(newAssets[0].id), 0);
            return newAssets;
          });
        }
      }
    } catch (err) {
      console.error(err);
      setError('Could not read one or more uploaded files.');
    } finally {
      setIsUploading(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    noClick: assets.length > 0,
    accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.webp'], 'application/pdf': ['.pdf'] }
  });

  const activeAsset = assets.find((a) => a.id === activeAssetId);

  const applyPresetLayout = (type) => {
    let newCorners = defaultCorners;
    if (type === 'id') newCorners = [{ x: 15, y: 30 }, { x: 85, y: 30 }, { x: 85, y: 70 }, { x: 15, y: 70 }];
    if (type === 'passport') newCorners = [{ x: 25, y: 15 }, { x: 75, y: 15 }, { x: 75, y: 85 }, { x: 25, y: 85 }];
    if (type === 'full') newCorners = defaultCorners;

    setCorners(newCorners);
    setAssets((prev) => prev.map((a) => (a.id === activeAssetId ? { ...a, corners: newCorners } : a)));
  };

  const handleAutoDetect = async () => {
    if (!activeAsset) return;
    setIsProcessing(true);
    setError('');
    try {
      const blob = await fetch(activeAsset.previewUrl).then((r) => r.blob());
      const fd = new FormData();
      fd.append('file', blob, 'image.jpg');
      const res = await fetch(`${API_BASE}/api/v1/scan/detect-corners`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error('Auto-detect unavailable (server may be waking up). Adjust corners manually or retry.');
      const data = await res.json();
      if (data.corners) {
        setCorners(data.corners);
        setAssets((prev) => prev.map((a) => (a.id === activeAssetId ? { ...a, corners: data.corners } : a)));
      }
    } catch (err) {
      console.error(err);
      setError(err.message || 'Auto-detect failed. Please drag the corners manually.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRotate = () => {
    if (!activeAsset) return;
    setIsProcessing(true);
    setError('');
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d');
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((90 * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      const rotatedUrl = canvas.toDataURL('image/jpeg', 0.92);
      revokeIfBlob(activeAsset.previewUrl);
      revokeIfBlob(activeAsset.croppedUrl);
      setAssets((prev) =>
        prev.map((a) =>
          a.id === activeAssetId
            ? { ...a, previewUrl: rotatedUrl, processedUrl: rotatedUrl, croppedUrl: null, corners: defaultCorners }
            : a
        )
      );
      setCorners(defaultCorners);
      setIsProcessing(false);
    };
    img.src = activeAsset.previewUrl;
  };

  const handleApplyCrop = async () => {
    if (!activeAsset) return;
    setIsProcessing(true);
    setError('');

    let croppedResult = null;
    try {
      const blob = await fetch(activeAsset.previewUrl).then((r) => r.blob());
      const fd = new FormData();
      fd.append('file', blob, 'scan.jpg');
      fd.append('corners', JSON.stringify(corners));
      fd.append('filter_mode', 'original');

      const res = await fetch(`${API_BASE}/api/v1/scan/process`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error('Backend perspective warp unavailable');
      const warpedBlob = await res.blob();
      croppedResult = URL.createObjectURL(warpedBlob);
    } catch (err) {
      console.warn('Falling back to instant client-side crop:', err);
      croppedResult = await clientFallbackCrop(activeAsset.previewUrl, corners);
    }

    revokeIfBlob(activeAsset.croppedUrl);
    setAssets((prev) =>
      prev.map((a) => (a.id === activeAssetId ? { ...a, croppedUrl: croppedResult, processedUrl: croppedResult } : a))
    );
    setIsProcessing(false);
    setActiveTab('filters');
    applyRealTimeFilters(activeAsset.adjustments, activeAssetId, croppedResult);
  };

  const applyRealTimeFilters = async (newAdjustments, assetIdToUpdate = activeAssetId, cropSource = activeAsset?.croppedUrl) => {
    if (!cropSource) return;
    setAssets((prev) => prev.map((a) => (a.id === assetIdToUpdate ? { ...a, adjustments: newAdjustments } : a)));
    const filteredResult = await processPixelMatrix(cropSource, newAdjustments);
    setAssets((prev) => prev.map((a) => (a.id === assetIdToUpdate ? { ...a, processedUrl: filteredResult } : a)));
  };

  const applyProFilter = (filterName) => {
    let adjs = { ...defaultAdjustments };
    if (filterName === 'Pure White Clean') adjs = { ...defaultAdjustments, paperClean: 58, inkDarkness: 65, pureBlack: false };
    if (filterName === 'Pure Black Clean') adjs = { ...defaultAdjustments, paperClean: 64, inkDarkness: 80, pureBlack: true, grayscale: 100 };
    if (filterName === 'Text Clear (OCR)') adjs = { ...defaultAdjustments, brightness: 120, contrast: 180, saturation: 100, grayscale: 100, sharpness: 100, shadowRemoval: 80 };
    if (filterName === 'Magic Color') adjs = { ...defaultAdjustments, brightness: 110, contrast: 130, saturation: 140, grayscale: 0, sharpness: 20, shadowRemoval: 40 };
    if (filterName === 'B&W Scan') adjs = { ...defaultAdjustments, brightness: 105, contrast: 150, saturation: 100, grayscale: 100, sharpness: 50, shadowRemoval: 0 };

    applyRealTimeFilters(adjs);
  };

  const resetEnhancements = () => {
    if (!activeAsset || !activeAsset.croppedUrl) return;
    setAssets((prev) =>
      prev.map((a) => (a.id === activeAssetId ? { ...a, adjustments: { ...defaultAdjustments }, processedUrl: a.croppedUrl } : a))
    );
  };

  const handleApplyToAll = async () => {
    if (!activeAsset) return;
    setIsProcessing(true);
    const adjustmentsToCopy = activeAsset.adjustments;

    try {
      const updatedAssets = await Promise.all(
        assets.map(async (asset) => {
          if (asset.id === activeAssetId) return asset;
          const sourceImage = asset.croppedUrl || asset.previewUrl;
          const filteredResult = await processPixelMatrix(sourceImage, adjustmentsToCopy);
          return { ...asset, adjustments: { ...adjustmentsToCopy }, processedUrl: filteredResult };
        })
      );
      setAssets(updatedAssets);
    } catch (err) {
      console.error(err);
      setError('Failed to apply filters to all pages.');
    } finally {
      setIsProcessing(false);
    }
  };

  const CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'];

  const updateMagnifierAt = (index, clientX, clientY) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    const newCorners = [...corners];
    newCorners[index] = { x: xPct, y: yPct };
    setCorners(newCorners);

    // True 3.5x pixel-accurate loupe, flipping below finger if near top edge
    const loupeSize = 128;
    const half = loupeSize / 2;
    const magScale = 3.5;
    const localX = (xPct / 100) * rect.width;
    const localY = (yPct / 100) * rect.height;
    const bgW = rect.width * magScale;
    const bgH = rect.height * magScale;
    const bgPosX = -(localX * magScale - half);
    const bgPosY = -(localY * magScale - half);

    const clampedX = Math.max(half + 12, Math.min(window.innerWidth - half - 12, clientX));
    const preferTopY = clientY - 105;
    const finalY = preferTopY < half + 12 ? Math.min(window.innerHeight - half - 12, clientY + 105) : preferTopY;

    setMagnifier({
      show: true,
      x: clampedX,
      y: finalY,
      bgW,
      bgH,
      bgPosX,
      bgPosY,
      label: CORNER_LABELS[index] || ''
    });
  };

  const handlePointerDown = (index) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingPoint(index);
    updateMagnifierAt(index, e.clientX, e.clientY);
  };

  const handlePointerMove = (e) => {
    if (draggingPoint === null || !containerRef.current || !activeAsset) return;
    updateMagnifierAt(draggingPoint, e.clientX, e.clientY);
  };

  const handleCanvasPanStart = (e) => {
    if (draggingPoint !== null || isDraggingSplitter) return;
    if (viewTransformRef.current.zoom <= 100) return;
    if (e.target.closest('button') || e.target.closest('circle')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanningCanvas(true);
    canvasPanDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: viewTransformRef.current.x,
      originY: viewTransformRef.current.y
    };
  };

  const handleCanvasPanMove = (e) => {
    const drag = canvasPanDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    applyCanvasTransform(viewTransformRef.current.zoom, drag.originX + dx, drag.originY + dy);
  };

  const handleCanvasPanEnd = (e) => {
    if (canvasPanDragRef.current && canvasPanDragRef.current.pointerId === e.pointerId) {
      canvasPanDragRef.current = null;
      setIsPanningCanvas(false);
    }
  };

  const handlePointerUp = () => {
    if (draggingPoint !== null) {
      setAssets((prev) => prev.map((a) => (a.id === activeAssetId ? { ...a, corners } : a)));
      setDraggingPoint(null);
      setMagnifier((prev) => ({ ...prev, show: false }));
    }
  };

  const handleDeleteAsset = (assetToDelete) => {
    revokeIfBlob(assetToDelete.previewUrl);
    revokeIfBlob(assetToDelete.croppedUrl);
    revokeIfBlob(assetToDelete.processedUrl);
    const newAssets = assets.filter((a) => a.id !== assetToDelete.id);
    setAssets(newAssets);
    if (activeAssetId === assetToDelete.id) {
      setActiveAssetId(newAssets.length > 0 ? newAssets[0].id : null);
    }
  };

  const handleAddToCanvas = (asset) => {
    const targetUrl = asset.processedUrl || asset.previewUrl;
    const newObj = { id: Math.random().toString(36).substring(7), url: targetUrl, x: 50, y: 50, width: 300, height: 200, rotation: 0 };
    setCanvasObjects((prev) => [...prev, newObj]);
    setGlobalMode('a4_builder');
  };

  const moveAsset = (index, direction) => {
    setAssets((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const applyCanvasPreset = (preset) => {
    if (canvasObjects.length === 0) return;
    const pad = 24;
    if (preset === 'center' && selectedObjectId) {
      setCanvasObjects((prev) =>
        prev.map((obj) =>
          obj.id === selectedObjectId
            ? { ...obj, x: (stageW - obj.width) / 2, y: (stageH - obj.height) / 2, rotation: 0 }
            : obj
        )
      );
    } else if (preset === 'fit' && selectedObjectId) {
      setCanvasObjects((prev) =>
        prev.map((obj) => {
          if (obj.id !== selectedObjectId) return obj;
          const ratio = obj.width / Math.max(1, obj.height);
          const maxW = stageW - pad * 2;
          const maxH = stageH - pad * 2;
          let w = maxW;
          let h = w / ratio;
          if (h > maxH) {
            h = maxH;
            w = h * ratio;
          }
          return { ...obj, x: (stageW - w) / 2, y: (stageH - h) / 2, width: w, height: h, rotation: 0 };
        })
      );
    } else if (preset === 'stack') {
      const gap = 16;
      const count = canvasObjects.length;
      const slotH = Math.max(80, (stageH - pad * 2 - gap * (count - 1)) / count);
      const maxW = stageW - pad * 2;
      setCanvasObjects((prev) =>
        prev.map((obj, idx) => {
          const ratio = obj.width / Math.max(1, obj.height);
          let h = slotH;
          let w = h * ratio;
          if (w > maxW) {
            w = maxW;
            h = w / ratio;
          }
          return {
            ...obj,
            x: (stageW - w) / 2,
            y: pad + idx * (slotH + gap) + (slotH - h) / 2,
            width: w,
            height: h,
            rotation: 0
          };
        })
      );
    }
  };

  const handleExportCanvasPDF = async () => {
    if (!stageRef.current || canvasObjects.length === 0) return;
    setIsProcessing(true);
    setError('');
    setSelectedObjectId(null);

    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    try {
      const dataUrl = stageRef.current.toDataURL({ pixelRatio: 2, mimeType: 'image/jpeg', quality: 0.95 });
      const res = await fetch(dataUrl);
      const imgBytes = await res.arrayBuffer();

      const pdfDoc = await PDFDocument.create();
      const image = await pdfDoc.embedJpg(imgBytes);
      const page = pdfDoc.addPage([selectedPaper.w, selectedPaper.h]);
      page.drawImage(image, { x: 0, y: 0, width: selectedPaper.w, height: selectedPaper.h });

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const cleaned = sanitizeExportName(exportName);
      link.download = cleaned ? `${cleaned}.pdf` : `PrepPrint_${paperSize.toUpperCase()}_Canvas.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      console.error(err);
      setError('Failed to export canvas PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExportZip = async () => {
    if (assets.length === 0) return;
    setIsProcessing(true);
    setError('');
    try {
      const zip = new JSZip();
      const folder = zip.folder('PrepPrint_Scans');
      for (let i = 0; i < assets.length; i++) {
        const targetUrl = assets[i].processedUrl || assets[i].previewUrl;
        const res = await fetch(targetUrl);
        const blob = await res.blob();
        folder.file(`PrepPrint_Page_${i + 1}.jpg`, blob);
      }
      const content = await zip.generateAsync({ type: 'blob' });
      const cleaned = sanitizeExportName(exportName);
      saveAs(content, cleaned ? `${cleaned}.zip` : `PrepPrint_Pro_Scans.zip`);
    } catch (err) {
      console.error(err);
      setError('Failed to create ZIP file.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExportPDF = async () => {
    if (assets.length === 0) return;
    setIsProcessing(true);
    setError('');
    try {
      const pdfDoc = await PDFDocument.create();
      const pageW = selectedPaper.w;
      const pageH = selectedPaper.h;

      for (const asset of assets) {
        const targetUrl = asset.processedUrl || asset.previewUrl;

        const imgBytes = await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
            canvas.toBlob((blob) => {
              canvas.width = 0;
              canvas.height = 0;
              if (!blob) {
                reject(new Error('Failed to encode scan page.'));
                return;
              }
              blob.arrayBuffer().then(resolve).catch(reject);
            }, 'image/jpeg', 0.95);
          };
          img.onerror = reject;
          img.src = targetUrl;
        });

        const image = await pdfDoc.embedJpg(imgBytes);
        const page = pdfDoc.addPage([pageW, pageH]);

        const margin = 20;
        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2;

        const imgRatio = image.width / image.height;
        const pageRatio = maxW / maxH;

        let finalW, finalH;
        if (imgRatio > pageRatio) {
          finalW = maxW;
          finalH = maxW / imgRatio;
        } else {
          finalH = maxH;
          finalW = maxH * imgRatio;
        }

        const x = (pageW - finalW) / 2;
        const y = (pageH - finalH) / 2;

        page.drawImage(image, { x, y, width: finalW, height: finalH });
      }

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const cleaned = sanitizeExportName(exportName);
      link.download = cleaned ? `${cleaned}.pdf` : `PrepPrint_Scans_${paperSize.toUpperCase()}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      console.error(err);
      setError('Failed to export PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (assets.length === 0) {
    return (
      <div {...getRootProps()} className="w-full min-h-[calc(100vh-140px)] flex flex-col items-center justify-center bg-gray-50 dark:bg-slate-950 p-6">
        <input {...getInputProps()} />
        <div className={`max-w-2xl w-full p-10 sm:p-12 flex flex-col items-center justify-center border-2 border-dashed rounded-3xl transition-all ${isDragActive ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-400 cursor-pointer'}`}>
          <div className="w-20 h-20 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-full flex items-center justify-center mb-6">
            {isUploading ? <Loader2 className="w-10 h-10 animate-spin" /> : <UploadCloud className="w-10 h-10" />}
          </div>
          <h2 className="text-2xl font-black text-gray-900 dark:text-white mb-2 text-center">Drop Documents Here</h2>
          <p className="text-gray-500 dark:text-slate-400 text-center max-w-sm text-sm">
            Drag and drop PDFs or photos to deskew, enhance, and export crisp print-ready scans.
          </p>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) onDrop(Array.from(e.target.files));
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              cameraInputRef.current?.click();
            }}
            className="mt-6 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl shadow-md flex items-center gap-2 transition-colors"
          >
            <Camera className="w-4 h-4" />
            Snap Photo with Camera
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      {...getRootProps()}
      className="w-full min-h-[calc(100vh-64px)] lg:h-[calc(100vh-64px)] flex flex-col lg:overflow-hidden bg-gray-100 dark:bg-slate-950 relative"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      <input {...getInputProps()} />

      {/* Top Mode Bar */}
      <div className="h-14 bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 flex items-center justify-center px-4 z-30 shadow-sm flex-shrink-0 gap-2">
        <button
          onClick={() => setGlobalMode('scanner')}
          className={`px-4 sm:px-6 py-2 rounded-full font-bold text-xs sm:text-sm flex items-center transition-all ${globalMode === 'scanner' ? 'bg-blue-600 text-white shadow-md' : 'bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-300 hover:text-gray-900'}`}
        >
          <Crop className="w-4 h-4 mr-1.5" /> Scanner &amp; Filters
        </button>
        <button
          onClick={() => setGlobalMode('a4_builder')}
          className={`px-4 sm:px-6 py-2 rounded-full font-bold text-xs sm:text-sm flex items-center transition-all ${globalMode === 'a4_builder' ? 'bg-blue-600 text-white shadow-md' : 'bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-300 hover:text-gray-900'}`}
        >
          <LayoutTemplate className="w-4 h-4 mr-1.5" /> Print Sheet Canvas
        </button>
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-900/30 border-b border-red-200 dark:border-red-800 px-4 py-2 flex items-center justify-between text-xs font-bold text-red-600 dark:text-red-300 z-30">
          <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}</span>
          <button onClick={() => setError('')} className="ml-4 underline">Dismiss</button>
        </div>
      )}

      {isProcessing && (
        <div className="fixed lg:absolute inset-0 z-50 bg-white/80 dark:bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center">
          <Loader2 className="w-12 h-12 text-blue-600 animate-spin mb-4" />
          <h3 className="text-lg font-black text-blue-600 tracking-widest uppercase">Processing...</h3>
        </div>
      )}

      {magnifier.show && activeAsset && activeTab === 'crop' && globalMode === 'scanner' && (
        <div
          className="fixed z-50 w-32 h-32 rounded-full border-4 border-blue-500 shadow-2xl pointer-events-none bg-white overflow-hidden flex items-center justify-center ring-2 ring-white/80"
          style={{
            left: magnifier.x - 64,
            top: magnifier.y - 64,
            backgroundImage: `url(${activeAsset.previewUrl})`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: `${magnifier.bgW}px ${magnifier.bgH}px`,
            backgroundPosition: `${magnifier.bgPosX}px ${magnifier.bgPosY}px`
          }}
        >
          <div className="absolute w-full h-px bg-blue-500/80"></div>
          <div className="absolute h-full w-px bg-blue-500/80"></div>
          <div className="w-2.5 h-2.5 rounded-full border-2 border-blue-600 bg-white/70 z-10"></div>
          {magnifier.label && (
            <span className="absolute bottom-1.5 px-1.5 py-0.5 rounded bg-blue-600/90 text-[9px] font-black text-white tracking-wider">
              {magnifier.label} · 3.5×
            </span>
          )}
        </div>
      )}

      {/* Responsive 3-Column Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row lg:overflow-hidden">
        {/* LEFT / TOP PANEL: Pages */}
        <div className="w-full lg:w-64 bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-slate-800 flex flex-col z-10 shadow-sm flex-shrink-0">
          <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-black text-sm text-gray-900 dark:text-white flex items-center">
              <LayoutDashboard className="w-4 h-4 mr-2" /> Pages
            </h3>
            <span className="text-xs font-bold text-gray-500 dark:text-slate-300 bg-gray-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">{assets.length}</span>
          </div>
          <div className="flex lg:flex-col overflow-x-auto lg:overflow-y-auto p-3 gap-2">
            {assets.map((asset, index) => (
              <div
                key={asset.id}
                className={`group relative flex-shrink-0 w-32 lg:w-full flex flex-col rounded-xl overflow-hidden transition-all ${activeAssetId === asset.id ? 'ring-2 ring-blue-500 shadow-md' : 'hover:bg-gray-50 dark:hover:bg-slate-800 border border-gray-200 dark:border-slate-800'}`}
              >
                <div
                  onClick={() => {
                    setActiveAssetId(asset.id);
                    setGlobalMode('scanner');
                  }}
                  className="h-24 lg:h-32 bg-gray-100 dark:bg-slate-950 flex items-center justify-center p-2 relative cursor-pointer overflow-hidden"
                >
                  <img src={asset.processedUrl || asset.previewUrl} className="max-h-full object-contain drop-shadow-md" alt={`Page ${index + 1}`} />
                  <div className="absolute top-1.5 left-1.5 w-5 h-5 bg-black/60 text-white text-[10px] font-bold flex items-center justify-center rounded">{index + 1}</div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteAsset(asset);
                    }}
                    aria-label="Delete page"
                    className="absolute top-1.5 right-1.5 p-1 bg-red-500/90 text-white rounded opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-red-600 shadow-sm z-10"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="bg-white dark:bg-slate-900 p-1.5 flex items-center gap-1 border-t border-gray-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => moveAsset(index, -1)}
                    disabled={index === 0}
                    title="Move page earlier"
                    className="p-1 text-gray-500 hover:text-blue-600 disabled:opacity-25 rounded hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveAsset(index, 1)}
                    disabled={index === assets.length - 1}
                    title="Move page later"
                    className="p-1 text-gray-500 hover:text-blue-600 disabled:opacity-25 rounded hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddToCanvas(asset)}
                    className="flex-1 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] font-bold rounded flex items-center justify-center hover:bg-blue-100 transition-colors uppercase"
                  >
                    <CopyPlus className="w-3 h-3 mr-1" /> Sheet
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CENTER PANEL: Canvas */}
        <div className="flex-1 relative flex flex-col bg-gray-200 dark:bg-slate-950 min-h-[55vh] lg:min-h-0 overflow-hidden">
          <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-2xl shadow-sm border border-gray-200/50 dark:border-slate-700 z-20">
            <button onClick={() => applyCanvasTransform(viewTransformRef.current.zoom - 25, viewTransformRef.current.x, viewTransformRef.current.y)} title="Zoom out" className="p-1.5 text-gray-600 dark:text-slate-300 hover:text-blue-600 rounded-lg"><ZoomOut className="w-4 h-4" /></button>
            <button onClick={() => applyCanvasTransform(100, 0, 0)} title="Reset zoom & pan" className="text-xs font-black text-gray-700 dark:text-slate-200 w-11 text-center tabular-nums hover:text-blue-600">{zoom}%</button>
            <button onClick={() => applyCanvasTransform(viewTransformRef.current.zoom + 25, viewTransformRef.current.x, viewTransformRef.current.y)} title="Zoom in" className="p-1.5 text-gray-600 dark:text-slate-300 hover:text-blue-600 rounded-lg"><ZoomIn className="w-4 h-4" /></button>
            <div className="w-px h-4 bg-gray-300 dark:bg-slate-700 mx-1" />
            <button onClick={() => applyCanvasTransform(100, 0, 0)} title="Reset view" className="p-1.5 text-gray-600 dark:text-slate-300 hover:text-blue-600 rounded-lg"><Maximize className="w-4 h-4" /></button>
          </div>

          <div
            ref={canvasViewportRef}
            onPointerDown={handleCanvasPanStart}
            onPointerMove={handleCanvasPanMove}
            onPointerUp={handleCanvasPanEnd}
            onPointerCancel={handleCanvasPanEnd}
            onDoubleClick={(e) => {
              if (e.target.closest('button') || e.target.closest('circle')) return;
              applyCanvasTransform(100, 0, 0);
            }}
            className={`flex-1 overflow-hidden flex items-center justify-center p-6 pt-16 select-none ${
              zoom > 100 ? (isPanningCanvas ? 'cursor-grabbing' : 'cursor-grab') : ''
            }`}
          >
            {globalMode === 'scanner' && activeAsset && (
              <div
                className="relative shadow-2xl flex-shrink-0 will-change-transform"
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom / 100})`,
                  transformOrigin: 'center center',
                  transition: isPanningCanvas ? 'none' : 'transform 80ms ease-out'
                }}
              >
                {activeAsset.croppedUrl && activeTab === 'filters' ? (
                  <div
                    className="relative bg-white group touch-none select-none cursor-ew-resize"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setIsDraggingSplitter(true);
                      const rect = e.currentTarget.getBoundingClientRect();
                      setSplitPos(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                    }}
                    onPointerMove={(e) => {
                      if (!isDraggingSplitter) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      setSplitPos(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                    }}
                    onPointerUp={() => setIsDraggingSplitter(false)}
                    onPointerCancel={() => setIsDraggingSplitter(false)}
                  >
                    <img src={activeAsset.croppedUrl} className="max-h-[65vh] lg:max-h-[78vh] max-w-full object-contain block pointer-events-none" alt="Original" />
                    <img
                      src={activeAsset.processedUrl}
                      className="absolute inset-0 h-full w-full object-contain pointer-events-none"
                      style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
                      alt="Processed"
                    />
                    <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-blue-600/85 text-[10px] font-bold text-white shadow-sm">
                      Enhanced
                    </span>
                    <span className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/65 text-[10px] font-bold text-white shadow-sm">
                      Original
                    </span>
                    <div className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_10px_rgba(0,0,0,0.5)] pointer-events-none" style={{ left: `${splitPos}%` }}>
                      <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full shadow-lg flex items-center justify-center border-2 border-white transition-colors ${isDraggingSplitter ? 'bg-blue-700' : 'bg-blue-600'}`}>
                        <SlidersHorizontal className="w-4 h-4 text-white" />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div ref={containerRef} className="relative inline-block touch-none select-none bg-white">
                    <img src={activeAsset.previewUrl} draggable="false" className="max-h-[65vh] lg:max-h-[78vh] max-w-full object-contain block pointer-events-none" alt="Document" />
                    <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 10 }}>
                      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
                        <polygon points={corners.map((c) => `${c.x},${c.y}`).join(' ')} fill="rgba(59, 130, 246, 0.15)" />
                      </svg>
                      <line x1={`${corners[0].x}%`} y1={`${corners[0].y}%`} x2={`${corners[1].x}%`} y2={`${corners[1].y}%`} stroke="#3b82f6" strokeWidth="2" strokeDasharray="4 4" />
                      <line x1={`${corners[1].x}%`} y1={`${corners[1].y}%`} x2={`${corners[2].x}%`} y2={`${corners[2].y}%`} stroke="#3b82f6" strokeWidth="2" strokeDasharray="4 4" />
                      <line x1={`${corners[2].x}%`} y1={`${corners[2].y}%`} x2={`${corners[3].x}%`} y2={`${corners[3].y}%`} stroke="#3b82f6" strokeWidth="2" strokeDasharray="4 4" />
                      <line x1={`${corners[3].x}%`} y1={`${corners[3].y}%`} x2={`${corners[0].x}%`} y2={`${corners[0].y}%`} stroke="#3b82f6" strokeWidth="2" strokeDasharray="4 4" />
                      {corners.map((corner, i) => (
                        <g key={i} onPointerDown={handlePointerDown(i)} className="cursor-move pointer-events-auto group">
                          <circle cx={`${corner.x}%`} cy={`${corner.y}%`} r="32" fill="transparent" />
                          <circle cx={`${corner.x}%`} cy={`${corner.y}%`} r="8" fill="white" stroke="#3b82f6" strokeWidth="3" className="group-hover:scale-150 transition-transform origin-center" style={{ transformOrigin: `${corner.x}% ${corner.y}%` }} />
                        </g>
                      ))}
                    </svg>
                  </div>
                )}
              </div>
            )}

            {globalMode === 'a4_builder' && (
              <div
                className="bg-white shadow-[0_0_40px_rgba(0,0,0,0.1)] transition-transform duration-200 ease-out flex-shrink-0 border border-gray-200"
                style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom / 100})`, transformOrigin: 'center center', width: `${stageW}px`, height: `${stageH}px`, transition: isPanningCanvas ? 'none' : 'transform 80ms ease-out' }}
              >
                <Stage
                  ref={stageRef}
                  width={stageW}
                  height={stageH}
                  onMouseDown={(e) => {
                    if (e.target === e.target.getStage()) setSelectedObjectId(null);
                  }}
                  onTouchStart={(e) => {
                    if (e.target === e.target.getStage()) setSelectedObjectId(null);
                  }}
                >
                  <Layer>
                    <Rect x={0} y={0} width={stageW} height={stageH} fill="white" />
                    <Rect x={20} y={20} width={stageW - 40} height={stageH - 40} stroke="rgba(0,0,0,0.05)" strokeWidth={1} dash={[5, 5]} listening={false} />
                    {canvasObjects.map((obj, i) => (
                      <DraggableAsset
                        key={obj.id}
                        shapeProps={obj}
                        isSelected={obj.id === selectedObjectId}
                        onSelect={() => setSelectedObjectId(obj.id)}
                        onChange={(newAttrs) => {
                          const rects = canvasObjects.slice();
                          rects[i] = newAttrs;
                          setCanvasObjects(rects);
                        }}
                      />
                    ))}
                  </Layer>
                </Stage>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT / BOTTOM PANEL: Tools */}
        {globalMode === 'scanner' ? (
          <div className="w-full lg:w-80 bg-white dark:bg-slate-900 border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-slate-800 flex flex-col z-10 shadow-sm flex-shrink-0">
            <div className="flex p-2 bg-gray-100 dark:bg-slate-800 m-4 rounded-xl border border-gray-200 dark:border-slate-700 shadow-inner">
              <button
                onClick={() => setActiveTab('crop')}
                className={`flex-1 py-2 text-xs font-black rounded-lg flex items-center justify-center transition-all ${activeTab === 'crop' ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-sm' : 'text-gray-500 dark:text-slate-400 hover:text-gray-700'}`}
              >
                <Crop className="w-4 h-4 mr-2" /> Adjust &amp; Crop
              </button>
              <button
                onClick={() => {
                  if (!activeAsset?.croppedUrl) {
                    setError('Click "Slice & Apply Crop" first to unlock Enhance filters.');
                    return;
                  }
                  setError('');
                  setActiveTab('filters');
                }}
                className={`flex-1 py-2 text-xs font-black rounded-lg flex items-center justify-center transition-all ${activeTab === 'filters' ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-sm' : 'text-gray-500 dark:text-slate-400 hover:text-gray-700'}`}
              >
                <SlidersHorizontal className="w-4 h-4 mr-2" /> Enhance
              </button>
            </div>

            <div className="flex-1 lg:overflow-y-auto px-4 pb-4">
              {activeTab === 'crop' && (
                <div className="space-y-6">
                  <div>
                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Perspective Tools</h4>
                    <div className="grid grid-cols-2 gap-2 mb-4">
                      <button
                        onClick={handleAutoDetect}
                        className="flex flex-col items-center p-3 bg-gray-50 dark:bg-slate-800 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 transition-colors border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200"
                      >
                        <MousePointer2 className="w-5 h-5 mb-2" />
                        <span className="text-[10px] font-bold">Auto Detect</span>
                      </button>
                      <button
                        onClick={handleRotate}
                        className="flex flex-col items-center p-3 bg-gray-50 dark:bg-slate-800 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 transition-colors border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200"
                      >
                        <RotateCw className="w-5 h-5 mb-2" />
                        <span className="text-[10px] font-bold">Rotate 90°</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Smart Layouts</h4>
                    <div className="space-y-2">
                      <button onClick={() => applyPresetLayout('full')} className="w-full text-left px-4 py-3 bg-gray-50 dark:bg-slate-800 rounded-xl text-sm font-bold text-gray-800 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:border-blue-400 transition-colors">
                        Freeform Document
                      </button>
                      <button onClick={() => applyPresetLayout('id')} className="w-full flex items-center px-4 py-3 bg-gray-50 dark:bg-slate-800 rounded-xl text-sm font-bold text-gray-800 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:border-blue-400 transition-colors">
                        <CreditCard className="w-4 h-4 mr-2 text-blue-600" /> Standard ID Card
                      </button>
                      <button onClick={() => applyPresetLayout('passport')} className="w-full flex items-center px-4 py-3 bg-gray-50 dark:bg-slate-800 rounded-xl text-sm font-bold text-gray-800 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:border-blue-400 transition-colors">
                        <ImageIcon className="w-4 h-4 mr-2 text-blue-600" /> Passport Size
                      </button>
                    </div>
                  </div>

                  <button onClick={handleApplyCrop} className="w-full py-4 bg-blue-600 text-white font-black rounded-xl flex items-center justify-center hover:bg-blue-700 shadow-lg shadow-blue-500/30 transition-transform hover:-translate-y-0.5">
                    <Check className="w-5 h-5 mr-2" /> Slice &amp; Apply Crop
                  </button>
                </div>
              )}

              {activeTab === 'filters' && activeAsset && activeAsset.adjustments && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <button onClick={() => applyProFilter('Pure White Clean')} className="py-2 px-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold rounded-lg border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100">Pure White Clean</button>
                    <button onClick={() => applyProFilter('Pure Black Clean')} className="py-2 px-2 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-lg border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100">Pure Black Ink</button>
                  </div>
                  <div className="flex flex-wrap gap-2 mb-4">
                    <button onClick={() => applyProFilter('Text Clear (OCR)')} className="flex-1 py-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-bold rounded-lg border border-blue-200 dark:border-blue-800 hover:bg-blue-100">Text Clear</button>
                    <button onClick={() => applyProFilter('Magic Color')} className="flex-1 py-1.5 bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 text-xs font-bold rounded-lg border border-purple-200 dark:border-purple-800 hover:bg-purple-100">Color Boost</button>
                    <button onClick={() => applyProFilter('B&W Scan')} className="flex-1 py-1.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 text-xs font-bold rounded-lg border border-gray-300 dark:border-slate-700 hover:bg-gray-200">B&amp;W</button>
                  </div>

                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider">Fine Tuning</h4>
                    <button onClick={resetEnhancements} className="text-[10px] font-bold text-gray-500 hover:text-red-500 flex items-center"><Undo2 className="w-3 h-3 mr-1" /> Reset</button>
                  </div>

                  {[
                    { label: 'Paper Whiten (Cleaner)', key: 'paperClean', min: 0, max: 90 },
                    { label: 'Ink Darkness', key: 'inkDarkness', min: 0, max: 100 },
                    { label: 'Brightness', key: 'brightness', min: 50, max: 200 },
                    { label: 'Contrast', key: 'contrast', min: 50, max: 250 },
                    { label: 'Saturation', key: 'saturation', min: 0, max: 200 },
                    { label: 'Shadow Removal', key: 'shadowRemoval', min: 0, max: 100 },
                    { label: 'Sharpness', key: 'sharpness', min: 0, max: 100 }
                  ].map((slider) => (
                    <div key={slider.key} className="space-y-2">
                      <div className="flex justify-between text-xs font-bold text-gray-700 dark:text-slate-300">
                        <span>{slider.label}</span>
                        <span>{activeAsset.adjustments[slider.key] ?? 0}%</span>
                      </div>
                      <input
                        type="range"
                        min={slider.min}
                        max={slider.max}
                        value={activeAsset.adjustments[slider.key] ?? 0}
                        onChange={(e) => applyRealTimeFilters({ ...activeAsset.adjustments, [slider.key]: Number(e.target.value) })}
                        className="w-full h-1.5 bg-gray-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                      />
                    </div>
                  ))}

                  <div className="pt-4 border-t border-gray-200 dark:border-slate-800">
                    <button onClick={handleApplyToAll} className="w-full py-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-bold rounded-lg flex items-center justify-center hover:bg-blue-100 transition-colors text-sm">
                      <Copy className="w-4 h-4 mr-2" /> Apply Filters to All Pages
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900 flex flex-col gap-2">
              <div className="flex items-center bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                <input
                  type="text"
                  value={exportName}
                  onChange={(e) => setExportName(e.target.value)}
                  placeholder={`PrepPrint_Scans_${paperSize.toUpperCase()}`}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                />
                <span className="px-2 py-1.5 text-[10px] font-bold bg-gray-100 dark:bg-slate-900 text-gray-500 border-l border-gray-300 dark:border-slate-700 select-none">
                  .pdf/.zip
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-black text-gray-500 uppercase">Paper Size</span>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg text-gray-800 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {Object.entries(PAPER_SIZES).map(([key, info]) => (
                    <option key={key} value={key}>{info.label}</option>
                  ))}
                </select>
              </div>
              <button onClick={handleExportZip} className="w-full py-2 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-200 hover:bg-gray-100 font-bold text-sm rounded-xl flex items-center justify-center transition-colors">
                <Download className="w-4 h-4 mr-2" /> Download Images (ZIP)
              </button>
              <button onClick={handleExportPDF} className="w-full py-3 bg-green-600 hover:bg-green-700 text-white font-black text-sm rounded-xl shadow-lg shadow-green-500/25 flex items-center justify-center transition-transform hover:-translate-y-0.5">
                <Check className="w-5 h-5 mr-2" /> Export {paperSize.toUpperCase()} PDF
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full lg:w-80 bg-white dark:bg-slate-900 border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-slate-800 flex flex-col z-10 shadow-sm flex-shrink-0">
            <div className="p-5 border-b border-gray-200 dark:border-slate-800 space-y-3">
              <div>
                <h3 className="font-black text-gray-900 dark:text-white">Print Sheet Canvas</h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                  Drag, resize, or rotate pages on the sheet, then export as PDF.
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-black text-gray-500 uppercase mb-1">Paper Size</label>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg text-gray-800 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {Object.entries(PAPER_SIZES).map(([key, info]) => (
                    <option key={key} value={key}>{info.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {canvasObjects.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-black text-gray-500 uppercase">Quick Layout Presets</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!selectedObjectId}
                      onClick={() => applyCanvasPreset('center')}
                      className="py-2 px-2 text-xs font-bold bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg text-gray-700 dark:text-gray-200 hover:border-blue-400 disabled:opacity-40 transition-colors"
                    >
                      Center Selected
                    </button>
                    <button
                      type="button"
                      disabled={!selectedObjectId}
                      onClick={() => applyCanvasPreset('fit')}
                      className="py-2 px-2 text-xs font-bold bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg text-gray-700 dark:text-gray-200 hover:border-blue-400 disabled:opacity-40 transition-colors"
                    >
                      Fit Full Page
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyCanvasPreset('stack')}
                    className="w-full py-2 px-2 text-xs font-bold bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-lg text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition-colors"
                  >
                    Auto-Stack All Items Vertically
                  </button>
                </div>
              )}

              {selectedObjectId ? (
                <button
                  type="button"
                  onClick={() => {
                    setCanvasObjects((prev) => prev.filter((obj) => obj.id !== selectedObjectId));
                    setSelectedObjectId(null);
                  }}
                  className="w-full py-3 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 font-bold rounded-xl flex items-center justify-center hover:bg-red-100 transition-colors"
                >
                  <Trash2 className="w-4 h-4 mr-2" /> Delete Selected Item
                </button>
              ) : (
                <p className="text-xs text-gray-400 text-center py-4">
                  {canvasObjects.length === 0
                    ? 'Click "Sheet" on any page to place it here.'
                    : 'Tap any item on the sheet to center, fit, resize, rotate, or delete it.'}
                </p>
              )}
            </div>
            <div className="p-4 border-t border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900 space-y-2">
              <div className="flex items-center bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                <input
                  type="text"
                  value={exportName}
                  onChange={(e) => setExportName(e.target.value)}
                  placeholder={`PrepPrint_${paperSize.toUpperCase()}_Canvas`}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold bg-transparent text-gray-900 dark:text-white outline-none"
                />
                <span className="px-2 py-1.5 text-[10px] font-bold bg-gray-100 dark:bg-slate-900 text-gray-500 border-l border-gray-300 dark:border-slate-700 select-none">
                  .pdf
                </span>
              </div>
              <button
                onClick={handleExportCanvasPDF}
                disabled={canvasObjects.length === 0 || isProcessing}
                className="w-full py-3 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-black text-sm rounded-xl shadow-lg shadow-green-500/25 flex items-center justify-center transition-all"
              >
                <Check className="w-5 h-5 mr-2" /> Export {paperSize.toUpperCase()} Canvas PDF
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}