import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Play, Search, Square, Volume2 } from 'lucide-react';
import { formatBytes } from '../compiler/sb3Loader';
import type { IndexedAsset, ParsedSb3Archive } from '../compiler/sb3Types';

interface AssetExplorerProps {
  archive: ParsedSb3Archive;
  assetExportMap: Map<string, string>;
}

type AssetFilter = 'all' | 'costume' | 'backdrop' | 'sound';

function LazyImagePreview({
  archive,
  asset,
}: {
  archive: ParsedSb3Archive;
  asset: IndexedAsset;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          void archive.getAssetObjectUrl(asset.md5ext).then((resolved) => {
            if (!active) return;
            if (resolved) setUrl(resolved);
            else setFailed(true);
          });
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(el);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [archive, asset.md5ext]);

  return (
    <div
      ref={containerRef}
      className="h-32 w-full bg-[linear-gradient(45deg,#f1f5f9_25%,transparent_25%),linear-gradient(-45deg,#f1f5f9_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f1f5f9_75%),linear-gradient(-45deg,transparent_75%,#f1f5f9_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0px] bg-white border-b border-slate-200 flex items-center justify-center p-3 overflow-hidden"
    >
      {url && !failed ? (
        <img
          src={url}
          alt={`${asset.name} (${asset.targetName})`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="max-h-full max-w-full object-contain"
        />
      ) : failed ? (
        <span className="text-xs text-slate-400 font-mono">Missing in archive</span>
      ) : (
        <span className="text-xs text-slate-400">Loading preview...</span>
      )}
    </div>
  );
}

export function AssetExplorer({ archive, assetExportMap }: AssetExplorerProps) {
  const [filter, setFilter] = useState<AssetFilter>('all');
  const [query, setQuery] = useState('');
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, [archive]);

  const counts = useMemo(() => {
    return {
      all: archive.assets.length,
      costume: archive.assets.filter((a) => a.kind === 'costume').length,
      backdrop: archive.assets.filter((a) => a.kind === 'backdrop').length,
      sound: archive.assets.filter((a) => a.kind === 'sound').length,
    };
  }, [archive.assets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return archive.assets.filter((a) => {
      if (filter !== 'all' && a.kind !== filter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.targetName.toLowerCase().includes(q) ||
        a.dataFormat.toLowerCase().includes(q)
      );
    });
  }, [archive.assets, filter, query]);

  const totalAssetBytes = useMemo(() => {
    let sum = 0;
    for (const meta of archive.uniqueZipAssets.values()) {
      sum += meta.uncompressedSize;
    }
    return sum;
  }, [archive.uniqueZipAssets]);

  const handleTogglePlaySound = async (asset: IndexedAsset, uniqueKey: string) => {
    if (playingKey === uniqueKey) {
      audioRef.current?.pause();
      audioRef.current = null;
      setPlayingKey(null);
      return;
    }
    audioRef.current?.pause();
    const url = await archive.getAssetObjectUrl(asset.md5ext);
    if (!url) return;
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingKey(uniqueKey);
    audio.addEventListener('ended', () => {
      setPlayingKey((prev) => (prev === uniqueKey ? null : prev));
    });
    audio.play().catch(() => setPlayingKey(null));
  };

  const handleDownloadAsset = async (asset: IndexedAsset) => {
    const blob = await archive.getAssetBlob(asset.md5ext);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${asset.name}.${asset.dataFormat}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-6">
      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Extracted Media Assets</h2>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {archive.uniqueZipAssets.size} unique files · {formatBytes(totalAssetBytes)} uncompressed · streamed lazily on demand
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {([
              ['all', `All (${counts.all})`],
              ['costume', `Costumes (${counts.costume})`],
              ['backdrop', `Backdrops (${counts.backdrop})`],
              ['sound', `Sounds (${counts.sound})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sprite or asset..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Asset Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <p className="text-sm font-medium text-slate-900">No matching assets found</p>
          <p className="text-xs text-slate-500 mt-1">
            Try switching the asset category filter or clearing your search query.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((asset, idx) => {
            const uniqueKey = `${asset.targetName}-${asset.kind}-${asset.md5ext}-${idx}`;
            const exportPath = assetExportMap.get(asset.md5ext) ?? asset.exportPath;
            const isPlaying = playingKey === uniqueKey;
            const durationSec =
              asset.sampleCount && asset.rate ? (asset.sampleCount / asset.rate).toFixed(2) : null;

            return (
              <div
                key={uniqueKey}
                className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
              >
                {asset.kind === 'sound' ? (
                  <div className="h-32 bg-slate-900 text-slate-100 border-b border-slate-200 flex flex-col items-center justify-center gap-3 p-4">
                    <Volume2 className="w-5 h-5 text-slate-400" />
                    <button
                      onClick={() => void handleTogglePlaySound(asset, uniqueKey)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md transition-colors whitespace-nowrap"
                    >
                      {isPlaying ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span>Stop Audio</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3 fill-current" />
                          <span>Play Sound</span>
                        </>
                      )}
                    </button>
                    {durationSec && (
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {durationSec}s · {asset.rate} Hz
                      </span>
                    )}
                  </div>
                ) : (
                  <LazyImagePreview archive={archive} asset={asset} />
                )}

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-medium text-slate-900 truncate" title={asset.name}>
                        {asset.name}
                      </h3>
                      <button
                        onClick={() => void handleDownloadAsset(asset)}
                        title="Download individual asset"
                        className="p-1 text-slate-400 hover:text-slate-900 rounded transition-colors shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {asset.targetName} · {asset.kind} · {asset.dataFormat.toUpperCase()} ·{' '}
                      <span className="font-mono tabular-nums">{formatBytes(asset.uncompressedSize)}</span>
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                    <span className="truncate" title={exportPath}>
                      {exportPath.replace(/^public\//, '/')}
                    </span>
                    {asset.kind !== 'sound' && asset.rotationCenterX !== undefined && (
                      <span className="shrink-0 tabular-nums">
                        ({Math.round(asset.rotationCenterX)}, {Math.round(asset.rotationCenterY ?? 0)})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
