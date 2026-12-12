import React, { useRef, useState } from 'react';
import {
  apiRequest,
  ApiError,
  downloadProtectedFile,
  fileToBase64,
  formatBytes,
} from '../../lib/api.ts';
import type { Project } from '../../types.ts';
import { Button, NoticeBanner } from '../ui/Primitives.tsx';

interface CreateProjectWizardProps {
  onProjectReady: (projectId: string) => void;
}

interface DraftRecipient {
  id: string;
  name: string;
  email: string;
  phone: string;
  whatsapp: string;
}

const STEPS = [
  { id: 1, title: '1. Project Info' },
  { id: 2, title: '2. Upload Document' },
  { id: 3, title: '3. Add Recipients' },
  { id: 4, title: '4. Generate Documents' },
];

export function CreateProjectWizard({ onProjectReady }: CreateProjectWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [project, setProject] = useState<Project | null>(null);

  // Step 1
  const [projectName, setProjectName] = useState('');
  const [description, setDescription] = useState('');

  // Step 2
  const [dragActive, setDragActive] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'uploading' | 'uploaded'>('idle');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 3
  const [recipients, setRecipients] = useState<DraftRecipient[]>([]);
  const [rName, setRName] = useState('');
  const [rEmail, setREmail] = useState('');
  const [rPhone, setRPhone] = useState('');
  const [rWhatsapp, setRWhatsapp] = useState('');
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Step 4
  const [generating, setGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleStep1Next(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (projectName.trim().length < 2) {
      setError('Enter a project name of at least 2 characters.');
      return;
    }

    setBusy(true);
    try {
      if (!project) {
        const res = await apiRequest<{ project: Project }>('/api/projects', {
          method: 'POST',
          body: JSON.stringify({ name: projectName.trim(), description: description.trim() }),
        });
        setProject(res.project);
      } else {
        const res = await apiRequest<{ project: Project }>(`/api/projects/${project.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: projectName.trim(), description: description.trim() }),
        });
        setProject(res.project);
      }
      setStep(2);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save project details.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadSelectedFile(file: File) {
    if (!project) return;
    setError(null);
    setNotice(null);

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx') && !lower.endsWith('.txt')) {
      setError('Unsupported file format. Upload a PDF, DOCX, or TXT document.');
      return;
    }

    setUploadStatus('uploading');
    try {
      const contentBase64 = await fileToBase64(file);
      const res = await apiRequest<{ project: Project }>(`/api/projects/${project.id}/document`, {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          contentBase64,
        }),
      });
      setProject(res.project);
      setUploadStatus('uploaded');
      setNotice(`Uploaded ${file.name} (${formatBytes(file.size)}).`);
    } catch (err) {
      setUploadStatus('idle');
      setError(err instanceof ApiError ? err.message : 'Failed to upload document.');
    }
  }

  function handleAddRecipient(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!rName.trim()) {
      setError('Recipient name is required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rEmail.trim())) {
      setError('Enter a valid recipient email address.');
      return;
    }
    setRecipients((prev) => [
      ...prev,
      {
        id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: rName.trim(),
        email: rEmail.trim(),
        phone: rPhone.trim(),
        whatsapp: rWhatsapp.trim(),
      },
    ]);
    setRName('');
    setREmail('');
    setRPhone('');
    setRWhatsapp('');
  }

  function updateRecipientField(id: string, field: keyof DraftRecipient, value: string) {
    setRecipients((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }

  function removeRecipient(id: string) {
    setRecipients((prev) => prev.filter((r) => r.id !== id));
  }

  function handleDownloadCsvTemplate() {
    const csv = [
      'name,email,phone,whatsapp',
      'Claire Vance,c.vance@northbridge-advisory.com,+1 415 555 0142,+1 415 555 0142',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recipients_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCsvUpload(file: File) {
    setError(null);
    setNotice(null);
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) {
      setError('CSV file is empty.');
      return;
    }

    const startIdx = lines[0].toLowerCase().includes('email') ? 1 : 0;
    const imported: DraftRecipient[] = [];

    for (let i = startIdx; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const name = cols[0] || '';
      const email = cols[1] || '';
      const phone = cols[2] || '';
      const whatsapp = cols[3] || '';
      if (name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        imported.push({
          id: `csv_${i}_${Date.now()}`,
          name,
          email,
          phone,
          whatsapp,
        });
      }
    }

    if (imported.length === 0) {
      setError('No valid rows found. Expected columns: name,email,phone,whatsapp');
      return;
    }

    setRecipients((prev) => [...prev, ...imported]);
    setNotice(`Imported ${imported.length} recipient${imported.length === 1 ? '' : 's'}.`);
  }

  async function handleSaveRecipientsAndAdvance() {
    if (!project) return;
    setError(null);
    if (recipients.length === 0) {
      setError('Add at least one recipient before proceeding.');
      return;
    }
    for (const r of recipients) {
      if (!r.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email.trim())) {
        setError(`Fix invalid recipient row: ${r.name || r.email || 'Unnamed'}`);
        return;
      }
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ project: Project }>(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          recipients: recipients.map((r) => ({
            name: r.name.trim(),
            email: r.email.trim(),
            phone: r.phone.trim() || undefined,
            whatsapp: r.whatsapp.trim() || undefined,
          })),
        }),
      });
      setProject(res.project);
      setStep(4);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save recipients.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateDocuments() {
    if (!project) return;
    setError(null);
    setNotice(null);
    setGenerating(true);
    setGenerationProgress(20);

    const timer = window.setInterval(() => {
      setGenerationProgress((prev) => (prev < 86 ? prev + 16 : prev));
    }, 150);

    try {
      const res = await apiRequest<{ project: Project }>(`/api/projects/${project.id}/generate`, {
        method: 'POST',
      });
      window.clearInterval(timer);
      setGenerationProgress(100);
      setProject(res.project);
      setNotice(`Generated ${res.project.generatedDocuments.length} fingerprinted documents.`);
    } catch (err) {
      window.clearInterval(timer);
      setGenerationProgress(0);
      setError(err instanceof ApiError ? err.message : 'Document generation failed.');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">Create Project</h1>
        <p className="text-xs text-gray-600 mt-0.5">
          Set up a confidential document campaign and generate unique recipient copies.
        </p>
      </div>

      {/* Classic Step Tabs */}
      <nav aria-label="Project creation steps" className="bg-white border border-gray-300 rounded overflow-hidden">
        <ol className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-gray-300 text-xs">
          {STEPS.map((s) => {
            const active = step === s.id;
            const completed = step > s.id || (s.id === 4 && (project?.generatedDocuments.length ?? 0) > 0);
            return (
              <li
                key={s.id}
                className={`px-3.5 py-2.5 truncate ${
                  active
                    ? 'bg-blue-700 text-white font-semibold'
                    : completed
                      ? 'bg-gray-50 text-gray-900 font-medium'
                      : 'bg-white text-gray-500'
                }`}
              >
                {s.title}
              </li>
            );
          })}
        </ol>
      </nav>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <NoticeBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* STEP 1 */}
      {step === 1 && (
        <form onSubmit={handleStep1Next} className="bg-white border border-gray-300 rounded">
          <div className="px-5 py-3 bg-gray-50 border-b border-gray-300">
            <h2 className="text-sm font-semibold text-gray-900">Step 1: Project Information</h2>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <label htmlFor="proj-name" className="block text-xs font-medium text-gray-700 mb-1">
                Project Name
              </label>
              <input
                id="proj-name"
                type="text"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. Q4 Board Valuation Dossier"
                className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label htmlFor="proj-desc" className="block text-xs font-medium text-gray-700 mb-1">
                Description <span className="text-gray-500 font-normal">(optional)</span>
              </label>
              <textarea
                id="proj-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full p-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="px-5 py-3 bg-gray-50 border-t border-gray-300 flex justify-end">
            <Button type="submit" size="sm" loading={busy}>
              Next: Upload Document
            </Button>
          </div>
        </form>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <div className="bg-white border border-gray-300 rounded">
          <div className="px-5 py-3 bg-gray-50 border-b border-gray-300">
            <h2 className="text-sm font-semibold text-gray-900">Step 2: Upload Document</h2>
          </div>

          <div className="p-5 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void uploadSelectedFile(file);
              }}
              className={`border border-dashed rounded p-6 text-center ${
                dragActive ? 'border-blue-700 bg-blue-50/40' : 'border-gray-300 bg-gray-50'
              }`}
            >
              <p className="text-sm font-medium text-gray-800">
                Drag and drop a PDF, DOCX, or TXT file here
              </p>
              <p className="text-xs text-gray-500 mt-1">Maximum file size: 15 MB</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadSelectedFile(file);
                }}
              />
              <div className="mt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={uploadStatus === 'uploading'}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Browse Files
                </Button>
              </div>
            </div>

            {project?.originalDocument && (
              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5 border border-gray-300 rounded bg-gray-50 text-xs">
                <div className="min-w-0">
                  <span className="font-mono font-medium text-gray-900">
                    {project.originalDocument.filename}
                  </span>
                  <span className="text-gray-500 ml-2 tabular-nums">
                    ({formatBytes(project.originalDocument.sizeBytes)} ·{' '}
                    {project.originalDocument.format.toUpperCase()})
                  </span>
                </div>
                <span className="font-medium text-emerald-700 shrink-0">Uploaded</span>
              </div>
            )}
          </div>

          <div className="px-5 py-3 bg-gray-50 border-t border-gray-300 flex items-center justify-between">
            <Button type="button" size="sm" variant="secondary" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!project?.originalDocument}
              onClick={() => {
                setError(null);
                setNotice(null);
                setStep(3);
              }}
            >
              Next: Add Recipients
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <div className="bg-white border border-gray-300 rounded">
          <div className="px-5 py-3 bg-gray-50 border-b border-gray-300 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Step 3: Add Recipients</h2>
            <div className="flex items-center gap-2">
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleCsvUpload(file);
                }}
              />
              <Button type="button" size="sm" variant="secondary" onClick={handleDownloadCsvTemplate}>
                CSV Template
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => csvInputRef.current?.click()}
              >
                Import CSV
              </Button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <form
              onSubmit={handleAddRecipient}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 p-3 bg-gray-50 border border-gray-300 rounded"
            >
              <div>
                <label htmlFor="rec-name" className="block text-[11px] font-medium text-gray-700 mb-1">
                  Recipient Name
                </label>
                <input
                  id="rec-name"
                  type="text"
                  value={rName}
                  onChange={(e) => setRName(e.target.value)}
                  className="w-full h-8 px-2 text-xs bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label htmlFor="rec-email" className="block text-[11px] font-medium text-gray-700 mb-1">
                  Email Address
                </label>
                <input
                  id="rec-email"
                  type="email"
                  value={rEmail}
                  onChange={(e) => setREmail(e.target.value)}
                  className="w-full h-8 px-2 text-xs bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label htmlFor="rec-phone" className="block text-[11px] font-medium text-gray-700 mb-1">
                  Phone (optional)
                </label>
                <input
                  id="rec-phone"
                  type="tel"
                  value={rPhone}
                  onChange={(e) => setRPhone(e.target.value)}
                  className="w-full h-8 px-2 text-xs bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label htmlFor="rec-wa" className="block text-[11px] font-medium text-gray-700 mb-1">
                  WhatsApp (optional)
                </label>
                <input
                  id="rec-wa"
                  type="tel"
                  value={rWhatsapp}
                  onChange={(e) => setRWhatsapp(e.target.value)}
                  className="w-full h-8 px-2 text-xs bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" size="sm" variant="secondary" className="w-full">
                  Add Row
                </Button>
              </div>
            </form>

            {recipients.length === 0 ? (
              <div className="py-8 text-center border border-gray-300 rounded text-xs text-gray-500">
                No recipients added yet.
              </div>
            ) : (
              <div className="border border-gray-300 rounded overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-gray-300 bg-gray-100 text-gray-700 font-semibold">
                      <th className="py-2 pl-3 pr-2">Name</th>
                      <th className="py-2 px-2">Email</th>
                      <th className="py-2 px-2">Phone</th>
                      <th className="py-2 px-2">WhatsApp</th>
                      <th className="py-2 pl-2 pr-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {recipients.map((r) => (
                      <tr key={r.id}>
                        <td className="py-1.5 pl-3 pr-2">
                          <input
                            type="text"
                            aria-label="Recipient name"
                            value={r.name}
                            onChange={(e) => updateRecipientField(r.id, 'name', e.target.value)}
                            className="w-full h-7 px-1.5 text-xs border border-gray-200 rounded focus:border-blue-700 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="email"
                            aria-label="Recipient email"
                            value={r.email}
                            onChange={(e) => updateRecipientField(r.id, 'email', e.target.value)}
                            className="w-full h-7 px-1.5 text-xs border border-gray-200 rounded focus:border-blue-700 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="tel"
                            aria-label="Recipient phone"
                            value={r.phone}
                            onChange={(e) => updateRecipientField(r.id, 'phone', e.target.value)}
                            className="w-full h-7 px-1.5 text-xs border border-gray-200 rounded focus:border-blue-700 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="tel"
                            aria-label="Recipient WhatsApp"
                            value={r.whatsapp}
                            onChange={(e) => updateRecipientField(r.id, 'whatsapp', e.target.value)}
                            className="w-full h-7 px-1.5 text-xs border border-gray-200 rounded focus:border-blue-700 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 pl-2 pr-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeRecipient(r.id)}
                            className="text-red-700 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="px-5 py-3 bg-gray-50 border-t border-gray-300 flex items-center justify-between">
            <Button type="button" size="sm" variant="secondary" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button
              type="button"
              size="sm"
              loading={busy}
              disabled={recipients.length === 0}
              onClick={handleSaveRecipientsAndAdvance}
            >
              Next: Generate Documents
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4 */}
      {step === 4 && project && (
        <div className="bg-white border border-gray-300 rounded">
          <div className="px-5 py-3 bg-gray-50 border-b border-gray-300 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Step 4: Generate Documents</h2>
            <div className="flex items-center gap-2">
              {project.generatedDocuments.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void downloadProtectedFile(
                      `/api/projects/${project.id}/download-zip`,
                      `${project.name.replace(/[^a-z0-9]+/gi, '_')}_bundle.zip`,
                    )
                  }
                >
                  Download All (ZIP)
                </Button>
              )}
              <Button type="button" size="sm" loading={generating} onClick={handleGenerateDocuments}>
                {project.generatedDocuments.length > 0 ? 'Regenerate' : 'Generate Documents'}
              </Button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {(generating || generationProgress > 0) && (
              <div className="p-3 bg-gray-50 border border-gray-300 rounded space-y-1.5 text-xs">
                <div className="flex justify-between text-gray-700">
                  <span>
                    {generating
                      ? 'Generating recipient fingerprints...'
                      : `Generated ${project.generatedDocuments.length} of ${project.recipients.length} documents`}
                  </span>
                  <span className="tabular-nums">{generationProgress}%</span>
                </div>
                <div className="h-2 bg-gray-200 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-blue-700"
                    style={{ width: `${generationProgress}%` }}
                  />
                </div>
              </div>
            )}

            {project.generatedDocuments.length > 0 ? (
              <div className="border border-gray-300 rounded overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-gray-300 bg-gray-100 text-gray-700 font-semibold">
                      <th className="py-2 pl-3 pr-2">Recipient</th>
                      <th className="py-2 px-2">Fingerprint ID</th>
                      <th className="py-2 px-2">Filename</th>
                      <th className="py-2 px-2 text-right">Size</th>
                      <th className="py-2 pl-2 pr-3 text-right">Download</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {project.generatedDocuments.map((doc) => (
                      <tr key={doc.id}>
                        <td className="py-2 pl-3 pr-2">
                          <div className="font-medium text-gray-900">{doc.recipientName}</div>
                          <div className="text-[11px] text-gray-500">{doc.recipientEmail}</div>
                        </td>
                        <td className="py-2 px-2 font-mono text-gray-800 whitespace-nowrap">
                          {doc.fingerprintId}
                        </td>
                        <td className="py-2 px-2 font-mono text-gray-700 truncate max-w-[200px]">
                          {doc.filename}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums text-gray-600 whitespace-nowrap">
                          {formatBytes(doc.sizeBytes)}
                        </td>
                        <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              void downloadProtectedFile(
                                `/api/projects/${project.id}/documents/${doc.id}/download`,
                                doc.filename,
                              )
                            }
                            className="text-blue-700 hover:underline cursor-pointer"
                          >
                            Download
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-8 text-center border border-gray-300 rounded text-xs text-gray-500">
                Click &quot;Generate Documents&quot; above to create fingerprinted copies for your{' '}
                {project.recipients.length} recipient{project.recipients.length === 1 ? '' : 's'}.
              </div>
            )}
          </div>

          <div className="px-5 py-3 bg-gray-50 border-t border-gray-300 flex items-center justify-between">
            <Button type="button" size="sm" variant="secondary" onClick={() => setStep(3)}>
              Back
            </Button>
            <Button type="button" size="sm" onClick={() => onProjectReady(project.id)}>
              Open Project Details
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
