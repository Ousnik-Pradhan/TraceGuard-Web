/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AuthPages } from './components/auth/AuthPages.tsx';
import { OverviewPage } from './components/dashboard/OverviewPage.tsx';
import { LeakInvestigationPage } from './components/investigation/LeakInvestigationPage.tsx';
import { SidebarShell, type NavSection } from './components/layout/SidebarShell.tsx';
import { CreateProjectWizard } from './components/projects/CreateProjectWizard.tsx';
import { ProjectDetailsPage } from './components/projects/ProjectDetailsPage.tsx';
import { ProjectsPage } from './components/projects/ProjectsPage.tsx';
import { SettingsPage } from './components/settings/SettingsPage.tsx';
import { apiRequest, setAuthToken } from './lib/api.ts';
import type { Organisation, UserProfile } from './types.ts';

export default function App() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [organisation, setOrganisation] = useState<Organisation | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function restoreSession() {
      try {
        const res = await apiRequest<{
          token: string;
          user: UserProfile;
          organisation: Organisation;
        }>('/api/auth/session');
        if (mounted) {
          setAuthToken(res.token);
          setUser(res.user);
          setOrganisation(res.organisation);
        }
      } catch {
        // Not signed in yet
      } finally {
        if (mounted) setCheckingSession(false);
      }
    }
    void restoreSession();
    return () => {
      mounted = false;
    };
  }, []);

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local state regardless
    }
    setAuthToken(null);
    setUser(null);
    setOrganisation(null);
    setActiveNav('overview');
    setSelectedProjectId(null);
  }

  function handleOpenProject(projectId: string) {
    setSelectedProjectId(projectId);
    setActiveNav('project-details');
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center text-sm text-gray-600">
        Loading workspace...
      </div>
    );
  }

  if (!user || !organisation) {
    return (
      <AuthPages
        onAuthenticated={(authUser, authOrg) => {
          setUser(authUser);
          setOrganisation(authOrg);
          setActiveNav('overview');
        }}
      />
    );
  }

  const breadcrumbMap: Record<NavSection, string[]> = {
    overview: [organisation.name, 'Overview'],
    projects: [organisation.name, 'Projects'],
    'create-project': ['Projects', 'Create Project'],
    'project-details': ['Projects', 'Project Details'],
    'leak-investigation': [organisation.name, 'Leak Investigation'],
    settings: [organisation.name, 'Settings'],
  };

  return (
    <SidebarShell
      activeNav={activeNav}
      breadcrumb={breadcrumbMap[activeNav]}
      user={user}
      organisation={organisation}
      onNavigate={(section) => setActiveNav(section)}
      onLogout={handleLogout}
    >
      {activeNav === 'overview' && (
        <OverviewPage
          onCreateProject={() => setActiveNav('create-project')}
          onOpenProject={handleOpenProject}
          onViewAllProjects={() => setActiveNav('projects')}
        />
      )}

      {activeNav === 'projects' && (
        <ProjectsPage
          onCreateProject={() => setActiveNav('create-project')}
          onOpenProject={handleOpenProject}
        />
      )}

      {activeNav === 'create-project' && (
        <CreateProjectWizard onProjectReady={handleOpenProject} />
      )}

      {activeNav === 'project-details' && selectedProjectId && (
        <ProjectDetailsPage
          projectId={selectedProjectId}
          onBack={() => setActiveNav('projects')}
          onDeleted={() => {
            setSelectedProjectId(null);
            setActiveNav('projects');
          }}
        />
      )}

      {activeNav === 'leak-investigation' && (
        <LeakInvestigationPage onOpenProject={handleOpenProject} />
      )}

      {activeNav === 'settings' && (
        <SettingsPage
          user={user}
          organisation={organisation}
          onProfileUpdated={(nextUser, nextOrg) => {
            setUser(nextUser);
            setOrganisation(nextOrg);
          }}
        />
      )}
    </SidebarShell>
  );
}
