import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { UploadCloud, LayoutTemplate, Copy, FileText, Loader2, Trash2, Printer, Plus, X } from 'lucide-react';

const PAPER_SIZES = {
  a4: { label: 'A4 (210 × 297 mm)', w: 595.28, h: 841.89 },
  letter: { label: 'US Letter (8.5 × 11 in)', w: 612.0, h: 792.0 },
  legal: { label: 'Legal (8.5 × 14 in)', w: 612.0, h: 1008.0 },
  a5: { label: 'A5 (148 × 210 mm)', w: 419.53, h: 595.28 },
  b5: { label: 'B5 (176 × 250 mm)', w: 498.90, h: 708.66 },
  a3: { label: 'A3 (297 × 420 mm)', w: 841.89, h: 1190.55 }
};

export default function IdScanner() {
  const [assets, setAssets] = useState([]);
  const [gridFormat, setGridFormat] = useState('1x2');
  const [paperSize, setPaperSize] = useState('a4');
  const [selectedAssets, setSelectedAssets] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');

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
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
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

  // 2. Handle Bulk Uploads (Images + PDFs)
  const onDrop = useCallback(async (acceptedFiles) => {
    setError('');
    for (const file of acceptedFiles) {
      const isPdf = file.type === 'application/pdf';
      const id = Math.random().toString(36).substring(7);
      let previewUrl = null;

      if (isPdf && window.pdfjsLib) {
        try {
          const arrayBuffer = await file.arrayBuffer();
          const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          const page = await pdf.getPage(1);
          const viewport = page.getViewport({ scale: 0.6 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
          previewUrl = canvas.toDataURL('image/jpeg', 0.7);
        } catch (err) {
          console.error('PDF preview generation failed:', err);
        }
      } else if (!isPdf) {
        previewUrl = URL.createObjectURL(file);
      }

      setAssets((prev) => [...prev, { id, file, isPdf, previewUrl, name: file.name }]);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg'],
      'application/pdf': ['.pdf']
    }
  });

  // 3. Grid Management Actions
  const handleGridFormatChange = (e) => {
    setGridFormat(e.target.value);
    setSelectedAssets([]);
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

  // 4. Send to Python Engine
  const handleGeneratePDF = async () => {
    if (selectedAssets.length === 0) return;
    setIsGenerating(true);
    setError('');

    const formData = new FormData();
    formData.append('grid_format', gridFormat);
    formData.append('paper_size', paperSize);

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

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `PrepPrint_ID_Layout_${paperSize.toUpperCase()}_${Date.now()}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to generate PDF. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-6 flex flex-col pb-24">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-2xl font-black text-gray-900 dark:text-white flex items-center">
          <LayoutTemplate className="w-6 h-6 text-blue-500 mr-2" />
          Smart ID Card &amp; Grid Builder
        </h2>
        <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
          Bulk upload PDFs and Images, pick your paper size &amp; grid, and generate a print-ready document.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Asset Pool */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 flex flex-col bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm max-h-[700px]">
          <div className="p-4 border-b border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-800/50 flex justify-between items-center">
            <h3 className="font-bold text-sm text-gray-700 dark:text-gray-300">1. Upload Files</h3>
            <span className="text-xs font-bold text-blue-500 bg-blue-50 dark:bg-blue-900/30 px-2 py-1 rounded">{assets.length} Assets</span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Dropzone */}
            <div
              {...getRootProps()}
              className={`p-6 border-2 border-dashed rounded-xl flex flex-col items-center justify-center cursor-pointer transition-colors ${isDragActive ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-300 dark:border-slate-700 hover:border-blue-400 hover:bg-gray-50 dark:hover:bg-slate-800/40'}`}
            >
              <input {...getInputProps()} />
              <UploadCloud className="w-8 h-8 text-gray-400 mb-2" />
              <p className="text-sm font-bold text-gray-600 dark:text-gray-300 text-center">Drop Images or PDFs here</p>
              <p className="text-xs text-gray-400 mt-1">Automatic PDF preview generation</p>
            </div>

            {/* Asset Gallery */}
            <div className="grid grid-cols-2 gap-3">
              {assets.map((asset) => (
                <div key={asset.id} className="relative group border border-gray-200 dark:border-slate-700 rounded-lg overflow-hidden bg-gray-50 dark:bg-slate-800">
                  <div className="aspect-[4/3] flex items-center justify-center p-2 bg-white dark:bg-slate-950">
                    {asset.previewUrl ? (
                      <img src={asset.previewUrl} alt="Thumbnail" className="max-h-full max-w-full object-contain shadow-sm" />
                    ) : (
                      <FileText className="w-12 h-12 text-blue-400" />
                    )}
                  </div>
                  <div className="p-2 bg-white dark:bg-slate-900 border-t border-gray-200 dark:border-slate-700 flex flex-col gap-2">
                    <p className="text-[10px] font-medium text-gray-500 truncate">{asset.name}</p>
                    <div className="flex gap-1">
                      <button
                        onClick={() => addToPage(asset.id)}
                        disabled={selectedAssets.length >= totalSlots}
                        className="flex-1 flex items-center justify-center text-[10px] font-bold py-1 bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 disabled:opacity-50 rounded transition-colors"
                      >
                        <Plus className="w-3 h-3 mr-1" /> Add
                      </button>
                      <button
                        onClick={() => fillEntirePage(asset.id)}
                        className="flex-1 flex items-center justify-center text-[10px] font-bold py-1 bg-purple-50 text-purple-600 hover:bg-purple-100 dark:bg-purple-900/30 dark:text-purple-400 rounded transition-colors"
                      >
                        <Copy className="w-3 h-3 mr-1" /> Fill
                      </button>
                    </div>
                  </div>
                  <button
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
          <div className="flex flex-col gap-3 mb-4 bg-white dark:bg-slate-900 p-3 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider flex-shrink-0">Layout:</span>
                <select
                  value={gridFormat}
                  onChange={handleGridFormatChange}
                  className="flex-1 px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded-lg text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="1x1">1x1 (Single Card)</option>
                  <option value="1x2">1x2 (Front &amp; Back - Portrait)</option>
                  <option value="2x1">2x1 (Front &amp; Back - Landscape)</option>
                  <option value="2x2">2x2 (4 Copies)</option>
                  <option value="1x3">1x3 (3 Copies Vertical)</option>
                  <option value="3x2">3x2 (6 Copies)</option>
                  <option value="2x3">2x3 (6 Copies)</option>
                  <option value="3x3">3x3 (9 Copies / Passports)</option>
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

            <button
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
          <div className="flex-1 flex items-center justify-center">
            <div
              className="w-full max-w-sm bg-white border border-gray-300 shadow-2xl relative p-5 flex flex-col transition-all duration-200"
              style={{ aspectRatio: `${selectedPaper.w} / ${selectedPaper.h}` }}
            >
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

                  return (
                    <div
                      key={i}
                      className={`relative rounded flex items-center justify-center overflow-hidden border-2 p-1 ${asset ? 'border-gray-200 bg-white shadow-sm' : 'border-dashed border-gray-300 bg-gray-50'}`}
                    >
                      {asset ? (
                        <>
                          {asset.previewUrl ? (
                            <img src={asset.previewUrl} className="w-full h-full object-contain" alt="Slot" />
                          ) : (
                            <FileText className="w-8 h-8 text-blue-500" />
                          )}
                          <button
                            onClick={() => removeFromPage(i)}
                            aria-label="Remove from slot"
                            className="absolute top-1 right-1 bg-white/90 rounded-full p-1 shadow text-red-500 hover:bg-red-50 transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      ) : (
                        <span className="text-[10px] font-bold text-gray-400">SLOT {i + 1}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}