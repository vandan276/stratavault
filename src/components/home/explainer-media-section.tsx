"use client";

import { useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Play,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const CHAPTERS = [
  { label: "01 · Overview", time: 0, display: "0:00" },
  { label: "02 · Markets", time: 18.5, display: "0:18" },
  { label: "03 · Plan Structure", time: 35.5, display: "0:35" },
  { label: "04 · Calculations", time: 68, display: "1:08" },
  { label: "05 · Midnight Credits", time: 104.5, display: "1:44" },
  { label: "06 · 7-Level Referrals", time: 120, display: "2:00" },
  { label: "07 · Team Income", time: 150.5, display: "2:30" },
  { label: "08 · Wallets & Payouts", time: 190, display: "3:10" },
  { label: "09 · Getting Started", time: 226.5, display: "3:46" },
];

export function ExplainerMediaSection() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [activeChapter, setActiveChapter] = useState(0);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  function startPlayback() {
    setHasStarted(true);
    const v = videoRef.current;
    if (v) {
      void v.play().catch(() => {});
    }
  }

  function jumpToChapter(index: number, seconds: number) {
    setActiveChapter(index);
    setHasStarted(true);
    const v = videoRef.current;
    if (v) {
      v.currentTime = seconds;
      void v.play().catch(() => {});
    }
  }

  function handleTimeUpdate() {
    const v = videoRef.current;
    if (!v) return;
    const t = v.currentTime;
    let idx = 0;
    for (let i = CHAPTERS.length - 1; i >= 0; i--) {
      if (t >= CHAPTERS[i]!.time) {
        idx = i;
        break;
      }
    }
    setActiveChapter(idx);
  }

  return (
    <section
      id="explainer"
      className="corp-section-tint border-b border-hairline py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl space-y-3 text-center">
          <span className="corp-pill">
            <Sparkles className="h-3.5 w-3.5 text-[#15803d] dark:text-[#b8f22c]" />
            Platform Walkthrough &amp; Official Plan
          </span>
          <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-[2.75rem]">
            Watch the Complete{" "}
            <span className="corp-accent-text">Explainer Video</span> &amp; Plan PDF
          </h2>
          <p className="text-sm leading-relaxed text-body sm:text-base">
            Review the full 4-minute landscape walkthrough covering markets, segregated ROI &amp;
            Referral wallets, and 7-level mechanics — or read and download the 12-page Investor
            Plan PDF directly below.
          </p>
        </div>

        <div className="mt-10 grid items-stretch gap-6 lg:grid-cols-12">
          {/* Left 8 Cols: 16:9 Landscape Video Player + Chapter Jump Bar */}
          <div className="paynx-obsidian-card flex min-w-0 flex-col justify-between rounded-3xl p-4 sm:p-5 lg:col-span-8">
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#b8f22c]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#c8fa4e]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#b8f22c]" />
                    HD Landscape · 4:09
                  </span>
                  <span className="text-xs font-medium text-[#9cb48e]">
                    9-Chapter Complete Plan Walkthrough
                  </span>
                </div>
                <a
                  href="/royalty7-explainer-video.mp4"
                  download="Royalty7-Explainer-Video.mp4"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#b8f22c]/25 bg-[#14220d] px-3 py-1 text-[11px] font-semibold text-[#d5fa69] transition-colors hover:bg-[#1c3112]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download MP4
                </a>
              </div>

              {/* 16:9 Video Frame */}
              <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[#b8f22c]/20 bg-[#050a14] shadow-2xl">
                <video
                  ref={videoRef}
                  src="/royalty7-explainer-video.mp4"
                  poster="/royalty7-explainer-poster.jpg"
                  controls={hasStarted}
                  playsInline
                  preload="metadata"
                  onPlay={() => setHasStarted(true)}
                  onTimeUpdate={handleTimeUpdate}
                  className="h-full w-full object-contain"
                >
                  Your browser does not support HTML5 video playback.{" "}
                  <a href="/royalty7-explainer-video.mp4">Download the explainer video</a>.
                </video>

                {!hasStarted && (
                  <button
                    type="button"
                    onClick={startPlayback}
                    aria-label="Play Royalty 7 4-minute explainer video"
                    className="group absolute inset-0 flex cursor-pointer flex-col items-center justify-center bg-[#060c14]/45 transition-colors hover:bg-[#060c14]/30"
                  >
                    <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#b8f22c] text-[#091a07] shadow-[0_0_40px_rgba(184,242,44,0.45)] transition-transform duration-200 group-hover:scale-110">
                      <Play className="ml-1 h-8 w-8 fill-current" />
                    </span>
                    <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0a1409]/85 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
                      Play Full Explainer Video · 4 min 09 sec
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Interactive Chapter Strip */}
            <div className="mt-4 border-t border-[#b8f22c]/12 pt-3.5">
              <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#90a882]">
                Jump to Chapter
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CHAPTERS.map((ch, idx) => {
                  const isActive = activeChapter === idx;
                  return (
                    <button
                      key={ch.label}
                      type="button"
                      onClick={() => jumpToChapter(idx, ch.time)}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        isActive
                          ? "bg-[#b8f22c] text-[#091a07]"
                          : "border border-[#b8f22c]/18 bg-[#13210c] text-[#c7d9bc] hover:border-[#b8f22c]/45 hover:text-white"
                      }`}
                    >
                      <span className="font-mono-tabular mr-1 opacity-75">{ch.display}</span>
                      {ch.label.replace(/^\d+\s·\s/, "")}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right 4 Cols: Official 12-Page Plan PDF Card + Inline Preview */}
          <div className="fintech-card flex min-w-0 flex-col justify-between rounded-3xl p-5 sm:p-6 lg:col-span-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="corp-pill">
                  <FileText className="h-3.5 w-3.5 text-[#15803d] dark:text-[#b8f22c]" />
                  Official PDF · 12 Pages
                </span>
                <span className="font-mono-tabular text-[11px] font-semibold text-muted">
                  2.2 MB
                </span>
              </div>

              <h3 className="font-display mt-3 text-xl font-bold text-heading">
                Royalty 7 Investor &amp; Referral Plan
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-body">
                Complete written breakdown of USDT plan terms, weekday settlement schedules,
                7-level commission structure, wallet rules, and BEP-20 procedures.
              </p>

              {/* Embedded PDF Preview */}
              <div className="relative mt-4 h-[270px] overflow-hidden rounded-2xl border border-hairline bg-subtle sm:h-[300px]">
                <iframe
                  src="/royalty7-investor-plan.pdf#toolbar=0&navpanes=0&scrollbar=1&view=FitH"
                  title="Royalty 7 Investor and Referral Plan PDF"
                  className="h-full w-full"
                />
                <button
                  type="button"
                  onClick={() => setPdfModalOpen(true)}
                  className="absolute right-2.5 bottom-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-surface/95 px-3 py-1.5 text-[11px] font-semibold text-heading shadow-md backdrop-blur-md transition-colors hover:bg-subtle"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-[#166534] dark:text-[#b8f22c]" />
                  Expand PDF
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              <Button size="lg" className="w-full" asChild>
                <a href="/royalty7-investor-plan.pdf" download="Royalty7-Investor-Plan.pdf">
                  <Download className="h-4 w-4" />
                  Download Plan PDF
                </a>
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" className="w-full" asChild>
                  <a
                    href="/royalty7-investor-plan.pdf"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open PDF
                  </a>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => setPdfModalOpen(true)}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Full Screen
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen PDF Reader Modal */}
      {pdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Royalty 7 Investor Plan PDF Viewer"
        >
          <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-hairline bg-surface shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
                <span className="font-display text-sm font-bold text-heading sm:text-base">
                  Royalty 7 — Complete Investor &amp; Referral Plan (PDF)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" asChild>
                  <a href="/royalty7-investor-plan.pdf" download="Royalty7-Investor-Plan.pdf">
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPdfModalOpen(false)}
                  aria-label="Close PDF viewer"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <iframe
              src="/royalty7-investor-plan.pdf#view=FitH"
              title="Royalty 7 Investor and Referral Plan Fullscreen PDF"
              className="h-full w-full flex-1 bg-subtle"
            />
          </div>
        </div>
      )}
    </section>
  );
}
