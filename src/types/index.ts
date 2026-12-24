export type Language = 'en' | 'ar';
export type Theme = 'light' | 'dark';

export type AppShellRoute =
  | 'landing'
  | 'onboarding'
  | 'official-request'
  | 'pending-approval'
  | 'access-denied'
  | 'suspended'
  | 'citizen'
  | 'department'
  | 'admin'
  | 'analytics-map'
  | 'ui-kit';

export type UserRole = 'citizen' | 'department_officer' | 'super_admin';
export type AccountStatus = 'active' | 'pending_approval' | 'suspended' | 'rejected';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  status: AccountStatus;
  preferredLanguage: Language;
  preferredTheme?: Theme;
  preferredCenterId?: string;
  departmentId?: string;
  assignedCenterId?: string;
  lastActiveAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type OfficialRequestStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type IssueCategoryId =
  | 'roads'
  | 'lighting'
  | 'water'
  | 'waste'
  | 'facilities'
  | 'environment'
  | 'transport'
  | 'other';

export interface OfficialRequest {
  uid: string;
  email: string;
  fullName: string;
  departmentId: IssueCategoryId;
  centerId: string;
  jobTitle: string;
  workPhone: string;
  justification: string;
  documentUrl?: string;
  documentName?: string;
  documentPath?: string;
  status: OfficialRequestStatus;
  assignedDepartmentId?: IssueCategoryId;
  assignedCenterId?: string;
  assignedRole?: 'department_officer' | 'super_admin';
  reviewNote?: string;
  reviewedBy?: string;
  reviewedByEmail?: string;
  reviewedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OfficialRequestInput {
  fullName: string;
  departmentId: IssueCategoryId;
  centerId: string;
  jobTitle: string;
  workPhone: string;
  justification: string;
  documentFile?: File | null;
}

export type ReportStatus =
  | 'submitted'
  | 'under_review'
  | 'assigned'
  | 'in_progress'
  | 'resolved'
  | 'reopened'
  | 'rejected';

export type RoutingStatus = 'pending' | 'routed' | 'unmatched' | 'manual';

export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';

/** Legacy landing preview badge status */
export type IssueStatus =
  | 'submitted'
  | 'review'
  | 'in_progress'
  | 'resolved'
  | 'rejected';

export interface VillageOption {
  id: string;
  nameEn: string;
  nameAr: string;
}

export interface GeographicArea {
  id: string;
  type: 'district';
  nameEn: string;
  nameAr: string;
  lat: number;
  lng: number;
  active: boolean;
  villages: VillageOption[];
}

export interface RoutingRule {
  id: string;
  category: IssueCategoryId;
  districtId: string; // 'all_governorate' or specific districtId
  villageId?: string;
  departmentId: IssueCategoryId;
  priority: number;
  active: boolean;
  description?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CivicReport {
  id: string;
  referenceNumber: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  category: IssueCategoryId;
  /** 'unassigned' when no routing rule matched (placed in Super Admin Review Queue) */
  departmentId: IssueCategoryId | 'unassigned';
  centerId: string;
  districtId?: string;
  villageId?: string;
  neighborhood?: string;
  locationText: string;
  lat?: number;
  lng?: number;
  geohash?: string;
  latitude?: number;
  longitude?: number;
  routingStatus?: RoutingStatus;
  routingRuleId?: string;
  linkedIssueId?: string;
  impactScore?: number;
  resolutionNote?: string;
  proofPhotoUrls?: string[];
  status: ReportStatus;
  rejectionReason?: string;
  photoUrls: string[];
  photoCount: number;
  lastChatAt?: unknown;
  lastChatSenderId?: string;
  lastChatSenderName?: string;
  lastChatSenderRole?: UserRole;
  lastChatPreview?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LinkedIssue {
  id: string;
  code: string;
  title: string;
  category: IssueCategoryId;
  departmentId: IssueCategoryId;
  districtId: string;
  villageId?: string;
  neighborhood?: string;
  lat: number;
  lng: number;
  geohash: string;
  status: ReportStatus;
  report_count: number;
  reportIds: string[];
  impactScore: number;
  priorityScore: number;
  priorityLevel: PriorityLevel;
  resolutionNote?: string;
  rejectionReason?: string;
  proofPhotoUrls?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StatusHistoryEntry {
  id: string;
  entityType: 'report' | 'issue';
  entityId: string;
  reportId?: string;
  issueId?: string;
  reportOwnerId?: string;
  departmentId: IssueCategoryId | 'unassigned';
  fromStatus: string;
  toStatus: ReportStatus;
  routingRuleId?: string;
  note: string;
  reason?: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole | 'system';
  createdAt?: unknown;
}

export interface ReportEvent {
  id: string;
  status: ReportStatus;
  actorUid: string;
  actorName: string;
  note: string;
  createdAt?: unknown;
}

export interface ReportChatMessage {
  id: string;
  reportId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  readBy: string[];
  createdAt?: unknown;
}

export interface PublicIssueUpdate {
  id: string;
  issueId: string;
  departmentId: IssueCategoryId;
  authorUid: string;
  authorRoleLabel: string;
  status: ReportStatus;
  message: string;
  proofPhotoUrls?: string[];
  createdAt?: unknown;
}

export interface PublicMapPoint {
  id: string;
  titleEn: string;
  titleAr: string;
  category: IssueCategoryId;
  districtId: string;
  status: ReportStatus;
  priorityLevel: PriorityLevel;
  reportCount: number;
  lat: number;
  lng: number;
  geohash: string;
  resolutionHours?: number;
  isSeededDemo: boolean;
  createdAtIso: string;
}

export type NotificationType =
  | 'new_message'
  | 'status_change'
  | 'department_update'
  | 'report_resolved'
  | 'official_approved'
  | 'official_rejected'
  | 'official_suspended'
  | 'report_update'
  | 'system';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  targetRoute?: AppShellRoute;
  targetTab?: string;
  targetReportId?: string;
  targetIssueId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface UserMessage {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  reportId?: string;
  subject: string;
  body: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  action:
    | 'official_request_approved'
    | 'official_request_rejected'
    | 'official_request_suspended'
    | 'super_admin_bootstrap'
    | 'report_manual_routed'
    | 'routing_rule_updated'
    | 'department_updated'
    | 'category_updated'
    | 'geographic_area_updated'
    | 'user_status_updated';
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  targetEmail?: string;
  details: string;
  createdAt?: unknown;
}

export interface DepartmentRecord {
  id: string;
  nameEn: string;
  nameAr: string;
  descriptionEn?: string;
  descriptionAr?: string;
  slaHours: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface CategoryRecord {
  id: string;
  nameEn: string;
  nameAr: string;
  descriptionEn?: string;
  descriptionAr?: string;
  departmentId: IssueCategoryId;
  severityWeight: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface IssueCategory {
  id: IssueCategoryId;
  name: Record<Language, string>;
  department: Record<Language, string>;
  description: Record<Language, string>;
  sampleCount: number;
}

export interface SohagCenter {
  id: string;
  name: Record<Language, string>;
  villagesCount: number;
  side: 'west' | 'east';
  x: number;
  y: number;
  polygon: string;
  sampleOpen: number;
  sampleResolved: number;
  sampleAvgHours: number;
  primaryCategory: IssueCategoryId;
  recentNote: Record<Language, string>;
}

export interface SampleIssuePreview {
  id: string;
  code: string;
  title: Record<Language, string>;
  centerId: string;
  category: IssueCategoryId;
  status: IssueStatus;
  dateLabel: Record<Language, string>;
  locationNote: Record<Language, string>;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}
