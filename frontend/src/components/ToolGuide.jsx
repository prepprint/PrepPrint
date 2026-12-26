import React from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronDown, ShieldCheck, BookOpen, HelpCircle } from 'lucide-react';

const GUIDES = {
  '/': {
    eyebrow: 'Smart Note Printer Guide',
    heading: 'How to invert dark lecture PDFs, remove ads & save up to 83% on printing',
    intro:
      'Coaching slides from Physics Wallah, Allen, Unacademy, and YouTube lectures often use black or dark-navy backgrounds that drain printer toner and include extra intro, ad, or thank-you slides. PrepPrint converts dark slides into pure-white vector A4 print sheets, lets you slice unwanted pages or insert your own PDFs, images, and dividers between slides, and remembers your favorite setup automatically.',
    steps: [
      {
        title: 'Upload PDFs or Images & Quick Clean',
        body: 'Drop up to 25 PDFs or JPG/PNG/WebP images. Use the 1-tap Quick Clean toggles (Skip Page 1 Intro and Skip Last Thank You) to strip cover and outro slides across every coaching PDF at once, or click Divider to insert a chapter separator between files.',
      },
      {
        title: 'Slice Ads & Insert Pages Between Slides (+)',
        body: 'Tap Slice & Insert on any PDF to visually delete batch-ad or blank slides. Tap any + button between pages (or + Add PDF / Images) to splice in another PDF, handwritten photo, or lined notes page right at that spot—PDFs auto-invert with dark slides while photos and dividers keep their original colors.',
      },
      {
        title: 'Pick a Quick Preset & Download',
        body: 'Choose 4-Up Standard, 6-Up Saver, 2-Up Big Notes, 4-Up Spiral (for chapter binding), or 8-Up Cheat Sheet with Pure White Background ON, then click Invert & Build PDF. PrepPrint saves your last-used settings locally in your browser so your next visit is ready in one tap.',
      },
    ],
    faqs: [
      {
        q: 'Does inverting dark PDFs make formulas or diagrams blurry?',
        a: 'No. PrepPrint uses a pure vector PDF Difference mask (plus an optional Pure White Background lift) baked directly into the page structure rather than rasterizing slides into low-res images, so math equations, organic chemistry structures, and small text stay razor-sharp in Android, WhatsApp, and desktop PDF viewers.',
      },
      {
        q: 'Can I remove batch ads or insert my own notes, photos, or dividers between slides?',
        a: 'Yes. Tap Slice & Insert on any PDF to tap-to-delete unwanted slides visually. Tap any + button between pages to immediately extract and insert pages from another PDF, JPG, PNG, or WebP photo—or create a custom Chapter Divider or Lined Notes page matching your PDF size. Everything splices locally in your browser.',
      },
      {
        q: 'How many print sheets does 4-Up or 6-Up actually save?',
        a: 'A 48-page lecture PDF prints on 48 single sheets normally, but drops to 12 sheets at 4-Up Standard (75% paper saved) or just 8 sheets at 6-Up Saver (83% paper saved)—and keeping spiral margin OFF on everyday presets gives you maximum readable slide size.',
      },
      {
        q: 'Does PrepPrint remember my favorite print settings next time?',
        a: 'Yes. Your last-used slides-per-page, paper size, margins, color mode, and watermark are stored privately in your own browser (no login required). You can tap Reset next to Quick Print Presets anytime to return to defaults.',
      },
      {
        q: 'Are my uploaded lecture notes or personal PDFs stored anywhere?',
        a: 'Never. Page slicing, image/PDF splicing, and custom dividers run locally in your browser, and server inversion jobs are permanently deleted immediately after your download completes.',
      },
    ],
  },
  '/compress': {
    eyebrow: 'Exact-KB Compressor, PDF-to-JPG & Signature Cleaner Guide',
    heading: 'How to extract PDF pages as JPGs, clean signatures & hit exact KB limits',
    intro:
      'Indian exam portals like NTA NEET, JEE Main, UPSC, SSC, and state counseling forms reject files that exceed strict KB caps even by 1 KB—and frequently reject shadowed signature photos. PrepPrint lets you extract PDF pages to individual JPGs, whiten photographed signatures to pure white paper, inspect results with pinch/wheel zoom, and compress files strictly below your target KB directly in your browser.',
    steps: [
      {
        title: 'Upload photos, signatures, or PDFs',
        body: 'Drop JPG, PNG, or PDF files. On any PDF, click “p / JPG” or “Extract JPGs” to pick specific pages and pull them straight into your queue as separate JPG files.',
      },
      {
        title: 'Crop, Sign Clean & zoom-check locally',
        body: 'Crop tightly around your signature or document, then tap the pen icon (Sign Clean) to flatten paper shadows to pure #FFFFFF white with crisp blue/ink or pure black strokes. Pinch or scroll-zoom the preview to verify sharpness.',
      },
      {
        title: 'Compress strictly under your KB limit',
        body: 'Pick a preset (30 KB Signature, 50 KB Photo, 200 KB Form PDF) or type any custom KB ceiling per file, then download with the exact .jpg or .pdf extension.',
      },
    ],
    faqs: [
      {
        q: 'Will my compressed photo, signature, or PDF ever exceed the target KB I typed?',
        a: 'No. PrepPrint checks the final compiled byte size and iteratively adjusts compression and scale so the downloaded file stays strictly at or below your target KB.',
      },
      {
        q: 'How does the built-in Signature Cleaner remove gray or yellow paper shadows?',
        a: 'It runs a local illumination-flattening pass inside your browser that estimates uneven lighting across the paper, turns background pixels pure white (#FFFFFF), and smoothly sharpens pen strokes—with options to keep natural blue ink or switch to pure black.',
      },
      {
        q: 'Can I extract just 1 or 2 pages from a PDF as normal JPG files?',
        a: 'Yes. Click the page button on any uploaded PDF, select the pages you need (or type a range like 1, 3, 5-7), and hit “Extract as JPG”. Each selected page appears right in your file list so you can crop, Sign Clean, rename, and compress it individually.',
      },
      {
        q: 'Do PDF-to-JPG extraction and Signature Cleaning upload my files to a server?',
        a: 'No. Compression, PDF page extraction, cropping, document enhancement, and signature cleaning run 100% locally inside your browser with zero server wait time.',
      },
    ],
  },
  '/scan': {
    eyebrow: 'Document Scanner Guide',
    heading: 'How to turn phone camera photos into clean, printable PDFs',
    intro:
      'Photograph handwritten notes, coaching worksheets, or receipts on your phone and convert them into flat, high-contrast documents ready for printing or sharing.',
    steps: [
      {
        title: 'Capture or upload pages',
        body: 'Use your phone rear camera directly or select existing gallery photos. Drag or tap the up/down arrows to put pages in the right order.',
      },
      {
        title: 'Precision corner crop & print filter',
        body: 'Drag the 4 page corners using the live 3.5× magnifying loupe to remove desk backgrounds cleanly, compare with the Before/After split slider, and pick Enhanced Color, Print Grayscale, or Crisp B&W.',
      },
      {
        title: 'Export as PDF, ZIP, or Print Sheet Canvas',
        body: 'Save a multi-page A4 PDF, download all scans as a ZIP, or arrange multiple small notes onto a single A4 page using the Print Sheet Canvas.',
      },
    ],
    faqs: [
      {
        q: 'Which filter is best for printing handwritten notes at a photocopy shop?',
        a: 'Print Grayscale or Crisp B&W removes yellow paper tint and shadows so photocopiers print clean dark ink on a pure white background.',
      },
      {
        q: 'Can I put two or three small slips on one A4 page?',
        a: 'Yes. Switch to the Print Sheet Canvas tab and use Auto-Stack All Items Vertically to pack multiple scanned items onto a single printable A4 sheet.',
      },
    ],
  },
  '/portrait-studio': {
    eyebrow: 'Passport & Exam Photo Studio Guide',
    heading: 'How to make NEET, SSC & UPSC passport photos with a name & date strip',
    intro:
      'Create studio-clean passport and 4×6 postcard photos from a regular phone selfie—complete with automatic background removal, direct drag-and-zoom framing, NTA/UPSC eye-alignment guides, and optional candidate name and Date of Photo (DOP) strips.',
    steps: [
      {
        title: 'Take a selfie or upload a portrait',
        body: 'Use a well-lit front-facing photo. PrepPrint removes the background locally in your browser without sending your face to third-party storage.',
      },
      {
        title: 'Drag to align & pick background color',
        body: 'Drag your photo directly on the preview (or scroll/pinch to zoom) with the optional head & eye alignment guide, choose Pure White (NEET/NTA), Sky Blue, Passport Blue, or a custom color, and toggle the Name & Date Strip if required.',
      },
      {
        title: 'Save JPG/PNG or print an A4 / 4×6 sheet',
        body: 'Download a single high-resolution JPG or PNG for online portals, or generate a ready-to-print A4 or 4×6 photo sheet for any photo studio.',
      },
    ],
    faqs: [
      {
        q: 'Why does PrepPrint frame photos to 35×45 mm automatically?',
        a: 'Standard Indian passport and exam photos use a 35:45 aspect ratio. Locking the crop to 35×45 mm (413×531 px at 300 DPI) ensures your face never looks stretched on printed sheets.',
      },
      {
        q: 'How do I get the photo under 50 KB or 200 KB for NTA NEET?',
        a: 'Export your finished passport photo as JPG here, then drop it into PrepPrint’s Compress tool and set your exact KB target.',
      },
    ],
  },
  '/pdf-merge': {
    eyebrow: 'PDF Merge & Reorder Guide',
    heading: 'How to merge PDFs, reorder pages & fix sideways scans in your browser',
    intro:
      'Combine lecture chapters, assignment pages, mark sheets, and cover photos into one clean PDF—without uploading private files to any server or losing vector text sharpness.',
    steps: [
      {
        title: 'Drop multiple PDFs or images',
        body: 'Upload as many PDF chapters or JPG/PNG/WebP cover pages as you need. Every page opens as a visual thumbnail card color-coded by source file, with a high-res preview lightbox.',
      },
      {
        title: 'Drag, multi-select, rotate or undo',
        body: 'Drag cards into sequence on desktop (or use ← / → arrows on mobile), Shift+Click to batch-rotate or delete multiple pages at once, and use 1-step Undo if you change your mind.',
      },
      {
        title: 'Merge & download losslessly',
        body: 'Type your custom filename and click Merge & Download. Pages are copied directly at native vector quality inside your browser.',
      },
    ],
    faqs: [
      {
        q: 'Does merging PDFs here reduce text sharpness or blur formulas?',
        a: 'No. PrepPrint copies original PDF pages directly using lossless PDF page assembly inside your browser, so fonts, diagrams, and equations stay 100% sharp.',
      },
      {
        q: 'Can I mix JPG or PNG images with PDF pages in the same merged file?',
        a: 'Yes. Drop any JPG, PNG, or WebP image alongside your PDFs—it is automatically placed cleanly on an A4 page that you can drag anywhere in the order.',
      },
      {
        q: 'Are my PDFs uploaded to a server when I merge or reorder them?',
        a: 'Never. The entire PDF Merge & Page Reorder tool runs 100% locally inside your browser.',
      },
    ],
  },
  '/id-builder': {
    eyebrow: 'ID Card Sheet Guide',
    heading: 'How to print Aadhaar, PAN, or College ID front & back at true card size',
    intro:
      'Stop wasting full A4 sheets or guessing print scaling for ID cards. PrepPrint locks cards to the international ISO CR80 standard (85.6 × 54 mm) with clean scissor cut guides.',
    steps: [
      {
        title: 'Upload front & back card images or PDFs',
        body: 'Snap or upload the front and back of your ID card into the slots. Drag and drop slots to swap positions, or tap Fill Front + Back to repeat one ID cleanly across the sheet.',
      },
      {
        title: 'Crop with 3×3 grid, rotate & zoom-check',
        body: 'Trim desk background using the built-in 85.6×54 crop tool with a 3×3 alignment grid, rotate 90° if needed, pick Dashed or Solid scissor guides, and zoom the live sheet preview.',
      },
      {
        title: 'Generate your A4 print sheet',
        body: 'Keep True CR80 Size selected and click Generate Print Sheet. Print at 100% scale (Actual Size) for an exact physical match.',
      },
    ],
    faqs: [
      {
        q: 'What does True CR80 Size (85.6 × 54 mm) mean?',
        a: 'CR80 is the exact physical size of standard Aadhaar PVC cards, PAN cards, debit cards, and most college IDs. Printing the generated A4 PDF at 100% scale reproduces that exact size.',
      },
      {
        q: 'Can I upload a PDF of my e-Aadhaar or digital ID?',
        a: 'Yes. Each slot accepts JPG, PNG, and single-page PDF files.',
      },
    ],
  },
};

