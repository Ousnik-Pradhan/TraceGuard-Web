export type DocumentFormat = 'pdf' | 'docx' | 'txt';

export type ProjectStatus = 'active' | 'draft' | 'archived';

export type InvestigationVerdict = 'confirmed' | 'uncertain' | 'inconclusive';

export interface Organisation {
  id: string;
  name: string;
  createdAt: string;
  emailVerificationEnabled: boolean;
}

export interface UserProfile {
  id: string;
  orgId: string;
  orgName: string;
  fullName: string;
  role: 'Owner' | 'Administrator';
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  userAgent: string;
  rememberMe: boolean;
  isCurrent: boolean;
}

export interface Recipient {
  id: string;
  name: string;
  email: string;
  phone?: string;
  whatsapp?: string;
}

export interface GeneratedDocument {
  id: string;
  projectId: string;
  recipientId: string;
  recipientName: string;
  recipientEmail: string;
  fingerprintId: string;
  checksum: string;
  filename: string;
  format: DocumentFormat;
  sizeBytes: number;
  generatedAt: string;
}

export interface ProjectDocumentMeta {
  filename: string;
  format: DocumentFormat;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  sha256: string;
}

export interface Project {
  id: string;
  orgId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  originalDocument: ProjectDocumentMeta | null;
  recipients: Recipient[];
  generatedDocuments: GeneratedDocument[];
}

export interface MatchingEvidence {
  method: string;
  detail: string;
  verifiedChecksum: boolean;
  bitIntegrityPercent: number;
}

export interface LeakInvestigation {
  id: string;
  orgId: string;
  uploadedFilename: string;
  uploadedFormat: DocumentFormat | 'text_excerpt';
  uploadedSizeBytes: number;
  verdict: InvestigationVerdict;
  confidencePercent: number;
  matchedProjectId: string | null;
  matchedProjectName: string | null;
  matchedRecipientId: string | null;
  matchedRecipientName: string | null;
  matchedRecipientEmail: string | null;
  matchedFingerprintId: string | null;
  evidence: MatchingEvidence[];
  summary: string;
  disclaimer: string;
  investigatedAt: string;
}

export interface DashboardStats {
  totalProjects: number;
  totalRecipients: number;
  documentsGenerated: number;
  leakInvestigations: number;
}
