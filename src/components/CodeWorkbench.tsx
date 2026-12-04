import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode, FileJson, FileText, FolderOpen, Search } from 'lucide-react';
import { formatBytes } from '../compiler/sb3Loader';
import type { CompilerOptions, ConversionResult, GeneratedFile } from '../compiler/sb3Types';

interface CodeWorkbenchProps {
  projectTitle: string;
  fileName: string;
  totalFileSize: number;
  conversion: ConversionResult;
  options: CompilerOptions;
  onOptionsChange: (next: CompilerOptions) => void;
  onLoadAnother: () => void;
}

const TS_KEYWORDS = new Set([
  'import', 'export', 'from', 'default', 'class', 'extends', 'abstract', 'implements',
  'interface', 'type', 'public', 'private', 'protected', 'readonly', 'override',
  'constructor', 'super', 'this', 'new', 'return', 'yield', 'if', 'else', 'for',
  'while', 'switch', 'case', 'break', 'continue', 'const', 'let', 'var', 'function',
  'true', 'false', 'null', 'undefined', 'void', 'number', 'string', 'boolean', 'unknown',
]);

interface TokenSpan {
  text: string;
  className: string;
}

function tokenizeLine(line: string, language: GeneratedFile['language']): TokenSpan[] {
  if (language === 'json') {
    const tokens: TokenSpan[] = [];
    const regex = /("(?:\\.|[^"\\])*")(\s*:)?|(\b(?:true|false|null)\b)|(-?\b\d+(?:\.\d+)?\b)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({ text: line.slice(lastIndex, match.index), className: 'text-slate-300' });
      }
      if (match[1]) {
        tokens.push({ text: match[1], className: match[2] ? 'text-sky-300' : 'text-emerald-300' });
        if (match[2]) tokens.push({ text: match[2], className: 'text-slate-400' });
      } else if (match[3]) {
        tokens.push({ text: match[3], className: 'text-amber-300' });
      } else if (match[4]) {
        tokens.push({ text: match[4], className: 'text-amber-200' });
      }
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < line.length) {
      tokens.push({ text: line.slice(lastIndex), className: 'text-slate-300' });
    }
    return tokens;
  }

  const trimmed = line.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
    return [{ text: line, className: 'text-slate-400 italic' }];
  }

  const tokens: TokenSpan[] = [];
  const regex =
    /(\/\/.*$|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, match.index), className: 'text-slate-300' });
    }
    if (match[1]) {
      tokens.push({ text: match[1], className: 'text-slate-400 italic' });
    } else if (match[2]) {
      tokens.push({ text: match[2], className: 'text-emerald-300' });
    } else if (match[3]) {
      tokens.push({ text: match[3], className: 'text-amber-300' });
    } else if (match[4]) {
      const word = match[4];
      if (TS_KEYWORDS.has(word)) {
        tokens.push({ text: word, className: 'text-sky-400 font-medium' });
      } else if (/^[A-Z]/.test(word)) {
        tokens.push({ text: word, className: 'text-teal-300' });
      } else {
        tokens.push({ text: word, className: 'text-slate-100' });
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), className: 'text-slate-300' });
  }
  return tokens;
}

