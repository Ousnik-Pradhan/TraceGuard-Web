import JSZip from 'jszip';
import type {
  DocumentFormat,
  LeakInvestigation,
  MatchingEvidence,
  Project,
} from '../types.ts';

const ZERO_BIT = '\u200B';
const ONE_BIT = '\u200C';
const FRAME_START = '\uFEFF\u200D';
const FRAME_END = '\u200D\uFEFF';

export function detectDocumentFormat(filename: string, mimeType?: string): DocumentFormat | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') return 'pdf';
  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (lower.endsWith('.txt') || mimeType === 'text/plain') return 'txt';
  return null;
}

export function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function encodePayloadToZeroWidth(payload: string): string {
  let bits = '';
  for (let i = 0; i < payload.length; i++) {
    const code = payload.charCodeAt(i);
    bits += code.toString(2).padStart(8, '0');
  }
  let encoded = FRAME_START;
  for (let i = 0; i < bits.length; i++) {
    encoded += bits[i] === '1' ? ONE_BIT : ZERO_BIT;
  }
  encoded += FRAME_END;
  return encoded;
}

export function decodeZeroWidthPayloads(text: string): string[] {
  const results: string[] = [];
  let idx = 0;
  while (idx < text.length) {
    const start = text.indexOf(FRAME_START, idx);
    if (start === -1) break;
    const contentStart = start + FRAME_START.length;
    const end = text.indexOf(FRAME_END, contentStart);
    if (end === -1) break;
    const bitStr = text.slice(contentStart, end);
    let binary = '';
    for (let i = 0; i < bitStr.length; i++) {
      if (bitStr[i] === ZERO_BIT) binary += '0';
      else if (bitStr[i] === ONE_BIT) binary += '1';
    }
    if (binary.length >= 8 && binary.length % 8 === 0) {
      let decoded = '';
      for (let i = 0; i < binary.length; i += 8) {
        decoded += String.fromCharCode(parseInt(binary.slice(i, i + 8), 2));
      }
      if (decoded.trim().length > 0) {
        results.push(decoded);
      }
    }
    idx = end + FRAME_END.length;
  }
  return results;
}

export function countPartialZeroWidthBits(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ZERO_BIT || ch === ONE_BIT || ch === '\u200D') {
      count++;
    }
  }
  return count;
}

function escapePdfString(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function buildValidPdfFromText(title: string, bodyText: string, fingerprintToken: string): Uint8Array {
  const cleanLines = [
    title,
    '',
    ...bodyText
      .split(/\r?\n/)
      .flatMap((line) => {
        if (line.length <= 82) return [line];
        const chunks: string[] = [];
        for (let i = 0; i < line.length; i += 82) {
          chunks.push(line.slice(i, i + 82));
        }
        return chunks;
      })
      .slice(0, 42),
  ];

  let streamContent = 'BT\n/F1 11 Tf\n54 744 Td\n15 TL\n';
  for (let i = 0; i < cleanLines.length; i++) {
    const line = cleanLines[i] ?? '';
    if (i === 0) {
      streamContent += `/F2 14 Tf (${escapePdfString(line)}) Tj T* /F1 10.5 Tf T*\n`;
    } else {
      streamContent += `(${escapePdfString(line)}) Tj T*\n`;
    }
  }
  streamContent += 'ET\n';

  const encoder = new TextEncoder();
  const streamBytes = encoder.encode(streamContent);

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}endstream\nendobj\n`,
    `7 0 obj\n<< /Title (${escapePdfString(title)}) /Producer (TraceGuard Document Engine) /TraceGuardFP (${escapePdfString(fingerprintToken)}) >>\nendobj\n`,
  ];

  let pdf = `%PDF-1.4\n%TG-FP:${fingerprintToken}\n`;
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  }
  const xrefPos = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return encoder.encode(pdf);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function buildValidDocxFromText(
  title: string,
  bodyText: string,
  fingerprintToken: string,
): Promise<Uint8Array> {
  const zip = new JSZip();
  const zeroWidth = encodePayloadToZeroWidth(fingerprintToken);
  const paragraphs = [title, ...bodyText.split(/\r?\n/)].map((line, index) => {
    const suffix = index === 1 ? zeroWidth : '';
    return `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}${suffix}</w:t></w:r></w:p>`;
  });

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`,
  );

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<!-- TG-FP:${escapeXml(fingerprintToken)} -->
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr>
  </w:body>
