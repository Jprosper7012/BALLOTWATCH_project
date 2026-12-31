import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const roles = pgTable("roles", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  description: text("description").notNull(),
  scope: text("scope").notNull(),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  roleId: text("role_id").notNull().default("field_agent"),
  stateId: text("state_id"),
  lgaId: text("lga_id"),
  wardId: text("ward_id"),
  status: text("status").notNull().default("active"),
  mfaEnabled: boolean("mfa_enabled").notNull().default(false),
  deviceId: text("device_id"),
  lastLogin: timestamp("last_login", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mobileCredentials = pgTable("mobile_credentials", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(),
  mfaSecretEnc: text("mfa_secret_enc").notNull(),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lastTotpStep: integer("last_totp_step").notNull().default(-1),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mobileSessions = pgTable("mobile_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export const elections = pgTable("elections", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  type: text("type").notNull(),
  electionDate: text("election_date").notNull(),
  status: text("status").notNull().default("active"),
  isActive: boolean("is_active").notNull().default(false),
  description: text("description"),
});

export const parties = pgTable("parties", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  abbreviation: text("abbreviation").notNull(),
  color: text("color").notNull(),
});

export const candidates = pgTable("candidates", {
  id: text("id").primaryKey(),
  electionId: text("election_id").notNull(),
  partyId: text("party_id").notNull(),
  name: text("name").notNull(),
  position: text("position").notNull(),
});

export const states = pgTable("states", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull(),
  region: text("region"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
});

export const lgas = pgTable("lgas", {
  id: text("id").primaryKey(),
  stateId: text("state_id").notNull(),
  name: text("name").notNull(),
  code: text("code").notNull(),
});

export const wards = pgTable("wards", {
  id: text("id").primaryKey(),
  lgaId: text("lga_id").notNull(),
  name: text("name").notNull(),
  code: text("code").notNull(),
});

export const pollingUnits = pgTable(
  "polling_units",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    stateId: text("state_id").notNull(),
    lgaId: text("lga_id").notNull(),
    wardId: text("ward_id").notNull(),
    address: text("address"),
    registeredVoters: integer("registered_voters").notNull().default(0),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    status: text("status").notNull().default("active"),
  },
  (t) => [index("pu_ward_idx").on(t.wardId), index("pu_lga_idx").on(t.lgaId)],
);

export const agentAssignments = pgTable(
  "agent_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    pollingUnitId: text("polling_unit_id").notNull(),
    electionId: text("election_id").notNull(),
    status: text("status").notNull().default("active"),
  },
  (t) => [index("assignment_user_idx").on(t.userId)],
);

export const resultSubmissions = pgTable(
  "result_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference").notNull().unique(),
    electionId: text("election_id").notNull(),
    pollingUnitId: text("polling_unit_id").notNull(),
    agentId: uuid("agent_id"),
    status: text("status").notNull().default("received"),
    accreditation: integer("accreditation").notNull().default(0),
    totalValidVotes: integer("total_valid_votes").notNull().default(0),
    rejectedVotes: integer("rejected_votes").notNull().default(0),
    totalVotesCast: integer("total_votes_cast").notNull().default(0),
    observations: text("observations"),
    source: text("source").notNull().default("mobile"),
    syncStatus: text("sync_status").notNull().default("synced"),
    clientId: text("client_id"),
    correctionOfId: uuid("correction_of_id"),
    supersededById: uuid("superseded_by_id"),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
    documentAttached: boolean("document_attached").notNull().default(false),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("sub_pu_idx").on(t.pollingUnitId),
    index("sub_status_idx").on(t.status),
    index("sub_correction_idx").on(t.correctionOfId),
    index("sub_superseded_idx").on(t.supersededById),
    uniqueIndex("sub_client_idx").on(t.clientId),
  ],
);

export const resultEntries = pgTable(
  "result_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id").notNull(),
    partyId: text("party_id").notNull(),
    votes: integer("votes").notNull().default(0),
    extractedVotes: integer("extracted_votes"),
    confidence: doublePrecision("confidence"),
  },
  (t) => [index("entry_sub_idx").on(t.submissionId)],
);

