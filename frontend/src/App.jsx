import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import PageMeta from './components/PageMeta';
import ToolGuide from './components/ToolGuide';
import { ThemeToggle } from './components/ThemeToggle';
import { InstallAppButton } from './components/InstallAppButton';
import { FileUpload } from './components/FileUpload';
import Compressor from './components/Compressor';
import DocumentScanner from './components/DocumentScanner';
import IdScanner from './components/IdScanner';
import PortraitStudio from './components/PortraitStudio';
import PrivacyPolicy from './components/PrivacyPolicy';
import TermsOfService from './components/TermsOfService';
import About from './components/About';
import Contact from './components/Contact';
import PdfOrganizer from './components/PdfOrganizer';
import { Home, Minimize2, Crop, LayoutTemplate, Scissors, Layers, ArrowUpRight, CheckCircle2 } from 'lucide-react';

// Auto-enables Dec 20–26 and vanishes automatically at 12:00 AM on Dec 27
function isChristmasSeason() {
  const now = new Date();
  return now.getMonth() === 11 && now.getDate() >= 20 && now.getDate() <= 26;
}

const SNOWFLAKES = [
  { left: '4%', size: 12, duration: 11, delay: 0 },
  { left: '11%', size: 16, duration: 14, delay: 2 },
  { left: '19%', size: 10, duration: 9, delay: 4 },
  { left: '27%', size: 14, duration: 13, delay: 1 },
  { left: '35%', size: 11, duration: 10, delay: 5 },
  { left: '43%', size: 15, duration: 15, delay: 3 },
  { left: '51%', size: 12, duration: 12, delay: 0.5 },
  { left: '59%', size: 16, duration: 13, delay: 4.5 },
  { left: '67%', size: 10, duration: 10, delay: 2.5 },
  { left: '74%', size: 14, duration: 14, delay: 1.5 },
  { left: '82%', size: 11, duration: 11, delay: 3.5 },
  { left: '89%', size: 15, duration: 12, delay: 0.8 },
  { left: '95%', size: 12, duration: 10, delay: 2.8 },
  { left: '48%', size: 13, duration: 16, delay: 6 }
];

