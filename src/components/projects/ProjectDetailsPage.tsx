import React, { useEffect, useRef, useState } from 'react';
import {
  apiRequest,
  ApiError,
  downloadProtectedFile,
  fileToBase64,
  formatBytes,
  formatDateTime,
} from '../../lib/api.ts';
import type { Project, ProjectStatus } from '../../types.ts';
import {
  Button,
  Modal,
  NoticeBanner,
  ProjectStatusText,
  TableSkeleton,
} from '../ui/Primitives.tsx';

interface ProjectDetailsPageProps {
  projectId: string;
  onBack: () => void;
  onDeleted: () => void;
}

interface EditableRecipient {
  id?: string;
  name: string;
  email: string;
  phone: string;
  whatsapp: string;
}

export function ProjectDetailsPage({ projectId, onBack, onDeleted }: ProjectDetailsPageProps) {
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit metadata modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editStatus, setEditStatus] = useState<ProjectStatus>('active');
  const [savingMeta, setSavingMeta] = useState(false);

  // Edit recipients inline mode
  const [editingRecipients, setEditingRecipients] = useState(false);
  const [draftRecipients, setDraftRecipients] = useState<EditableRecipient[]>([]);
  const [newRName, setNewRName] = useState('');
  const [newREmail, setNewREmail] = useState('');
  const [newRPhone, setNewRPhone] = useState('');
  const [newRWa, setNewRWa] = useState('');
  const [savingRecipients, setSavingRecipients] = useState(false);

  // Replace document & regenerate
  const replaceDocInputRef = useRef<HTMLInputElement | null>(null);
  const [replacingDoc, setReplacingDoc] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  // Delete confirmation modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function fetchProject() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ project: Project }>(`/api/projects/${projectId}`);
      setProject(res.project);
      setEditName(res.project.name);
      setEditDesc(res.project.description);
      setEditStatus(res.project.status);
      setDraftRecipients(
        res.project.recipients.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          phone: r.phone || '',
          whatsapp: r.whatsapp || '',
        })),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load project.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchProject();
  }, [projectId]);

  async function handleSaveMetadata(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSavingMeta(true);
    setError(null);
    try {
      const res = await apiRequest<{ project: Project }>(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
          status: editStatus,
        }),
      });
      setProject(res.project);
      setEditOpen(false);
      setNotice('Project details updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update project.');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleToggleArchive() {
    if (!project) return;
    const nextStatus = project.status === 'archived' ? 'active' : 'archived';
    try {
      const res = await apiRequest<{ project: Project }>(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setProject(res.project);
      setEditStatus(res.project.status);
      setNotice(nextStatus === 'archived' ? 'Project archived.' : 'Project restored.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to change project status.');
    }
  }

  async function handleDeleteProject() {
    if (!project) return;
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`/api/projects/${project.id}`, { method: 'DELETE' });
      onDeleted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete project.');
      setDeleting(false);
    }
  }

  async function handleReplaceDocument(file: File) {
    if (!project) return;
    setError(null);
    setNotice(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx') && !lower.endsWith('.txt')) {
      setError('Unsupported file format. Upload a PDF, DOCX, or TXT file.');
      return;
    }

    setReplacingDoc(true);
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
      setNotice('Source document updated. Regenerate recipient copies to apply the new file.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to replace document.');
    } finally {
      setReplacingDoc(false);
    }
  }

  function handleAddDraftRecipient(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!newRName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newREmail.trim())) {
      setError('Enter a valid recipient name and email.');
      return;
    }
    setDraftRecipients((prev) => [
      ...prev,
      {
        name: newRName.trim(),
        email: newREmail.trim(),
        phone: newRPhone.trim(),
        whatsapp: newRWa.trim(),
      },
    ]);
    setNewRName('');
    setNewREmail('');
    setNewRPhone('');
    setNewRWa('');
  }

  async function handleSaveRecipients() {
    if (!project) return;
    setError(null);
    setSavingRecipients(true);
    try {
      const res = await apiRequest<{ project: Project }>(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          recipients: draftRecipients.map((r) => ({
            id: r.id,
            name: r.name.trim(),
            email: r.email.trim(),
            phone: r.phone.trim() || undefined,
            whatsapp: r.whatsapp.trim() || undefined,
          })),
        }),
      });
      setProject(res.project);
      setDraftRecipients(
        res.project.recipients.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          phone: r.phone || '',
          whatsapp: r.whatsapp || '',
        })),
      );
      setEditingRecipients(false);
      setNotice('Recipient list saved. Click "Generate / Refresh Copies" to issue files for any new recipients.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save recipient list.');
    } finally {
      setSavingRecipients(false);
    }
  }

  async function handleGenerateDocuments() {
    if (!project) return;
    setRegenerating(true);
    setError(null);
    try {
      const res = await apiRequest<{ project: Project }>(`/api/projects/${project.id}/generate`, {
        method: 'POST',
      });
      setProject(res.project);
      setNotice(`Generated ${res.project.generatedDocuments.length} fingerprinted recipient documents.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Generation failed.');
    } finally {
      setRegenerating(false);
    }
  }

  if (loading) {
    return (
      <div className="bg-white border border-gray-300 rounded overflow-hidden">
        <TableSkeleton rows={6} cols={5} />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <Button variant="secondary" size="sm" onClick={onBack}>
          Back to Projects
        </Button>
        <NoticeBanner tone="error" message={error || 'Project could not be found.'} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="text-xs text-blue-700 hover:underline cursor-pointer"
          >
            &larr; Back to Projects
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-semibold text-gray-900">{project.name}</h1>
            <ProjectStatusText status={project.status} />
          </div>
          {project.description && <p className="text-xs text-gray-600">{project.description}</p>}
          <div className="text-[11px] text-gray-500 tabular-nums">
            Created {formatDateTime(project.createdAt)} · Updated {formatDateTime(project.updatedAt)} ·{' '}
            <span className="font-mono">{project.id}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
            Edit Project
          </Button>
          <Button variant="secondary" size="sm" onClick={handleToggleArchive}>
            {project.status === 'archived' ? 'Restore' : 'Archive'}
          </Button>
          {project.generatedDocuments.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void downloadProtectedFile(
                  `/api/projects/${project.id}/download-zip`,
                  `${project.name.replace(/[^a-z0-9]+/gi, '_')}_bundle.zip`,
                )
              }
            >
              Download ZIP
            </Button>
          )}
          <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
            Delete Project
          </Button>
        </div>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <NoticeBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* Original Document Section */}
      <section className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-gray-900">Original Source Document</h2>
          <div>
            <input
              ref={replaceDocInputRef}
              type="file"
              accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleReplaceDocument(file);
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={replacingDoc}
              onClick={() => replaceDocInputRef.current?.click()}
            >
              {project.originalDocument ? 'Replace Document' : 'Upload Document'}
            </Button>
          </div>
        </div>
        <div className="p-4">
          {project.originalDocument ? (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
              <div className="space-y-1 min-w-0">
                <p className="font-mono font-medium text-gray-900 truncate">
                  {project.originalDocument.filename}
                </p>
                <p className="text-gray-600 tabular-nums">
                  {project.originalDocument.format.toUpperCase()} ·{' '}
                  {formatBytes(project.originalDocument.sizeBytes)} · Uploaded{' '}
                  {formatDateTime(project.originalDocument.uploadedAt)}
                </p>
                <p className="font-mono text-[11px] text-gray-500 truncate">
                  SHA-256: {project.originalDocument.sha256}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  void downloadProtectedFile(
                    `/api/projects/${project.id}/download-original`,
                    project.originalDocument!.filename,
                  )
                }
              >
                Download Original
              </Button>
            </div>
          ) : (
            <p className="text-xs text-gray-500">No source document uploaded.</p>
          )}
        </div>
      </section>

      {/* Recipients & Generated Documents */}
      <section className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs">
            <span className="font-semibold text-gray-900">Recipients &amp; Generated Documents</span>
            <span className="text-gray-500 ml-2 tabular-nums">
              ({project.recipients.length} recipients · {project.generatedDocuments.length} generated)
            </span>
          </div>
          <div className="flex items-center gap-2">
            {editingRecipients ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setEditingRecipients(false);
                    setDraftRecipients(
                      project.recipients.map((r) => ({
                        id: r.id,
                        name: r.name,
                        email: r.email,
                        phone: r.phone || '',
                        whatsapp: r.whatsapp || '',
                      })),
                    );
                  }}
                >
                  Cancel
                </Button>
                <Button size="sm" loading={savingRecipients} onClick={handleSaveRecipients}>
                  Save Recipients
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditingRecipients(true)}
                >
                  Edit Recipients
                </Button>
                {project.originalDocument && project.recipients.length > 0 && (
                  <Button size="sm" loading={regenerating} onClick={handleGenerateDocuments}>
                    {project.generatedDocuments.length > 0
                      ? 'Regenerate Copies'
                      : 'Generate Copies'}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {editingRecipients ? (
          <div className="p-4 space-y-4">
            <form
              onSubmit={handleAddDraftRecipient}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 p-3 bg-gray-50 border border-gray-300 rounded"
            >
              <input
                type="text"
                placeholder="Name"
                value={newRName}
                onChange={(e) => setNewRName(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-gray-300 rounded"
              />
              <input
                type="email"
                placeholder="Email"
                value={newREmail}
                onChange={(e) => setNewREmail(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-gray-300 rounded"
              />
              <input
                type="tel"
                placeholder="Phone (optional)"
                value={newRPhone}
                onChange={(e) => setNewRPhone(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-gray-300 rounded"
              />
              <input
                type="tel"
                placeholder="WhatsApp (optional)"
                value={newRWa}
                onChange={(e) => setNewRWa(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-gray-300 rounded"
              />
              <Button type="submit" size="sm" variant="secondary">
                Add Recipient
              </Button>
            </form>

            <div className="border border-gray-300 rounded overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-300 bg-gray-100 text-gray-700 font-semibold">
                    <th className="py-2 pl-3 pr-2">Name</th>
                    <th className="py-2 px-2">Email</th>
                    <th className="py-2 px-2">Phone</th>
                    <th className="py-2 px-2">WhatsApp</th>
                    <th className="py-2 pl-2 pr-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {draftRecipients.map((r, idx) => (
                    <tr key={r.id || `new_${idx}`}>
                      <td className="py-1.5 pl-3 pr-2">
                        <input
                          type="text"
                          value={r.name}
                          onChange={(e) =>
                            setDraftRecipients((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)),
                            )
                          }
                          className="w-full h-7 px-1.5 text-xs border border-gray-200 rounded"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="email"
                          value={r.email}
                          onChange={(e) =>
                            setDraftRecipients((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, email: e.target.value } : item)),
                            )
                          }
                          className="w-full h-7 px-1.5 text-xs border border-gray-200 rounded"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="tel"
                          value={r.phone}
                          onChange={(e) =>
                            setDraftRecipients((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, phone: e.target.value } : item)),
                            )
                          }
                          className="w-full h-7 px-1.5 text-xs border border-gray-200 rounded"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="tel"
                          value={r.whatsapp}
                          onChange={(e) =>
                            setDraftRecipients((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, whatsapp: e.target.value } : item)),
                            )
                          }
                          className="w-full h-7 px-1.5 text-xs border border-gray-200 rounded"
                        />
                      </td>
                      <td className="py-1.5 pl-2 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftRecipients((prev) => prev.filter((_, i) => i !== idx))
                          }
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
          </div>
        ) : project.recipients.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-gray-500">
            No recipients assigned. Click &quot;Edit Recipients&quot; to add recipients.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-300 bg-gray-100 text-gray-700 font-semibold">
                  <th className="py-2.5 pl-4 pr-3">Recipient</th>
                  <th className="py-2.5 px-3">Phone / WhatsApp</th>
                  <th className="py-2.5 px-3">Fingerprint ID</th>
                  <th className="py-2.5 px-3">Generated Timestamp</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {project.recipients.map((recipient) => {
                  const doc = project.generatedDocuments.find(
                    (d) => d.recipientId === recipient.id,
                  );
                  return (
                    <tr key={recipient.id} className="even:bg-gray-50/50">
                      <td className="py-2.5 pl-4 pr-3">
                        <div className="font-medium text-gray-900">{recipient.name}</div>
                        <div className="text-[11px] text-gray-500">{recipient.email}</div>
                      </td>
                      <td className="py-2.5 px-3 text-gray-600">
                        <div>Phone: {recipient.phone || '—'}</div>
                        <div>WhatsApp: {recipient.whatsapp || '—'}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-gray-800 whitespace-nowrap">
                        {doc ? doc.fingerprintId : 'Pending generation'}
                      </td>
                      <td className="py-2.5 px-3 text-gray-600 tabular-nums whitespace-nowrap">
                        {doc ? formatDateTime(doc.generatedAt) : '—'}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                        {doc ? (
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
                            Download ({doc.format.toUpperCase()})
                          </button>
                        ) : (
                          <span className="text-gray-400">Not generated</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Metadata Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Project Details"
        description="Modify project name, description, or status."
      >
        <form onSubmit={handleSaveMetadata} className="space-y-4">
          <div>
            <label htmlFor="edit-proj-name" className="block text-xs font-medium text-gray-700 mb-1">
              Project Name
            </label>
            <input
              id="edit-proj-name"
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label htmlFor="edit-proj-desc" className="block text-xs font-medium text-gray-700 mb-1">
              Description
            </label>
            <textarea
              id="edit-proj-desc"
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full p-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label htmlFor="edit-proj-status" className="block text-xs font-medium text-gray-700 mb-1">
              Status
            </label>
            <select
              id="edit-proj-status"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as ProjectStatus)}
              className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={savingMeta}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Project Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete Project"
        description="This action permanently deletes the project, source file, and all fingerprinted copies."
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-700">
            Confirm deletion of <strong className="font-semibold text-gray-900">{project.name}</strong>?
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              loading={deleting}
              onClick={handleDeleteProject}
            >
              Delete Project
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
