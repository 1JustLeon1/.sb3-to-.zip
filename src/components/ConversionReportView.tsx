import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatBytes } from '../compiler/sb3Loader';
import type { ConversionReport } from '../compiler/sb3Types';

interface ConversionReportViewProps {
  report: ConversionReport;
  totalFileSize: number;
  projectJsonSize: number;
}

export function ConversionReportView({
  report,
  totalFileSize,
  projectJsonSize,
}: ConversionReportViewProps) {
  const coveragePct =
    report.totalBlocks > 0
      ? Math.round((report.convertedBlocks / report.totalBlocks) * 100)
      : 100;

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-8">
      {/* Structured Metric Strip (Flat hairline surface, tabular-nums, zero pills) */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Archive Size</div>
          <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {formatBytes(totalFileSize)}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
            JSON: {formatBytes(projectJsonSize)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Block Coverage</div>
          <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {coveragePct}%
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
            {report.convertedBlocks} / {report.totalBlocks} blocks
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Targets & Scripts</div>
          <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {report.totalTargets}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
            {report.totalScripts} scripts / custom blocks
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Costumes & Backdrops</div>
          <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {report.costumesTotal + report.backdropsTotal}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
            {report.costumesTotal} costumes · {report.backdropsTotal} backdrops
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Audio Assets</div>
          <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {report.soundsTotal}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Streamed directly on export
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Compile Duration</div>
          <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {report.compileTimeMs} ms
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Local client AST pass
          </div>
        </div>
      </div>

      {/* Per-Target Conversion Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Target Conversion Breakdown</h3>
          {report.extensionsDetected.length > 0 && (
            <span className="text-xs text-slate-500 font-mono">
              Extensions: {report.extensionsDetected.join(', ')}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                <th className="py-2.5 px-5">Scratch Target</th>
                <th className="py-2.5 px-4">TypeScript File</th>
                <th className="py-2.5 px-3 text-right">Scripts</th>
                <th className="py-2.5 px-3 text-right">Blocks</th>
                <th className="py-2.5 px-3 text-right">Costumes</th>
                <th className="py-2.5 px-3 text-right">Sounds</th>
                <th className="py-2.5 px-3 text-right">Vars / Lists</th>
                <th className="py-2.5 px-5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.targets.map((t) => {
                const hasStubs = t.unsupportedOpcodes.length > 0;
                return (
                  <tr key={t.fileName} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-medium text-slate-900">
                      {t.name}
                      <span className="text-slate-400 font-normal ml-2">
                        {t.isStage ? 'Stage' : 'Sprite'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">{t.fileName}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {t.scriptsCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {t.blocksConverted} / {t.blocksTotal}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {t.costumesCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {t.soundsCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {t.variablesCount} / {t.listsCount}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {hasStubs ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{t.unsupportedOpcodes.length} stub opcodes</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Complete</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Diagnostics / Warnings */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Compiler Diagnostics</h3>
        </div>
        {report.warnings.length === 0 ? (
          <div className="p-5 flex items-center gap-3 text-sm text-slate-700">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              All {report.totalBlocks} blocks across {report.totalTargets} targets compiled cleanly to TypeScript with zero unsupported opcodes.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {report.warnings.map((w, idx) => (
              <div key={idx} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="font-medium text-slate-900">{w.targetName}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-slate-700">{w.opcode}</span>
                </div>
                <span className="text-slate-500">{w.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
