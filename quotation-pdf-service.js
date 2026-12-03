const fs = require('node:fs');
const path = require('node:path');

// ============================================================================
// VIMS Enterprise — Agency-Grade True Vector PDF Quotation Generator (PDFKit)
// Replicates the exact Trip Titan gold-standard vector PDF layout:
// - 100% sharp selectable vector text & crisp 0.5pt table borders at any zoom
// - TrueType Unicode font with guaranteed Indian Rupee (₹) glyph
// - Exact GST math (CGST 9% + SGST 9% + Round Off => Exact .00 Total Amount)
// - Optional Special Offer Discount row & Final Payable Amount
// - Full TMB Bank Details (D.No. 88/43, South Car Street, Chidambaram...)
// - High-res rounded VIMS Logo & transparent M. Sathya Authorised Signatory
// - Guaranteed single-page A4 fit (auto-adapts spacing for 4 to 10 line items)
// ============================================================================

const PUBLIC_DIR = path.join(__dirname, 'public');

const QUOTATION_LOCATION_PROFILES = {
  IN: {
    locationKey: 'IN',
    countryLabel: 'India',
    currency: 'INR',
    curSym: '₹',
    isExport: false,
    locale: 'en-IN',
    wordsPrefix: 'Rupees',
    defaultPlaceOfSupply: 'Tamil Nadu',
    exportTerm: 'GST @ 18% is charged as applicable. A tax invoice will be issued on receipt of payment.',
    bankRows: [
      { k: 'Account Name', v: 'VIMS ENTERPRISE', bold: true },
      { k: 'Bank', v: 'Tamilnad Mercantile Bank Ltd', bold: false },
      { k: 'Account No.', v: '312150050800400', bold: true },
      { k: 'IFSC', v: 'TMBL0000312', bold: true },
      { k: 'Branch', v: 'D.No. 88/43, South Car Street,\nChidambaram – 608 001,\nCuddalore Dist., Tamil Nadu', bold: false }
    ]
  },
  US: {
    locationKey: 'US',
    countryLabel: 'United States',
    currency: 'USD',
    curSym: '$',
    isExport: true,
    locale: 'en-US',
    wordsPrefix: 'US Dollars',
    defaultPlaceOfSupply: 'United States (Export of Services)',
    exportTerm: 'Export of Services – Zero-Rated Supply (0% GST). Payment accepted via local US ACH or Fedwire transfer in USD.',
    bankRows: [
      { k: 'Account Name', v: 'VIMS ENTERPRISE', bold: true },
      { k: 'Bank Name', v: 'Community Federal Savings Bank', bold: false },
      { k: 'Account No.', v: '8339017853 (Business Checking)', bold: true },
      { k: 'Routing No.', v: 'ACH: 026073150\nFedwire: 026073008', bold: true },
      { k: 'Address', v: '5 Penn Plaza, 14th Floor,\nNew York, NY 10001, US', bold: false }
    ]
  },
  AU: {
    locationKey: 'AU',
    countryLabel: 'Australia',
    currency: 'AUD',
    curSym: 'A$',
    isExport: true,
    locale: 'en-AU',
    wordsPrefix: 'Australian Dollars',
    defaultPlaceOfSupply: 'Australia (Export of Services)',
    exportTerm: 'Export of Services – Zero-Rated Supply (0% GST). Payment accepted via local Australian BECS / NPP / Osko transfer in AUD.',
    bankRows: [
      { k: 'Account Name', v: 'VIMS ENTERPRISE', bold: true },
      { k: 'Bank Name', v: 'BC Payments (Business Checking)', bold: false },
      { k: 'Account No.', v: '054891797', bold: true },
      { k: 'BSB Number', v: '252000 (BECS / NPP / Osko)', bold: true },
      { k: 'Address', v: 'Level 11/10 Carrington St,\nSydney NSW 2000, Australia', bold: false }
    ]
  },
  AE: {
    locationKey: 'AE',
    countryLabel: 'United Arab Emirates',
    currency: 'AED',
    curSym: 'AED',
    isExport: true,
    locale: 'en-US',
    wordsPrefix: 'UAE Dirhams',
    defaultPlaceOfSupply: 'Dubai, UAE (Export of Services)',
    exportTerm: 'Export of Services – Zero-Rated Supply (0% GST). Payment accepted via local UAE IPP / FTS bank transfer in AED.',
    bankRows: [
      { k: 'Account Name', v: 'VIMS ENTERPRISE', bold: true },
      { k: 'Bank Name', v: 'Zand Bank PJSC (Business Checking)', bold: false },
      { k: 'IBAN', v: 'AE830960000691060030945', bold: true },
      { k: 'BIC / SWIFT', v: 'ZANDAEAAXXX (IPP / FTS)', bold: true },
      { k: 'Address', v: '1st Floor, Emaar Square, Building 6,\nDubai, United Arab Emirates', bold: false }
    ]
  }
};