</w:document>`,
  );

  zip.file(
    'docProps/traceguard.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<TraceGuardMetadata><Fingerprint>${escapeXml(fingerprintToken)}</Fingerprint></TraceGuardMetadata>`,
  );

  return zip.generateAsync({ type: 'uint8array' });
}

export async function embedFingerprintIntoDocument(
  originalBytes: Uint8Array,
  format: DocumentFormat,
  fingerprintId: string,
  checksum: string,
  fallbackTitle: string,
): Promise<Uint8Array> {
  const token = `TG-FP:${fingerprintId}:${checksum}`;
  const zeroWidth = encodePayloadToZeroWidth(token);

  if (format === 'txt') {
    const decoder = new TextDecoder();
    const rawText = decoder.decode(originalBytes);
    const lines = rawText.split(/\r?\n/);
    if (lines.length > 1) {
      lines[0] = `${lines[0]}${zeroWidth}`;
      const mid = Math.floor(lines.length / 2);
      lines[mid] = `${lines[mid]}${zeroWidth}`;
    } else {
      lines[0] = `${lines[0] ?? ''}${zeroWidth}`;
    }
    return new TextEncoder().encode(lines.join('\n'));
  }

  if (format === 'docx') {
    try {
      const zip = await JSZip.loadAsync(originalBytes);
      const docXmlFile = zip.file('word/document.xml');
      if (docXmlFile) {
        let xml = await docXmlFile.async('string');
        xml = xml.replace('</w:body>', `<!-- ${token} --><w:p><w:r><w:t>${zeroWidth}</w:t></w:r></w:p></w:body>`);
        zip.file('word/document.xml', xml);
        zip.file(
          'docProps/traceguard.xml',
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><TraceGuardMetadata><Fingerprint>${escapeXml(token)}</Fingerprint></TraceGuardMetadata>`,
        );
        return zip.generateAsync({ type: 'uint8array' });
      }
    } catch {
      // Fallback to generating a clean DOCX if original bytes were malformed
    }
    const textPreview = new TextDecoder().decode(originalBytes);
    return buildValidDocxFromText(fallbackTitle, textPreview, token);
  }

  // PDF format
  const headerPrefix = new TextDecoder().decode(originalBytes.slice(0, 8));
  if (headerPrefix.startsWith('%PDF-')) {
    const markerBytes = new TextEncoder().encode(`\n%TG-FP:${token}\n`);
    const combined = new Uint8Array(originalBytes.length + markerBytes.length);
    combined.set(originalBytes, 0);
    combined.set(markerBytes, originalBytes.length);
    return combined;
  }

  const textBody = new TextDecoder().decode(originalBytes);
  return buildValidPdfFromText(fallbackTitle, textBody, token);
}

export async function analyzeUploadedDocument(
  bytes: Uint8Array,
  filename: string,
  format: DocumentFormat | 'text_excerpt',
  projects: Project[],
): Promise<Omit<LeakInvestigation, 'id' | 'orgId' | 'investigatedAt'>> {
  const tokenCandidates: Array<{
    token: string;
    method: string;
    detail: string;
    integrity: number;
  }> = [];

  const textDecoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);

  // 1. Check zero-width unicode stream
  const zwTokens = decodeZeroWidthPayloads(textDecoded);
  for (const t of zwTokens) {
    tokenCandidates.push({
      token: t,
      method: 'Zero-Width Unicode Bitstream',
      detail: `Decoded embedded zero-width payload (${t}) from text stream.`,
      integrity: 100,
    });
  }

  // 2. Check PDF structural markers
  const pdfMatches = textDecoded.matchAll(/(?:%TG-FP:|\/TraceGuardFP\s*\()(TG-FP:[A-Z0-9-]+:[A-Z0-9]+)\)?/g);
  for (const match of pdfMatches) {
    if (match[1]) {
      tokenCandidates.push({
        token: match[1],
        method: 'PDF Structural Metadata & Comment Marker',
        detail: `Recovered PDF fingerprint token (${match[1]}) from document trailer/header metadata.`,
        integrity: 100,
      });
    }
  }

  // 3. Check DOCX XML container if format is docx or ZIP signature PK
  if (format === 'docx' || (bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    try {
      const zip = await JSZip.loadAsync(bytes);
      const tgMeta = zip.file('docProps/traceguard.xml');
      if (tgMeta) {
        const xml = await tgMeta.async('string');
        const m = xml.match(/<Fingerprint>(TG-FP:[A-Z0-9-]+:[A-Z0-9]+)<\/Fingerprint>/);
        if (m?.[1]) {
          tokenCandidates.push({
            token: m[1],
            method: 'DOCX Custom XML Property',
            detail: `Extracted TraceGuard XML property (${m[1]}) from docProps/traceguard.xml.`,
            integrity: 100,
          });
        }
      }
      const docXml = zip.file('word/document.xml');
      if (docXml) {
        const docStr = await docXml.async('string');
        const commentMatch = docStr.match(/<!--\s*(TG-FP:[A-Z0-9-]+:[A-Z0-9]+)\s*-->/);
        if (commentMatch?.[1]) {
          tokenCandidates.push({
            token: commentMatch[1],
            method: 'DOCX Document XML Comment',
            detail: `Recovered XML watermark comment (${commentMatch[1]}) inside word/document.xml.`,
            integrity: 100,
          });
        }
        const docZw = decodeZeroWidthPayloads(docStr);
        for (const t of docZw) {
          tokenCandidates.push({
            token: t,
            method: 'DOCX Zero-Width Run Watermark',
            detail: `Decoded zero-width Unicode sequence (${t}) inside Word text runs.`,
            integrity: 100,
          });
        }
      }
    } catch {
      // Not a valid ZIP archive, skip DOCX inspection
    }
  }

  // 4. Direct plain-text fingerprint ID mention (e.g. partial copy/redacted excerpt)
  const partialRegexMatches = textDecoded.matchAll(/(TG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4})/g);
  for (const match of partialRegexMatches) {
    if (match[1]) {
      tokenCandidates.push({
        token: `PARTIAL:${match[1]}`,
        method: 'Partial Identifier Fragment',
        detail: `Observed fingerprint identifier fragment (${match[1]}) without full cryptographic checksum.`,
        integrity: 64,
      });
    }
  }

  // Match candidates against organisation's issued documents
  const evidence: MatchingEvidence[] = [];
  for (const candidate of tokenCandidates) {
    if (candidate.token.startsWith('TG-FP:')) {
      const parts = candidate.token.split(':');
      const fpId = parts[1];
      const checksum = parts[2];

      for (const project of projects) {
        const doc = project.generatedDocuments.find((d) => d.fingerprintId === fpId);
        if (doc) {
          const checksumValid = doc.checksum === checksum;
          evidence.push({
            method: candidate.method,
            detail: candidate.detail,
            verifiedChecksum: checksumValid,
            bitIntegrityPercent: checksumValid ? candidate.integrity : 68,
          });

          if (checksumValid) {
            return {
              uploadedFilename: filename,
              uploadedFormat: format,
              uploadedSizeBytes: bytes.length,
              verdict: 'confirmed',
              confidencePercent: 99.4,
              matchedProjectId: project.id,
              matchedProjectName: project.name,
              matchedRecipientId: doc.recipientId,
              matchedRecipientName: doc.recipientName,
              matchedRecipientEmail: doc.recipientEmail,
              matchedFingerprintId: doc.fingerprintId,
              evidence,
              summary: `Cryptographic fingerprint ${doc.fingerprintId} matches the unique copy issued to ${doc.recipientName} under project "${project.name}".`,
              disclaimer:
                'Technical attribution confirms this file originated from the recipient-specific copy listed above. It does not by itself establish intent or exclude downstream forwarding or device compromise.',
            };
          }

          return {
            uploadedFilename: filename,
            uploadedFormat: format,
            uploadedSizeBytes: bytes.length,
            verdict: 'uncertain',
            confidencePercent: 68.0,
            matchedProjectId: project.id,
            matchedProjectName: project.name,
            matchedRecipientId: doc.recipientId,
            matchedRecipientName: doc.recipientName,
            matchedRecipientEmail: doc.recipientEmail,
            matchedFingerprintId: doc.fingerprintId,
            evidence,
            summary: `Partial identifier match to ${doc.recipientName}, but the integrity checksum did not fully validate. Treat as an unverified lead only.`,
            disclaimer:
              'Probabilistic / partial match only. Because the checksum failed or the file was modified, this result is NOT definitive proof of attribution and requires corroboration.',
          };
        }
      }
    } else if (candidate.token.startsWith('PARTIAL:')) {
      const fpId = candidate.token.replace('PARTIAL:', '');
      for (const project of projects) {
        const doc = project.generatedDocuments.find((d) => d.fingerprintId === fpId);
        if (doc) {
          evidence.push({
            method: candidate.method,
            detail: candidate.detail,
            verifiedChecksum: false,
            bitIntegrityPercent: 64,
          });
          return {
            uploadedFilename: filename,
            uploadedFormat: format,
            uploadedSizeBytes: bytes.length,
            verdict: 'uncertain',
            confidencePercent: 64.0,
            matchedProjectId: project.id,
            matchedProjectName: project.name,
            matchedRecipientId: doc.recipientId,
            matchedRecipientName: doc.recipientName,
            matchedRecipientEmail: doc.recipientEmail,
            matchedFingerprintId: doc.fingerprintId,
            evidence,
            summary: `A partial fingerprint reference (${fpId}) linked to ${doc.recipientName} was found without an intact cryptographic watermark.`,
            disclaimer:
              'Uncertain match: partial identifier fragments can be altered or stripped during re-export. Never treat a probabilistic signal as definitive proof of who leaked a document.',
          };
        }
      }
    }
  }

  // 5. Check for degraded / stripped zero-width bits without complete framing
  const degradedBits = countPartialZeroWidthBits(textDecoded);
  if (degradedBits >= 12) {
    evidence.push({
      method: 'Degraded Zero-Width Fragment Scan',
      detail: `Detected ${degradedBits} residual zero-width watermark characters, but frame boundaries were truncated during copy/re-export.`,
      verifiedChecksum: false,
      bitIntegrityPercent: 48,
    });
    return {
      uploadedFilename: filename,
      uploadedFormat: format,
      uploadedSizeBytes: bytes.length,
      verdict: 'uncertain',
      confidencePercent: 48.5,
      matchedProjectId: null,
      matchedProjectName: null,
      matchedRecipientId: null,
      matchedRecipientName: null,
      matchedRecipientEmail: null,
      matchedFingerprintId: null,
      evidence,
      summary:
        'Residual watermarking characters were detected, indicating the file likely originated from a fingerprinted copy whose payload was truncated.',
      disclaimer:
        'Uncertain result: insufficient intact bits remain to attribute a specific recipient. Do not attribute this leak to any recipient based on truncated fragments.',
    };
  }

  return {
    uploadedFilename: filename,
    uploadedFormat: format,
    uploadedSizeBytes: bytes.length,
    verdict: 'inconclusive',
    confidencePercent: 0,
    matchedProjectId: null,
    matchedProjectName: null,
    matchedRecipientId: null,
    matchedRecipientName: null,
    matchedRecipientEmail: null,
    matchedFingerprintId: null,
    evidence: [
      {
        method: 'Full Payload & Structural Scan',
        detail:
          'Inspected zero-width Unicode streams, DOCX XML custom properties, and PDF metadata trailers. No TraceGuard fingerprint issued by your organisation was detected.',
        verifiedChecksum: false,
        bitIntegrityPercent: 0,
      },
    ],
    summary:
      'No verifiable TraceGuard fingerprint belonging to your organisation was found in this document.',
    disclaimer:
      'Inconclusive result: the document may be an unfingerprinted original, printed and re-scanned without OCR preservation, or issued outside this organisation.',
  };
}