export const resultDocuments = pgTable("result_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  submissionId: uuid("submission_id").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  fileSize: integer("file_size").notNull().default(0),
  quality: text("quality").notNull().default("good"),
  templateId: text("template_id").notNull().default("EC8A"),
  storagePath: text("storage_path").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ocrExtractions = pgTable("ocr_extractions", {
  id: uuid("id").primaryKey().defaultRandom(),
  documentId: uuid("document_id"),
  submissionId: uuid("submission_id").notNull(),
  engine: text("engine").notNull().default("Hybrid OCR + Vision"),
  confidence: doublePrecision("confidence").notNull().default(0),
  extractedData: jsonb("extracted_data").$type<Record<string, number>>().notNull().default({}),
  status: text("status").notNull().default("completed"),
  processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verificationRecords = pgTable("verification_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  submissionId: uuid("submission_id").notNull(),
  officerId: uuid("officer_id"),
  officerName: text("officer_name").notNull(),
  decision: text("decision").notNull(),
  reason: text("reason"),
  previousStatus: text("previous_status"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const correctionRecords = pgTable(
  "correction_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference").notNull().unique(),
    clientId: text("client_id").notNull().unique(),
    requestHash: text("request_hash").notNull(),
    originalSubmissionId: uuid("original_submission_id").notNull(),
    previousSubmissionId: uuid("previous_submission_id").notNull(),
    submissionId: uuid("submission_id"),
    kind: text("kind").notNull().default("correction"),
    status: text("status").notNull().default("pending"),
    reason: text("reason").notNull(),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
    actorId: uuid("actor_id").notNull(),
    actorName: text("actor_name").notNull(),
    reviewerId: uuid("reviewer_id"),
    reviewerName: text("reviewer_name"),
    decision: text("decision"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    supersededByCorrectionId: uuid("superseded_by_correction_id"),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
  },
  (t) => [
    index("correction_original_idx").on(t.originalSubmissionId),
    index("correction_previous_idx").on(t.previousSubmissionId),
    index("correction_submission_idx").on(t.submissionId),
    index("correction_status_idx").on(t.status),
  ],
);

export const correctionEvents = pgTable(
  "correction_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    correctionId: uuid("correction_id").notNull(),
    submissionId: uuid("submission_id"),
    eventType: text("event_type").notNull(),
    actorId: uuid("actor_id"),
    actorName: text("actor_name").notNull(),
    reviewerId: uuid("reviewer_id"),
    reviewerName: text("reviewer_name"),
    reason: text("reason").notNull(),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("correction_event_correction_idx").on(t.correctionId),
    index("correction_event_submission_idx").on(t.submissionId),
    index("correction_event_created_idx").on(t.createdAt),
  ],
);

export const gpsObservations = pgTable("gps_observations", {
  id: uuid("id").primaryKey().defaultRandom(),
  submissionId: uuid("submission_id"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  accuracyM: doublePrecision("accuracy_m"),
  distanceM: doublePrecision("distance_m"),
  permissionStatus: text("permission_status").notNull().default("granted"),
  verificationStatus: text("verification_status").notNull().default("within_boundary"),
  deviceId: text("device_id"),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const incidentReports = pgTable(
  "incident_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference").notNull().unique(),
    clientId: text("client_id"),
    electionId: text("election_id"),
    pollingUnitId: text("polling_unit_id"),
    agentId: uuid("agent_id"),
    category: text("category").notNull(),
    severity: text("severity").notNull().default("medium"),
    description: text("description").notNull(),
    status: text("status").notNull().default("reported"),
    locationShared: boolean("location_shared").notNull().default(false),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    assignedOfficer: text("assigned_officer"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("incident_status_idx").on(t.status), uniqueIndex("incident_reports_client_id_idx").on(t.clientId)],
);

export const incidentUpdates = pgTable("incident_updates", {
  id: uuid("id").primaryKey().defaultRandom(),
  incidentId: uuid("incident_id").notNull(),
  actor: text("actor").notNull(),
  status: text("status").notNull(),
  note: text("note").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  channel: text("channel").notNull().default("in_app"),
  title: text("title").notNull(),
  body: text("body").notNull(),
  category: text("category").notNull().default("system"),
  recipient: text("recipient").notNull().default("all"),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const syncQueue = pgTable("sync_queue", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: text("client_id").notNull().unique(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  status: text("status").notNull().default("synced"),
  attempts: integer("attempts").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  detail: text("detail").notNull(),
  hash: text("hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aggregationSnapshots = pgTable("aggregation_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  electionId: text("election_id").notNull(),
  level: text("level").notNull(),
  areaId: text("area_id").notNull(),
  data: jsonb("data").$type<Record<string, number>>().notNull().default({}),
  includedSubmissions: integer("included_submissions").notNull().default(0),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  note: text("note"),
});

export const generatedReports = pgTable("generated_reports", {
  electionId: text("election_id"),
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  format: text("format").notNull(),
  scope: text("scope").notNull(),
  generatedBy: text("generated_by").notNull(),
  rowCount: integer("row_count").notNull().default(0),
  status: text("status").notNull().default("ready"),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  label: text("label").notNull(),
  value: jsonb("value").$type<string | number | boolean>().notNull(),
  category: text("category").notNull().default("general"),
  description: text("description"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
