import { BlobReader, BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import type { ConversionResult, ParsedSb3Archive } from './sb3Types';

export interface ExportProgress {
  phase: string;
  current: number;
  total: number;
  bytesWritten: number;
}

/**
 * Streams all generated TypeScript/React source files AND all original costumes,
 * backdrops, and sounds directly from the source .sb3 archive into a downloadable
 * .zip archive without loading all binary assets into memory simultaneously.
 */
export async function exportProjectAsZip(
  archive: ParsedSb3Archive,
  conversion: ConversionResult,
  onProgress?: (progress: ExportProgress) => void
): Promise<Blob> {
  const zipWriter = new ZipWriter(new BlobWriter('application/zip'), {
    useWebWorkers: false,
    bufferedWrite: true,
  });

  const uniqueAssets = Array.from(conversion.assetExportMap.entries());
  const totalItems = conversion.files.length + uniqueAssets.length;
  let completed = 0;
  let bytesWritten = 0;

  // 1. Write all generated TypeScript, React, HTML, and config files
  for (const file of conversion.files) {
    onProgress?.({
      phase: `Writing ${file.path}`,
      current: completed,
      total: totalItems,
      bytesWritten,
    });
    await zipWriter.add(file.path, new TextReader(file.content), { level: 5 });
    bytesWritten += file.sizeBytes;
    completed++;
  }

  // 2. Stream binary/SVG assets one-by-one from the original .sb3 archive
  for (const [md5ext, exportPath] of uniqueAssets) {
    onProgress?.({
      phase: `Packing ${exportPath}`,
      current: completed,
      total: totalItems,
      bytesWritten,
    });

    const blob = await archive.getAssetBlob(md5ext);
    if (blob) {
      // Already-compressed media (png, mp3, jpg, ogg) uses store level 0 for maximum speed and lower CPU on huge files
      const ext = md5ext.split('.').pop()?.toLowerCase() ?? '';
      const alreadyCompressed = ['png', 'jpg', 'jpeg', 'mp3', 'ogg', 'webp', 'm4a'].includes(ext);
      await zipWriter.add(exportPath, new BlobReader(blob), {
        level: alreadyCompressed ? 0 : 5,
      });
      bytesWritten += blob.size;
    }
    completed++;
  }

  onProgress?.({
    phase: 'Finalizing archive',
    current: totalItems,
    total: totalItems,
    bytesWritten,
  });

  return zipWriter.close();
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
