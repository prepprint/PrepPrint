import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mail,
  Bug,
  Lightbulb,
  ShieldCheck,
  Clock,
  Copy,
  Check,
  ExternalLink,
  MessageSquare,
} from 'lucide-react';

const SUPPORT_EMAIL = 'support@prepprint.in';

const TOPICS = [
  {
    title: 'Report a bug',
    desc: 'If a PDF didn’t invert cleanly, a file exceeded your target KB, or a tool behaved oddly on your browser, let us know the device and tool name.',
    icon: Bug,
    subject: 'PrepPrint Bug Report',
  },
  {
    title: 'Suggest a feature',
    desc: 'Have an idea for a new exam preset, page layout, or time-saving print utility? Student requests directly shape what we build next.',
    icon: Lightbulb,
    subject: 'PrepPrint Feature Request',
  },
  {
    title: 'Privacy & legal questions',
    desc: 'Questions about ephemeral file processing, ad preferences, or our Terms of Service? Check our Privacy Policy or email us anytime.',
    icon: ShieldCheck,
    subject: 'PrepPrint Privacy Inquiry',
  },
];

export default function Contact() {
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="rounded-2xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          Contact PrepPrint
        </p>
        <h1 className="mt-2 text-2xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
          Questions, bugs, or feature ideas?
        </h1>
        <p className="mt-3 text-sm sm:text-base leading-relaxed text-gray-600 dark:text-slate-300 max-w-2xl">
          We keep PrepPrint lightweight and don’t track you through third-party contact forms. Reach out directly by email and we’ll get back to you as quickly as possible.
        </p>

        {/* Primary Email Card */}
        <div className="mt-6 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                Direct Support Email
              </p>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-base sm:text-lg font-extrabold text-gray-900 dark:text-white hover:underline break-all"
              >
                {SUPPORT_EMAIL}
              </a>
              <p className="mt-0.5 text-xs text-gray-600 dark:text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Typical response time: 24–48 hours
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyEmail}
              className="px-3.5 py-2 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Email
                </>
              )}
            </button>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=PrepPrint%20Support`}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Send Email
            </a>
          </div>
        </div>

        {/* Helpful Topic Cards */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
          {TOPICS.map(({ title, desc, icon: Icon, subject }) => (
            <div
              key={title}
              className="rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-950/50 p-4 flex flex-col"
            >
              <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
                <Icon className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-gray-900 dark:text-white">{title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-gray-600 dark:text-slate-400 flex-1">
                {desc}
              </p>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`}
                className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Email about this
              </a>
            </div>
          ))}
        </div>

        {/* Quick Privacy Note */}
        <div className="mt-8 pt-6 border-t border-gray-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-gray-600 dark:text-slate-400">
          <p>
            Please <span className="font-semibold text-gray-800 dark:text-slate-200">do not</span> email sensitive personal IDs (Aadhaar, PAN, or passwords) when reporting an issue. A short description or cropped screenshot of the error is plenty.
          </p>
          <div className="flex items-center gap-4 shrink-0 font-semibold">
            <Link to="/about" className="text-blue-600 dark:text-blue-400 hover:underline">
              About
            </Link>
            <Link to="/privacy" className="text-blue-600 dark:text-blue-400 hover:underline">
              Privacy Policy
            </Link>
            <Link to="/terms" className="text-blue-600 dark:text-blue-400 hover:underline">
              Terms
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}