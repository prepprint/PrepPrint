import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import { ThemeToggle } from './components/ThemeToggle';
import { FileUpload } from './components/FileUpload';
import Compressor from './components/Compressor';
import DocumentScanner from './components/DocumentScanner';
import IdScanner from './components/IdScanner';
import PortraitStudio from './components/PortraitStudio';
import PrivacyPolicy from './components/PrivacyPolicy';
import TermsOfService from './components/TermsOfService';
import {
  Printer,
  ScanLine,
  User,
  CreditCard,
  Minimize2,
  ArrowUpRight,
  ShieldCheck,
} from 'lucide-react';

const TOOLS = [
  {
    to: '/',
    label: 'Slide Printer',
    shortLabel: 'Slides',
    tagline: 'Invert dark lecture PDFs & pack N-up A4 sheets',
    icon: Printer,
  },
  {
    to: '/scan',
    label: 'Scanner',
    shortLabel: 'Scan',
    tagline: 'Crop, enhance & stack camera notes into clean PDFs',
    icon: ScanLine,
  },
  {
    to: '/portrait-studio',
    label: 'Passport',
    shortLabel: 'Passport',
    tagline: '35×45 mm studio cutouts & NEET/SSC name-date strip',
    icon: User,
  },
  {
    to: '/id-builder',
    label: 'ID Cards',
    shortLabel: 'ID Card',
    tagline: 'True CR80 front & back sheets with scissor cut guides',
    icon: CreditCard,
  },
  {
    to: '/compress',
    label: 'Compress',
    shortLabel: 'Compress',
    tagline: 'Hit exact KB limits for NTA, UPSC & exam portals',
    icon: Minimize2,
  },
];

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

