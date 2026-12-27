import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const ROUTE_META = {
  '/': {
    title: 'PrepPrint — Invert Dark Lecture PDFs, Protect NCERT Cutouts & N-Up Print',
    description:
      'Invert dark PW, Allen & YouTube lecture PDFs to pure white, keep pasted NCERT cutouts and white pages untouched, add sideways page numbers, and pack 4–8 slides per A4 sheet free.',
  },
  '/scan': {
    title: 'Document Scanner & Print Canvas — PrepPrint',
    description:
      'Scan handwritten notes and pages from your phone camera, auto-crop and enhance contrast, reorder pages, and export clean print-ready PDFs.',
  },
  '/portrait-studio': {
    title: 'Exam Photo Maker (NEET 4×6, SSC, UPSC, RRB) & DOP Name/Date Strip — PrepPrint',
    description:
      'Create exact NEET Passport & 4×6 Postcard, SSC, UPSC Square, RRB, and IBPS exam photos with Name & Date of Photo (DOP) strip, automatic KB sizing, and optional AI background removal.',
  },
  '/pdf-merge': {
    title: 'Merge PDFs & Reorder, Rotate or Delete Pages Free (Browser-Side) — PrepPrint',
    description:
      'Combine multiple PDFs and images, drag pages into any order, rotate sideways scans, or delete unwanted pages 100% locally in your browser with lossless vector quality.',
  },
  '/id-builder': {
    title: 'CR80 ID Card Front & Back Print Sheet Maker — PrepPrint',
    description:
      'Place Aadhaar, PAN, Voter ID, or student ID front and back at exact 85.6×54 mm CR80 card size with scissor cut guides on A4 sheets.',
  },
  '/compress': {
    title: 'Exact KB Compressor, PDF-to-JPG & Signature Cleaner (NEET / SSC / UPSC) — PrepPrint',
    description:
      'Compress JPG, PNG, and PDF files strictly under 20 KB, 30 KB, 50 KB, or 200 KB. Extract PDF pages as individual JPGs and clean photographed signatures to pure white paper in your browser.',
  },
  '/about': {
    title: 'About PrepPrint — Free Privacy-First Student Print & Exam Studio',
    description:
      'Learn about PrepPrint.in, our privacy-first browser architecture, and the free document tools built for Indian students.',
  },
  '/contact': {
    title: 'Contact Us — PrepPrint',
    description:
      'Report a bug, suggest a new exam preset or tool, or ask a privacy question for PrepPrint.in.',
  },
  '/privacy': {
    title: 'Privacy Policy — PrepPrint',
    description:
      'Learn how PrepPrint processes your documents ephemerally with zero permanent file storage.',
  },
  '/terms': {
    title: 'Terms of Service — PrepPrint',
    description: 'Terms of service for using PrepPrint.in student document utilities.',
  },
};

export default function PageMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = ROUTE_META[pathname] || ROUTE_META['/'];
    document.title = meta.title;

    const setMetaTag = (selector, attr, value) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute(attr, value);
    };

    const canonicalUrl = `https://prepprint.in${pathname === '/' ? '/' : pathname}`;
    setMetaTag('meta[name="description"]', 'content', meta.description);
    setMetaTag('meta[property="og:title"]', 'content', meta.title);
    setMetaTag('meta[property="og:description"]', 'content', meta.description);
    setMetaTag('meta[property="og:url"]', 'content', canonicalUrl);
    setMetaTag('meta[name="twitter:title"]', 'content', meta.title);
    setMetaTag('meta[name="twitter:description"]', 'content', meta.description);
    setMetaTag('link[rel="canonical"]', 'href', canonicalUrl);
  }, [pathname]);

  return null;
}