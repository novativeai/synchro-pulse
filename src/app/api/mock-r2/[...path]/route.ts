import { NextResponse } from 'next/server';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';

// =============================================================================
// Local object-storage stand-in — used when Cloudflare R2 is NOT configured
// (see isR2Configured() in src/lib/r2.ts). Instead of talking to R2, imaging and
// encounter-attachment uploads are presigned to this route:
//
//   PUT  /api/mock-r2/<key>   ->  writes the bytes to ./.local-uploads/<key>
//   GET  /api/mock-r2/<key>   ->  streams those exact bytes back
//
// So you can really upload AND view files in the UI with no cloud account. The
// store lives on local disk (./.local-uploads, gitignored) and is dev-only — no
// auth, no PHI guarantees. Real deployments set the R2_* env vars and never hit
// this route. The dev-only filesystem I/O makes Next's output file tracer flag a
// benign "whole project traced" warning, suppressed via outputFileTracingExcludes
// for this route in next.config.ts.
// =============================================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STORAGE_ROOT = join(process.cwd(), '.local-uploads');

/** Resolve the storage path for a key, refusing anything that escapes the root. */
function resolveStoredPath(segments: string[]): string | null {
  const decoded = segments.map((s) => decodeURIComponent(s));
  if (decoded.some((s) => !s || s === '.' || s === '..' || s.includes('\0') || s.includes(sep))) {
    return null;
  }
  const target = normalize(join(STORAGE_ROOT, ...decoded));
  if (target !== STORAGE_ROOT && !target.startsWith(STORAGE_ROOT + sep)) return null;
  return target;
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff',
  bmp: 'image/bmp', pdf: 'application/pdf', dcm: 'application/dicom',
};
function mimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

export async function PUT(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const target = resolveStoredPath(path);
  if (!target) return NextResponse.json({ error: 'Invalid key' }, { status: 400 });

  const bytes = Buffer.from(await request.arrayBuffer());
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes);
  // Persist the declared content type so GET can serve it back faithfully.
  const contentType = request.headers.get('content-type') ?? mimeFromName(target);
  await writeFile(`${target}.type`, contentType, 'utf8');

  return new NextResponse(null, { status: 200 });
}

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const target = resolveStoredPath(path);

  if (target) {
    try {
      const bytes = await readFile(target);
      let contentType = mimeFromName(target);
      try {
        contentType = (await readFile(`${target}.type`, 'utf8')).trim() || contentType;
      } catch {
        // no sidecar — fall back to extension-based type
      }
      return new NextResponse(new Uint8Array(bytes), {
        status: 200,
        headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store' },
      });
    } catch {
      // Not stored (e.g. a key from before this store existed) — fall through.
    }
  }

  // Placeholder so the viewer still renders something obvious.
  const raw = decodeURIComponent(path[path.length - 1] ?? 'file');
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
  <text x="400" y="372" font-family="monospace" font-size="30" fill="#38bdf8" text-anchor="middle" letter-spacing="2">STOCKAGE LOCAL</text>
  <text x="400" y="410" font-family="monospace" font-size="16" fill="#7dd3fc" text-anchor="middle">Fichier introuvable sur le disque local</text>
  <text x="400" y="452" font-family="monospace" font-size="14" fill="#64748b" text-anchor="middle">${name}</text>
</svg>`;
  return new NextResponse(svg, {
    status: 200,
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
