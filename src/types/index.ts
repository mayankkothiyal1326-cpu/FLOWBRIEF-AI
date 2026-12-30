export type Priority = 'High' | 'Medium' | 'Low';

export type BriefStatus =
  | 'Initial Analysis'
  | 'Clarification Pending'
  | 'Requirements Updated'
  | 'Final Brief Ready';

export type WorkflowStep = 'analyse' | 'clarify' | 'update' | 'final';

export type AppView = 'create' | 'brief' | 'projects' | 'settings';

export type ComplexityLevel = 'Low' | 'Medium' | 'High';

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  phoneNumber?: string;
  photoURL?: string;
  providers?: string[];
  createdAt: string;
  isDemo: boolean;
  isNewUser: boolean;
}

export interface RequirementItem {
  id: string;
  text: string;
  priority: Priority;
  source: 'original' | 'clarification' | 'manual';
  relatedQuestionId?: string;
}

export interface UnclearItem {
  id: string;
  text: string;
  priority: Priority;
  resolved: boolean;
}

export interface DecisionItem {
  id: string;
  text: string;
  priority: Priority;
  resolved: boolean;
  resolutionNote?: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
  priority: Priority;
}

export interface ClarificationQuestion {
  id: string;
  category: string;
  question: string;
  hint: string;
  answer: string;
  status: 'pending' | 'answered';
  derivedRequirementPrefix?: string;
}

export interface ChangeSummaryEntry {
  id: string;
  timestamp: string;
  type: 'added' | 'resolved' | 'updated' | 'finalized';
  description: string;
}

export interface AIInsights {
  projectSummary: string;
  estimatedComplexity: ComplexityLevel;
  complexityRationale: string;
  potentialRisks: string[];
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  isDemoEstimate: boolean;
}

export interface Brief {
  id: string;
  projectId: string;
  title: string;
  status: BriefStatus;
  workflowStep: WorkflowStep;
  originalRequest: string; // Immutable after creation
  confirmedRequirements: RequirementItem[];
  unclearRequirements: UnclearItem[];
  decisionsStillNeeded: DecisionItem[];
  deliverablesChecklist: ChecklistItem[];
  questionsToAskClient: ClarificationQuestion[];
  changeSummaries: ChangeSummaryEntry[];
  insights: AIInsights;
  finalBriefNotes: string;
  isDemoGenerated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRecord {
  id: string;
  title: string;
  status: BriefStatus;
  briefId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  label: string;
  content: string;
  timestamp: string;
}

export interface ConversationRecord {
  id: string;
  projectId: string;
  briefId: string;
  title: string;
  messages: ConversationMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateBriefInput {
  title: string;
  description: string;
}

export interface ProjectSortOption {
  field: 'updatedAt' | 'createdAt' | 'title' | 'status';
  direction: 'asc' | 'desc';
}
