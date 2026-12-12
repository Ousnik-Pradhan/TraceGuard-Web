import React, { useEffect, useState } from 'react';
import { apiRequest, ApiError, downloadProtectedFile, formatDate } from '../../lib/api.ts';
import type { Project, ProjectStatus } from '../../types.ts';
import {
  Button,
  Modal,
  NoticeBanner,
  ProjectStatusText,
  TableSkeleton,
} from '../ui/Primitives.tsx';

interface ProjectsPageProps {
  onCreateProject: () => void;
  onOpenProject: (projectId: string) => void;
}

export function ProjectsPage({ onCreateProject, onOpenProject }: ProjectsPageProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchProjects() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ projects: Project[] }>('/api/projects');
      setProjects(data.projects);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load projects.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchProjects();
  }, []);

  async function handleToggleArchive(project: Project) {
    const nextStatus = project.status === 'archived' ? 'active' : 'archived';
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await fetchProjects();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update project.');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`/api/projects/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await fetchProjects();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete project.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleDownloadZip(project: Project) {
    try {
      await downloadProtectedFile(
        `/api/projects/${project.id}/download-zip`,
        `${project.name.replace(/[^a-z0-9]+/gi, '_')}_bundle.zip`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to download ZIP archive.');
    }
  }

  const filtered = projects.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      (p.originalDocument?.filename.toLowerCase().includes(q) ?? false)
    );
  });

  const filterTabs: Array<{ id: 'all' | ProjectStatus; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'active', label: 'Active' },
    { id: 'draft', label: 'Draft' },
    { id: 'archived', label: 'Archived' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Projects</h1>
          <p className="text-xs text-gray-600 mt-0.5">
            Manage document fingerprinting projects, modify recipients, or archive and remove records.
          </p>
        </div>
        <Button size="sm" onClick={onCreateProject}>
          Create Project
        </Button>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}

      <div className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="inline-flex items-center border border-gray-300 rounded bg-white overflow-hidden self-start">
            {filterTabs.map((tab, idx) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap ${
                  idx > 0 ? 'border-l border-gray-300' : ''
                } ${
                  statusFilter === tab.id
                    ? 'bg-blue-700 text-white font-medium'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            aria-label="Search projects"
            className="w-full sm:w-60 h-8 px-2.5 text-xs text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
          />
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={7} />
        ) : filtered.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-gray-800">
              {projects.length === 0 ? 'No projects created.' : 'No matching projects found.'}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              {projects.length === 0
                ? 'Create a project to upload a document and generate recipient copies.'
                : 'Adjust your search query or status filter.'}
            </p>
            {projects.length === 0 && (
              <div className="mt-4">
                <Button size="sm" onClick={onCreateProject}>
                  Create Project
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-300 bg-gray-100 text-gray-700 font-semibold">
                  <th className="py-2.5 pl-4 pr-3">Project Name</th>
                  <th className="py-2.5 px-3">Original Document</th>
                  <th className="py-2.5 px-3 text-right">Recipients</th>
                  <th className="py-2.5 px-3 text-right">Documents Generated</th>
                  <th className="py-2.5 px-3">Created Date</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filtered.map((project) => (
                  <tr key={project.id} className="even:bg-gray-50/50 hover:bg-blue-50/30">
                    <td className="py-2.5 pl-4 pr-3 max-w-[240px]">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="font-medium text-blue-700 hover:underline truncate block w-full text-left cursor-pointer"
                      >
                        {project.name}
                      </button>
                      {project.description && (
                        <p className="text-[11px] text-gray-500 truncate mt-0.5">
                          {project.description}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-gray-700 max-w-[200px]">
                      <span className="truncate block">
                        {project.originalDocument?.filename || 'Not uploaded'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-gray-800">
                      {project.recipients.length}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-gray-800">
                      {project.generatedDocuments.length}
                    </td>
                    <td className="py-2.5 px-3 text-gray-600 tabular-nums whitespace-nowrap">
                      {formatDate(project.createdAt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <ProjectStatusText status={project.status} />
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="text-blue-700 hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      {project.generatedDocuments.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleDownloadZip(project)}
                          className="text-gray-700 hover:underline cursor-pointer"
                        >
                          ZIP
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleArchive(project)}
                        className="text-gray-700 hover:underline cursor-pointer"
                      >
                        {project.status === 'archived' ? 'Restore' : 'Archive'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(project)}
                        className="text-red-700 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Project"
        description="This action permanently removes the project and all generated copies."
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-700">
            Are you sure you want to delete{' '}
            <strong className="font-semibold text-gray-900">{deleteTarget?.name}</strong>?
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              loading={deleting}
              onClick={handleConfirmDelete}
            >
              Delete Project
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
