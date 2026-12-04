import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Play, Square, Zap } from 'lucide-react';
import type { ParsedSb3Archive } from '../compiler/sb3Types';
import { LiveStageRunner, type StageSnapshot } from '../runtime/LiveStageRunner';

interface StagePreviewProps {
  archive: ParsedSb3Archive;
}

export function StagePreview({ archive }: StagePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const runnerRef = useRef<LiveStageRunner | null>(null);

  const [snapshot, setSnapshot] = useState<StageSnapshot | null>(null);
  const [turbo, setTurbo] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [askInput, setAskInput] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const runner = new LiveStageRunner(archive);
    runnerRef.current = runner;
    const unmount = runner.mount(canvas, (snap) => {
      setSnapshot(snap);
    });
    return () => {
      unmount();
      runnerRef.current = null;
    };
  }, [archive]);

  const handleRun = () => {
    runnerRef.current?.greenFlag();
  };

  const handleStop = () => {
    runnerRef.current?.stopAll();
  };

  const handleToggleTurbo = () => {
    const next = !turbo;
    setTurbo(next);
    if (runnerRef.current) runnerRef.current.turboMode = next;
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6">
      <div className={`grid gap-6 ${expanded ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12 items-start'}`}>
        {/* Interactive Stage Column */}
        <div className={expanded ? 'col-span-1' : 'lg:col-span-7'}>
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Stage Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <button
                  onClick={handleRun}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Run Green Flag</span>
                </button>
                <button
                  onClick={handleStop}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current text-rose-600" />
                  <span>Stop</span>
                </button>
                <button
                  onClick={handleToggleTurbo}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    turbo
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{turbo ? 'Turbo On' : 'Turbo Off'}</span>
                </button>
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-500 font-mono tabular-nums">
                <span>
                  {snapshot?.running ? 'Running' : 'Idle'} · {snapshot?.activeThreads ?? 0} threads · {snapshot?.cloneCount ?? 0} clones
                </span>
                <button
                  onClick={() => setExpanded((e) => !e)}
                  title={expanded ? 'Normal size' : 'Expand stage'}
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                >
                  {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Canvas Stage */}
            <div ref={stageContainerRef} className="p-4 bg-slate-100 flex justify-center">
              <div
                className={`relative bg-white border border-slate-300 rounded overflow-hidden aspect-[4/3] w-full ${
                  expanded ? 'max-w-[920px]' : 'max-w-[640px]'
                }`}
              >
                <canvas
                  ref={canvasRef}
                  width={480}
                  height={360}
                  className="w-full h-full block cursor-crosshair"
                />

                {/* Variable & List Monitors */}
                {snapshot?.monitors.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      left: `${Math.max(1, Math.min(82, (m.x / 480) * 100))}%`,
                      top: `${Math.max(1, Math.min(86, (m.y / 360) * 100))}%`,
                    }}
                    className="absolute pointer-events-none bg-slate-900/90 text-white text-xs px-2 py-1 rounded border border-slate-700"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-slate-300">{m.label}</span>
                      <span className="font-mono font-semibold text-amber-300 tabular-nums">
                        {m.value}
                      </span>
                    </div>
                  </div>
                ))}

                {/* Interactive Ask Prompt */}
                {snapshot?.isAsking && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runnerRef.current?.submitAnswer(askInput);
                      setAskInput('');
                    }}
                    className="absolute inset-x-3 bottom-3 bg-white border border-slate-300 rounded-md p-3 shadow-md flex flex-col gap-2"
                  >
                    <label className="text-xs font-medium text-slate-700">{snapshot.askPrompt}</label>
                    <div className="flex gap-2">
                      <input
                        value={askInput}
                        onChange={(e) => setAskInput(e.target.value)}
                        placeholder="Type answer and press Enter..."
                        className="flex-1 text-xs px-2.5 py-1.5 border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-600"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700"
                      >
                        Submit
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            <div className="px-4 py-2.5 border-t border-slate-200 text-xs text-slate-500">
              Click Run Green Flag to test scripts, keyboard controls, sprite clicks, pen trails, and sound playback directly from the parsed .sb3 archive.
            </div>
          </div>
        </div>

        {/* Live Sprite Inspector */}
        {!expanded && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Sprite State Inspector</h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {snapshot?.sprites.length ?? 0} targets
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-2.5 px-4">Target</th>
                    <th className="py-2.5 px-2 text-right">X</th>
                    <th className="py-2.5 px-2 text-right">Y</th>
                    <th className="py-2.5 px-2 text-right">Dir</th>
                    <th className="py-2.5 px-2 text-right">Size</th>
                    <th className="py-2.5 px-4">Costume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(snapshot?.sprites ?? []).map((sp) => (
                    <tr key={sp.name} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <div className="truncate max-w-[130px]" title={sp.name}>
                          {sp.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-normal">
                          {sp.isStage ? 'Stage' : sp.visible ? 'Visible' : 'Hidden'}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                        {sp.isStage ? '—' : sp.x}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                        {sp.isStage ? '—' : sp.y}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                        {sp.isStage ? '—' : `${sp.direction}°`}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                        {sp.isStage ? '—' : `${sp.size}%`}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 truncate max-w-[120px]" title={sp.costumeName}>
                        {sp.costumeName || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
