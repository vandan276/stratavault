import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, "public");
const OUT_HTML = path.join(PUBLIC_DIR, "royalty7-investor-plan.html");
const OUT_PDF = path.join(PUBLIC_DIR, "royalty7-investor-plan.pdf");

const logoBase64 = fs.readFileSync(path.join(PUBLIC_DIR, "royalty7-logo.png")).toString("base64");
const markBase64 = fs.readFileSync(path.join(PUBLIC_DIR, "royalty7-mark.png")).toString("base64");

const LOGO_URI = `data:image/png;base64,${logoBase64}`;
const MARK_URI = `data:image/png;base64,${markBase64}`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Royalty 7 — Simple Investment &amp; Referral Income Plan</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=Manrope:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --navy-950: #050b24;
      --navy-900: #0b1640;
      --navy-800: #15286e;
      --blue-700: #1d4ed8;
      --blue-600: #2563eb;
      --blue-100: #dbeafe;
      --blue-50: #eff6ff;
      --gold-600: #b45309;
      --gold-500: #d97706;
      --gold-400: #f59e0b;
      --gold-300: #fbbf24;
      --gold-100: #fef3c7;
      --gold-50: #fffbeb;
      --green-700: #047857;
      --green-600: #059669;
      --green-500: #10b981;
      --green-100: #d1fae5;
      --green-50: #ecfdf5;
      --violet-600: #7c3aed;
      --violet-50: #f5f3ff;
      --ink-950: #0a0f1f;
      --ink-700: #334155;
      --ink-500: #64748b;
      --line: #e2e8f0;
      --soft: #f8fafc;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      font-family: 'Manrope', -apple-system, BlinkMacSystemFont, sans-serif;
      background: #0b1120;
      color: var(--ink-950);
      -webkit-font-smoothing: antialiased;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    h1, h2, h3, h4, .display {
      font-family: 'Bricolage Grotesque', 'Manrope', sans-serif;
      letter-spacing: -0.02em;
    }

    .mono {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
    }

    @page {
      size: 1280px 720px;
      margin: 0;
    }

    .pages {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 24px;
      padding: 24px;
    }

    .page {
      width: 1280px;
      height: 720px;
      position: relative;
      overflow: hidden;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      box-shadow: 0 24px 70px rgba(0, 0, 0, 0.45);
      page-break-after: always;
      break-after: page;
    }

    .page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    @media print {
      html, body {
        background: #ffffff !important;
      }
      .pages {
        display: block;
        padding: 0;
        gap: 0;
      }
      .page {
        border-radius: 0;
        box-shadow: none;
        margin: 0;
      }
    }

    /* Dark royal cover & closing theme */
    .page-dark {
      background: radial-gradient(circle at 82% 18%, rgba(251, 191, 36, 0.22), transparent 42%),
                  radial-gradient(circle at 14% 85%, rgba(37, 99, 235, 0.34), transparent 46%),
                  linear-gradient(135deg, #050b24 0%, #0b1640 55%, #11225d 100%);
      color: #ffffff;
    }

    /* Top header bar for light content pages */
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 22px 48px 14px;
      border-bottom: 1px solid var(--line);
      background: #ffffff;
    }

    .brand-pill {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .brand-pill img {
      height: 30px;
      width: 30px;
      object-fit: contain;
    }

    .brand-pill span {
      font-family: 'Bricolage Grotesque', sans-serif;
      font-weight: 800;
      font-size: 16px;
      color: var(--navy-900);
    }

    .section-tag {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 13px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      background: var(--blue-50);
      color: var(--blue-700);
      border: 1px solid var(--blue-100);
    }

    .section-tag.gold {
      background: var(--gold-50);
      color: var(--gold-600);
      border-color: #fde68a;
    }

    .section-tag.green {
      background: var(--green-50);
      color: var(--green-700);
      border-color: var(--green-100);
    }

    .content {
      flex: 1;
      padding: 26px 48px 20px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .page-title {
      font-size: 34px;
      font-weight: 800;
      line-height: 1.12;
      color: var(--navy-950);
    }

    .page-sub {
      margin-top: 6px;
      font-size: 15px;
      color: var(--ink-500);
      font-weight: 500;
      max-width: 920px;
    }

    .footer {
      height: 44px;
      padding: 0 48px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-top: 1px solid var(--line);
      background: var(--soft);
      font-size: 11.5px;
      font-weight: 600;
      color: var(--ink-500);
    }

    .page-dark .footer {
      border-top: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(5, 11, 36, 0.55);
      color: rgba(255, 255, 255, 0.72);
    }

    .card {
      background: #ffffff;
      border: 1.5px solid var(--line);
      border-radius: 16px;
      padding: 18px 20px;
    }

    .card-soft {
      background: var(--soft);
      border: 1.5px solid var(--line);
      border-radius: 16px;
      padding: 18px 20px;
    }

    .card-navy {
      background: linear-gradient(135deg, #0b1640 0%, #172e7a 100%);
      color: #ffffff;
      border-radius: 16px;
      padding: 20px 24px;
    }

    .card-gold {
      background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
      border: 1.5px solid #fcd34d;
      border-radius: 16px;
      padding: 18px 20px;
    }

    .card-green {
      background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%);
      border: 1.5px solid #6ee7b7;
      border-radius: 16px;
      padding: 18px 20px;
    }

    .card-blue {
      background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);
      border: 1.5px solid #93c5fd;
      border-radius: 16px;
      padding: 18px 20px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th {
      text-align: left;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ink-500);
      padding: 10px 14px;
      border-bottom: 2px solid var(--line);
      background: var(--soft);
    }

    td {
      padding: 10px 14px;
      font-size: 13.5px;
      border-bottom: 1px solid var(--line);
      color: var(--ink-950);
    }

    tr:last-child td {
      border-bottom: none;
    }

    .text-right { text-align: right; }
    .text-center { text-align: center; }

    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
    .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }

    .badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
    }
    .badge-green { background: var(--green-100); color: var(--green-700); }
    .badge-gold { background: var(--gold-100); color: var(--gold-600); }
    .badge-blue { background: var(--blue-100); color: var(--blue-700); }

    .gold-accent { color: var(--gold-300); }
    .green-text { color: var(--green-700); }
    .blue-text { color: var(--blue-700); }
  </style>
