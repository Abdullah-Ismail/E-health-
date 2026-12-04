// ─── Patient & User ───────────────────────────────────────────────────────────

export interface User {
  id: string;
  nationalId: string;       // eID / national health number
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;      // ISO date
  gender: "male" | "female" | "other";
  bloodType?: string;
  role: "patient" | "doctor" | "nurse" | "admin" | "facility_admin" | "pharmacist";
  avatarUrl?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  fhirPatientId?: string;
  stripeCustomerId?: string;
  createdAt: string;
}

export interface AuthSession {
  user: User;
  token: string;
  expiresAt: string;
  /**
   * Set when a parent or guardian has switched to a child's record: `user` is
   * then the child, and this says who is really signed in.
   */
  actingAs?: { guardianId: string; guardianName: string; relationship: string };
}

// ─── Health Records (FHIR-aligned) ────────────────────────────────────────────

export interface Diagnosis {
  id: string;
  patientId: string;
  icdCode: string;           // ICD-10 code
  description: string;
  severity: "mild" | "moderate" | "severe";
  status: "active" | "resolved" | "chronic";
  diagnosedAt: string;
  doctorId: string;
  notes?: string;
}

export interface LabResult {
  id: string;
  patientId: string;
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: "normal" | "low" | "high" | "critical";
  testedAt: string;
  labName: string;
  reportUrl?: string;
}

export interface Medication {
  id: string;
  patientId: string;
  name: string;
  dosage: string;
  frequency: string;
  startDate: string;
  endDate?: string;
  prescribedBy: string;
  status: "active" | "completed" | "stopped";
  notes?: string;
}

export interface Vaccination {
  id: string;
  patientId: string;
  vaccineName: string;
  dose: string;
  administeredAt: string;
  nextDueDate?: string;
  batchNumber: string;
  administeredBy: string;
  location: string;
}

export interface Allergy {
  id: string;
  patientId: string;
  allergen: string;
  reaction: string;
  severity: "mild" | "moderate" | "severe" | "life-threatening";
  recordedAt: string;
}

export interface VitalSigns {
  id: string;
  patientId: string;
  recordedAt: string;
  bloodPressureSystolic?: number;
  bloodPressureDiastolic?: number;
  heartRate?: number;
  temperature?: number;       // Celsius
  oxygenSaturation?: number;  // %
  weight?: number;            // kg
  height?: number;            // cm
  bmi?: number;
  bloodGlucose?: number;      // mg/dL
}

// ─── Appointments ─────────────────────────────────────────────────────────────

export interface Doctor {
  id: string;
  userId: string;
  specialization: string;
  licenseNumber: string;
  hospital: string;
  availableSlots: TimeSlot[];
  rating: number;
  bio?: string;
}

export interface TimeSlot {
  date: string;
  startTime: string;
  endTime: string;
  available: boolean;
}

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  doctor?: Doctor;
  type: "in-person" | "telemedicine";
  status: "pending" | "confirmed" | "cancelled" | "completed";
  scheduledAt: string;
  duration: number;           // minutes
  reason: string;
  notes?: string;
  videoCallUrl?: string;
  createdAt: string;
}

// ─── Prescriptions ────────────────────────────────────────────────────────────

export interface Prescription {
  id: string;
  patientId: string;
  doctorId: string;
  appointmentId?: string;
  medications: PrescriptionMedication[];
  issuedAt: string;
  validUntil: string;
  status: "active" | "dispensed" | "expired" | "cancelled";
  pharmacyId?: string;
  qrCode?: string;
}

export interface PrescriptionMedication {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  instructions: string;
}

// ─── Insurance ────────────────────────────────────────────────────────────────

export interface InsuranceClaim {
  id: string;
  patientId: string;
  appointmentId?: string;
  amount: number;
  currency: string;
  status: "submitted" | "processing" | "approved" | "rejected" | "paid";
  submittedAt: string;
  insuranceProvider: string;
  policyNumber: string;
  description: string;
}

// ─── AI Agent types ───────────────────────────────────────────────────────────

export interface SymptomCheckResult {
  possibleConditions: { name: string; probability: number; description: string }[];
  urgencyLevel: "low" | "medium" | "high" | "emergency";
  recommendation: string;
  suggestedSpecialist?: string;
  shouldSeekCare: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

// ─── Messaging ────────────────────────────────────────────────────────────────

export interface DirectMessage {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  attachmentUrl?: string;
  read: boolean;
  createdAt: string;
}

export interface Conversation {
  partnerId: string;
  partnerName: string;
  partnerRole: string;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
}

// ─── Notifications ────────────────────────────────────────────────────────────

export interface AppNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
}

// ─── Reviews ──────────────────────────────────────────────────────────────────

export interface Review {
  id: string;
  appointmentId: string;
  patientId: string;
  doctorId: string;
  rating: number;
  comment?: string;
  createdAt: string;
}

// ─── Map / places ─────────────────────────────────────────────────────────────

export interface HealthcarePlace {
  id: string;
  name: string;
  type: "hospital" | "lab" | "pharmacy" | "emergency";
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  rating: number;
  open24h: boolean;
  hours: string;
  emergencyRoom: boolean;
  distanceKm?: number;
}

// ─── API responses ────────────────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}