function ChristmasSnowOverlay() {
  return (
    <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden z-40">
      {SNOWFLAKES.map((flake, idx) => (
        <span
          key={idx}
          className="prepprint-snowflake text-sky-400/70 dark:text-white/60"
          style={{
            left: flake.left,
            fontSize: `${flake.size}px`,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

function LandingPage({ festive }) {
  return (
    <div className="w-full flex flex-col items-center mt-10">
      <div className="text-center max-w-2xl px-4 flex flex-col items-center">
        <img
          src="/logo-icon.png"
          alt="PrepPrint Logo"
          className="w-16 h-16 object-contain mb-3 drop-shadow-sm"
        />
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight mb-3 text-gray-900 dark:text-white flex items-center justify-center gap-2">
          <span>
            Prep<span className="text-blue-600 dark:text-blue-400">Print</span>
            <span className="text-gray-400 dark:text-slate-500 font-bold text-2xl sm:text-3xl">.in</span>
          </span>
          {festive && <span className="text-3xl" title="Merry Christmas!">🎄</span>}
        </h1>
        <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 mb-6 mx-auto">
          The fastest way to invert, arrange, compress, and format your study materials.
        </p>
      </div>
      <div className="w-full">
        <FileUpload />
      </div>

      {/* Companion Study Tool Callout — NEET 360 Tracker */}
      <div className="w-full max-w-4xl mx-auto mt-8 px-1">
        <a
          href="/neet-tracker.html"
          className="group flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl border border-gray-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 hover:border-blue-500/50 transition-all"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Free Companion App · 100% Private in Your Browser</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
              NEET 360 Syllabus &amp; 3-Day Study Tracker
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 dark:text-slate-400">
              Track all 71 rationalised NMC chapters, build daily 6-hour topic targets, manage backlogs, and stay ahead of your 14-day mock cycle.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-gray-900 text-white dark:bg-white dark:text-slate-900 group-hover:bg-blue-600 group-hover:text-white dark:group-hover:bg-blue-500 dark:group-hover:text-white transition-colors shrink-0 self-start sm:self-center">
            <span>Open Tracker</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </a>
      </div>
    </div>
  );
}

function NavLink({ to, icon: Icon, label }) {
  const location = useLocation();
  const isActive = location.pathname === to;

  return (
    <Link
      to={to}
      className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold transition-all ${
        isActive
          ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400'
          : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-slate-800'
      }`}
    >
      <Icon className="w-4 h-4" />
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

export default function App() {
  const festive = isChristmasSeason();

  return (
    <Router>
      <ScrollToTop />
      <PageMeta />
      <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-white transition-colors duration-200 relative">
        {festive && <ChristmasSnowOverlay />}

        {festive && (
          <div className="w-full bg-gradient-to-r from-red-600 via-emerald-600 to-red-600 text-white text-xs font-bold py-1.5 px-4 text-center tracking-wide z-50">
            🎄 Merry Christmas from PrepPrint.in! Wishing you crisp notes &amp; great exam prep ❄️
          </div>
        )}

        {/* TOP NAVIGATION BAR */}
        <header
          className={`w-full border-b bg-white/85 dark:bg-slate-950/85 backdrop-blur-md sticky top-0 z-50 ${
            festive
              ? 'border-red-200/80 dark:border-emerald-900/60'
              : 'border-gray-200 dark:border-slate-800'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
            {/* Logo area */}
            <Link to="/" className="flex items-center gap-2.5 group">
              <img
                src="/logo-icon.png"
                alt="PrepPrint"
                className="w-9 h-9 object-contain transition-transform group-hover:scale-105"
              />
              <span className="font-black text-xl hidden md:inline tracking-tight text-gray-900 dark:text-white">
                Prep<span className="text-blue-600 dark:text-blue-400">Print</span>
                <span className="text-gray-400 dark:text-slate-500 text-sm font-bold">.in</span>
              </span>
            </Link>

            {/* Navigation Links */}
            <nav className="flex items-center gap-1 sm:gap-2">
              <NavLink to="/" icon={Home} label="Smart Note Printer" />
              <NavLink to="/scan" icon={Crop} label="Scanner" />
              <NavLink to="/portrait-studio" icon={Scissors} label="ID Studio" />
              <NavLink to="/id-builder" icon={LayoutTemplate} label="Grid Maker" />
              <NavLink to="/compress" icon={Minimize2} label="Compress" />
              <NavLink to="/pdf-merge" icon={Layers} label="PDF Merge" />
            </nav>

            {/* Install App & Theme Toggle */}
            <div className="ml-2 flex items-center gap-2">
              <InstallAppButton />
              <ThemeToggle />
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <div className="flex-grow flex flex-col items-center p-4">
          <Routes>
            <Route path="/" element={<LandingPage festive={festive} />} />
            <Route path="/compress" element={<Compressor />} />
            <Route path="/pdf-merge" element={<PdfOrganizer />} />
            <Route path="/scan" element={<DocumentScanner />} />
            <Route path="/id-builder" element={<IdScanner />} />
            <Route path="/portrait-studio" element={<PortraitStudio />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="*" element={<LandingPage festive={festive} />} />
          </Routes>
          <ToolGuide />
        </div>

        {/* GLOBAL FOOTER */}
        <footer className="w-full py-6 border-t border-gray-200 dark:border-slate-800 mt-auto bg-slate-50 dark:bg-slate-950/50">
          <div className="flex flex-col md:flex-row justify-center items-center gap-4 text-xs text-gray-500 dark:text-slate-400">
            <p>© 2026 PrepPrint.in. All rights reserved.</p>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 font-medium">
              <a href="/neet-tracker.html" className="hover:text-blue-500 transition-colors">NEET 360 Tracker</a>
              <Link to="/about" className="hover:text-blue-500 transition-colors">About</Link>
              <Link to="/contact" className="hover:text-blue-500 transition-colors">Contact</Link>
              <Link to="/privacy" className="hover:text-blue-500 transition-colors">Privacy Policy</Link>
              <Link to="/terms" className="hover:text-blue-500 transition-colors">Terms of Service</Link>
            </div>
          </div>
        </footer>
      </div>
    </Router>
  );
}