</head>
<body>
  <div class="pages">

    <!-- ==================== PAGE 1: COVER ==================== -->
    <section class="page page-dark">
      <div style="flex:1; padding:44px 58px 28px; display:flex; flex-direction:column; justify-content:space-between;">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:14px;">
            <div style="background:#ffffff; border-radius:16px; padding:8px 14px; display:inline-flex; align-items:center;">
              <img src="${LOGO_URI}" alt="Royalty 7" style="height:46px; width:auto; display:block;" />
            </div>
          </div>
          <div style="border:1px solid rgba(251,191,36,0.45); background:rgba(251,191,36,0.12); color:#fde68a; padding:7px 16px; border-radius:999px; font-size:12px; font-weight:800; letter-spacing:0.08em; text-transform:uppercase;">
            Official Investor &amp; Referral Guide · 2026
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1.35fr 0.85fr; gap:36px; align-items:center;">
          <div>
            <div style="display:inline-flex; align-items:center; gap:8px; background:rgba(16,185,129,0.16); border:1px solid rgba(16,185,129,0.4); color:#6ee7b7; padding:6px 14px; border-radius:999px; font-size:12px; font-weight:700; margin-bottom:18px;">
              Crypto &amp; International Commodities Trading · USDT BEP20 &amp; TRC20
            </div>
            <h1 class="display" style="font-size:56px; font-weight:800; line-height:1.03; color:#ffffff;">
              Invest Simple.<br />
              Earn <span class="gold-accent">7% Daily</span>.<br />
              Grow Together.
            </h1>
            <p style="margin-top:18px; font-size:17px; line-height:1.55; color:rgba(255,255,255,0.82); max-width:620px;">
              A clear, step-by-step guide to the <strong style="color:#ffffff;">Royalty 7</strong> daily ROI plan
              and <strong style="color:#fde68a;">7-Level Referral System</strong> — explained in simple words with
              real dollar examples anyone can understand in minutes.
            </p>
          </div>

          <div style="background:rgba(255,255,255,0.06); border:1.5px solid rgba(251,191,36,0.35); border-radius:20px; padding:26px; backdrop-filter:blur(8px);">
            <p style="font-size:11px; font-weight:800; letter-spacing:0.12em; text-transform:uppercase; color:#fde68a; margin-bottom:14px;">
              Plan Highlights
            </p>
            <div style="display:flex; flex-direction:column; gap:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,255,255,0.12); padding-bottom:10px;">
                <span style="font-size:13.5px; color:rgba(255,255,255,0.78);">Minimum Investment</span>
                <span class="mono" style="font-size:20px; font-weight:700; color:#6ee7b7;">$10 USDT</span>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,255,255,0.12); padding-bottom:10px;">
                <span style="font-size:13.5px; color:rgba(255,255,255,0.78);">Daily Return (Mon–Fri)</span>
                <span class="mono" style="font-size:20px; font-weight:700; color:#fbbf24;">7% / Day</span>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,255,255,0.12); padding-bottom:10px;">
                <span style="font-size:13.5px; color:rgba(255,255,255,0.78);">20 Trading Days Total</span>
                <span class="mono" style="font-size:20px; font-weight:700; color:#ffffff;">140% Payout</span>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,255,255,0.12); padding-bottom:10px;">
                <span style="font-size:13.5px; color:rgba(255,255,255,0.78);">7-Level Referral Bonus</span>
                <span class="mono" style="font-size:20px; font-weight:700; color:#93c5fd;">Up to 13%</span>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:13.5px; color:rgba(255,255,255,0.78);">Profit Payout</span>
                <span class="mono" style="font-size:20px; font-weight:700; color:#6ee7b7;">100% FULL</span>
              </div>
            </div>
          </div>
        </div>

        <div class="grid-4" style="gap:14px;">
          <div style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.14); border-radius:12px; padding:12px 16px;">
            <p style="font-size:11px; color:#fde68a; font-weight:800; text-transform:uppercase;">Nightly Auto-Credit</p>
            <p style="font-size:14px; font-weight:700; margin-top:3px;">12:00 AM IST (Mon–Fri)</p>
          </div>
          <div style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.14); border-radius:12px; padding:12px 16px;">
            <p style="font-size:11px; color:#6ee7b7; font-weight:800; text-transform:uppercase;">Instant Start</p>
            <p style="font-size:14px; font-weight:700; margin-top:3px;">Zero Verification Wait</p>
          </div>
          <div style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.14); border-radius:12px; padding:12px 16px;">
            <p style="font-size:11px; color:#93c5fd; font-weight:800; text-transform:uppercase;">Separate Wallets</p>
            <p style="font-size:14px; font-weight:700; margin-top:3px;">ROI + Referral Wallets</p>
          </div>
          <div style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.14); border-radius:12px; padding:12px 16px;">
            <p style="font-size:11px; color:#f9a8d4; font-weight:800; text-transform:uppercase;">Official Website</p>
            <p style="font-size:14px; font-weight:700; margin-top:3px;">royalty7.online</p>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Invest • Earn • Grow</span>
        <span>https://royalty7.online · Page 1 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 2: WHAT IS ROYALTY 7 ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag">1 · Simple Overview</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">What Is Royalty 7? (Explained Simply)</h2>
          <p class="page-sub">
            Royalty 7 lets anyone put their USDT to work in active crypto &amp; international commodity trading,
            collect weekday profits automatically every night at 12:00 AM, and earn extra bonuses by inviting friends.
          </p>
        </div>

        <div class="grid-4" style="margin-top:8px;">
          <div class="card-blue" style="display:flex; flex-direction:column; gap:8px;">
            <span class="mono badge badge-blue" style="align-self:flex-start;">STEP 1</span>
            <h3 class="display" style="font-size:19px;">Join With a Code</h3>
            <p style="font-size:13px; line-height:1.5; color:var(--ink-700);">
              Create your free account using your sponsor&apos;s Referral Code. Your account activates immediately — no waiting for manual approval.
            </p>
          </div>
          <div class="card-gold" style="display:flex; flex-direction:column; gap:8px;">
            <span class="mono badge badge-gold" style="align-self:flex-start;">STEP 2</span>
            <h3 class="display" style="font-size:19px;">Deposit USDT ($10+)</h3>
            <p style="font-size:13px; line-height:1.5; color:var(--ink-700);">
              Start with any amount from <strong>$10 USDT</strong> up to <strong>$50,000 USDT</strong> via fast, low-cost <strong>BEP20</strong> or <strong>TRC20</strong> networks.
            </p>
          </div>
          <div class="card-green" style="display:flex; flex-direction:column; gap:8px;">
            <span class="mono badge badge-green" style="align-self:flex-start;">STEP 3</span>
            <h3 class="display" style="font-size:19px;">Earn 7% Mon–Fri</h3>
            <p style="font-size:13px; line-height:1.5; color:var(--ink-700);">
              Activate the 20-Day Plan in 1 click. Every weekday night at <strong>12:00 AM IST</strong>, your <strong>7% daily profit</strong> lands in your ROI Wallet.
            </p>
          </div>
          <div class="card-soft" style="display:flex; flex-direction:column; gap:8px; border-color:#c4b5fd; background:#f5f3ff;">
            <span class="mono badge" style="align-self:flex-start; background:#ede9fe; color:#6d28d9;">STEP 4</span>
            <h3 class="display" style="font-size:19px;">Withdraw 100% Profit</h3>
            <p style="font-size:13px; line-height:1.5; color:var(--ink-700);">
              Withdraw from your ROI Wallet or Referral Wallet starting from <strong>$10 USDT</strong> — receive <strong>100%</strong> of your requested payout directly on BEP20 or TRC20!
            </p>
          </div>
        </div>

        <div class="card-navy" style="display:grid; grid-template-columns:1.2fr 1fr; gap:28px; align-items:center;">
          <div>
            <p style="font-size:11px; font-weight:800; letter-spacing:0.1em; text-transform:uppercase; color:#fbbf24;">
              Two Ways To Earn Every Single Day
            </p>
            <h3 class="display" style="font-size:24px; margin-top:6px;">
              Earn Passively Yourself — Or Multiply Income With a Team
            </h3>
            <p style="font-size:13.5px; color:rgba(255,255,255,0.82); margin-top:8px; line-height:1.55;">
              You never have to recruit anyone to earn your daily 7% trading returns. And if you choose to share Royalty 7 with friends, you earn an extra 7-level team commission on top!
            </p>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <div style="background:rgba(16,185,129,0.16); border:1px solid rgba(110,231,183,0.4); border-radius:12px; padding:14px;">
              <p style="font-size:11px; font-weight:800; color:#6ee7b7; text-transform:uppercase;">Income Stream 1</p>
              <p class="display" style="font-size:19px; font-weight:800; margin-top:4px;">ROI Wallet</p>
              <p style="font-size:12px; color:rgba(255,255,255,0.82); margin-top:4px;">7% daily Mon–Fri for 20 trading days (140% total)</p>
            </div>
            <div style="background:rgba(251,191,36,0.16); border:1px solid rgba(253,230,138,0.4); border-radius:12px; padding:14px;">
              <p style="font-size:11px; font-weight:800; color:#fde68a; text-transform:uppercase;">Income Stream 2</p>
              <p class="display" style="font-size:19px; font-weight:800; margin-top:4px;">Referral Wallet</p>
              <p style="font-size:12px; color:rgba(255,255,255,0.82); margin-top:4px;">5% to 0.5% across 7 levels (13% total pool)</p>
            </div>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 2 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 3: HOW RETURNS ARE GENERATED ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag gold">2 · Trading Engine</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">How Are Your Returns Generated?</h2>
          <p class="page-sub">
            Your invested USDT is deployed by the Royalty 7 trading desk across two of the world&apos;s largest and most liquid markets:
            <strong>Cryptocurrency</strong> and <strong>International Commodities</strong>.
          </p>
        </div>

        <div class="grid-2" style="gap:24px;">
          <div class="card" style="border-top:4px solid var(--blue-600); display:flex; flex-direction:column; gap:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="badge badge-blue">MARKET 1 · DIGITAL ASSETS</span>
              <span class="mono" style="font-size:12px; font-weight:700; color:var(--blue-700);">BTC · ETH · BNB · USDT</span>
            </div>
            <h3 class="display" style="font-size:23px; color:var(--navy-950);">Cryptocurrency Markets</h3>
            <p style="font-size:13.5px; line-height:1.58; color:var(--ink-700);">
              Our trading desk executes high-liquidity spot, momentum, and spread-capture strategies across top global cryptocurrency pairs with deep order books.
            </p>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:4px;">
              <div class="card-soft" style="padding:11px 13px;">
                <p style="font-size:11px; font-weight:800; color:var(--blue-700);">HIGH LIQUIDITY</p>
                <p style="font-size:12px; color:var(--ink-700); margin-top:2px;">Major global USDT pairs with instant settlement</p>
              </div>
              <div class="card-soft" style="padding:11px 13px;">
                <p style="font-size:11px; font-weight:800; color:var(--blue-700);">ACTIVE RISK CONTROL</p>
                <p style="font-size:12px; color:var(--ink-700); margin-top:2px;">Position sizing &amp; stop-loss discipline</p>
              </div>
            </div>
          </div>

          <div class="card" style="border-top:4px solid var(--gold-500); display:flex; flex-direction:column; gap:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="badge badge-gold">MARKET 2 · GLOBAL COMMODITIES</span>
              <span class="mono" style="font-size:12px; font-weight:700; color:var(--gold-600);">GOLD · SILVER · OIL</span>
            </div>
            <h3 class="display" style="font-size:23px; color:var(--navy-950);">International Commodities</h3>
            <p style="font-size:13.5px; line-height:1.58; color:var(--ink-700);">
              Capital is also allocated into global commodity trading — including <strong>Gold (XAU)</strong>, <strong>Silver (XAG)</strong>, and <strong>Crude Oil</strong> — balancing crypto volatility with real-world asset trends.
            </p>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:4px;">
              <div class="card-soft" style="padding:11px 13px;">
                <p style="font-size:11px; font-weight:800; color:var(--gold-600);">DIVERSIFIED DESK</p>
                <p style="font-size:12px; color:var(--ink-700); margin-top:2px;">Precious metals + energy macro moves</p>
              </div>
              <div class="card-soft" style="padding:11px 13px;">
                <p style="font-size:11px; font-weight:800; color:var(--gold-600);">MON–FRI SESSIONS</p>
                <p style="font-size:12px; color:var(--ink-700); margin-top:2px;">Aligned directly with global exchange hours</p>
              </div>
            </div>
          </div>
        </div>

        <div class="card-gold" style="display:flex; align-items:center; justify-content:space-between; gap:24px;">
          <div>
            <h3 class="display" style="font-size:19px; color:#78350f;">Why Are Profits Paid Monday to Friday Only?</h3>
            <p style="font-size:13.5px; color:#78350f; margin-top:4px; line-height:1.5;">
              International commodity markets (Gold, Silver, Oil) operate Monday through Friday and close on weekends. That is why Royalty 7 credits daily ROI <strong>Monday–Friday at 12:00 AM IST</strong>, with zero accrual on Saturday and Sunday — keeping every cycle clear and predictable.
            </p>
          </div>
          <div style="background:#ffffff; border:1.5px solid #f59e0b; border-radius:12px; padding:12px 18px; text-align:center; min-width:210px;">
            <p style="font-size:11px; font-weight:800; color:var(--gold-600); text-transform:uppercase;">Payout Schedule</p>
            <p class="mono" style="font-size:18px; font-weight:800; color:var(--navy-950); margin-top:2px;">MON – FRI</p>
            <p style="font-size:12px; color:var(--ink-500);">12:00 AM IST Auto-Credit</p>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 3 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 4: THE 20-DAY PLAN AT A GLANCE ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag green">3 · Daily ROI Plan</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">The 20-Day Investment Plan at a Glance</h2>
          <p class="page-sub">
            One simple, easy-to-follow plan: earn <strong>7% every trading day</strong> for <strong>20 trading days (4 weeks)</strong> — totaling <strong>140%</strong> credited straight into your ROI Wallet.
          </p>
        </div>

        <div class="grid-4">
          <div class="card-green" style="text-align:center;">
            <p style="font-size:11px; font-weight:800; text-transform:uppercase; color:var(--green-700);">Daily ROI Rate</p>
            <p class="mono display" style="font-size:38px; font-weight:800; color:var(--navy-950); margin:6px 0 2px;">7%</p>
            <p style="font-size:12px; color:var(--ink-700);">Every Mon–Fri at 12:00 AM</p>
          </div>
          <div class="card-blue" style="text-align:center;">
            <p style="font-size:11px; font-weight:800; text-transform:uppercase; color:var(--blue-700);">Plan Duration</p>
            <p class="mono display" style="font-size:38px; font-weight:800; color:var(--navy-950); margin:6px 0 2px;">20 Days</p>
            <p style="font-size:12px; color:var(--ink-700);">4 business weeks (Mon–Fri)</p>
          </div>
          <div class="card-gold" style="text-align:center;">
            <p style="font-size:11px; font-weight:800; text-transform:uppercase; color:var(--gold-600);">Total Return</p>
            <p class="mono display" style="font-size:38px; font-weight:800; color:var(--navy-950); margin:6px 0 2px;">140%</p>
            <p style="font-size:12px; color:var(--ink-700);">100% back + 40% net profit</p>
          </div>
          <div class="card-soft" style="text-align:center;">
            <p style="font-size:11px; font-weight:800; text-transform:uppercase; color:var(--ink-500);">Entry Range</p>
            <p class="mono display" style="font-size:32px; font-weight:800; color:var(--navy-950); margin:10px 0 4px;">$10–$50K</p>
            <p style="font-size:12px; color:var(--ink-700);">Start with just $10 USDT</p>
          </div>
        </div>

        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
            <h3 class="display" style="font-size:19px;">Your 4-Week Payout Timeline (20 Trading Days)</h3>
            <span class="badge badge-green">Saturdays &amp; Sundays Automatically Skipped</span>
          </div>
          <div class="grid-4" style="gap:14px;">
            <div class="card-soft" style="padding:14px;">
              <p class="mono" style="font-size:11px; font-weight:800; color:var(--blue-700);">WEEK 1 (DAYS 1–5)</p>
              <p class="mono display" style="font-size:26px; font-weight:800; margin-top:4px; color:var(--navy-950);">35%</p>
              <p style="font-size:12px; color:var(--ink-500); margin-top:4px;">5 daily credits × 7% = 35% of your deposit already in ROI Wallet</p>
            </div>
            <div class="card-soft" style="padding:14px;">
              <p class="mono" style="font-size:11px; font-weight:800; color:var(--blue-700);">WEEK 2 (DAYS 6–10)</p>
              <p class="mono display" style="font-size:26px; font-weight:800; margin-top:4px; color:var(--navy-950);">70%</p>
              <p style="font-size:12px; color:var(--ink-500); margin-top:4px;">10 trading days done — 70% already credited &amp; withdrawable</p>
            </div>
            <div class="card-gold" style="padding:14px;">
              <p class="mono" style="font-size:11px; font-weight:800; color:var(--gold-600);">WEEK 3 (DAYS 11–15)</p>
              <p class="mono display" style="font-size:26px; font-weight:800; margin-top:4px; color:var(--navy-950);">105%</p>
              <p style="font-size:12px; color:#78350f; margin-top:4px;"><strong>Milestone!</strong> Full 100% capital recovered + 5% profit by Day 15</p>
            </div>
            <div class="card-green" style="padding:14px;">
              <p class="mono" style="font-size:11px; font-weight:800; color:var(--green-700);">WEEK 4 (DAYS 16–20)</p>
              <p class="mono display" style="font-size:26px; font-weight:800; margin-top:4px; color:var(--green-700);">140%</p>
              <p style="font-size:12px; color:#065f46; margin-top:4px;"><strong>Cycle Complete!</strong> Full 140% credited (+40% pure net profit)</p>
            </div>
          </div>
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; background:var(--navy-900); color:#ffffff; border-radius:14px; padding:14px 22px;">
          <p style="font-size:13.5px; font-weight:600;">
            <strong style="color:#fbbf24;">Important &amp; Transparent:</strong> Your deposited principal is non-refundable because it is committed to the trading desk — instead, you receive <strong>140% back</strong> directly into your withdrawable ROI Wallet over 20 weekdays!
          </p>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 4 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 5: DAILY INCOME CALCULATIONS TABLE ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag green">4 · Income Calculations</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">Exact Daily &amp; Total Income Calculations</h2>
          <p class="page-sub">
            See exactly how much lands in your <strong>ROI Wallet</strong> for different investment amounts — clear, predictable, and 100% withdrawable from $10 USDT.
          </p>
        </div>

        <div class="card" style="padding:0; overflow:hidden;">
          <table>
            <thead>
              <tr>
                <th>Your Investment</th>
                <th class="text-right">Daily Profit (7% Mon–Fri)</th>
                <th class="text-right">Weekly Income (5 Days = 35%)</th>
                <th class="text-right">20-Day Total Payout (140%)</th>
                <th class="text-right">Net Profit (+40%)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="mono" style="font-weight:800;">$10 USDT <span style="font-family:Manrope; font-size:11px; color:var(--ink-500); font-weight:600;">(Minimum)</span></td>
                <td class="mono text-right">$0.70 / day</td>
                <td class="mono text-right">$3.50 / week</td>
                <td class="mono text-right" style="font-weight:800; color:var(--blue-700);">$14.00 USDT</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$4.00 USDT</td>
              </tr>
              <tr>
                <td class="mono" style="font-weight:800;">$50 USDT</td>
                <td class="mono text-right">$3.50 / day</td>
                <td class="mono text-right">$17.50 / week</td>
                <td class="mono text-right" style="font-weight:800; color:var(--blue-700);">$70.00 USDT</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$20.00 USDT</td>
              </tr>
              <tr style="background:#f0fdf4;">
                <td class="mono" style="font-weight:800;">$100 USDT <span class="badge badge-green" style="margin-left:6px;">Starter Favorite</span></td>
                <td class="mono text-right" style="font-weight:700;">$7.00 / day</td>
                <td class="mono text-right" style="font-weight:700;">$35.00 / week</td>
                <td class="mono text-right" style="font-weight:800; color:var(--blue-700);">$140.00 USDT</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$40.00 USDT</td>
              </tr>
              <tr>
                <td class="mono" style="font-weight:800;">$500 USDT</td>
                <td class="mono text-right">$35.00 / day</td>
                <td class="mono text-right">$175.00 / week</td>
                <td class="mono text-right" style="font-weight:800; color:var(--blue-700);">$700.00 USDT</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$200.00 USDT</td>
              </tr>
              <tr style="background:#fffbeb;">
                <td class="mono" style="font-weight:800;">$1,000 USDT <span class="badge badge-gold" style="margin-left:6px;">Most Popular</span></td>
                <td class="mono text-right" style="font-weight:700;">$70.00 / day</td>
                <td class="mono text-right" style="font-weight:700;">$350.00 / week</td>
                <td class="mono text-right" style="font-weight:800; color:var(--blue-700);">$1,400.00 USDT</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$400.00 USDT</td>
              </tr>
              <tr>
                <td class="mono" style="font-weight:800;">$5,000 USDT</td>
                <td class="mono text-right">$350.00 / day</td>
                <td class="mono text-right">$1,750.00 / week</td>
                <td class="mono text-right" style="font-weight:800; color:var(--blue-700);">$7,000.00 USDT</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$2,000.00 USDT</td>
              </tr>
              <tr>
                <td class="mono" style="font-weight:800;">$10,000 USDT</td>
                <td class="mono text-right">$700.00 / day</td>
                <td class="mono text-right">$3,500.00 / week</td>
                <td class="mono text-right" style="font-weight:800; color:var(--blue-700);">$14,000.00 USDT</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$4,000.00 USDT</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="grid-3" style="gap:16px;">
          <div class="card-soft" style="padding:13px 16px;">
            <p style="font-size:11px; font-weight:800; color:var(--blue-700); text-transform:uppercase;">Daily Formula</p>
            <p class="mono" style="font-size:13.5px; font-weight:700; margin-top:4px;">Deposit × 0.07 = Daily ROI</p>
          </div>
          <div class="card-soft" style="padding:13px 16px;">
            <p style="font-size:11px; font-weight:800; color:var(--gold-600); text-transform:uppercase;">Weekly Formula (Mon–Fri)</p>
            <p class="mono" style="font-size:13.5px; font-weight:700; margin-top:4px;">Daily ROI × 5 = Weekly ROI</p>
          </div>
          <div class="card-soft" style="padding:13px 16px;">
            <p style="font-size:11px; font-weight:800; color:var(--green-700); text-transform:uppercase;">20-Day Total Payout</p>
            <p class="mono" style="font-size:13.5px; font-weight:700; margin-top:4px;">Deposit × 1.40 = Total ROI</p>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 5 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 6: WALKTHROUGH EXAMPLE ($1,000 & $100) ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag">5 · Real-Life Example</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">Step-by-Step: How $1,000 Grows to $1,400</h2>
          <p class="page-sub">
            Follow a real 4-week journey when you invest <strong>$1,000 USDT</strong> — you don&apos;t wait until Day 20 to withdraw; profits unlock every single weekday night at 12:00 AM!
          </p>
        </div>

        <div class="grid-2" style="gap:24px; align-items:stretch;">
          <div class="card" style="display:flex; flex-direction:column; justify-content:space-between; gap:14px;">
            <h3 class="display" style="font-size:19px;">$1,000 Investment · Week-by-Week Growth</h3>

            <div>
              <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700; margin-bottom:5px;">
                <span>Week 1 (Days 1–5) · 5 × $70</span>
                <span class="mono blue-text">$350 USDT</span>
              </div>
              <div style="height:16px; background:#e2e8f0; border-radius:999px; overflow:hidden;">
                <div style="width:25%; height:100%; background:linear-gradient(90deg,#2563eb,#3b82f6); border-radius:999px;"></div>
              </div>
            </div>

            <div>
              <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700; margin-bottom:5px;">
                <span>Week 2 (Days 6–10) · 10 × $70</span>
                <span class="mono blue-text">$700 USDT</span>
              </div>
              <div style="height:16px; background:#e2e8f0; border-radius:999px; overflow:hidden;">
                <div style="width:50%; height:100%; background:linear-gradient(90deg,#2563eb,#6366f1); border-radius:999px;"></div>
              </div>
            </div>

            <div>
              <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700; margin-bottom:5px;">
                <span>Week 3 (Days 11–15) · Capital Back + $50!</span>
                <span class="mono" style="color:var(--gold-600);">$1,050 USDT</span>
              </div>
              <div style="height:16px; background:#e2e8f0; border-radius:999px; overflow:hidden;">
                <div style="width:75%; height:100%; background:linear-gradient(90deg,#d97706,#f59e0b); border-radius:999px;"></div>
              </div>
            </div>

            <div>
              <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:700; margin-bottom:5px;">
                <span>Week 4 (Days 16–20) · Full Payout (+40% Net)</span>
                <span class="mono green-text">$1,400 USDT</span>
              </div>
              <div style="height:16px; background:#e2e8f0; border-radius:999px; overflow:hidden;">
                <div style="width:100%; height:100%; background:linear-gradient(90deg,#059669,#10b981); border-radius:999px;"></div>
              </div>
            </div>

            <div class="card-green" style="padding:12px 15px;">
              <p style="font-size:12.5px; color:#065f46; line-height:1.45;">
                <strong>Daily Liquidity:</strong> Even after Day 1 ($70 earned), you can withdraw <strong>$70 USDT</strong> immediately — or let it accumulate and withdraw $100, $300, or $1,000 anytime!
              </p>
            </div>
          </div>

          <div style="display:flex; flex-direction:column; gap:16px;">
            <div class="card-navy" style="flex:1; display:flex; flex-direction:column; justify-content:center; gap:10px;">
              <span class="badge" style="align-self:flex-start; background:rgba(251,191,36,0.2); color:#fde68a;">STARTER EXAMPLE · $100 USDT</span>
              <h3 class="display" style="font-size:23px;">Starting Small With $100 USDT</h3>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:4px;">
                <div style="background:rgba(255,255,255,0.08); border-radius:10px; padding:12px;">
                  <p style="font-size:11px; color:rgba(255,255,255,0.7);">Every Night (12 AM)</p>
                  <p class="mono" style="font-size:20px; font-weight:800; color:#fbbf24;">+$7.00</p>
                </div>
                <div style="background:rgba(255,255,255,0.08); border-radius:10px; padding:12px;">
                  <p style="font-size:11px; color:rgba(255,255,255,0.7);">Every 2 Days</p>
                  <p class="mono" style="font-size:20px; font-weight:800; color:#6ee7b7;">$14.00</p>
                  <p style="font-size:10.5px; color:rgba(255,255,255,0.68);">Already past $10 min!</p>
                </div>
                <div style="background:rgba(255,255,255,0.08); border-radius:10px; padding:12px;">
                  <p style="font-size:11px; color:rgba(255,255,255,0.7);">Every Friday (Week)</p>
                  <p class="mono" style="font-size:20px; font-weight:800; color:#93c5fd;">$35.00</p>
                </div>
                <div style="background:rgba(16,185,129,0.22); border:1px solid rgba(110,231,183,0.45); border-radius:10px; padding:12px;">
                  <p style="font-size:11px; color:#a7f3d0;">After 20 Weekdays</p>
                  <p class="mono" style="font-size:20px; font-weight:800; color:#ffffff;">$140.00</p>
                </div>
              </div>
            </div>

            <div class="card-gold" style="padding:16px 20px;">
              <h4 class="display" style="font-size:16px; color:#78350f;">Re-Investing Tip (Compounding)</h4>
              <p style="font-size:13px; color:#78350f; margin-top:4px; line-height:1.5;">
                You can run <strong>multiple active plans at the same time</strong>. Many investors start with $100–$500, withdraw their initial profits, and open additional plans to grow their daily 12:00 AM payouts!
              </p>
            </div>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 6 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 7: 7-LEVEL REFERRAL SYSTEM ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag gold">6 · 7-Level Referral Program</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">The 7-Level Referral System (13% Team Bonus Pool)</h2>
          <p class="page-sub">
            Royalty 7 is <strong>invite-only</strong> — every new member registers with a Referral Code. Share your personal link and earn bonuses up to <strong>7 generations deep</strong>!
          </p>
        </div>

        <div style="display:grid; grid-template-columns:1.35fr 0.85fr; gap:24px; align-items:stretch;">
          <div class="card" style="padding:18px 22px; display:flex; flex-direction:column; justify-content:space-between; gap:9px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <h3 class="display" style="font-size:18px;">Commission Rate by Generation Level</h3>
              <span class="badge badge-green">All 7 Levels Active</span>
            </div>

            ${[
              ["Level 1", "Your Direct Invites", "5.0%", 100, "#059669"],
              ["Level 2", "Invited by Your Level 1", "3.0%", 72, "#1d4ed8"],
              ["Level 3", "3rd Generation Team", "2.0%", 56, "#2563eb"],
              ["Level 4", "4th Generation Team", "1.0%", 40, "#4f46e5"],
              ["Level 5", "5th Generation Team", "1.0%", 40, "#6d28d9"],
              ["Level 6", "6th Generation Team", "0.5%", 28, "#d97706"],
              ["Level 7", "7th Generation Team", "0.5%", 28, "#b45309"],
            ]
              .map(
                ([lvl, desc, pct, w, col]) => `
              <div style="display:grid; grid-template-columns:92px 175px 1fr 68px; align-items:center; gap:12px;">
                <span class="mono" style="font-size:13px; font-weight:800; color:var(--navy-950);">${lvl}</span>
                <span style="font-size:12px; color:var(--ink-500); font-weight:600;">${desc}</span>
                <div style="height:14px; background:#f1f5f9; border-radius:999px; overflow:hidden;">
                  <div style="width:${w}%; height:100%; background:${col}; border-radius:999px;"></div>
                </div>
                <span class="mono text-right" style="font-size:15px; font-weight:800; color:${col};">${pct}</span>
              </div>`
              )
              .join("")}
          </div>

          <div style="display:flex; flex-direction:column; gap:16px;">
            <div class="card-navy" style="text-align:center; padding:24px;">
              <p style="font-size:11px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:#fde68a;">
                Combined 7-Level Payout
              </p>
              <p class="mono display" style="font-size:54px; font-weight:800; color:#fbbf24; margin:6px 0;">13%</p>
              <p style="font-size:13px; color:rgba(255,255,255,0.82); line-height:1.5;">
                5% + 3% + 2% + 1% + 1% + 0.5% + 0.5% distributed cleanly into each qualified sponsor&apos;s <strong>Referral Wallet</strong>.
              </p>
            </div>

            <div class="card-blue" style="flex:1; display:flex; flex-direction:column; justify-content:center; gap:8px;">
              <h4 class="display" style="font-size:17px; color:var(--navy-950);">Built-In Team Hierarchy Tree</h4>
              <p style="font-size:13px; color:var(--ink-700); line-height:1.5;">
                Inside your Royalty 7 dashboard, open <strong>Team Hierarchy</strong> anytime to see your entire multi-generation tree, search members by level (L1–L7+), and watch your team expand live!
              </p>
            </div>
          </div>
        </div>

        <div class="card-gold" style="display:flex; align-items:center; justify-content:space-between; gap:20px; padding:14px 20px;">
          <p style="font-size:13px; color:#78350f; line-height:1.45;">
            <strong>Invite-Only Growth Advantage:</strong> Every new Royalty 7 user must enter a sponsor&apos;s Referral Code to register — so your personal link builds a lasting multi-generation network automatically.
          </p>
          <span class="mono badge badge-gold" style="white-space:nowrap; padding:6px 12px;">SEPARATE REFERRAL WALLET</span>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 7 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 8: REFERRAL INCOME CALCULATIONS ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag gold">7 · Referral Income Math</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">Exact Referral Income Calculations (Worked Examples)</h2>
          <p class="page-sub">
            See real dollar examples of how referral bonuses add up — from inviting just a few friends to building a full 7-level team.
          </p>
        </div>

        <div class="grid-3" style="gap:14px;">
          <div class="card-green" style="padding:14px 16px;">
            <p style="font-size:11px; font-weight:800; color:var(--green-700); text-transform:uppercase;">Quick Example 1 (Direct Only)</p>
            <p style="font-size:13px; color:var(--ink-950); margin-top:4px; font-weight:600;">
              Invite <strong>5 friends</strong> who invest <strong>$500</strong> each ($2,500 volume)
            </p>
            <p class="mono" style="font-size:19px; font-weight:800; color:var(--green-700); margin-top:6px;">
              $2,500 × 5% = +$125 USDT
            </p>
          </div>
          <div class="card-blue" style="padding:14px 16px;">
            <p style="font-size:11px; font-weight:800; color:var(--blue-700); text-transform:uppercase;">Quick Example 2 (2 Levels)</p>
            <p style="font-size:13px; color:var(--ink-950); margin-top:4px; font-weight:600;">
              L1: $5,000 (5%) + L2: $5,000 (3%)
            </p>
            <p class="mono" style="font-size:19px; font-weight:800; color:var(--blue-700); margin-top:6px;">
              $250 + $150 = +$400 USDT
            </p>
          </div>
          <div class="card-gold" style="padding:14px 16px;">
            <p style="font-size:11px; font-weight:800; color:var(--gold-600); text-transform:uppercase;">Quick Example 3 (1 Big Investor)</p>
            <p style="font-size:13px; color:var(--ink-950); margin-top:4px; font-weight:600;">
              1 direct friend invests <strong>$5,000 USDT</strong>
            </p>
            <p class="mono" style="font-size:19px; font-weight:800; color:var(--gold-600); margin-top:6px;">
              $5,000 × 5% = +$250 USDT
            </p>
          </div>
        </div>

        <div class="card" style="padding:0; overflow:hidden;">
          <table>
            <thead>
              <tr>
                <th>Generation Level</th>
                <th class="text-center">Rate</th>
                <th class="text-right">Example Team Size</th>
                <th class="text-right">Avg. Plan</th>
                <th class="text-right">Level Volume</th>
                <th class="text-right">Your Referral Bonus</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="font-weight:700;">Level 1 <span style="color:var(--ink-500); font-weight:500;">(Your Directs)</span></td>
                <td class="mono text-center" style="font-weight:800; color:var(--green-700);">5.0%</td>
                <td class="mono text-right">5 members</td>
                <td class="mono text-right">$200</td>
                <td class="mono text-right">$1,000</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$50.00 USDT</td>
              </tr>
              <tr>
                <td style="font-weight:700;">Level 2</td>
                <td class="mono text-center" style="font-weight:800; color:var(--blue-700);">3.0%</td>
                <td class="mono text-right">15 members</td>
                <td class="mono text-right">$200</td>
                <td class="mono text-right">$3,000</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$90.00 USDT</td>
              </tr>
              <tr>
                <td style="font-weight:700;">Level 3</td>
                <td class="mono text-center" style="font-weight:800; color:var(--blue-700);">2.0%</td>
                <td class="mono text-right">30 members</td>
                <td class="mono text-right">$200</td>
                <td class="mono text-right">$6,000</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$120.00 USDT</td>
              </tr>
              <tr>
                <td style="font-weight:700;">Level 4</td>
                <td class="mono text-center" style="font-weight:800;">1.0%</td>
                <td class="mono text-right">50 members</td>
                <td class="mono text-right">$200</td>
                <td class="mono text-right">$10,000</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$100.00 USDT</td>
              </tr>
              <tr>
                <td style="font-weight:700;">Level 5</td>
                <td class="mono text-center" style="font-weight:800;">1.0%</td>
                <td class="mono text-right">80 members</td>
                <td class="mono text-right">$200</td>
                <td class="mono text-right">$16,000</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$160.00 USDT</td>
              </tr>
              <tr>
                <td style="font-weight:700;">Level 6</td>
                <td class="mono text-center" style="font-weight:800;">0.5%</td>
                <td class="mono text-right">100 members</td>
                <td class="mono text-right">$200</td>
                <td class="mono text-right">$20,000</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$100.00 USDT</td>
              </tr>
              <tr>
                <td style="font-weight:700;">Level 7</td>
                <td class="mono text-center" style="font-weight:800;">0.5%</td>
                <td class="mono text-right">120 members</td>
                <td class="mono text-right">$200</td>
                <td class="mono text-right">$24,000</td>
                <td class="mono text-right" style="font-weight:800; color:var(--green-700);">+$120.00 USDT</td>
              </tr>
              <tr style="background:#0b1640; color:#ffffff;">
                <td style="font-weight:800; color:#ffffff;">TOTAL 7-LEVEL TEAM</td>
                <td class="mono text-center" style="font-weight:800; color:#fbbf24;">13.0%</td>
                <td class="mono text-right" style="font-weight:800; color:#ffffff;">400 members</td>
                <td class="mono text-right" style="color:rgba(255,255,255,0.75);">$200</td>
                <td class="mono text-right" style="font-weight:800; color:#93c5fd;">$80,000</td>
                <td class="mono text-right" style="font-weight:800; font-size:16px; color:#6ee7b7;">+$740.00 USDT</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide (Illustrative examples only)</span>
        <span>https://royalty7.online · Page 8 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 9: MATCHING QUALIFICATION EXPLAINED SIMPLY ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag">8 · Referral Matching</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">How Referral Matching Works (Simple 1-to-1 Rule)</h2>
          <p class="page-sub">
            To keep team rewards fair and reward active team builders, Royalty 7 uses a transparent <strong>1-to-1 Direct Matching</strong> rule tracked live in your dashboard.
          </p>
        </div>

        <div class="grid-3" style="gap:20px;">
          <div class="card-blue" style="display:flex; flex-direction:column; gap:10px;">
            <span class="mono badge badge-blue" style="align-self:flex-start;">1 · BUILD A BRANCH</span>
            <h3 class="display" style="font-size:20px;">You Invite Friend A</h3>
            <p style="font-size:13.5px; line-height:1.55; color:var(--ink-700);">
              Friend A joins with your code (your Direct #1). Later, Friend A invites <strong>Friend B</strong> (your Level 2), who activates an investment plan.
            </p>
          </div>
          <div class="card-gold" style="display:flex; flex-direction:column; gap:10px;">
            <span class="mono badge badge-gold" style="align-self:flex-start;">2 · MATCH WITH A DIRECT</span>
            <h3 class="display" style="font-size:20px;">Add 1 Direct Referral</h3>
            <p style="font-size:13.5px; line-height:1.55; color:var(--ink-700);">
              Whenever an eligible downline activity happens in your team (Levels 1–7), having <strong>1 additional direct referral</strong> matches and qualifies your reward.
            </p>
          </div>
          <div class="card-green" style="display:flex; flex-direction:column; gap:10px;">
            <span class="mono badge badge-green" style="align-self:flex-start;">3 · UNLOCK &amp; WITHDRAW</span>
            <h3 class="display" style="font-size:20px;">Credit to Referral Wallet</h3>
            <p style="font-size:13.5px; line-height:1.55; color:var(--ink-700);">
              Once matched and approved, the bonus credits straight into your <strong>Referral Wallet</strong> — ready to withdraw in USDT directly to your wallet!
            </p>
          </div>
        </div>

        <div class="card" style="display:grid; grid-template-columns:1.25fr 1fr; gap:24px; align-items:center;">
          <div>
            <h3 class="display" style="font-size:20px;">Simple Matching Cheat Sheet</h3>
            <table style="margin-top:10px;">
              <thead>
                <tr>
                  <th>Downline Eligible Activities</th>
                  <th class="text-center">Directs Needed</th>
                  <th class="text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>1 activity in your downline</td>
                  <td class="mono text-center" style="font-weight:700;">1 additional direct</td>
                  <td class="text-right"><span class="badge badge-green">Qualified</span></td>
                </tr>
                <tr>
                  <td>3 activities in your downline</td>
                  <td class="mono text-center" style="font-weight:700;">3 eligible directs</td>
                  <td class="text-right"><span class="badge badge-green">Qualified</span></td>
                </tr>
                <tr>
                  <td>5 activities, 2 directs so far</td>
                  <td class="mono text-center" style="font-weight:700;">3 more directs</td>
                  <td class="text-right"><span class="badge badge-gold">Partially Qualified</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="card-navy" style="height:100%; display:flex; flex-direction:column; justify-content:center; gap:10px;">
            <p style="font-size:11px; font-weight:800; color:#fbbf24; text-transform:uppercase; letter-spacing:0.1em;">Live Progress Bar</p>
            <h4 class="display" style="font-size:21px;">Always Know Where You Stand</h4>
            <p style="font-size:13px; color:rgba(255,255,255,0.82); line-height:1.55;">
              Your <strong>Referral &amp; Matching</strong> page automatically shows your exact direct count, downline activity count, remaining directs needed, and earned Referral Wallet balance — updated in real time.
            </p>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 9 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 10: WALLETS & WITHDRAWAL RULES ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag green">9 · Wallets &amp; Withdrawals</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">Clear Wallets &amp; Simple Withdrawal Rules</h2>
          <p class="page-sub">
            Your balances are cleanly separated so you always see exactly what is invested and how much profit you can withdraw right now.
          </p>
        </div>

        <div class="grid-3" style="gap:18px;">
          <div class="card-green" style="display:flex; flex-direction:column; gap:6px;">
            <span class="badge badge-green" style="align-self:flex-start;">WITHDRAWABLE · 100% PAYOUT</span>
            <h3 class="display" style="font-size:21px; margin-top:4px;">ROI Wallet</h3>
            <p style="font-size:13px; color:#065f46; line-height:1.5;">
              Automatically receives your <strong>7% daily trading profits</strong> every Mon–Fri night at 12:00 AM IST. Withdraw anytime from $10 USDT.
            </p>
          </div>
          <div class="card-blue" style="display:flex; flex-direction:column; gap:6px;">
            <span class="badge badge-blue" style="align-self:flex-start;">WITHDRAWABLE · 100% PAYOUT</span>
            <h3 class="display" style="font-size:21px; margin-top:4px;">Referral Wallet</h3>
            <p style="font-size:13px; color:#1e3a8a; line-height:1.5;">
              Receives all approved <strong>7-level team referral bonuses</strong>. Completely separate from your ROI Wallet so team income stays crystal-clear.
            </p>
          </div>
          <div class="card-soft" style="display:flex; flex-direction:column; gap:6px;">
            <span class="badge" style="align-self:flex-start; background:#e2e8f0; color:#334155;">FOR INVESTING ONLY</span>
            <h3 class="display" style="font-size:21px; margin-top:4px;">Main Deposit Wallet</h3>
            <p style="font-size:13px; color:var(--ink-700); line-height:1.5;">
              Holds incoming BEP20/TRC20 USDT deposits used to activate plans. <strong>Deposits are non-refundable</strong> — only earned profits are withdrawable.
            </p>
          </div>
        </div>

        <div class="grid-2" style="gap:20px;">
          <div class="card">
            <h3 class="display" style="font-size:18px; margin-bottom:10px;">Allowed Withdrawal Amounts (Round Steps)</h3>
            <p style="font-size:12.5px; color:var(--ink-500); margin-bottom:10px;">
              Minimum withdrawal is <strong>$10 USDT</strong>. Request withdrawals in clean round steps:
            </p>
            <div style="display:flex; flex-direction:column; gap:8px;" class="mono">
              <div style="background:var(--soft); border:1px solid var(--line); border-radius:8px; padding:8px 12px; font-size:12.5px; font-weight:700;">
                10 · 20 · 30 · 40 · 50 · 60 · 70 · 80 · 90 USDT
              </div>
              <div style="background:var(--soft); border:1px solid var(--line); border-radius:8px; padding:8px 12px; font-size:12.5px; font-weight:700;">
                100 · 200 · 300 · 400 · 500 · 600 · 700 · 800 · 900 USDT
              </div>
              <div style="background:var(--soft); border:1px solid var(--line); border-radius:8px; padding:8px 12px; font-size:12.5px; font-weight:700;">
                1,000 · 2,000 · 3,000 … 9,000 · 10,000 · 20,000 … USDT
              </div>
            </div>
          </div>

          <div class="card-navy" style="display:flex; flex-direction:column; justify-content:space-between; gap:12px;">
            <div>
              <p style="font-size:11px; font-weight:800; color:#6ee7b7; text-transform:uppercase; letter-spacing:0.1em;">Full Profit Payout</p>
              <h3 class="display" style="font-size:24px; margin-top:4px;">Keep 100% of Your Profits</h3>
              <p style="font-size:13px; color:rgba(255,255,255,0.82); margin-top:6px; line-height:1.5;">
                Withdraw <strong>$100 USDT</strong> → Receive <strong>$100 USDT</strong>.<br />
                Withdraw <strong>$500 USDT</strong> → Receive <strong>$500 USDT</strong>.<br />
                Supported directly on <strong>USDT BEP20</strong> and <strong>USDT TRC20</strong>.
              </p>
            </div>
            <div style="background:rgba(255,255,255,0.1); border-radius:10px; padding:10px 14px; font-size:12px; color:#fde68a;">
              Save your personal BEP20 or TRC20 wallet address once in <strong>Withdraw USDT</strong> — live balances for both wallets appear right on the withdrawal screen.
            </div>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 10 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 11: HOW TO START IN 60 SECONDS ==================== -->
    <section class="page">
      <div class="topbar">
        <div class="brand-pill">
          <img src="${MARK_URI}" alt="R7" />
          <span>Royalty 7</span>
        </div>
        <span class="section-tag">10 · Quick Start Guide</span>
      </div>
      <div class="content">
        <div>
          <h2 class="page-title">How to Start Earning in Under 60 Seconds</h2>
          <p class="page-sub">
            No complicated paperwork, no email verification wait — just 4 simple steps on your phone or laptop at <strong>royalty7.online</strong>.
          </p>
        </div>

        <div class="grid-2" style="gap:18px;">
          <div class="card" style="display:flex; gap:16px; align-items:flex-start;">
            <div class="mono" style="min-width:44px; height:44px; border-radius:12px; background:var(--blue-600); color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:800;">1</div>
            <div>
              <h3 class="display" style="font-size:19px;">Sign Up With Your Referral Code</h3>
              <p style="font-size:13px; color:var(--ink-700); margin-top:4px; line-height:1.5;">
                Open your sponsor&apos;s link (or visit <strong>royalty7.online/register</strong>), enter their Referral Code and your details. Your account is <strong>active immediately</strong> — sign in right away!
              </p>
            </div>
          </div>

          <div class="card" style="display:flex; gap:16px; align-items:flex-start;">
            <div class="mono" style="min-width:44px; height:44px; border-radius:12px; background:var(--gold-500); color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:800;">2</div>
            <div>
              <h3 class="display" style="font-size:19px;">Deposit USDT ($10 Minimum)</h3>
              <p style="font-size:13px; color:var(--ink-700); margin-top:4px; line-height:1.5;">
                Go to <strong>Deposit USDT</strong>, select <strong>BEP20</strong> or <strong>TRC20</strong>, enter your amount (e.g. $100), click <strong>Generate Deposit Address</strong>, and send USDT using the QR code or address.
              </p>
            </div>
          </div>

          <div class="card" style="display:flex; gap:16px; align-items:flex-start;">
            <div class="mono" style="min-width:44px; height:44px; border-radius:12px; background:var(--green-600); color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:800;">3</div>
            <div>
              <h3 class="display" style="font-size:19px;">Tap &ldquo;Invest Now &amp; Activate&rdquo;</h3>
              <p style="font-size:13px; color:var(--ink-700); margin-top:4px; line-height:1.5;">
                Open <strong>Investment Plans</strong>, enter your USDT amount ($10 – $50,000), accept the disclosure, and tap <strong>Invest Now</strong>. Your 20 trading-day schedule begins instantly!
              </p>
            </div>
          </div>

          <div class="card" style="display:flex; gap:16px; align-items:flex-start;">
            <div class="mono" style="min-width:44px; height:44px; border-radius:12px; background:var(--violet-600); color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:800;">4</div>
            <div>
              <h3 class="display" style="font-size:19px;">Collect 12 AM Profits &amp; Share Your Link</h3>
              <p style="font-size:13px; color:var(--ink-700); margin-top:4px; line-height:1.5;">
                Watch <strong>7% daily profit</strong> land in your <strong>ROI Wallet</strong> every Mon–Fri at 12:00 AM IST. Share your personal referral code from <strong>Team Hierarchy</strong> to earn 7-level bonuses too!
              </p>
            </div>
          </div>
        </div>

        <div class="card-blue" style="display:flex; align-items:center; justify-content:space-between; gap:20px;">
          <div>
            <h4 class="display" style="font-size:18px; color:var(--navy-950);">Real-Time Blockchain Tracking — Everything Visible 24/7</h4>
            <p style="font-size:13px; color:var(--ink-700); margin-top:3px;">
              Live on-chain deposit confirmations, daily ROI profit history, multi-generation Team Hierarchy tree, and transparent double-entry activity logs inside one clean mobile-friendly dashboard.
            </p>
          </div>
          <span class="mono badge badge-blue" style="white-space:nowrap; padding:8px 14px; font-size:12px;">BEP20 + TRC20 LIVE</span>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Simple Investment &amp; Referral Guide</span>
        <span>https://royalty7.online · Page 11 of 12</span>
      </div>
    </section>

    <!-- ==================== PAGE 12: CLOSING CTA & RISK DISCLOSURE ==================== -->
    <section class="page page-dark">
      <div style="flex:1; padding:44px 58px 26px; display:flex; flex-direction:column; justify-content:space-between;">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <div style="background:#ffffff; border-radius:14px; padding:7px 14px; display:inline-flex; align-items:center;">
            <img src="${LOGO_URI}" alt="Royalty 7" style="height:40px; width:auto; display:block;" />
          </div>
          <span style="font-size:12px; font-weight:800; color:#fde68a; letter-spacing:0.1em; text-transform:uppercase;">
            Start Today · Royalty 7
          </span>
        </div>

        <div style="text-align:center; max-width:900px; margin:0 auto;">
          <p style="font-size:13px; font-weight:800; letter-spacing:0.14em; text-transform:uppercase; color:#6ee7b7; margin-bottom:12px;">
            Ready to Invest, Earn &amp; Grow?
          </p>
          <h2 class="display" style="font-size:48px; font-weight:800; line-height:1.08; color:#ffffff;">
            Start With Just <span class="gold-accent">$10 USDT</span>.<br />
            Earn Every Weekday Night at 12:00 AM.
          </h2>
          <p style="margin-top:16px; font-size:16.5px; color:rgba(255,255,255,0.82); line-height:1.55;">
            Ask the person who shared this guide with you for their <strong>Royalty 7 Referral Code</strong>,
            create your account in seconds, and launch your first USDT plan today.
          </p>

          <div style="margin-top:26px; display:inline-flex; align-items:center; gap:18px; background:linear-gradient(90deg,#f59e0b,#fbbf24); color:#050b24; padding:14px 34px; border-radius:999px; font-weight:800; font-size:18px; border:2px solid #fde68a;">
            <span>Visit Official Portal:</span>
            <span class="mono" style="font-weight:800;">https://royalty7.online</span>
          </div>
        </div>

        <div style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.16); border-radius:14px; padding:16px 22px;">
          <p style="font-size:11px; font-weight:800; color:#fde68a; text-transform:uppercase; letter-spacing:0.08em; margin-bottom:5px;">
            Important Risk &amp; Policy Notice
          </p>
          <p style="font-size:11.5px; line-height:1.55; color:rgba(255,255,255,0.74);">
            All USDT deposits made to Royalty 7 are final and non-refundable; only earned profits in your ROI Wallet and approved rewards in your Referral Wallet are withdrawable (minimum $10 USDT, round steps of 10/100/1,000, 100% full payout). Cryptocurrency and international commodity trading carry market risk, and returns are illustrative and never guaranteed. Please review our Terms &amp; Conditions, Privacy Policy, and Risk Disclosure at <strong>royalty7.online</strong> before participating, and only invest funds you are comfortable committing.
          </p>
        </div>
      </div>
      <div class="footer">
        <span>Royalty 7 · Invest • Earn • Grow</span>
        <span>https://royalty7.online · Page 12 of 12</span>
      </div>
    </section>

  </div>
</body>
</html>
`;

fs.writeFileSync(OUT_HTML, html, "utf8");
console.log(`[pdf] Wrote ${OUT_HTML}`);

const chromeBin = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
execFileSync(
  chromeBin,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--print-to-pdf-no-header",
    `--print-to-pdf=${OUT_PDF}`,
    `file://${OUT_HTML}`,
  ],
  { stdio: "inherit" }
);

const stat = fs.statSync(OUT_PDF);
console.log(`[pdf] Rendered ${OUT_PDF} (${(stat.size / 1024).toFixed(1)} KB)`);
