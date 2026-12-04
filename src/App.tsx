import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { AlertCircle, ArrowUpRight, Download, Loader2, Upload } from 'lucide-react';
import { formatBytes, loadSb3Archive } from './compiler/sb3Loader';
import { generateOrbitDodgerSample, generateSpiralPenSample } from './compiler/sampleProjects';
import type { CompilerOptions, ParsedSb3Archive } from './compiler/sb3Types';
import { compileSb3ToTypeScript } from './compiler/tsCompiler';
import { exportProjectAsZip, triggerBlobDownload, type ExportProgress } from './compiler/zipExporter';
import { AssetExplorer } from './components/AssetExplorer';
import { CodeWorkbench } from './components/CodeWorkbench';
import { ConversionReportView } from './components/ConversionReportView';
import { StagePreview } from './components/StagePreview';

type WorkspaceTab = 'code' | 'stage' | 'assets' | 'report';

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [archive, setArchive] = useState<ParsedSb3Archive | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('code');
  const [options, setOptions] = useState<CompilerOptions>({
    targetTemplate: 'ai-studio-react',
    includeComments: true,
    readableAssetNames: true,
    strictTypes: true,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [loadingState, setLoadingState] = useState<{ label: string; pct: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);

  // Dispose active archive reader & blob URLs on swap or unmount
  useEffect(() => {
    return () => {
      archive?.dispose();
    };
  }, [archive]);

  // Recompile TypeScript files reactively whenever archive or compiler options change
  const conversion = useMemo(() => {
    if (!archive) return null;
    return compileSb3ToTypeScript(archive, options);
  }, [archive, options]);

  const handleOpenFile = async (file: File) => {
    setErrorMessage(null);
    setLoadingState({ label: `Opening ${file.name}`, pct: 5 });
    try {
      const parsed = await loadSb3Archive(file, file.name, (stage, pct) => {
        setLoadingState({ label: stage, pct });
      });
      setArchive((prev) => {
        prev?.dispose();
        return parsed;
      });
      setActiveTab('code');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to parse the selected Scratch project.'
      );
    } finally {
      setLoadingState(null);
    }
  };

  const handleLoadSample = async (kind: 'orbit' | 'spiral') => {
    setErrorMessage(null);
    setLoadingState({ label: 'Building sample .sb3 archive', pct: 20 });
    try {
      const sampleFile =
        kind === 'orbit' ? await generateOrbitDodgerSample() : await generateSpiralPenSample();
      await handleOpenFile(sampleFile);
    } catch (err) {
      setLoadingState(null);
      setErrorMessage(err instanceof Error ? err.message : 'Could not load sample project.');
    }
  };

  const handleExportZip = async () => {
    if (!archive || !conversion || exportProgress) return;
    setErrorMessage(null);
    try {
      const zipBlob = await exportProjectAsZip(archive, conversion, (prog) => {
        setExportProgress(prog);
      });
      const slug =
        archive.projectTitle
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'scratch-ts';
      triggerBlobDownload(zipBlob, `${slug}-typescript.zip`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to export TypeScript project zip.'
      );
    } finally {
      setExportProgress(null);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleOpenFile(file);
    }
  };

  const triggerFilePicker = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* File Input (No accept filter so iOS/iPadOS Files allows selecting custom .sb3 extensions) */}
      <input
        ref={fileInputRef}
        type="file"
        aria-label="Select Scratch .sb3 file"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleOpenFile(file);
          e.target.value = '';
        }}
      />

      {/* Top Bar: Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 h-[57px] bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          onClick={() => {
            if (archive) {
              archive.dispose();
              setArchive(null);
            }
          }}
          className="font-display text-base font-bold tracking-tight text-slate-900 hover:text-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          ScratchTS
        </button>

        {/* Zone 2: 4 Single-line Navigation Links */}
        {archive ? (
          <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
            {([
              ['code', 'Code'],
              ['stage', 'Stage Preview'],
              ['assets', 'Assets'],
              ['report', 'Report'],
            ] as const).map(([key, label]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        ) : (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-500">
            <a href="#upload" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Converter
            </a>
            <a href="#samples" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Sample Projects
            </a>
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#architecture" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Output Format
            </a>
          </nav>
        )}

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          {archive && conversion ? (
            <button
              onClick={() => void handleExportZip()}
              disabled={Boolean(exportProgress)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {exportProgress ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{exportProgress ? 'Packing .zip...' : 'Export .zip'}</span>
            </button>
          ) : (
            <button
              onClick={triggerFilePicker}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Open .sb3</span>
            </button>
          )}
        </div>
      </header>

      {/* Error Banner */}
      {errorMessage && (
        <div className="bg-rose-50 border-b border-rose-200 px-6 py-3">
          <div className="max-w-[1360px] mx-auto flex items-center justify-between gap-4 text-xs text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-rose-700 hover:text-rose-900 font-medium whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {!archive || !conversion ? (
          <div className="max-w-[1140px] mx-auto px-6 py-12 space-y-14">
            {/* Hero & Upload Dropzone */}
            <section id="upload" className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-center">
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance] leading-[1.15]">
                  Convert Scratch .sb3 projects to TypeScript
                </h1>
                <p className="mt-4 text-[15px] leading-relaxed text-slate-600">
                  Compile scripts, sprites, costumes, backdrops, sounds, clones, and custom blocks into a clean React and TypeScript project ready for AI Studio or Vite.
                </p>
                <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-mono">
                  <span>No file size limit</span>
                  <span aria-hidden="true">·</span>
                  <span>100% local streaming</span>
                  <span aria-hidden="true">·</span>
                  <span>Zero server upload</span>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={triggerFilePicker}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      triggerFilePicker();
                    }
                  }}
                  className={`h-full min-h-[260px] rounded-xl border-2 border-dashed p-8 flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-300 bg-white hover:border-blue-500 hover:bg-slate-50/60'
                  }`}
                >
                  {loadingState ? (
                    <div className="w-full max-w-xs space-y-3">
                      <Loader2 className="w-7 h-7 text-blue-600 animate-spin mx-auto" />
                      <div className="text-sm font-medium text-slate-900">{loadingState.label}</div>
                      <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 transition-all duration-150"
                          style={{ width: `${loadingState.pct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center mb-4">
                        <Upload className="w-5 h-5 text-slate-700" />
                      </div>
                      <p className="text-base font-semibold text-slate-900">
                        Drop your Scratch .sb3 file here
                      </p>
                      <p className="mt-1.5 text-sm text-slate-500 max-w-md">
                        Reads directly from disk using streaming Zip slicing, so large projects with heavy audio and HD costumes convert without upload caps.
                      </p>
                      <span className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md">
                        Select .sb3 File
                      </span>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Instant Sample .sb3 Projects */}
            <section id="samples" className="pt-8 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Try a sample .sb3 archive
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Generate a real Scratch 3.0 archive in-browser with SVG costumes, WAV sound effects, and runnable scripts.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <button
                  onClick={() => void handleLoadSample('orbit')}
                  disabled={Boolean(loadingState)}
                  className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-5 transition-colors group cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-600 transition-colors">
                      Orbit Dodger Arcade
                    </h3>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 shrink-0 mt-0.5" />
                  </div>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    Multi-sprite game using keyboard sensing, meteor clones, collision checks, score variables, game-over broadcasts, and synthesized WAV audio.
                  </p>
                  <div className="mt-4 text-xs text-slate-500 font-mono">
                    4 targets · 5 vector costumes · 2 WAV sounds · clones &amp; broadcasts
                  </div>
                </button>

                <button
                  onClick={() => void handleLoadSample('spiral')}
                  disabled={Boolean(loadingState)}
                  className="text-left bg-white border border-slate-200 hover:border-blue-500 rounded-lg p-5 transition-colors group cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-600 transition-colors">
                      Spiral Pen Lab
                    </h3>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 shrink-0 mt-0.5" />
                  </div>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    Demonstrates the Scratch Pen extension and custom My Blocks procedures with typed parameters and run-without-screen-refresh warp execution.
                  </p>
                  <div className="mt-4 text-xs text-slate-500 font-mono">
                    2 targets · Pen extension · custom procedure · warp mode
                  </div>
                </button>
              </div>
            </section>

            {/* Capabilities & Architecture */}
            <section
              id="capabilities"
              className="pt-8 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-8"
            >
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  01. Full Block-to-TypeScript Compiler
                </h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Translates Motion, Looks, Sound, Events, Control, Sensing, Operators, Variables, Lists, Pen, and Custom Blocks into readable TypeScript generator scripts.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  02. Complete Asset Extraction
                </h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Preserves every SVG and bitmap costume, stage backdrop, rotation center, bitmap resolution, and WAV/MP3 sound file with clean export paths.
                </p>
              </div>
              <div id="architecture">
                <h3 className="text-sm font-semibold text-slate-900">
                  03. AI Studio React + Vite Project
                </h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Emits <span className="font-mono text-xs text-slate-800">package.json</span>,{' '}
                  <span className="font-mono text-xs text-slate-800">src/App.tsx</span>, a self-contained{' '}
                  <span className="font-mono text-xs text-slate-800">ScratchEngine.ts</span> runtime, and one strongly-typed class file per sprite.
                </p>
              </div>
            </section>
          </div>
        ) : (
          <>
            {activeTab === 'code' && (
              <CodeWorkbench
                projectTitle={archive.projectTitle}
                fileName={archive.fileName}
                totalFileSize={archive.totalFileSize}
                conversion={conversion}
                options={options}
                onOptionsChange={setOptions}
                onLoadAnother={triggerFilePicker}
              />
            )}

            {activeTab === 'stage' && <StagePreview archive={archive} />}

            {activeTab === 'assets' && (
              <AssetExplorer archive={archive} assetExportMap={conversion.assetExportMap} />
            )}

            {activeTab === 'report' && (
              <ConversionReportView
                report={conversion.report}
                totalFileSize={archive.totalFileSize}
                projectJsonSize={archive.projectJsonSize}
              />
            )}
          </>
        )}
      </main>

      {/* Streaming Export Progress Overlay */}
      {exportProgress && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Exporting TypeScript Project</h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {exportProgress.current} / {exportProgress.total}
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-150"
                style={{
                  width: `${
                    exportProgress.total > 0
                      ? Math.round((exportProgress.current / exportProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-4 text-xs text-slate-500 font-mono">
              <span className="truncate">{exportProgress.phase}</span>
              <span className="shrink-0 tabular-nums">{formatBytes(exportProgress.bytesWritten)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
