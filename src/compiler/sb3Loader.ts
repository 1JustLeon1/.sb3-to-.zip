import { BlobReader, BlobWriter, TextWriter, ZipReader, type Entry, type FileEntry } from '@zip.js/zip.js';
import type { IndexedAsset, ParsedSb3Archive, Sb3Costume, Sb3Project, Sb3Sound } from './sb3Types';

const MIME_BY_EXT: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  json: 'application/json',
};

export function getMimeType(ext: string): string {
  return MIME_BY_EXT[ext.toLowerCase()] ?? 'application/octet-stream';
}

export function resolveMd5Ext(asset: Sb3Costume | Sb3Sound): string {
  if (asset.md5ext && asset.md5ext.trim().length > 0) {
    return asset.md5ext;
  }
  return `${asset.assetId}.${asset.dataFormat}`;
}

export function sanitizeSegment(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned : 'item';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[idx]}`;
}

/**
 * Streams an .sb3 archive directly from a File or Blob using zip.js BlobReader.
 * Because zip.js reads the zip central directory via File.slice(), even multi-gigabyte
 * .sb3 projects open almost instantaneously without loading binary assets into RAM.
 */
export async function loadSb3Archive(
  file: File | Blob,
  fileName = 'project.sb3',
  onProgress?: (stage: string, pct: number) => void
): Promise<ParsedSb3Archive> {
  onProgress?.('Reading archive directory', 10);

  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  let entries: Entry[];
  try {
    entries = await reader.getEntries();
  } catch (err) {
    await reader.close().catch(() => {});
    throw new Error(
      `Could not read "${fileName}" as a Scratch 3.0 (.sb3) zip archive. ${err instanceof Error ? err.message : ''}`
    );
  }

  const entryMap = new Map<string, FileEntry>();
  const uniqueZipAssets = new Map<string, { uncompressedSize: number; compressedSize: number; mimeType: string }>();

  let projectEntry: FileEntry | undefined;
  for (const entry of entries) {
    if (entry.directory) continue;
    const fileEntry = entry as FileEntry;
    const normalizedName = fileEntry.filename.replace(/^\/+/, '');
    entryMap.set(normalizedName, fileEntry);

    if (normalizedName === 'project.json' || normalizedName.endsWith('/project.json')) {
      projectEntry = fileEntry;
    } else {
      const ext = normalizedName.split('.').pop() ?? '';
      uniqueZipAssets.set(normalizedName, {
        uncompressedSize: fileEntry.uncompressedSize,
        compressedSize: fileEntry.compressedSize,
        mimeType: getMimeType(ext),
      });
    }
  }

  if (!projectEntry) {
    await reader.close().catch(() => {});
    throw new Error(`Archive "${fileName}" does not contain a valid project.json file.`);
  }

  onProgress?.('Parsing project.json scripts and targets', 45);
  const projectJsonText = await projectEntry.getData(new TextWriter());
  let project: Sb3Project;
  try {
    project = JSON.parse(projectJsonText) as Sb3Project;
  } catch (err) {
    await reader.close().catch(() => {});
    throw new Error(`Invalid JSON inside project.json: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!Array.isArray(project.targets)) {
    await reader.close().catch(() => {});
    throw new Error('This file is not a Scratch 3.0 project (missing "targets" array in project.json). Scratch 1.4/2.0 projects must be saved as .sb3 first.');
  }

  onProgress?.('Indexing costumes, backdrops, and sounds', 80);

  const assets: IndexedAsset[] = [];
  const usedPaths = new Set<string>();

  const makeUniqueExportPath = (folder: string, preferredName: string, ext: string): string => {
    const base = sanitizeSegment(preferredName);
    let candidate = `public/assets/${folder}/${base}.${ext}`;
    let counter = 2;
    while (usedPaths.has(candidate.toLowerCase())) {
      candidate = `public/assets/${folder}/${base}_${counter}.${ext}`;
      counter++;
    }
    usedPaths.add(candidate.toLowerCase());
    return candidate;
  };

  for (const target of project.targets) {
    const targetFolder = sanitizeSegment(target.isStage ? 'stage' : target.name);

    for (const costume of target.costumes ?? []) {
      const md5ext = resolveMd5Ext(costume);
      const zipMeta = uniqueZipAssets.get(md5ext);
      const kind = target.isStage ? 'backdrop' : 'costume';
      const folder = target.isStage ? 'backdrops' : `costumes/${targetFolder}`;
      assets.push({
        md5ext,
        assetId: costume.assetId,
        name: costume.name,
        kind,
        targetName: target.name,
        dataFormat: costume.dataFormat || md5ext.split('.').pop() || 'svg',
        exportPath: makeUniqueExportPath(folder, costume.name, costume.dataFormat || 'svg'),
        uncompressedSize: zipMeta?.uncompressedSize ?? 0,
        compressedSize: zipMeta?.compressedSize ?? 0,
        rotationCenterX: costume.rotationCenterX,
        rotationCenterY: costume.rotationCenterY,
        bitmapResolution: costume.bitmapResolution ?? 1,
      });
    }

    for (const sound of target.sounds ?? []) {
      const md5ext = resolveMd5Ext(sound);
      const zipMeta = uniqueZipAssets.get(md5ext);
      assets.push({
        md5ext,
        assetId: sound.assetId,
        name: sound.name,
        kind: 'sound',
        targetName: target.name,
        dataFormat: sound.dataFormat || md5ext.split('.').pop() || 'wav',
        exportPath: makeUniqueExportPath(`sounds/${targetFolder}`, sound.name, sound.dataFormat || 'wav'),
        uncompressedSize: zipMeta?.uncompressedSize ?? 0,
        compressedSize: zipMeta?.compressedSize ?? 0,
        rate: sound.rate,
        sampleCount: sound.sampleCount,
      });
    }
  }

  // Lazy caches so only actively viewed/played assets are extracted on demand.
  const blobCache = new Map<string, Blob>();
  const urlCache = new Map<string, string>();
  let disposed = false;

  const getAssetBlob = async (md5ext: string): Promise<Blob | null> => {
    if (disposed) return null;
    const cached = blobCache.get(md5ext);
    if (cached) return cached;

    const entry = entryMap.get(md5ext);
    if (!entry || !entry.getData) return null;

    const ext = md5ext.split('.').pop() ?? '';
    const mimeType = getMimeType(ext);
    const blob = await entry.getData(new BlobWriter(mimeType));
    // Keep cache bounded for very large multi-hundred-MB projects (skip caching > 25MB blobs in RAM)
    if (blob.size <= 25 * 1024 * 1024) {
      blobCache.set(md5ext, blob);
    }
    return blob;
  };

  const getAssetObjectUrl = async (md5ext: string): Promise<string | null> => {
    if (disposed) return null;
    const existing = urlCache.get(md5ext);
    if (existing) return existing;

    const blob = await getAssetBlob(md5ext);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urlCache.set(md5ext, url);
    return url;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const url of urlCache.values()) {
      URL.revokeObjectURL(url);
    }
    urlCache.clear();
    blobCache.clear();
    reader.close().catch(() => {});
  };

  const projectTitle = fileName.replace(/\.sb3$/i, '').replace(/[_-]+/g, ' ').trim() || 'Scratch Project';
  onProgress?.('Ready', 100);

  return {
    fileName,
    projectTitle,
    totalFileSize: file.size,
    projectJsonSize: projectEntry.uncompressedSize,
    project,
    assets,
    uniqueZipAssets,
    getAssetBlob,
    getAssetObjectUrl,
    dispose,
  };
}
