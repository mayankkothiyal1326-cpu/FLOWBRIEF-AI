import type {
  Brief,
  BriefStatus,
  ChecklistItem,
  ClarificationQuestion,
  ConversationRecord,
  Priority,
  ProjectRecord,
  ProjectSortOption,
} from '../types';
import { formatShortDate } from './formatters';

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validateAuthForm(
  mode: 'signin' | 'signup' | 'forgot',
  values: { name?: string; email: string; password?: string }
): ValidationResult {
  const errors: Record<string, string> = {};

  if (mode === 'signup') {
    const trimmedName = (values.name ?? '').trim();
    if (!trimmedName) {
      errors.name = 'Enter your full name.';
    } else if (trimmedName.length < 2) {
      errors.name = 'Name must be at least 2 characters.';
    }
  }

  const trimmedEmail = values.email.trim();
  if (!trimmedEmail) {
    errors.email = 'Enter your email address.';
  } else if (!validateEmail(trimmedEmail)) {
    errors.email = 'Enter a valid email address.';
  }

  if (mode !== 'forgot') {
    const pwd = values.password ?? '';
    if (!pwd) {
      errors.password = 'Enter your password.';
    } else if (mode === 'signup' && pwd.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateBriefInput(
  title: string,
  description: string
): ValidationResult {
  const errors: Record<string, string> = {};
  const t = title.trim();
  const d = description.trim();

  if (!t) {
    errors.title = 'Add a project title to get started.';
  } else if (t.length < 3) {
    errors.title = 'Project title should be at least 3 characters.';
  }

  if (!d) {
    errors.description = 'Describe your idea or goals so we can analyse it.';
  } else if (d.length < 15) {
    errors.description = 'Add a bit more detail (at least 15 characters).';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function computeBriefStatus(brief: {
  questionsToAskClient: ClarificationQuestion[];
  workflowStep: Brief['workflowStep'];
  changeSummaries: Brief['changeSummaries'];
}): BriefStatus {
  if (brief.workflowStep === 'final') {
    return 'Final Brief Ready';
  }
  const hasAnswered = brief.questionsToAskClient.some(
    (q) => q.status === 'answered' && q.answer.trim().length > 0
  );
  const hasPending = brief.questionsToAskClient.some(
    (q) => q.status === 'pending' || q.answer.trim().length === 0
  );
  if (hasAnswered) {
    return 'Requirements Updated';
  }
  if (hasPending && brief.questionsToAskClient.length > 0) {
    return brief.workflowStep === 'clarify'
      ? 'Clarification Pending'
      : 'Initial Analysis';
  }
  return 'Initial Analysis';
}

export function getChecklistProgress(items: ChecklistItem[]): {
  completed: number;
  total: number;
  percent: number;
} {
  const total = items.length;
  const completed = items.filter((item) => item.completed).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { completed, total, percent };
}

export function countUnansweredQuestions(
  questions: ClarificationQuestion[]
): number {
  return questions.filter(
    (q) => q.status === 'pending' || q.answer.trim().length === 0
  ).length;
}

const STATUS_ORDER: Record<BriefStatus, number> = {
  'Initial Analysis': 1,
  'Clarification Pending': 2,
  'Requirements Updated': 3,
  'Final Brief Ready': 4,
};

export function filterAndSortProjects(
  projects: ProjectRecord[],
  query: string,
  sort: ProjectSortOption
): ProjectRecord[] {
  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? projects.filter(
        (p) =>
          p.title.toLowerCase().includes(normalized) ||
          p.status.toLowerCase().includes(normalized)
      )
    : [...projects];

  filtered.sort((a, b) => {
    let comparison = 0;
    if (sort.field === 'title') {
      comparison = a.title.localeCompare(b.title);
    } else if (sort.field === 'status') {
      comparison = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    } else {
      comparison =
        new Date(a[sort.field]).getTime() - new Date(b[sort.field]).getTime();
    }
    return sort.direction === 'asc' ? comparison : -comparison;
  });

  return filtered;
}

export function filterConversations(
  conversations: ConversationRecord[],
  query: string
): ConversationRecord[] {
  const normalized = query.trim().toLowerCase();
  const sorted = [...conversations].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  if (!normalized) return sorted;
  return sorted.filter(
    (c) =>
      c.title.toLowerCase().includes(normalized) ||
      c.messages.some((m) => m.content.toLowerCase().includes(normalized))
  );
}

export function cyclePriority(current: Priority): Priority {
  if (current === 'High') return 'Medium';
  if (current === 'Medium') return 'Low';
  return 'High';
}

export function buildMarkdownExport(brief: Brief): string {
  const lines: string[] = [];
  lines.push(`# ${brief.title}`);
  lines.push('');
  lines.push(`> Generated with **FLOWBRIEF AI** (Step 1 Local Prototype)`);
  lines.push(`> Status: **${brief.status}** | Last Updated: ${formatShortDate(brief.updatedAt)}`);
  lines.push('');

  lines.push('---');
  lines.push('');
  lines.push('## 1. Confirmed Requirements');
  lines.push('');
  if (brief.confirmedRequirements.length === 0) {
    lines.push('_No confirmed requirements recorded yet._');
  } else {
    for (const item of brief.confirmedRequirements) {
      const origin =
        item.source === 'clarification'
          ? ' *(from clarification)*'
          : item.source === 'manual'
            ? ' *(manually added)*'
            : '';
      lines.push(`- **[${item.priority}]** ${item.text}${origin}`);
    }
  }
  lines.push('');

  lines.push('## 2. Unclear Requirements / Missing Details');
  lines.push('');
  if (brief.unclearRequirements.length === 0) {
    lines.push('_No unclear items currently flagged._');
  } else {
    for (const item of brief.unclearRequirements) {
      const status = item.resolved ? 'Resolved' : 'Needs detail';
      lines.push(`- **[${item.priority} | ${status}]** ${item.text}`);
    }
  }
  lines.push('');

  lines.push('## 3. Decisions Still Needed');
  lines.push('');
  if (brief.decisionsStillNeeded.length === 0) {
    lines.push('_No open decisions remaining._');
  } else {
    for (const item of brief.decisionsStillNeeded) {
      if (item.resolved) {
        lines.push(
          `- **[${item.priority} | Decided]** ${item.text}${item.resolutionNote ? ` — *${item.resolutionNote}*` : ''}`
        );
      } else {
        lines.push(`- **[${item.priority} | Open]** ${item.text}`);
      }
    }
  }
  lines.push('');

  lines.push('## 4. Original Request');
  lines.push('');
  lines.push('> Preserved verbatim as originally submitted:');
  lines.push('>');
  for (const para of brief.originalRequest.split('\n')) {
    lines.push(`> ${para}`);
  }
  lines.push('');

  lines.push('## 5. Deliverables Checklist');
  lines.push('');
  if (brief.deliverablesChecklist.length === 0) {
    lines.push('_No deliverables added yet._');
  } else {
    for (const item of brief.deliverablesChecklist) {
      const box = item.completed ? '[x]' : '[ ]';
      lines.push(`- ${box} **[${item.priority}]** ${item.text}`);
    }
  }
  lines.push('');

  lines.push('## 6. Questions to Ask the Client');
  lines.push('');
  if (brief.questionsToAskClient.length === 0) {
    lines.push('_No client questions listed._');
  } else {
    for (const q of brief.questionsToAskClient) {
      const state = q.status === 'answered' && q.answer.trim() ? 'Answered' : 'Pending';
      lines.push(`### ${q.category} — ${q.question}`);
      lines.push(`- **Status:** ${state}`);
      if (q.status === 'answered' && q.answer.trim()) {
        lines.push(`- **Answer:** ${q.answer.trim()}`);
      }
      lines.push('');
    }
  }

  if (brief.changeSummaries.length > 0) {
    lines.push('## Change Summary');
    lines.push('');
    for (const entry of brief.changeSummaries) {
      lines.push(`- (${formatShortDate(entry.timestamp)}) ${entry.description}`);
    }
    lines.push('');
  }

  if (brief.finalBriefNotes.trim()) {
    lines.push('## Final Brief Notes');
    lines.push('');
    lines.push(brief.finalBriefNotes.trim());
    lines.push('');
  }

  lines.push('## Prototype Insights (Demo Estimates)');
  lines.push('');
  lines.push(`- **Project Summary:** ${brief.insights.projectSummary}`);
  lines.push(
    `- **Estimated Complexity:** ${brief.insights.estimatedComplexity} — ${brief.insights.complexityRationale}`
  );
  if (brief.insights.potentialRisks.length > 0) {
    lines.push('- **Potential Risks:**');
    for (const risk of brief.insights.potentialRisks) {
      lines.push(`  - ${risk}`);
    }
  }
  if (brief.insights.functionalRequirements.length > 0) {
    lines.push('- **Functional Requirements (Demo Estimate):**');
    for (const fn of brief.insights.functionalRequirements) {
      lines.push(`  - ${fn}`);
    }
  }
  if (brief.insights.nonFunctionalRequirements.length > 0) {
    lines.push('- **Non-Functional Requirements (Demo Estimate):**');
    for (const nfn of brief.insights.nonFunctionalRequirements) {
      lines.push(`  - ${nfn}`);
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('_Exported from FLOWBRIEF AI · Turn Vague Ideas into Clear Project Briefs._');

  return lines.join('\n');
}
