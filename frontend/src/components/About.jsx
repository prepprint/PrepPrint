import React from 'react';
import { Link } from 'react-router-dom';
import {
  Printer,
  Minimize2,
  ScanLine,
  User,
  CreditCard,
  Layers,
  ShieldCheck,
  Zap,
  HeartHandshake,
  ArrowRight,
  Mail,
} from 'lucide-react';

const TOOLS_OVERVIEW = [
  {
    to: '/',
    title: 'Smart Note Printer',
    desc: 'Flips dark PW, Allen, Unacademy, and YouTube lecture PDFs to pure-white vector A4 print sheets, protects pasted NCERT cutouts and normal white pages from inversion, adds auto-space or sideways page numbers, and packs 4–8 slides per page.',
    icon: Printer,
  },
  {
    to: '/compress',
    title: 'Exact-KB Compressor, PDF-to-JPG & Signature Cleaner',
    desc: 'Shrinks JPG, PNG, and PDF files strictly below exam portal limits (20 KB, 50 KB, 100 KB, 200 KB). Includes PDF page extraction to individual JPGs, document cropping, and a browser-side signature cleaner.',
    icon: Minimize2,
  },
  {
    to: '/scan',
    title: 'Document Scanner & Print Canvas',
    desc: 'Turns phone camera shots of handwritten notes, receipts, and worksheets into cropped, shadow-free, print-ready PDFs or stacked A4 sheets.',
    icon: ScanLine,
  },
  {
    to: '/portrait-studio',
    title: '35×45 mm Passport Photo Studio',
    desc: 'Removes photo backgrounds locally in your browser, frames to exact 35×45 mm dimensions, adds optional NEET/SSC/UPSC name & date strips, and exports A4 or 4×6 print sheets.',
    icon: User,
  },
  {
    to: '/pdf-merge',
    title: 'PDF Merge & Page Reorder',
    desc: 'Combines multiple PDF chapters and images into one lossless vector PDF in your browser—drag to reorder pages, batch-rotate sideways scans, or remove extra slides with zero server uploads.',
    icon: Layers,
  },
  {
    to: '/id-builder',
    title: 'CR80 ID Card Sheet Builder',
    desc: 'Places Aadhaar, PAN, Voter ID, or college ID front and back at true ISO CR80 physical size (85.6 × 54 mm) with clean scissor cut guides on A4 sheets.',
    icon: CreditCard,
  },
];

const PRINCIPLES = [
  {
    title: 'Privacy by architecture',
    desc: 'Image compression, PDF-to-JPG extraction, signature cleaning, scanning, and passport framing run right inside your browser. Server-side PDF inversion jobs are stateless and deleted immediately after download.',
    icon: ShieldCheck,
  },
  {
    title: 'Zero friction for students',
    desc: 'No accounts, no sign-ups, no paywalls, and no surprise watermarks blocking your content. Upload, tune what you need, and download the exact file format your portal or print shop expects.',
    icon: Zap,
  },
  {
    title: 'Built from real exam workflows',
    desc: 'Every feature—strict KB ceilings, true CR80 card scaling, pure white signature cleanup, and 0 pt N-up slide spacing—solves an annoying problem students actually hit before exams and print runs.',
    icon: HeartHandshake,
  },
];

export default function About() {
  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      {/* Intro */}
      <div className="rounded-2xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          About PrepPrint
        </p>
        <h1 className="mt-2 text-2xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
          Simple, ink-saving document tools built for students.
        </h1>
        <p className="mt-4 text-sm sm:text-base leading-relaxed text-gray-600 dark:text-slate-300">
          PrepPrint.in started with a simple everyday frustration: trying to print dark-background coaching slides without draining printer ink, and struggling to resize exam photos, signatures, and PDFs under strict portal KB limits.
        </p>
        <p className="mt-3 text-sm sm:text-base leading-relaxed text-gray-600 dark:text-slate-300">
          Instead of juggling five cluttered websites covered in fake download buttons, PrepPrint brings every essential student print and exam-form utility into one fast, privacy-first workspace—free to use on both phones and desktops.
        </p>

        {/* Core Principles */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
          {PRINCIPLES.map(({ title, desc, icon: Icon }) => (
            <div
              key={title}
              className="rounded-xl border border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-950/60 p-4"
            >
              <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
                <Icon className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-gray-900 dark:text-white">{title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-gray-600 dark:text-slate-400">
                {desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Tools Breakdown */}
      <div className="mt-8 rounded-2xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
        <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 dark:text-white">
          What you can do with PrepPrint
        </h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
          All tools are designed to work smoothly on mobile browsers and laptops with no installation required.
        </p>

        <div className="mt-5 divide-y divide-gray-200 dark:divide-slate-800">
          {TOOLS_OVERVIEW.map(({ to, title, desc, icon: Icon }) => (
            <div key={to} className="py-4 flex items-start gap-3.5 first:pt-2 last:pb-0">
              <div className="w-9 h-9 rounded-lg bg-gray-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <Link
                  to={to}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  <span>{title}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <p className="mt-1 text-xs sm:text-sm leading-relaxed text-gray-600 dark:text-slate-400">
                  {desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Who runs it & Contact CTA */}
      <div className="mt-8 rounded-2xl border border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900/60 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-gray-900 dark:text-white">
            Independent student project from India
          </h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400 max-w-xl">
            PrepPrint is maintained independently from Assam, India, and improved continuously based on feedback from students preparing for NEET, JEE, UPSC, SSC, and university exams.
          </p>
        </div>
        <Link
          to="/contact"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-sm transition-colors shrink-0"
        >
          <Mail className="w-4 h-4" />
          Contact Us
        </Link>
      </div>
    </div>
  );
}