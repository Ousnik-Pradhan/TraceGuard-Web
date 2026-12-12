import React, { useEffect, useState } from 'react';
import { apiRequest, ApiError, downloadProtectedFile, formatDate } from '../../lib/api.ts';
import type { DashboardStats, Project } from '../../types.ts';
import {
  Button,
  Modal,
  NoticeBanner,
  ProjectStatusText,
  TableSkeleton,
} from '../ui/Primitives.tsx';

interface OverviewPageProps {
  onCreateProject: () => void;
  onOpenProject: (projectId: string) => void;
  onViewAllProjects: () => void;
}

export function OverviewPage({
  onCreateProject,
  onOpenProject,
  onViewAllProjects,
}: OverviewPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ stats: DashboardStats; recentProjects: Project[] }>(
        '/api/dashboard',
      );
      setStats(data.stats);
      setProjects(data.recentProjects);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  async function handleToggleArchive(project: Project) {
    const nextStatus = project.status === 'archived' ? 'active' : 'archived';
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update project status.');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`/api/projects/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete project.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleDownloadZip(project: Project) {
    setDownloadingId(project.id);
    try {
      await downloadProtectedFile(
        `/api/projects/${project.id}/download-zip`,
        `${project.name.replace(/[^a-z0-9]+/gi, '_')}_bundle.zip`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  }

  const filteredProjects = projects.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      (p.originalDocument?.filename.toLowerCase().includes(q) ?? false)
    );
  });

  const statItems = [
    { label: 'Total Projects', value: stats?.totalProjects ?? 0 },
    { label: 'Total Recipients', value: stats?.totalRecipients ?? 0 },
    { label: 'Documents Generated', value: stats?.documentsGenerated ?? 0 },
    { label: 'Leak Investigations', value: stats?.leakInvestigations ?? 0 },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Overview</h1>
          <p className="text-xs text-gray-600 mt-0.5">
            Summary of document fingerprinting projects and attribution records.
          </p>
        </div>
        <Button size="sm" onClick={onCreateProject}>
          Create Project
        </Button>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}

      {/* 4 Minimal Enterprise Statistics */}
      <section aria-label="Key metrics" className="bg-white border border-gray-300 rounded">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-gray-300">
          {statItems.map((item) => (
            <div key={item.label} className="px-4 py-3.5">
              <p className="text-xs text-gray-600">{item.label}</p>
              {loading ? (
                <div className="h-6 w-12 bg-gray-200 rounded-sm mt-1.5" />
              ) : (
                <p className="text-xl font-semibold text-gray-900 tabular-nums mt-1">
                  {item.value.toLocaleString()}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Recent Projects Table */}
      <section className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-gray-900">Recent Projects</h2>
            {projects.length > 0 && (
              <button
                type="button"
                onClick={onViewAllProjects}
                className="text-xs text-blue-700 hover:underline cursor-pointer"
              >
                View all
              </button>
            )}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter projects..."
            aria-label="Filter recent projects"
            className="w-full sm:w-56 h-8 px-2.5 text-xs text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
          />
        </div>

        {loading ? (
          <TableSkeleton rows={4} cols={7} />
        ) : projects.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-gray-800">No projects created yet.</p>
            <p className="text-xs text-gray-500 mt-1">
              Create a project to upload a confidential document and issue fingerprinted copies.
            </p>
            <div className="mt-4">
              <Button size="sm" onClick={onCreateProject}>
                Create Project
              </Button>
            </div>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-gray-500">
            No projects match &quot;{search}&quot;.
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
                {filteredProjects.map((project) => (
                  <tr key={project.id} className="even:bg-gray-50/50 hover:bg-blue-50/30">
                    <td className="py-2.5 pl-4 pr-3 font-medium text-gray-900 max-w-[220px]">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="text-left text-blue-700 hover:underline truncate block w-full cursor-pointer"
                      >
                        {project.name}
                      </button>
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
                          disabled={downloadingId === project.id}
                          onClick={() => handleDownloadZip(project)}
                          className="text-gray-700 hover:underline cursor-pointer disabled:opacity-50"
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
      </section>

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
