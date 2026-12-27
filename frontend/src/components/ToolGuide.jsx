import React from 'react';
import { useLocation } from 'react-router-dom';
import {
  ChevronDown,
  ShieldCheck,
  BookOpen,
  HelpCircle,
  Shield,
  FileText,
  Hash,
  Layers,
} from 'lucide-react';

const HIGHLIGHT_ICONS = {
  shield: Shield,
  file: FileText,
  hash: Hash,
  layers: Layers,
};

const GUIDES = {
  '/': {
    eyebrow: 'Smart Note Printer Guide',
    heading: 'Turn dark coaching PDFs into clean print notes — without ruining NCERT cutouts',
    intro:
      'Physics Wallah, Allen, Unacademy, and YouTube lecture slides look fine on a screen, but they eat printer toner and ruin Xerox prints. PrepPrint flips dark backgrounds to pure white, keeps pasted NCERT boxes and white pages untouched, places crisp page numbers in open margin space, and fits 4 or 6 slides cleanly onto one A4 sheet.',
    highlightsTitle: 'What makes this different from a normal PDF inverter',
    highlights: [
      {
        icon: 'shield',
        badge: 'Magic Window',
        title: 'Keep NCERT Cutouts & Diagrams Original',
        body: 'When a teacher pastes a white NCERT screenshot or colored biology diagram onto a black slide, open the slide in Pick Slides and tap Auto-Find NCERT (or drag a box manually). The dark slide around it turns pure white while the cutout stays untouched. Use Copy ➔ Next if the same box appears on consecutive slides.',
      },
      {
        icon: 'file',
        badge: 'Auto-Detect',
        title: 'Normal White Pages Stay White',
        body: 'Mixed lecture PDFs often include regular white NCERT or DPP pages in the middle. PrepPrint spots full white pages automatically while loading thumbnails so they never invert into black sheets—and you can still flip any individual page with one tap.',
      },
      {
        icon: 'hash',
        badge: '6 Vector Styles',
        title: 'Auto-Space & Dedicated Sideways Page Numbers',
        body: 'Pick Minimal, Counter (1/12), Textbook (— 1 —), Module Pill, Circle Badge, or the vertical Sideways Tab (| PAGE 01 / 12) along the sheet edge. Auto placement checks where open margin space sits and stays clear of spiral binding and watermarks.',
      },
      {
        icon: 'layers',
        badge: 'Zero Re-Upload',
        title: 'Insert Photos (+), Rotate 90° & Download Again',
        body: 'Tap + between any two slides to drop in handwritten notebook photos, another PDF, or a chapter divider. Fix sideways scans right inside the slide inspector with 1-tap Rotate 90°, and hit Download Again anytime for an instant 0-second re-download.',
      },
    ],
    steps: [
      {
        title: 'Upload PDFs or Images & Quick Clean',
        body: 'Drop up to 25 PDFs or JPG/PNG/WebP images. Full white pages are auto-protected on load, and 1-tap Quick Clean toggles (Skip Page 1 Intro, Skip Last Thank You) strip coaching cover and outro slides across every file at once.',
      },
      {
        title: 'Open Pick Slides to Protect, Slice, Rotate or Insert (+)',
        body: 'Tap Pick Slides on any file to delete batch-ad slides, tap + between pages to splice in handwritten photos or dividers, or click any slide to rotate it 90° and run Auto-Find NCERT / Protect Region boxes with live preview.',
      },
      {
        title: 'Pick a Preset, Page Numbers & Download',
        body: 'Choose 4-Up Standard, 6-Up Saver, 2-Up Big Notes, 4-Up Spiral, or 8-Up Cheat Sheet, pick your page number style in Fine-Tune, and click Invert & Build PDF. Your setup auto-saves in your browser for next time.',
      },
    ],
    faqs: [
      {
        q: 'How does Protect Region (Magic Window) work on pasted NCERT cutouts?',
        a: 'Click any slide inside Pick Slides, turn on Protect Region, and tap Auto-Find NCERT (or drag boxes yourself over diagrams and NCERT paragraphs). During printing, PrepPrint inverts the outer dark slide to pure white first, then stamps your protected boxes back in pure vector quality so text and colors stay 100% original.',
      },
      {
        q: 'Will normal white pages inside a mixed coaching PDF turn black?',
        a: 'No. While generating page previews, PrepPrint automatically detects full white pages and marks them as Kept so they skip inversion. You can toggle all detected white pages off in Quick Clean or override any single slide inside the inspector.',
      },
      {
        q: 'How do Auto-Space and Sideways Page Numbers avoid covering my slides?',
        a: 'Auto mode inspects your chosen grid, spiral binding side, and watermark corner, then places the page number in the cleanest open margin. If you want numbers tucked neatly along the edge for spiral-bound modules, choose Sideways Tab (| PAGE 01 / 12) or manually pick Right Sideways / Left Sideways.',
      },
      {
        q: 'Does inverting dark PDFs make math formulas or chemistry diagrams blurry?',
        a: 'No. PrepPrint uses a pure vector PDF Difference mask (with an optional Pure White Background lift) baked directly into the PDF instead of converting slides into low-res screenshots, so equations, organic structures, and small subscripts stay razor-sharp.',
      },
      {
        q: 'Why does the very first PDF sometimes take around 15 seconds?',
        a: 'PrepPrint runs on a free print server that sleeps when nobody is using it. If you are the first student after a quiet stretch, waking it takes roughly 15 seconds—after that, files process fast, and completed PDFs have an instant Download Again button that needs zero server time.',
      },
      {
        q: 'Are my uploaded lecture notes or personal PDFs stored anywhere?',
        a: 'Never. Page slicing, NCERT box detection, image/PDF splicing, and custom dividers run locally in your browser, and server print jobs are permanently deleted as soon as your download finishes.',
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

        {/* Optional Feature Spotlight Grid (Smart Note Printer) */}
        {guide.highlights && guide.highlights.length > 0 && (
          <div className="mt-7">
            {guide.highlightsTitle && (
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-3">
                {guide.highlightsTitle}
              </h3>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {guide.highlights.map((item) => {
                const IconComp = HIGHLIGHT_ICONS[item.icon] || Shield;
                return (
                  <div
                    key={item.title}
                    className="rounded-xl border border-gray-200/80 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-950/60 p-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-400 shrink-0">
                        <IconComp className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-200/80 dark:bg-slate-800 text-gray-700 dark:text-slate-300">
                        {item.badge}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-gray-900 dark:text-white leading-snug">
                      {item.title}
                    </h4>
                    <p className="text-xs leading-relaxed text-gray-600 dark:text-slate-400">
                      {item.body}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 3-Step How-To Grid */}
        <div className="mt-7">
          {guide.highlights && guide.highlights.length > 0 && (
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-3">
              How to use it in 3 quick steps
            </h3>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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