function BrandMark({ size = 'md' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const boxClass =
    size === 'sm'
      ? 'w-7 h-7 rounded-md p-0.5'
      : 'w-8 h-8 rounded-lg p-0.5';

  return (
    <div
      className={`${boxClass} flex items-center justify-center bg-white dark:bg-studio-900 border border-paper-200 dark:border-studio-800 shadow-studio-sm shrink-0 overflow-hidden`}
    >
      {!imgFailed ? (
        <img
          src="/logo-icon.png"
          alt="PrepPrint logo"
          className="w-full h-full object-contain"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span className="font-extrabold text-sm text-brand-600 dark:text-blue-400 leading-none">
          P
        </span>
      )}
    </div>
  );
}

function DesktopNav() {
  const { pathname } = useLocation();

  return (
    <nav
      aria-label="Primary tools"
      className="hidden md:flex items-center gap-0.5 p-1 rounded-xl bg-paper-100/90 dark:bg-studio-900 border border-paper-200/80 dark:border-studio-800"
    >
      {TOOLS.map(({ to, label, icon: Icon }) => {
        const isActive = pathname === to;
        return (
          <Link
            key={to}
            to={to}
            aria-current={isActive ? 'page' : undefined}
            className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold tracking-[-0.01em] transition-all duration-150 ${
              isActive
                ? 'bg-white dark:bg-studio-850 text-ink dark:text-ink-dark shadow-studio-sm border border-paper-200/90 dark:border-studio-700/80'
                : 'text-ink-muted dark:text-ink-darkMuted hover:text-ink dark:hover:text-ink-dark border border-transparent'
            }`}
          >
            <Icon
              className={`w-3.5 h-3.5 transition-colors ${
                isActive
                  ? 'text-brand-600 dark:text-blue-400'
                  : 'text-ink-muted/80 dark:text-ink-darkMuted/80'
              }`}
              strokeWidth={isActive ? 2.25 : 2}
            />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function MobileBottomNav() {
  const { pathname } = useLocation();

  return (
    <nav
      aria-label="Mobile tool navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-paper-200 dark:border-studio-800 bg-paper-50/95 dark:bg-studio-950/95 backdrop-blur-md pb-safe"
    >
      <div className="grid grid-cols-5 max-w-lg mx-auto px-1 pt-1">
        {TOOLS.map(({ to, shortLabel, icon: Icon }) => {
          const isActive = pathname === to;
          return (
            <Link
              key={to}
              to={to}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg transition-colors active:scale-[0.96] ${
                isActive
                  ? 'text-brand-600 dark:text-blue-400'
                  : 'text-ink-muted dark:text-ink-darkMuted'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 w-6 h-[2.5px] rounded-full bg-brand-600 dark:bg-blue-400"
                />
              )}
              <Icon className="w-[18px] h-[18px]" strokeWidth={isActive ? 2.25 : 1.85} />
              <span className="text-[10px] font-semibold tracking-tight leading-none">
                {shortLabel}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function LandingPage() {
  const companionTools = TOOLS.slice(1);

  return (
    <div className="w-full animate-page-in">
      {/* Bold Centered Editorial Hero — strong presence, zero clutter above the core tool */}
      <section className="w-full border-b border-paper-200/80 dark:border-studio-800/80 bg-studio-grid">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-8 pb-7 sm:pt-11 sm:pb-9 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/95 dark:bg-studio-900/95 border border-paper-200 dark:border-studio-800 shadow-studio-sm mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            <span className="font-mono text-[11px] font-medium tracking-wide uppercase text-ink-muted dark:text-ink-darkMuted">
              Student Print Studio · Zero Storage
            </span>
          </div>

          <h1 className="text-3xl sm:text-[44px] font-extrabold tracking-[-0.035em] leading-[1.08] text-ink dark:text-ink-dark mb-3">
            Print-ready notes, in seconds.
          </h1>

          <p className="text-[15px] sm:text-base text-ink-muted dark:text-ink-darkMuted leading-relaxed max-w-xl mx-auto">
            Invert dark lecture PDFs to save ink and arrange crisp N-up A4 sheets—fast, clean, and built for students.
          </p>
        </div>
      </section>

      {/* Core Workspace: Centered Step-by-Step Smart Slide Printer */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-12">
        <FileUpload />
      </section>

      {/* Subordinate Companion Tools — cleanly presented below the core tool */}
      <section className="w-full border-t border-paper-200/80 dark:border-studio-800/80 bg-white/50 dark:bg-studio-900/30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-9 sm:py-11">
          <div className="text-center sm:text-left mb-5">
            <h2 className="text-xs font-mono font-semibold uppercase tracking-[0.08em] text-ink-muted dark:text-ink-darkMuted">
              More in PrepPrint Studio
            </h2>
            <p className="text-base font-bold tracking-[-0.015em] text-ink dark:text-ink-dark mt-1">
              More tools for exam forms, scans &amp; ID sheets
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {companionTools.map(({ to, label, tagline, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="group flex items-start gap-3 p-3.5 rounded-xl bg-white dark:bg-studio-900 border border-paper-200 dark:border-studio-800 hover:border-brand-600/45 dark:hover:border-blue-400/45 shadow-studio-sm transition-all duration-150 active:scale-[0.985]"
              >
                <div className="w-9 h-9 rounded-lg bg-paper-100 dark:bg-studio-850 border border-paper-200/80 dark:border-studio-800 flex items-center justify-center shrink-0 text-ink dark:text-ink-dark group-hover:text-brand-600 dark:group-hover:text-blue-400 transition-colors">
                  <Icon className="w-4 h-4" strokeWidth={2} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[14px] font-bold tracking-[-0.01em] text-ink dark:text-ink-dark truncate">
                      {label}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted/60 dark:text-ink-darkMuted/60 group-hover:text-brand-600 dark:group-hover:text-blue-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
                  </div>
                  <p className="text-xs leading-relaxed text-ink-muted dark:text-ink-darkMuted mt-0.5">
                    {tagline}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function ToolPageFrame({ children }) {
  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-6 animate-page-in">
      {children}
    </div>
  );
}

function AppShell() {
  const { pathname } = useLocation();
  const activeTool = TOOLS.find((t) => t.to === pathname);

  return (
    <div className="min-h-screen flex flex-col bg-paper-50 dark:bg-studio-950 text-ink dark:text-ink-dark transition-colors duration-150">
      <ScrollToTop />

      {/* Top Studio Header */}
      <header className="sticky top-0 z-40 w-full border-b border-paper-200/90 dark:border-studio-800/90 bg-paper-50/90 dark:bg-studio-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Brand */}
          <Link
            to="/"
            className="flex items-center gap-2.5 group shrink-0 rounded-lg focus-visible:ring-offset-2"
          >
            <BrandMark />
            <div className="flex items-baseline gap-1.5">
              <span className="font-extrabold text-[17px] tracking-[-0.03em] text-ink dark:text-ink-dark">
                PrepPrint
              </span>
              {activeTool && (
                <span className="md:hidden font-mono text-[11px] font-medium text-ink-muted dark:text-ink-darkMuted border-l border-paper-300 dark:border-studio-700 pl-2">
                  {activeTool.label}
                </span>
              )}
            </div>
          </Link>

          {/* Desktop Segmented Navigation */}
          <DesktopNav />

          {/* Right Utilities */}
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full pb-4 md:pb-6">
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route
            path="/compress"
            element={
              <ToolPageFrame>
                <Compressor />
              </ToolPageFrame>
            }
          />
          <Route
            path="/scan"
            element={
              <ToolPageFrame>
                <DocumentScanner />
              </ToolPageFrame>
            }
          />
          <Route
            path="/id-builder"
            element={
              <ToolPageFrame>
                <IdScanner />
              </ToolPageFrame>
            }
          />
          <Route
            path="/portrait-studio"
            element={
              <ToolPageFrame>
                <PortraitStudio />
              </ToolPageFrame>
            }
          />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsOfService />} />
          <Route path="*" element={<LandingPage />} />
        </Routes>
      </main>

      {/* Studio Footer */}
      <footer className="w-full border-t border-paper-200 dark:border-studio-800 bg-white/60 dark:bg-studio-900/40 pb-20 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-ink-muted dark:text-ink-darkMuted">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <span className="font-semibold text-ink dark:text-ink-dark">PrepPrint.in</span>
            <span className="hidden sm:inline text-paper-300 dark:text-studio-700">·</span>
            <span className="hidden sm:inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Ephemeral processing — files are never stored
            </span>
          </div>

          <div className="flex items-center gap-5 font-medium">
            <Link
              to="/privacy"
              className="hover:text-ink dark:hover:text-ink-dark transition-colors"
            >
              Privacy
            </Link>
            <Link
              to="/terms"
              className="hover:text-ink dark:hover:text-ink-dark transition-colors"
            >
              Terms
            </Link>
            <a
              href="mailto:support@prepprint.in"
              className="hover:text-ink dark:hover:text-ink-dark transition-colors"
            >
              Contact
            </a>
            <span className="font-mono text-[11px] opacity-75">© 2026</span>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar */}
      <MobileBottomNav />
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <AppShell />
    </Router>
  );
}