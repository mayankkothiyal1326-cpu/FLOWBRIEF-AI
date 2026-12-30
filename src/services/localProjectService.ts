import type { Brief, ProjectRecord } from '../types';
import { safeJsonParse } from '../utils/formatters';
import type { IProjectService } from './interfaces';
import { STORAGE_KEYS } from './storageKeys';

function projectsKey(userId: string): string {
  return `${STORAGE_KEYS.projects}_${userId}`;
}

function briefsKey(userId: string): string {
  return `${STORAGE_KEYS.briefs}_${userId}`;
}

/**
 * Step 1 LocalStorage Project & Brief Persistence Service.
 * Replace with FirestoreProjectService in Step 2.
 */
export class LocalProjectService implements IProjectService {
  async listProjects(userId: string): Promise<ProjectRecord[]> {
    return safeJsonParse<ProjectRecord[]>(
      localStorage.getItem(projectsKey(userId)),
      []
    );
  }

  async listBriefs(userId: string): Promise<Brief[]> {
    return safeJsonParse<Brief[]>(localStorage.getItem(briefsKey(userId)), []);
  }

  async getBrief(userId: string, briefId: string): Promise<Brief | null> {
    const briefs = await this.listBriefs(userId);
    return briefs.find((b) => b.id === briefId) ?? null;
  }

  async saveBriefAndProject(
    userId: string,
    brief: Brief,
    project: ProjectRecord
  ): Promise<void> {
    const projects = await this.listProjects(userId);
    const briefs = await this.listBriefs(userId);

    const nextProjects = projects.some((p) => p.id === project.id)
      ? projects.map((p) => (p.id === project.id ? project : p))
      : [project, ...projects];

    const nextBriefs = briefs.some((b) => b.id === brief.id)
      ? briefs.map((b) => (b.id === brief.id ? brief : b))
      : [brief, ...briefs];

    localStorage.setItem(projectsKey(userId), JSON.stringify(nextProjects));
    localStorage.setItem(briefsKey(userId), JSON.stringify(nextBriefs));
  }

  async renameProject(
    userId: string,
    projectId: string,
    title: string
  ): Promise<void> {
    const trimmed = title.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();

    const projects = await this.listProjects(userId);
    const nextProjects = projects.map((p) =>
      p.id === projectId ? { ...p, title: trimmed, updatedAt: now } : p
    );
    localStorage.setItem(projectsKey(userId), JSON.stringify(nextProjects));

    const briefs = await this.listBriefs(userId);
    const nextBriefs = briefs.map((b) =>
      b.projectId === projectId ? { ...b, title: trimmed, updatedAt: now } : b
    );
    localStorage.setItem(briefsKey(userId), JSON.stringify(nextBriefs));
  }

  async deleteProject(userId: string, projectId: string): Promise<void> {
    const projects = (await this.listProjects(userId)).filter(
      (p) => p.id !== projectId
    );
    const briefs = (await this.listBriefs(userId)).filter(
      (b) => b.projectId !== projectId
    );
    localStorage.setItem(projectsKey(userId), JSON.stringify(projects));
    localStorage.setItem(briefsKey(userId), JSON.stringify(briefs));
  }

  async clearAllProjects(userId: string): Promise<void> {
    localStorage.removeItem(projectsKey(userId));
    localStorage.removeItem(briefsKey(userId));
  }
}
