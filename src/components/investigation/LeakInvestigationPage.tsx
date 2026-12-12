import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  apiRequest,
  ApiError,
  fileToBase64,
  formatBytes,
  formatDateTime,
} from '../../lib/api.ts';
import type { LeakInvestigation } from '../../types.ts';
import { Button, NoticeBanner, TableSkeleton, VerdictText } from '../ui/Primitives.tsx';

interface LeakInvestigationPageProps {
  onOpenProject: (projectId: string) => void;
}

export function LeakInvestigationPage({ onOpenProject }: LeakInvestigationPageProps) {
  const [history, setHistory] = useState<LeakInvestigation[]>([]);
  const [activeResult, setActiveResult] = useState<LeakInvestigation | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [investigating, setInvestigating] = useState(false);

  const [inputMode, setInputMode] = useState<'file' | 'text'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [textExcerpt, setTextExcerpt] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function loadHistory() {
    setLoadingHistory(true);
    try {
      const res = await apiRequest<{ investigations: LeakInvestigation[] }>('/api/investigations');
      setHistory(res.investigations);
      if (res.investigations.length > 0 && !activeResult) {
        setActiveResult(res.investigations[0]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load investigations.');
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    void loadHistory();
  }, []);

  function handleSelectFile(file: File) {
    setError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx') && !lower.endsWith('.txt')) {
      setError('Unsupported file format. Upload a PDF, DOCX, or TXT file.');
      return;
    }
    setSelectedFile(file);
  }

  async function handleInvestigate() {
    setError(null);
    if (inputMode === 'file' && !selectedFile) {
      setError('Select or drop a PDF, DOCX, or TXT document to investigate.');
      return;
    }
    if (inputMode === 'text' && textExcerpt.trim().length < 8) {
      setError('Paste a document excerpt to inspect.');
      return;
    }

    setInvestigating(true);
    try {
      let payload: Record<string, string>;
      if (inputMode === 'file' && selectedFile) {
        const contentBase64 = await fileToBase64(selectedFile);
        payload = {
          filename: selectedFile.name,
          mimeType: selectedFile.type,
          contentBase64,
        };
      } else {
        payload = {
          filename: 'pasted_excerpt.txt',
          textExcerpt,
        };
      }

      const res = await apiRequest<{ investigation: LeakInvestigation }>(
        '/api/investigations/analyze',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      setActiveResult(res.investigation);
      setHistory((prev) => [res.investigation, ...prev]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Forensic analysis failed.');
    } finally {
      setInvestigating(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">Leak Investigation</h1>
        <p className="text-xs text-gray-600 mt-0.5">
          Upload a suspected leaked document (PDF, DOCX, TXT) or paste copied text to check for issued fingerprints.
        </p>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Submission Panel */}
        <section className="lg:col-span-5 bg-white border border-gray-300 rounded overflow-hidden">
          <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-gray-900">Submit Document</h2>
            <div className="inline-flex border border-gray-300 rounded bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setInputMode('file')}
                className={`px-2.5 py-1 text-[11px] cursor-pointer ${
                  inputMode === 'file' ? 'bg-blue-700 text-white font-medium' : 'text-gray-700'
                }`}
              >
                File
              </button>
              <button
                type="button"
                onClick={() => setInputMode('text')}
                className={`px-2.5 py-1 text-[11px] border-l border-gray-300 cursor-pointer ${
                  inputMode === 'text' ? 'bg-blue-700 text-white font-medium' : 'text-gray-700'
                }`}
              >
                Text Excerpt
              </button>
            </div>
          </div>

          <div className="p-4 space-y-4">
            {inputMode === 'file' ? (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleSelectFile(f);
                  }}
                  className={`border border-dashed rounded p-6 text-center ${
                    dragActive ? 'border-blue-700 bg-blue-50/40' : 'border-gray-300 bg-gray-50'
                  }`}
                >
                  <p className="text-sm font-medium text-gray-800">Drop PDF, DOCX, or TXT file here</p>
                  <p className="text-xs text-gray-500 mt-1">Max file size: 15 MB</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleSelectFile(f);
                    }}
                  />
                  <div className="mt-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Browse Files
                    </Button>
                  </div>
                </div>

                {selectedFile && (
                  <div className="px-3 py-2 border border-gray-300 rounded bg-gray-50 text-xs">
                    <span className="font-mono text-gray-900">{selectedFile.name}</span>
                    <span className="text-gray-500 ml-2 tabular-nums">
                      ({formatBytes(selectedFile.size)})
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div>
                <label htmlFor="excerpt-input" className="block text-xs font-medium text-gray-700 mb-1">
                  Copied Document Text
                </label>
                <textarea
                  id="excerpt-input"
                  rows={6}
                  value={textExcerpt}
                  onChange={(e) => setTextExcerpt(e.target.value)}
                  className="w-full p-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                />
              </div>
            )}

            <Button
              type="button"
              size="sm"
              loading={investigating}
              onClick={handleInvestigate}
              className="w-full"
            >
              Investigate Document
            </Button>
          </div>
        </section>

        {/* Result Panel */}
        <section className="lg:col-span-7 bg-white border border-gray-300 rounded overflow-hidden min-h-[340px]">
          <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300">
            <h2 className="text-xs font-semibold text-gray-900">Investigation Result</h2>
          </div>

          {investigating ? (
            <div className="p-12 text-center space-y-2">
              <Loader2 className="w-5 h-5 text-blue-700 animate-spin mx-auto" />
              <p className="text-sm font-medium text-gray-800">Analyzing document markers...</p>
            </div>
          ) : !activeResult ? (
            <div className="p-12 text-center text-xs text-gray-500">
              Submit a file or select an entry from the investigation log below.
            </div>
          ) : (
            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 pb-3 border-b border-gray-200">
                <div>
                  <VerdictText verdict={activeResult.verdict} />
                  <h3 className="text-sm font-semibold font-mono text-gray-900 mt-1 break-all">
                    {activeResult.uploadedFilename}
                  </h3>
                  <p className="text-[11px] text-gray-500 tabular-nums mt-0.5">
                    {formatDateTime(activeResult.investigatedAt)} ·{' '}
                    {formatBytes(activeResult.uploadedSizeBytes)}
                  </p>
                </div>
                <div className="sm:text-right shrink-0">
                  <div className="text-[11px] text-gray-500">Match Confidence</div>
                  <div className="text-lg font-semibold text-gray-900 tabular-nums">
                    {activeResult.confidencePercent.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div
                className={`p-3 rounded border text-xs leading-relaxed ${
                  activeResult.verdict === 'confirmed'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : activeResult.verdict === 'uncertain'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-gray-50 border-gray-300 text-gray-800'
                }`}
              >
                <p className="font-semibold">{activeResult.summary}</p>
                <p className="mt-1 opacity-90">{activeResult.disclaimer}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3 border-y border-gray-200 text-xs">
                <div>
                  <div className="text-gray-500">Matching Recipient</div>
                  <div className="font-medium text-gray-900 mt-0.5">
                    {activeResult.matchedRecipientName || 'None'}
                  </div>
                  {activeResult.matchedRecipientEmail && (
                    <div className="text-[11px] text-gray-500 truncate">
                      {activeResult.matchedRecipientEmail}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-gray-500">Associated Project</div>
                  {activeResult.matchedProjectId && activeResult.matchedProjectName ? (
                    <button
                      type="button"
                      onClick={() => onOpenProject(activeResult.matchedProjectId!)}
                      className="font-medium text-blue-700 hover:underline mt-0.5 text-left cursor-pointer"
                    >
                      {activeResult.matchedProjectName}
                    </button>
                  ) : (
                    <div className="text-gray-500 mt-0.5">None</div>
                  )}
                </div>
                <div>
                  <div className="text-gray-500">Fingerprint ID</div>
                  <div className="font-mono text-gray-900 mt-0.5">
                    {activeResult.matchedFingerprintId || 'Not detected'}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-gray-700">Matching Evidence</h4>
                <div className="border border-gray-300 rounded divide-y divide-gray-200 text-xs">
                  {activeResult.evidence.map((ev, idx) => (
                    <div key={idx} className="p-3 flex items-start justify-between gap-4">
                      <div>
                        <p className="font-medium text-gray-900">{ev.method}</p>
                        <p className="text-gray-600 mt-0.5">{ev.detail}</p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className={ev.verifiedChecksum ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                          {ev.verifiedChecksum ? 'Checksum Valid' : 'Unverified'}
                        </div>
                        <div className="text-gray-500">{ev.bitIntegrityPercent}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Investigation Log */}
      <section className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-gray-900">Investigation Log</h2>
          <span className="text-xs text-gray-500 tabular-nums">{history.length} records</span>
        </div>

        {loadingHistory ? (
          <TableSkeleton rows={3} cols={5} />
        ) : history.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-gray-500">
            No investigations recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-300 bg-gray-100 text-gray-700 font-semibold">
                  <th className="py-2.5 pl-4 pr-3">Document</th>
                  <th className="py-2.5 px-3">Verdict</th>
                  <th className="py-2.5 px-3">Matched Recipient</th>
                  <th className="py-2.5 px-3 text-right">Confidence</th>
                  <th className="py-2.5 pl-3 pr-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {history.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setActiveResult(item)}
                    className={`cursor-pointer ${
                      activeResult?.id === item.id ? 'bg-blue-50/50' : 'even:bg-gray-50/50 hover:bg-gray-50'
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-3 font-mono text-gray-900 max-w-[220px] truncate">
                      {item.uploadedFilename}
                    </td>
                    <td className="py-2.5 px-3">
                      <VerdictText verdict={item.verdict} />
                    </td>
                    <td className="py-2.5 px-3 text-gray-700">{item.matchedRecipientName || '—'}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-gray-700">
                      {item.confidencePercent.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-gray-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(item.investigatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