function resolveLocationProfile(rawLocation, rawCurrency) {
  const loc = String(rawLocation || '').trim().toUpperCase();
  if (QUOTATION_LOCATION_PROFILES[loc]) return QUOTATION_LOCATION_PROFILES[loc];
  const cur = String(rawCurrency || '').trim().toUpperCase();
  if (cur === 'USD') return QUOTATION_LOCATION_PROFILES.US;
  if (cur === 'AUD') return QUOTATION_LOCATION_PROFILES.AU;
  if (cur === 'AED') return QUOTATION_LOCATION_PROFILES.AE;
  return QUOTATION_LOCATION_PROFILES.IN;
}

function round2(v) {
  return Number((Number(v) || 0).toFixed(2));
}

function formatCurrencyNum(v, currency = 'INR') {
  const num = Number(v) || 0;
  const neg = num < 0;
  const abs = Math.abs(num);
  const locale = String(currency || 'INR').toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return neg ? `-${formatted}` : formatted;
}

function formatCurrencyInt(v, currency = 'INR') {
  const locale = String(currency || 'INR').toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  return Math.round(Number(v) || 0).toLocaleString(locale);
}

function numberToIndianWords(num) {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return 'Rupees Zero Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (x) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? '-' + a[x % 10] : ''}`);
  const parts = [];
  let rem = n;
  if (rem >= 10000000) {
    parts.push(`${twoDigits(Math.floor(rem / 10000000))} Crore`);
    rem %= 10000000;
  }
  if (rem >= 100000) {
    parts.push(`${twoDigits(Math.floor(rem / 100000))} Lakh`);
    rem %= 100000;
  }
  if (rem >= 1000) {
    parts.push(`${twoDigits(Math.floor(rem / 1000))} Thousand`);
    rem %= 1000;
  }
  if (rem >= 100) {
    parts.push(`${a[Math.floor(rem / 100)]} Hundred`);
    rem %= 100;
  }
  if (rem > 0) {
    if (parts.length > 0) parts.push('and');
    parts.push(twoDigits(rem));
  }
  return `Rupees ${parts.join(' ')} Only`;
}