export default function ToolGuide() {
  const { pathname } = useLocation();
  const guide = GUIDES[pathname];

  if (!guide) return null;

  return (
    <section
      aria-label={guide.eyebrow}
      className="w-full max-w-5xl mx-auto mt-14 mb-6 px-4"
    >
      <div className="rounded-2xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 sm:p-8 shadow-sm">
        {/* Header */}
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 mb-2">
            <BookOpen className="w-3.5 h-3.5" />
            <span>{guide.eyebrow}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-gray-900 dark:text-white">
            {guide.heading}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-slate-400">
            {guide.intro}
          </p>
        </div>

        {/* 3-Step How-To Grid */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {guide.steps.map((step, idx) => (
            <div
              key={step.title}
              className="rounded-xl border border-gray-100 dark:border-slate-800 bg-gray-50/80 dark:bg-slate-950/50 p-4"
            >
              <div className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-400 text-xs font-extrabold mb-2.5">
                {idx + 1}
              </div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                {step.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-600 dark:text-slate-400">
                {step.body}
              </p>
            </div>
          ))}
        </div>

        {/* Collapsible Native HTML FAQs (0 KB JS overhead, 100% Google/AdSense crawlable) */}
        <div className="mt-8 pt-6 border-t border-gray-200 dark:border-slate-800">
          <div className="flex items-center gap-2 mb-3">
            <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-gray-700 dark:text-slate-300">
              Frequently Asked Questions
            </h3>
          </div>

          <div className="divide-y divide-gray-200 dark:divide-slate-800 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden bg-gray-50/40 dark:bg-slate-950/30">
            {guide.faqs.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex items-center justify-between gap-4 px-4 py-3.5 cursor-pointer list-none text-sm font-semibold text-gray-900 dark:text-white hover:bg-gray-100/70 dark:hover:bg-slate-800/40 transition-colors">
                  <span>{item.q}</span>
                  <ChevronDown className="w-4 h-4 text-gray-400 shrink-0 transition-transform duration-150 group-open:rotate-180" />
                </summary>
                <div className="px-4 pb-4 text-xs sm:text-sm leading-relaxed text-gray-600 dark:text-slate-400">
                  {item.a}
                </div>
              </details>
            ))}
          </div>
        </div>

        {/* Privacy Reassurance Strip */}
        <div className="mt-5 flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>
            Privacy-first processing: browser tools never leave your device, and server PDF jobs are deleted immediately after download.
          </span>
        </div>
      </div>
    </section>
  );
}