export function CodeWorkbench({
  projectTitle,
  fileName,
  totalFileSize,
  conversion,
  options,
  onOptionsChange,
  onLoadAnother,
}: CodeWorkbenchProps) {
  const [selectedPath, setSelectedPath] = useState<string>(() => {
    const firstSprite = conversion.files.find((f) => f.category === 'sprite' && !f.path.endsWith('Stage.ts'));
    return firstSprite?.path ?? conversion.files[0]?.path ?? '';
  });
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedFile = useMemo(() => {
    return conversion.files.find((f) => f.path === selectedPath) ?? conversion.files[0];
  }, [conversion.files, selectedPath]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversion.files;
    return conversion.files.filter((f) => f.path.toLowerCase().includes(q));
  }, [conversion.files, search]);

  const groupedFiles = useMemo(() => {
    const groups: Array<{ label: string; items: GeneratedFile[] }> = [
      { label: 'Sprites & Stage', items: filteredFiles.filter((f) => f.category === 'sprite') },
      { label: 'Application Entry', items: filteredFiles.filter((f) => f.category === 'app') },
      { label: 'Runtime Engine', items: filteredFiles.filter((f) => f.category === 'runtime') },
      { label: 'Project Config', items: filteredFiles.filter((f) => f.category === 'config') },
    ];
    return groups.filter((g) => g.items.length > 0);
  }, [filteredFiles]);

  const codeLines = useMemo(() => {
    if (!selectedFile) return [];
    return selectedFile.content.split('\n');
  }, [selectedFile]);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  const handleCopyAiStudioBundle = () => {
    const bundle = conversion.files
      .filter((f) => f.path.startsWith('src/') || f.path === 'package.json')
      .map((f) => `// File: ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
      .join('\n\n');
    void copyText(bundle, 'bundle');
  };

  const handleDownloadSingleFile = () => {
    if (!selectedFile) return;
    const blob = new Blob([selectedFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selectedFile.path.split('/').pop() ?? 'file.ts';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const getFileIcon = (file: GeneratedFile) => {
    if (file.language === 'json') return <FileJson className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    if (file.language === 'typescript' || file.language === 'tsx') {
      return <FileCode className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
    }
    return <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
  };

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-57px)] min-h-[600px] bg-slate-50">
      {/* Left Sidebar: Project Tree & Options */}
      <aside className="w-full lg:w-[272px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 truncate" title={projectTitle}>
                {projectTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate font-mono tabular-nums" title={fileName}>
                {formatBytes(totalFileSize)} · {conversion.report.totalTargets} targets
              </p>
            </div>
            <button
              onClick={onLoadAnother}
              title="Open another .sb3 file"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
            >
              <FolderOpen className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter generated files..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
            />
          </div>
        </div>

        {/* File Tree */}
        <div className="flex-1 overflow-y-auto workbench-scroll p-2 space-y-4">
          {groupedFiles.map((group) => (
            <div key={group.label}>
              <div className="px-2 pb-1 text-[11px] font-medium text-slate-400">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((file) => {
                  const active = selectedFile?.path === file.path;
                  const shortPath = file.path.replace(/^src\//, '');
                  return (
                    <button
                      key={file.path}
                      onClick={() => setSelectedPath(file.path)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left text-xs transition-colors ${
                        active
                          ? 'bg-blue-50 text-blue-700 font-medium'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {getFileIcon(file)}
                        <span className="truncate font-mono text-[12px]">{shortPath}</span>
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                        {formatBytes(file.sizeBytes)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Compiler Settings */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3">
          <div>
            <div className="text-xs font-medium text-slate-700 mb-1.5">Output Target</div>
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/75 rounded-md">
              <button
                onClick={() => onOptionsChange({ ...options, targetTemplate: 'ai-studio-react' })}
                className={`py-1.5 px-2 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  options.targetTemplate === 'ai-studio-react'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                React + TS
              </button>
              <button
                onClick={() => onOptionsChange({ ...options, targetTemplate: 'standalone-ts' })}
                className={`py-1.5 px-2 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  options.targetTemplate === 'standalone-ts'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Vanilla TS
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <span>Readable asset filenames</span>
            <input
              type="checkbox"
              checked={options.readableAssetNames}
              onChange={(e) => onOptionsChange({ ...options, readableAssetNames: e.target.checked })}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>

          <label className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <span>Include block comments</span>
            <input
              type="checkbox"
              checked={options.includeComments}
              onChange={(e) => onOptionsChange({ ...options, includeComments: e.target.checked })}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>
        </div>
      </aside>

      {/* Right Main Area: Code Editor Viewport */}
      <section className="flex-1 min-w-0 flex flex-col bg-slate-950">
        {/* File Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-900 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono text-xs font-medium text-slate-100 truncate">
              {selectedFile?.path}
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0">
              {codeLines.length} lines · {formatBytes(selectedFile?.sizeBytes ?? 0)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleCopyAiStudioBundle}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === 'bundle' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'bundle' ? 'Copied Bundle' : 'Copy All TS'}</span>
            </button>
            <button
              onClick={() => selectedFile && void copyText(selectedFile.content, 'single')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === 'single' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'single' ? 'Copied' : 'Copy File'}</span>
            </button>
            <button
              onClick={handleDownloadSingleFile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save File</span>
            </button>
          </div>
        </div>

        {/* Code Lines */}
        <div className="flex-1 overflow-auto workbench-scroll p-4 font-mono text-[13px] leading-[1.6]">
          <table className="w-full border-collapse">
            <tbody>
              {codeLines.map((line, index) => (
                <tr key={index} className="hover:bg-slate-900/60">
                  <td className="select-none text-right pr-4 text-slate-500 tabular-nums align-top w-12">
                    {index + 1}
                  </td>
                  <td className="whitespace-pre text-slate-100">
                    {line.length === 0 ? (
                      ' '
                    ) : (
                      tokenizeLine(line, selectedFile.language).map((tok, ti) => (
                        <span key={ti} className={tok.className}>
                          {tok.text}
                        </span>
                      ))
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