function numberToIntlWords(num, prefix = 'US Dollars') {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return `${prefix} Zero Only`;
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const threeDigits = (x) => {
    const out = [];
    if (x >= 100) {
      out.push(`${a[Math.floor(x / 100)]} Hundred`);
      x %= 100;
    }
    if (x > 0) {
      out.push(x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? '-' + a[x % 10] : ''}`);
    }
    return out.join(' ');
  };
  const parts = [];
  let rem = n;
  if (rem >= 1000000) {
    parts.push(`${threeDigits(Math.floor(rem / 1000000))} Million`);
    rem %= 1000000;
  }
  if (rem >= 1000) {
    parts.push(`${threeDigits(Math.floor(rem / 1000))} Thousand`);
    rem %= 1000;
  }
  if (rem > 0) {
    parts.push(threeDigits(rem));
  }
  return `${prefix} ${parts.join(' ')} Only`;
}

function pickBestFontFamily(doc) {
  const candidates = [
    {
      name: 'LiberationSans',
      regular: '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
      bold: '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
      italic: '/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf'
    },
    {
      name: 'DejaVuSans',
      regular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
      bold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
      italic: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf'
    },
    {
      name: 'WindowsArial',
      regular: 'C:\\Windows\\Fonts\\arial.ttf',
      bold: 'C:\\Windows\\Fonts\\arialbd.ttf',
      italic: 'C:\\Windows\\Fonts\\ariali.ttf'
    }
  ];

  let fallbackLoaded = null;

  for (const fam of candidates) {
    if (fs.existsSync(fam.regular) && fs.existsSync(fam.bold)) {
      try {
        const regKey = `${fam.name}_Reg`;
        const boldKey = `${fam.name}_Bold`;
        const italKey = `${fam.name}_Ital`;
        doc.registerFont(regKey, fam.regular);
        doc.registerFont(boldKey, fam.bold);
        doc.registerFont(italKey, fs.existsSync(fam.italic) ? fam.italic : fam.regular);
        doc.font(regKey);
        const underlying = doc._font && doc._font.font;
        const hasRupee = underlying && typeof underlying.hasGlyphForCodePoint === 'function'
          ? underlying.hasGlyphForCodePoint(0x20B9)
          : false;
        if (hasRupee) {
          return { regular: regKey, bold: boldKey, italic: italKey, hasRupee: true };
        }
        if (!fallbackLoaded) {
          fallbackLoaded = { regular: regKey, bold: boldKey, italic: italKey, hasRupee: false };
        }
      } catch {
        // try next candidate
      }
    }
  }

  return fallbackLoaded || { regular: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', hasRupee: false };
}

function normalizeQuotationData(raw = {}) {
  const locProfile = resolveLocationProfile(raw.locationKey, raw.currency);
  const currency = ['INR', 'USD', 'AUD', 'AED'].includes(String(raw.currency || '').toUpperCase())
    ? String(raw.currency).toUpperCase()
    : locProfile.currency;
  const isExport = currency !== 'INR';
  const isUsd = isExport; // Kept true for all Zero-Rated Export currencies so tax layout stays export-compliant
  const curProfile = resolveLocationProfile(null, currency);
  const curSym = currency === 'INR' ? '₹' : (curProfile.curSym || currency);

  const clientName = String(raw.clientName || 'Valued Client').trim();
  const clientPhone = String(raw.clientPhone || '').trim();
  const clientEmail = String(raw.clientEmail || '').trim();
  const clientAddress = String(raw.clientAddress || '').trim();
  const quotationNo = String(raw.quotationNo || 'VE/QT/25-26/001').trim();
  const date = String(raw.date || '').trim();
  const validTill = String(raw.validTill || '').trim();
  const placeOfSupply = String(raw.placeOfSupply || locProfile.defaultPlaceOfSupply).trim();
  const projectTitle = String(raw.projectTitle || 'Website & Digital Solution').trim();
  const deliveryText = String(raw.deliveryText || '15–20 working days from receipt of advance and content.').trim();
  const sectionATitle = String(raw.sectionATitle || 'A. Development & Customization').trim();
  const sectionBTitle = String(raw.sectionBTitle || 'B. Hosting, Security & Support').trim();
  const sectionALabel = String(raw.sectionALabel || 'Development charges (A)').trim();
  const sectionBLabel = String(raw.sectionBLabel || 'Hosting & Support charges (B)').trim();

  const cleanItems = (arr, defaultSac = '998314') =>
    (Array.isArray(arr) ? arr : [])
      .map((it) => ({
        title: String(it?.title || '').trim(),
        sub: String(it?.sub || '').trim(),
        sac: String(it?.sac || defaultSac).trim() || defaultSac,
        qty: String(it?.qty || '1').trim() || '1',
        amount: Math.max(0, round2(Number(it?.amount) || 0))
      }))
      .filter((it) => it.title);

  const sectionAItems = cleanItems(raw.sectionAItems, '998314');
  const sectionBItems = cleanItems(raw.sectionBItems, '998315');

  const secATotal = round2(sectionAItems.reduce((s, r) => s + r.amount, 0));
  const secBTotal = round2(sectionBItems.reduce((s, r) => s + r.amount, 0));
  const taxable = round2(secATotal + secBTotal);

  // INR quotes include 9% CGST + 9% SGST + Round Off; International export quotes are Zero-Rated (0% Export GST)
  const cgst = isExport ? 0 : round2(taxable * 0.09);
  const sgst = isExport ? 0 : round2(taxable * 0.09);
  const rawGross = round2(taxable + cgst + sgst);

  const requestedTarget = Number(raw.targetTotal || 0);
  const grossTotal = (requestedTarget > 0 && Math.abs(requestedTarget - rawGross) <= 2)
    ? Math.round(requestedTarget)
    : Math.round(rawGross);
  const roundOff = isExport ? 0 : round2(grossTotal - rawGross);

  const discountPct = Math.min(90, Math.max(0, Number(raw.discountPct || 0)));
  const discountAmount = discountPct > 0 ? Math.round(grossTotal * (discountPct / 100)) : 0;
  const finalPayable = Math.max(0, Math.round(grossTotal - discountAmount));

  const advancePct = Math.min(100, Math.max(10, Number(raw.advancePct || 60)));
  const balancePct = 100 - advancePct;
  const advanceAmount = Math.round(finalPayable * (advancePct / 100));
  const balanceAmount = Math.max(0, Math.round(finalPayable - advanceAmount));

  const amtSymPrefix = curSym.length > 2 ? `${curSym} ` : curSym;
  const terms = Array.isArray(raw.terms) && raw.terms.length
    ? raw.terms.map((t) => String(t || '').trim()).filter(Boolean)
    : [
        `${clientName} to provide logo, photos, text, and content details before work starts.`,
        'Includes post-launch customization and support as specified above. New modules beyond scope will be quoted separately.',
        'Domain, hosting, and SSL renewal after 1 year will be charged separately.',
        `The advance of ${amtSymPrefix}${formatCurrencyInt(advanceAmount, currency)} is non-refundable once work has started. Cloud, domain, and SSL charges are non-refundable once activated.`,
        locProfile.exportTerm
      ];

  const customBankRows = Array.isArray(raw.bankRows)
    ? raw.bankRows
        .map((r) => ({
          k: String(r?.k || '').trim(),
          v: String(r?.v || '').trim(),
          bold: Boolean(r?.bold)
        }))
        .filter((r) => r.k && r.v)
    : [];
  const bankRows = customBankRows.length >= 2 ? customBankRows : locProfile.bankRows;

  const amountInWords = currency === 'INR'
    ? numberToIndianWords(finalPayable)
    : numberToIntlWords(finalPayable, curProfile.wordsPrefix || 'US Dollars');

  return {
    locationKey: locProfile.locationKey,
    currency,
    curSym,
    isExport,
    isUsd,
    clientName,
    clientPhone,
    clientEmail,
    clientAddress,
    quotationNo,
    date,
    validTill,
    placeOfSupply,
    projectTitle,
    deliveryText,
    sectionATitle,
    sectionBTitle,
    sectionALabel,
    sectionBLabel,
    sectionAItems,
    sectionBItems,
    secATotal,
    secBTotal,
    taxable,
    cgst,
    sgst,
    roundOff,
    grossTotal,
    discountPct,
    discountAmount,
    finalPayable,
    advancePct,
    balancePct,
    advanceAmount,
    balanceAmount,
    amountInWords,
    bankRows,
    terms
  };
}

function generateQuotationVectorPdfBuffer(rawPayload) {
  return new Promise((resolve, reject) => {
    try {
      const PDFDocument = require('pdfkit');
      const q = normalizeQuotationData(rawPayload);

      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
        compress: true,
        info: {
          Title: `Quotation ${q.quotationNo} - ${q.clientName}`,
          Author: 'VIMS Enterprise',
          Subject: q.projectTitle,
          Creator: 'VIMS Enterprise Quotation Engine'
        }
      });

      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const fonts = pickBestFontFamily(doc);
      const R = fonts.regular;
      const B = fonts.bold;
      const I = fonts.italic;
      const CUR = q.currency === 'INR' ? (fonts.hasRupee ? '₹' : 'Rs.') : q.curSym;
      const fmtAmt = (val) => formatCurrencyNum(val, q.currency);

      // Page geometry (A4 = 595.28 x 841.89 pt)
      const PAGE_W = 595.28;
      const PAGE_H = 841.89;
      const ML = 38;
      const MR = 38;
      const CW = PAGE_W - ML - MR; // 519.28 pt

      // Palette (Exact Trip Titan Executive Navy & Slate)
      const NAVY = '#1E2952';
      const INK = '#111827';
      const TEXT = '#1F2937';
      const MUTED = '#4B5563';
      const BORDER = '#64748B';
      const HEAD_BG = '#E8ECF2';
      const SUB_BG = '#F3F6FA';
      const TOTAL_BG = '#E6ECF5';

      // Adaptive vertical density so 5-item quotes match Trip Titan's spacious feel
      // AND 9-item Complete/Enterprise quotes ALSO fit cleanly on ONE single A4 page!
      const totalItems = q.sectionAItems.length + q.sectionBItems.length;
      const hasDiscount = q.discountPct > 0 && q.discountAmount > 0;
      const hasRoundOff = Math.abs(q.roundOff) > 0.0001;
      const dense = totalItems >= 8 || (totalItems >= 7 && hasDiscount);
      const medium = !dense && totalItems >= 6;

      const tblFont = dense ? 7.8 : medium ? 8.2 : 8.6;
      const subFont = dense ? 6.9 : medium ? 7.3 : 7.6;
      const cellPadY = dense ? 2.6 : medium ? 3.5 : 4.6;
      const sumPadY = dense ? 2.7 : medium ? 3.5 : 4.2;
      const secGap = dense ? 6 : medium ? 8 : 10;

      let y = dense ? 22 : 28;

      // ======================================================================
      // 1. TOP COMPANY LETTERHEAD (Rounded VIMS Logo + Address | GSTIN & Info)
      // ======================================================================
      const logoSize = dense ? 42 : 46;
      const logoPath = path.join(PUBLIC_DIR, 'vims-logo.jpg');
      if (fs.existsSync(logoPath)) {
        doc.save();
        doc.roundedRect(ML, y, logoSize, logoSize, 8).clip();
        doc.image(logoPath, ML, y, { width: logoSize, height: logoSize });
        doc.restore();
      }

      const brandX = ML + logoSize + 10;
      doc.font(B).fontSize(16.5).fillColor(NAVY)
        .text('VIMS ENTERPRISE', brandX, y + 1, { lineBreak: false });

      doc.font(R).fontSize(8.2).fillColor(MUTED)
        .text('Ground Floor, 13/18B, Bangalathan Street, Keel Bhuvanagiri, Bhuvanagiri,', brandX, y + 21, { lineBreak: false })
        .text('Cuddalore, Tamil Nadu – 608 601', brandX, y + 32, { lineBreak: false });

      const rightBlockW = 195;
      const rightBlockX = ML + CW - rightBlockW;
      doc.font(B).fontSize(8.3).fillColor(INK)
        .text('GSTIN: 33BSRPS0448G1ZH', rightBlockX, y + 1, { width: rightBlockW, align: 'right', lineBreak: false });
      doc.font(R).fontSize(8.2).fillColor(TEXT)
        .text('+91 99406 60868 / +91 97896 92447', rightBlockX, y + 12.5, { width: rightBlockW, align: 'right', lineBreak: false })
        .text('vimal@vimsenterprise.com', rightBlockX, y + 24, { width: rightBlockW, align: 'right', lineBreak: false })
        .text('www.vimsenterprise.com', rightBlockX, y + 35.5, { width: rightBlockW, align: 'right', lineBreak: false });

      y += logoSize + 7;

      // Crisp Navy Horizontal Rule
      doc.save()
        .lineWidth(1.5)
        .strokeColor(NAVY)
        .moveTo(ML, y)
        .lineTo(ML + CW, y)
        .stroke()
        .restore();

      y += dense ? 6 : 8;

      // ======================================================================
      // 2. CENTERED "QUOTATION" TITLE (Wide Letter Spacing)
      // ======================================================================
      doc.font(B).fontSize(12.5).fillColor(INK)
        .text('QUOTATION', ML, y, { width: CW, align: 'center', characterSpacing: 2.8 });
      y += dense ? 17 : 20;

      // ======================================================================
      // 3. TWO-COLUMN CLIENT & QUOTATION METADATA BOX
      // ======================================================================
      const metaLeftW = Math.round(CW * 0.56);
      const metaRightW = CW - metaLeftW;
      const metaPadX = 8;
      const metaPadY = 6;
      const lineH = 12.5;

      const leftRows = [];
      if (q.clientPhone) leftRows.push({ k: 'Phone', v: q.clientPhone });
      if (q.clientEmail) leftRows.push({ k: 'Email', v: q.clientEmail });
      if (q.clientAddress) {
        leftRows.push({ k: 'Address', v: q.clientAddress });
      } else if (!q.clientEmail) {
        leftRows.push({ k: 'Address', v: '______________________________' });
      }

      const rightRows = [
        { k: 'Quotation No.', v: q.quotationNo, bold: false },
        { k: 'Date', v: q.date },
        { k: 'Valid Till', v: q.validTill },
        { k: 'Place of Supply', v: q.placeOfSupply }
      ];

      const leftNeedH = metaPadY * 2 + 12 + 13.5 + (leftRows.length * lineH);
      const rightNeedH = metaPadY * 2 + (rightRows.length * lineH);
      const metaBoxH = Math.max(leftNeedH, rightNeedH);

      doc.save()
        .lineWidth(0.55)
        .strokeColor(BORDER)
        .rect(ML, y, CW, metaBoxH)
        .stroke()
        .moveTo(ML + metaLeftW, y)
        .lineTo(ML + metaLeftW, y + metaBoxH)
        .stroke()
        .restore();

      // Left column content
      let ly = y + metaPadY;
      doc.font(B).fontSize(8.6).fillColor(INK).text('To,', ML + metaPadX, ly, { lineBreak: false });
      ly += 12;
      doc.font(B).fontSize(9.5).fillColor(INK)
        .text(q.clientName, ML + metaPadX, ly, { width: metaLeftW - metaPadX * 2, ellipsis: true, lineBreak: false });
      ly += 13.5;

      for (const row of leftRows) {
        doc.font(R).fontSize(8.4).fillColor(MUTED)
          .text(row.k, ML + metaPadX, ly, { width: 46, lineBreak: false });
        doc.font(R).fontSize(8.4).fillColor(INK)
          .text(`: ${row.v}`, ML + metaPadX + 46, ly, { width: metaLeftW - metaPadX * 2 - 46, ellipsis: true, lineBreak: false });
        ly += lineH;
      }

      // Right column content
      let ry = y + metaPadY;
      const rx = ML + metaLeftW + metaPadX;
      const rLabelW = 74;
      for (const row of rightRows) {
        doc.font(R).fontSize(8.4).fillColor(MUTED)
          .text(row.k, rx, ry, { width: rLabelW, lineBreak: false });
        doc.font(R).fontSize(8.4).fillColor(INK)
          .text(`: ${row.v}`, rx + rLabelW, ry, { width: metaRightW - metaPadX * 2 - rLabelW, ellipsis: true, lineBreak: false });
        ry += lineH;
      }

      y += metaBoxH + (dense ? 6 : 8);

      // ======================================================================
      // 4. CLEAN GREETING (Exact Trip Titan Style)
      // ======================================================================
      doc.font(R).fontSize(8.7).fillColor(INK)
        .text('Dear Sir/Madam,', ML, y, { width: CW });
      y += 12.5;
      doc.font(R).fontSize(8.7).fillColor(INK)
        .text(`Thank you for your enquiry. We are pleased to quote for the ${q.projectTitle} as detailed below.`, ML, y, { width: CW });
      y = doc.y + (dense ? 5 : 7);

      // ======================================================================
      // 5. ITEMISED VECTOR QUOTATION TABLE (0.5pt Crisp Borders)
      // ======================================================================
      const colW = [34, CW - 34 - 52 - 38 - 88, 52, 38, 88];
      const colX = [
        ML,
        ML + colW[0],
        ML + colW[0] + colW[1],
        ML + colW[0] + colW[1] + colW[2],
        ML + colW[0] + colW[1] + colW[2] + colW[3]
      ];

      function drawCellBox(x, topY, w, h, fillColor) {
        doc.save();
        if (fillColor) {
          doc.fillColor(fillColor).rect(x, topY, w, h).fill();
        }
        doc.lineWidth(0.5).strokeColor(BORDER).rect(x, topY, w, h).stroke();
        doc.restore();
      }

      // Table Header Row
      const headH = dense ? 18 : 20;
      const headers = [
        { text: 'S.No', align: 'center' },
        { text: 'Description', align: 'left' },
        { text: 'SAC', align: 'center' },
        { text: 'Qty', align: 'center' },
        { text: `Amount (${CUR})`, align: 'right' }
      ];
      headers.forEach((h, i) => {
        drawCellBox(colX[i], y, colW[i], headH, HEAD_BG);
        doc.font(B).fontSize(tblFont).fillColor(INK)
          .text(h.text, colX[i] + 5, y + (headH - tblFont) / 2 - 0.8, {
            width: colW[i] - 10,
            align: h.align,
            lineBreak: false
          });
      });
      y += headH;

      // Section Band Helper (e.g., "A. Website Development")
      function drawSectionRow(titleText) {
        const h = dense ? 16 : 18;
        drawCellBox(colX[0], y, colW[0], h, SUB_BG);
        drawCellBox(colX[1], y, CW - colW[0], h, SUB_BG);
        doc.font(B).fontSize(tblFont).fillColor(INK)
          .text(titleText, colX[1] + 5, y + (h - tblFont) / 2 - 0.8, {
            width: CW - colW[0] - 10,
            align: 'left',
            lineBreak: false
          });
        y += h;
      }

      // Line Item Row Helper (dynamic height for wrapped title + subtitle)
      let sno = 0;
      function drawItemRow(item) {
        sno += 1;
        const descInnerW = colW[1] - 10;
        doc.font(R).fontSize(tblFont);
        const titleH = doc.heightOfString(item.title, { width: descInnerW, lineGap: 1 });
        let subH = 0;
        if (item.sub) {
          doc.font(R).fontSize(subFont);
          subH = doc.heightOfString(item.sub, { width: descInnerW, lineGap: 0.8 }) + 2;
        }
        const rowH = Math.max(dense ? 16 : 19, titleH + subH + cellPadY * 2);

        for (let i = 0; i < 5; i++) {
          drawCellBox(colX[i], y, colW[i], rowH, null);
        }

        const textTop = y + cellPadY;
        doc.font(R).fontSize(tblFont).fillColor(INK)
          .text(String(sno), colX[0] + 3, textTop, { width: colW[0] - 6, align: 'center' });

        doc.font(R).fontSize(tblFont).fillColor(INK)
          .text(item.title, colX[1] + 5, textTop, { width: descInnerW, lineGap: 1 });

        if (item.sub) {
          doc.font(R).fontSize(subFont).fillColor(MUTED)
            .text(item.sub, colX[1] + 5, textTop + titleH + 1.5, { width: descInnerW, lineGap: 0.8 });
        }

        doc.font(R).fontSize(tblFont).fillColor(TEXT)
          .text(item.sac, colX[2] + 3, textTop, { width: colW[2] - 6, align: 'center' });

        doc.font(R).fontSize(tblFont).fillColor(TEXT)
          .text(item.qty, colX[3] + 3, textTop, { width: colW[3] - 6, align: 'center' });

        doc.font(R).fontSize(tblFont).fillColor(INK)
          .text(fmtAmt(item.amount), colX[4] + 4, textTop, { width: colW[4] - 9, align: 'right' });

        y += rowH;
      }

      // Draw Section A & B items
      if (q.sectionAItems.length > 0) {
        drawSectionRow(q.sectionATitle);
        q.sectionAItems.forEach(drawItemRow);
      }
      if (q.sectionBItems.length > 0) {
        drawSectionRow(q.sectionBTitle);
        q.sectionBItems.forEach(drawItemRow);
      }

      // Summary Rows Helper
      const labelSpanW = CW - colW[4];
      function drawSummaryRow(label, valueText, opts = {}) {
        const isBold = Boolean(opts.bold);
        const fSize = opts.fontSize || tblFont;
        const rowH = Math.max(dense ? 15.5 : 18.5, fSize + sumPadY * 2 + 1.5);
        const bg = opts.bg || null;

        drawCellBox(ML, y, labelSpanW, rowH, bg);
        drawCellBox(colX[4], y, colW[4], rowH, bg);

        const textY = y + (rowH - fSize) / 2 - 0.8;
        doc.font(isBold ? B : R).fontSize(fSize).fillColor(opts.color || INK)
          .text(label, ML + 6, textY, { width: labelSpanW - 12, align: 'right', lineBreak: false });

        doc.font(isBold ? B : R).fontSize(fSize).fillColor(opts.color || INK)
          .text(valueText, colX[4] + 4, textY, { width: colW[4] - 9, align: 'right', lineBreak: false });

        y += rowH;
      }

      if (q.sectionAItems.length > 0) {
        drawSummaryRow(q.sectionALabel, fmtAmt(q.secATotal));
      }
      if (q.sectionBItems.length > 0) {
        drawSummaryRow(q.sectionBLabel, fmtAmt(q.secBTotal));
      }
      if (!q.isUsd) {
        drawSummaryRow('Taxable Value', fmtAmt(q.taxable), { bold: true });
        drawSummaryRow('CGST @ 9%', fmtAmt(q.cgst));
        drawSummaryRow('SGST @ 9%', fmtAmt(q.sgst));
        if (hasRoundOff) {
          drawSummaryRow('Round Off', fmtAmt(q.roundOff));
        }
      } else {
        drawSummaryRow('Export of Services (Zero-Rated GST @ 0%)', '0.00');
      }
      drawSummaryRow('Total Amount', `${CUR} ${fmtAmt(q.grossTotal)}`, {
        bold: true,
        bg: hasDiscount ? SUB_BG : TOTAL_BG,
        fontSize: dense ? 8.4 : 9.0
      });

      if (hasDiscount) {
        drawSummaryRow(`Special Offer (${q.discountPct}% Discount)`, `- ${fmtAmt(q.discountAmount)}`);
        drawSummaryRow('Final Payable Amount', `${CUR} ${fmtAmt(q.finalPayable)}`, {
          bold: true,
          bg: TOTAL_BG,
          fontSize: dense ? 8.6 : 9.3
        });
      }

      y += dense ? 5 : 7;

      // ======================================================================
      // 6. AMOUNT IN WORDS
      // ======================================================================
      doc.font(B).fontSize(dense ? 8.2 : 8.8).fillColor(INK)
        .text(`Amount in words: ${q.amountInWords}`, ML, y, { width: CW });
      y = doc.y + secGap;

      // ======================================================================
      // 7. SIDE-BY-SIDE PAYMENT SCHEDULE (Left) & BANK DETAILS (Right)
      // ======================================================================
      const gapW = 14;
      const payW = Math.round((CW - gapW) * 0.48);
      const bankW = CW - gapW - payW;
      const bankX = ML + payW + gapW;
      const blockStartY = y;

      // Left: Payment Schedule
      doc.font(B).fontSize(dense ? 8.3 : 8.8).fillColor(INK)
        .text('Payment Schedule', ML, blockStartY, { width: payW });
      let py = blockStartY + 13;

      const payAmtW = 82;
      const payStageW = payW - payAmtW;
      const payRowH = dense ? 16 : 18.5;

      function drawPayRow(stage, amt, opts = {}) {
        const bg = opts.bg || null;
        const isBold = Boolean(opts.bold);
        const fSize = dense ? 7.8 : 8.3;
        drawCellBox(ML, py, payStageW, payRowH, bg);
        drawCellBox(ML + payStageW, py, payAmtW, payRowH, bg);
        const ty = py + (payRowH - fSize) / 2 - 0.8;
        doc.font(isBold ? B : R).fontSize(fSize).fillColor(INK)
          .text(stage, ML + 6, ty, { width: payStageW - 10, lineBreak: false, ellipsis: true });
        doc.font(isBold ? B : R).fontSize(fSize).fillColor(INK)
          .text(amt, ML + payStageW + 4, ty, { width: payAmtW - 9, align: 'right', lineBreak: false });
        py += payRowH;
      }

      drawPayRow('Stage', `Amount (${CUR})`, { bg: HEAD_BG, bold: true });
      drawPayRow(`Advance on confirmation (${q.advancePct}%)`, fmtAmt(q.advanceAmount));
      drawPayRow(`Balance after delivery (${q.balancePct}%)`, fmtAmt(q.balanceAmount));
      drawPayRow('Total', fmtAmt(q.finalPayable), { bg: SUB_BG, bold: true });

      py += dense ? 6 : 8;
      doc.font(B).fontSize(dense ? 8.0 : 8.5).fillColor(INK)
        .text('Delivery: ', ML, py, { continued: true, width: payW });
      doc.font(R).fontSize(dense ? 8.0 : 8.5).fillColor(TEXT)
        .text(q.deliveryText, { width: payW });
      const leftBottomY = doc.y;

      // Right: Location-Specific Bank Details (India TMB / USA / Australia / Dubai UAE)
      doc.font(B).fontSize(dense ? 8.3 : 8.8).fillColor(INK)
        .text('Bank Details', bankX, blockStartY, { width: bankW });
      let by = blockStartY + 13;

      const bKeyW = 76;
      const bValW = bankW - bKeyW;
      const bankRows = q.bankRows;

      const bankFont = dense ? 7.8 : 8.3;
      for (const brow of bankRows) {
        doc.font(brow.bold ? B : R).fontSize(bankFont);
        const valH = doc.heightOfString(brow.v, { width: bValW - 10, lineGap: 1.2 });
        const rh = Math.max(dense ? 16 : 18.5, valH + (dense ? 5.5 : 7));
        drawCellBox(bankX, by, bKeyW, rh, SUB_BG);
        drawCellBox(bankX + bKeyW, by, bValW, rh, null);

        doc.font(R).fontSize(bankFont).fillColor(TEXT)
          .text(brow.k, bankX + 6, by + (dense ? 3.5 : 4.2), { width: bKeyW - 10, lineBreak: false });
        doc.font(brow.bold ? B : R).fontSize(bankFont).fillColor(INK)
          .text(brow.v, bankX + bKeyW + 6, by + (dense ? 3.5 : 4.2), { width: bValW - 10, lineGap: 1.2 });
        by += rh;
      }

      y = Math.max(leftBottomY, by) + secGap;

      // ======================================================================
      // 8. TERMS & CONDITIONS
      // ======================================================================
      const termsFont = dense ? 7.0 : 7.4;
      doc.font(B).fontSize(termsFont + 0.6).fillColor(INK)
        .text('Terms & Conditions', ML, y, { width: CW });
      y = doc.y + 2;

      q.terms.forEach((line, idx) => {
        const cleanLine = line.replace(/^\d+\.\s*/, '');
        const safeLine = fonts.hasRupee ? cleanLine : cleanLine.replace(/₹/g, 'Rs.');
        doc.font(R).fontSize(termsFont).fillColor(MUTED)
          .text(`${idx + 1}. ${safeLine}`, ML, y, { width: CW, lineGap: 0.8 });
        y = doc.y + 1.2;
      });

      // ======================================================================
      // 9. ACCEPTANCE & AUTHORISED SIGNATORY FOOTER (Guaranteed on Page 1)
      // ======================================================================
      const sigBlockH = 66;
      const minFooterY = y + (dense ? 8 : 14);
      const maxFooterY = PAGE_H - 26 - sigBlockH;
      const footerY = Math.min(minFooterY, maxFooterY);

      // Left: Accepted by Client
      doc.font(R).fontSize(8.4).fillColor(TEXT)
        .text(`Accepted by ${q.clientName}`, ML, footerY + 18, { width: 250 });
      doc.font(R).fontSize(8.2).fillColor(MUTED)
        .text('Signature & Date', ML, footerY + 46, { width: 250 });

      // Right: For VIMS ENTERPRISE + M. Sathya Transparent Signature
      const sigColW = 148;
      const sigColX = ML + CW - sigColW;
      doc.font(B).fontSize(8.6).fillColor(INK)
        .text('For VIMS ENTERPRISE', sigColX, footerY, { width: sigColW, align: 'center', lineBreak: false });

      const sigPath = path.join(PUBLIC_DIR, 'vims-signature.png');
      if (fs.existsSync(sigPath)) {
        doc.image(sigPath, sigColX + 24, footerY + 12, { fit: [100, 32], align: 'center', valign: 'center' });
      }

      doc.font(R).fontSize(8.4).fillColor(INK)
        .text('M. Sathya', sigColX, footerY + 45, { width: sigColW, align: 'center', lineBreak: false });
      doc.font(R).fontSize(8.1).fillColor(MUTED)
        .text('Authorised Signatory', sigColX, footerY + 56, { width: sigColW, align: 'center', lineBreak: false });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = {
  generateQuotationVectorPdfBuffer,
  normalizeQuotationData,
  numberToIndianWords,
  QUOTATION_LOCATION_PROFILES,
  resolveLocationProfile
};
