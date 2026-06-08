import { NextResponse } from 'next/server';

// =============================================================================
// R2 simulation sink — only reached when Cloudflare R2 is NOT configured
// (see isR2Configured() in src/lib/r2.ts). PUT accepts and discards the upload;
// GET returns a clearly-labelled placeholder image so the imaging / attachment
// viewers render something obvious instead of erroring. No bytes are persisted.
// =============================================================================

export async function PUT() {
  // Pretend the object store accepted the upload.
  return new NextResponse(null, { status: 200 });
}

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const raw = decodeURIComponent(path[path.length - 1] ?? 'file');
  // Strip characters that would break the inline SVG markup.
  const name = raw.replace(/[<>&"']/g, '').slice(0, 64) || 'file';

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0a0f1e"/>
      <stop offset="1" stop-color="#0d1b33"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg)"/>
  <rect x="20" y="20" width="760" height="560" rx="14" fill="none" stroke="#1e3a8a" stroke-width="2" stroke-dasharray="10 8"/>
  <circle cx="400" cy="250" r="74" fill="none" stroke="#38bdf8" stroke-width="4"/>
  <path d="M400 214v72M364 250h72" stroke="#38bdf8" stroke-width="4" stroke-linecap="round"/>
  <text x="400" y="372" font-family="monospace" font-size="30" fill="#38bdf8" text-anchor="middle" letter-spacing="2">R2 SIMULATION</text>
  <text x="400" y="410" font-family="monospace" font-size="16" fill="#7dd3fc" text-anchor="middle">Mode simulation — aucun fichier réel stocké</text>
  <text x="400" y="452" font-family="monospace" font-size="14" fill="#64748b" text-anchor="middle">${name}</text>
</svg>`;

  return new NextResponse(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
