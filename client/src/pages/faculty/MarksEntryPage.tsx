import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Button,
  Input,
  Label,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
  Badge,
  Select,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  ConfirmDialog,
  useToast,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  ClipboardCheck,
  Save,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  FileCheck,
  ShieldAlert,
  BookOpen,
  Calendar,
  Award,
  Users,
  Info,
} from 'lucide-react';

type MarksWorkflowStatus = 'draft' | 'submitted' | 'verified' | 'confirmed' | 'rejected';
type AttendanceStatus = 'present' | 'absent';
type UfmStatus = 'reported' | 'under_investigation' | 'confirmed' | 'dismissed';

interface ExaminationSummary {
  id: number;
  name: string;
  status: string;
  academic_session_id: number;
  academic_session_name?: string;
  semester_name?: string;
  department_name?: string;
  start_date?: string;
  end_date?: string;
  course_count?: number;
}

interface ExamCourseDetail {
  id?: number;
  examination_id?: number;
  course_id: number;
  course_code: string;
  course_name: string;
  credits?: number;
  exam_date?: string | null;
  exam_time?: string | null;
  duration_minutes?: number | null;
  hall_name?: string | null;
  max_marks: number;
  passing_marks?: number | null;
}

interface ExaminationDetail extends ExaminationSummary {
  courses: ExamCourseDetail[];
}

interface ExistingMarkRecord {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  faculty_id: number;
  marks_obtained: number | null;
  max_marks: number;
  status: MarksWorkflowStatus;
  submitted_date: string | null;
  verified_by: number | null;
  verified_date: string | null;
  remarks: string | null;
  updated_at: string | null;
  student_name: string;
  student_user_id: string | null;
  student_code: string | null;
  course_code?: string;
  course_name?: string;
  examination_name?: string;
  faculty_name?: string;
  verified_by_name?: string | null;
  attendance_status?: AttendanceStatus | null;
  ufm_status?: UfmStatus | null;
}

interface AttendanceRecord {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  status: AttendanceStatus;
  remarks: string | null;
  recorded_date: string | null;
  student_name: string;
  student_user_code: string | null;
  roll_number: string | null;
}

interface UfmRecord {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  ufm_type: string;
  description: string;
  status: UfmStatus;
  action_taken: string | null;
  student_name?: string;
  student_roll_number?: string | null;
}

interface SeatingPlanSummary {
  id: number;
  examination_id: number;
  course_id: number | null;
}

interface SeatingAllocationRecord {
  student_id: number;
  student_name: string;
  student_roll_number?: string | null;
  student_user_code?: string | null;
}

interface RegistrationRecord {
  id: number;
  student_id: number;
  student_name: string;
  student_code?: string | null;
  student_user_id?: string | null;
  roll_number?: string | null;
  status?: string;
  courses?: { course_id: number }[];
}

interface ConfirmationStatusItem {
  examination_id: number;
  examination_name: string;
  examination_status: string;
  course_id: number;
  course_code: string;
  course_name: string;
  total: number;
  draft: number;
  submitted: number;
  verified: number;
  confirmed: number;
  rejected: number;
}

interface StudentMarksRow {
  student_id: number;
  student_display_id: string;
  student_name: string;
  attendance_status: AttendanceStatus | null;
  ufm_status: UfmStatus | null;
  ufm_type: string | null;
  ufm_description: string | null;
  existing_mark_id: number | null;
  existing_marks: number | null;
  existing_status: MarksWorkflowStatus | null;
  remarks: string | null;
  submitted_date: string | null;
  verified_date: string | null;
  max_marks: number;
}

interface SubmitApiErrorItem {
  student_id?: number | null;
  error?: string;
  field?: string;
  message?: string;
}

interface SubmitApiWarningItem {
  student_id: number;
  warning: string;
}

interface ApiErrorShape {
  response?: {
    status?: number;
    data?: {
      error?: string;
      message?: string;
      errors?: SubmitApiErrorItem[];
    };
  };
  message?: string;
}

const ALL_MARKS_STATUSES: MarksWorkflowStatus[] = [
  'draft',
  'submitted',
  'verified',
  'confirmed',
  'rejected',
];

const STATUS_BADGE_CONFIG: Record<
  MarksWorkflowStatus,
  {
    label: string;
    variant: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning';
    description: string;
  }
> = {
  draft: {
    label: 'Draft',
    variant: 'secondary',
    description: 'Saved as draft and not yet submitted.',
  },
  submitted: {
    label: 'Submitted',
    variant: 'default',
    description: 'Submitted by faculty, awaiting verification.',
  },
  verified: {
    label: 'Verified',
    variant: 'warning',
    description: 'Verified by reviewer, awaiting final confirmation.',
  },
  confirmed: {
    label: 'Confirmed',
    variant: 'success',
    description: 'Finalized and locked for result processing.',
  },
  rejected: {
    label: 'Rejected',
    variant: 'destructive',
    description: 'Returned by verifier; requires correction and resubmission.',
  },
};

function extractApiErrorMessage(err: unknown, fallback: string): string {
  const apiErr = err as ApiErrorShape;
  const data = apiErr?.response?.data;
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors
      .map((item) => item.error || item.message)
      .filter(Boolean)
      .join('; ');
  }
  return apiErr?.message || fallback;
}

function getUfmBadgeVariant(
  status: UfmStatus
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch (status) {
    case 'confirmed':
      return 'destructive';
    case 'reported':
    case 'under_investigation':
      return 'warning';
    case 'dismissed':
      return 'secondary';
    default:
      return 'outline';
  }
}

function formatUfmStatusLabel(status: UfmStatus): string {
  switch (status) {
    case 'reported':
      return 'Reported';
    case 'under_investigation':
      return 'Under Investigation';
    case 'confirmed':
      return 'Confirmed UFM';
    case 'dismissed':
      return 'Dismissed';
    default:
      return status;
  }
}

export default function MarksEntryPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [examinations, setExaminations] = useState<ExaminationSummary[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [selectedExamDetail, setSelectedExamDetail] = useState<ExaminationDetail | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');

  const [rows, setRows] = useState<StudentMarksRow[]>([]);
  const [marksInputs, setMarksInputs] = useState<Record<number, string>>({});
  const [serverRowErrors, setServerRowErrors] = useState<Record<number, string>>({});
  const [serverWarnings, setServerWarnings] = useState<SubmitApiWarningItem[]>([]);

  const [confirmationSummaries, setConfirmationSummaries] = useState<ConfirmationStatusItem[]>([]);
  const [selectedConfirmation, setSelectedConfirmation] = useState<ConfirmationStatusItem | null>(
    null
  );

  const [initialLoading, setInitialLoading] = useState<boolean>(true);
  const [examLoading, setExamLoading] = useState<boolean>(false);
  const [studentsLoading, setStudentsLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [pageError, setPageError] = useState<string | null>(null);
  const [courseError, setCourseError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);

  const fetchConfirmationStatusAll = useCallback(async () => {
    try {
      const res = await api.get<{ status_summary: ConfirmationStatusItem[] }>(
        '/marks/confirmation-status'
      );
      setConfirmationSummaries(res.data.status_summary || []);
    } catch {
      // Non-blocking overview summary; keep current state
    }
  }, []);

  const fetchInitialData = useCallback(async () => {
    setInitialLoading(true);
    setPageError(null);
    try {
      const [examsRes, statusRes] = await Promise.all([
        api.get<{ examinations: ExaminationSummary[] }>('/examinations'),
        api.get<{ status_summary: ConfirmationStatusItem[] }>('/marks/confirmation-status'),
      ]);
      setExaminations(examsRes.data.examinations || []);
      setConfirmationSummaries(statusRes.data.status_summary || []);
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Failed to load examinations for marks entry.');
      setPageError(msg);
      toast({ title: 'Load failed', description: msg, variant: 'destructive' });
    } finally {
      setInitialLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  // Fetch examination detail (including courses & max_marks) when exam changes
  const fetchExamDetail = useCallback(
    async (examId: string) => {
      if (!examId) {
        setSelectedExamDetail(null);
        return;
      }
      setExamLoading(true);
      setCourseError(null);
      try {
        const res = await api.get<{ examination: ExaminationDetail }>(`/examinations/${examId}`);
        setSelectedExamDetail(res.data.examination || null);
      } catch (err) {
        const msg = extractApiErrorMessage(err, 'Failed to load examination courses.');
        setSelectedExamDetail(null);
        setCourseError(msg);
        toast({ title: 'Error loading courses', description: msg, variant: 'destructive' });
      } finally {
        setExamLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    setRows([]);
    setMarksInputs({});
    setServerRowErrors({});
    setServerWarnings([]);
    setSelectedConfirmation(null);
    setCourseError(null);

    if (selectedExamId) {
      fetchExamDetail(selectedExamId);
    } else {
      setSelectedExamDetail(null);
    }
  }, [selectedExamId, fetchExamDetail]);

  const handleExamSelectChange = (examId: string) => {
    setSelectedExamId(examId);
    setSelectedCourseId('');
  };

  const selectedCourseDetail = useMemo<ExamCourseDetail | null>(() => {
    if (!selectedExamDetail || !selectedCourseId) return null;
    return (
      selectedExamDetail.courses?.find((c) => String(c.course_id) === String(selectedCourseId)) ||
      null
    );
  }, [selectedExamDetail, selectedCourseId]);

  const loadCourseMarksData = useCallback(
    async (examId: string, courseId: string) => {
      if (!examId || !courseId) {
        setRows([]);
        setMarksInputs({});
        setSelectedConfirmation(null);
        return;
      }

      setStudentsLoading(true);
      setCourseError(null);
      setServerRowErrors({});
      setServerWarnings([]);

      try {
        // Fetch marks, course-marks (checks faculty assignment + joins attendance/ufm),
        // attendance records, UFM records, confirmation status, and seating plans in parallel.
        const requests: [
          Promise<{ data: { marks: ExistingMarkRecord[] } }>,
          Promise<{
            data: {
              marks: ExistingMarkRecord[];
              course?: { max_marks?: number };
            };
          }>,
          Promise<{ data: { records: AttendanceRecord[] } }>,
          Promise<{ data: { records: UfmRecord[] } }>,
          Promise<{ data: { status_summary: ConfirmationStatusItem[] } }>,
          Promise<{ data: { plans: SeatingPlanSummary[] } }>,
        ] = [
          api.get(`/marks?examination_id=${examId}&course_id=${courseId}`),
          api.get(`/marks/course/${examId}/${courseId}`),
          api.get(`/seating/attendance/exam/${examId}/course/${courseId}`),
          api.get(`/seating/ufm?examination_id=${examId}&course_id=${courseId}`),
          api.get(`/marks/confirmation-status?examination_id=${examId}&course_id=${courseId}`),
          api.get(`/seating/plans?examination_id=${examId}`),
        ];

        const [
          marksRes,
          courseMarksRes,
          attendanceRes,
          ufmRes,
          confirmationRes,
          seatingPlansRes,
        ] = await Promise.allSettled(requests);

        // Detect authorization error (e.g., faculty selected a course in the exam they are not assigned to)
        const authFailure = [courseMarksRes, attendanceRes].find(
          (result): result is PromiseRejectedResult =>
            result.status === 'rejected' &&
            (result.reason as ApiErrorShape)?.response?.status === 403
        );
        if (authFailure) {
          const msg = extractApiErrorMessage(
            authFailure.reason,
            'You are not assigned to this course for marks entry.'
          );
          setCourseError(msg);
          setRows([]);
          setMarksInputs({});
          setSelectedConfirmation(null);
          return;
        }

        // Handle unexpected hard failures if primary requests failed
        if (marksRes.status === 'rejected' && courseMarksRes.status === 'rejected') {
          const msg = extractApiErrorMessage(
            marksRes.reason,
            'Failed to load marks data for this course.'
          );
          setCourseError(msg);
          toast({ title: 'Load failed', description: msg, variant: 'destructive' });
          return;
        }

        const primaryMarks: ExistingMarkRecord[] =
          marksRes.status === 'fulfilled' ? marksRes.value.data.marks || [] : [];
        const courseMarks: ExistingMarkRecord[] =
          courseMarksRes.status === 'fulfilled' ? courseMarksRes.value.data.marks || [] : [];
        const attendanceRecords: AttendanceRecord[] =
          attendanceRes.status === 'fulfilled' ? attendanceRes.value.data.records || [] : [];
        const ufmRecords: UfmRecord[] =
          ufmRes.status === 'fulfilled' ? ufmRes.value.data.records || [] : [];

        const confirmationSummary =
          confirmationRes.status === 'fulfilled'
            ? confirmationRes.value.data.status_summary?.[0] || null
            : null;
        setSelectedConfirmation(confirmationSummary);

        // Determine max_marks from exam course detail -> courseMarks API -> marks record -> 100
        const resolvedMaxMarks =
          Number(selectedCourseDetail?.max_marks) ||
          (courseMarksRes.status === 'fulfilled' &&
            Number(courseMarksRes.value.data.course?.max_marks)) ||
          (primaryMarks[0]?.max_marks ? Number(primaryMarks[0].max_marks) : 0) ||
          100;

        // Gather seating plan allocations created for this exam+course if accessible
        const seatingAllocations: SeatingAllocationRecord[] = [];
        if (seatingPlansRes.status === 'fulfilled') {
          const matchingPlans = (seatingPlansRes.value.data.plans || []).filter(
            (p) => p.course_id === null || String(p.course_id) === String(courseId)
          );
          if (matchingPlans.length > 0) {
            const planDetails = await Promise.allSettled(
              matchingPlans.map((p) =>
                api.get<{ plan?: { allocations?: SeatingAllocationRecord[] } }>(
                  `/seating/plans/${p.id}`
                )
              )
            );
            for (const detail of planDetails) {
              if (detail.status === 'fulfilled' && Array.isArray(detail.value.data.plan?.allocations)) {
                seatingAllocations.push(...detail.value.data.plan.allocations);
              }
            }
          }
        }

        // If current user is admin, also fetch approved registrations for this exam+course
        const registeredStudents: RegistrationRecord[] = [];
        if (user?.role === 'admin') {
          try {
            const regRes = await api.get<{ registrations: RegistrationRecord[] }>(
              `/registrations?examination_id=${examId}&status=approved`
            );
            for (const reg of regRes.data.registrations || []) {
              const includesCourse =
                !Array.isArray(reg.courses) ||
                reg.courses.length === 0 ||
                reg.courses.some((c) => String(c.course_id) === String(courseId));
              if (includesCourse) {
                registeredStudents.push(reg);
              }
            }
          } catch {
            // Ignore registration enrichment error cleanly
          }
        }

        // Merge all student records by student_id
        const studentMap = new Map<number, StudentMarksRow>();

        const ensureStudent = (
          studentId: number,
          name?: string | null,
          displayId?: string | null
        ): StudentMarksRow => {
          const existing = studentMap.get(studentId);
          if (existing) {
            if (name && !existing.student_name) existing.student_name = name;
            if (displayId && existing.student_display_id === String(studentId)) {
              existing.student_display_id = displayId;
            }
            return existing;
          }
          const created: StudentMarksRow = {
            student_id: studentId,
            student_display_id: displayId || String(studentId),
            student_name: name || `Student #${studentId}`,
            attendance_status: null,
            ufm_status: null,
            ufm_type: null,
            ufm_description: null,
            existing_mark_id: null,
            existing_marks: null,
            existing_status: null,
            remarks: null,
            submitted_date: null,
            verified_date: null,
            max_marks: resolvedMaxMarks,
          };
          studentMap.set(studentId, created);
          return created;
        };

        // 1. Seed from approved registrations (if admin) & seating allocations
        for (const reg of registeredStudents) {
          ensureStudent(
            reg.student_id,
            reg.student_name,
            reg.roll_number || reg.student_code || reg.student_user_id || String(reg.student_id)
          );
        }

        for (const alloc of seatingAllocations) {
          ensureStudent(
            alloc.student_id,
            alloc.student_name,
            alloc.student_roll_number || alloc.student_user_code || String(alloc.student_id)
          );
        }

        // 2. Apply attendance records
        for (const att of attendanceRecords) {
          const row = ensureStudent(
            att.student_id,
            att.student_name,
            att.roll_number || att.student_user_code || String(att.student_id)
          );
          row.attendance_status = att.status;
        }

        // 3. Apply course-level marks (includes attendance_status & ufm_status subquery)
        for (const m of courseMarks) {
          const row = ensureStudent(
            m.student_id,
            m.student_name,
            m.student_code || m.student_user_id || String(m.student_id)
          );
          if (m.attendance_status && !row.attendance_status) {
            row.attendance_status = m.attendance_status;
          }
          if (m.ufm_status) {
            row.ufm_status = m.ufm_status;
          }
          row.existing_mark_id = m.id;
          row.existing_marks = m.marks_obtained;
          row.existing_status = m.status;
          row.remarks = m.remarks;
          row.submitted_date = m.submitted_date;
          row.verified_date = m.verified_date;
          if (m.max_marks) {
            row.max_marks = Number(m.max_marks);
          }
        }

        // 4. Overlay primary GET /api/marks?examination_id=&course_id= data
        for (const m of primaryMarks) {
          const row = ensureStudent(
            m.student_id,
            m.student_name,
            m.student_code || m.student_user_id || String(m.student_id)
          );
          row.existing_mark_id = m.id;
          row.existing_marks = m.marks_obtained;
          row.existing_status = m.status;
          row.remarks = m.remarks;
          row.submitted_date = m.submitted_date;
          row.verified_date = m.verified_date;
          if (m.max_marks) {
            row.max_marks = Number(m.max_marks);
          }
        }

        // 5. Overlay detailed UFM records reported for this exam+course
        for (const ufm of ufmRecords) {
          const row = ensureStudent(
            ufm.student_id,
            ufm.student_name,
            ufm.student_roll_number || String(ufm.student_id)
          );
          // Prefer confirmed or active UFM statuses over dismissed
          const isHigherPriority =
            !row.ufm_status ||
            ufm.status === 'confirmed' ||
            (row.ufm_status === 'dismissed' && ufm.status !== 'dismissed');
          if (isHigherPriority) {
            row.ufm_status = ufm.status;
            row.ufm_type = ufm.ufm_type;
            row.ufm_description = ufm.description;
          }
        }

        const mergedRows = Array.from(studentMap.values()).sort((a, b) =>
          a.student_display_id.localeCompare(b.student_display_id, undefined, { numeric: true })
        );

        const initialInputs: Record<number, string> = {};
        for (const row of mergedRows) {
          initialInputs[row.student_id] =
            row.existing_marks !== null && row.existing_marks !== undefined
              ? String(row.existing_marks)
              : '';
        }

        setRows(mergedRows);
        setMarksInputs(initialInputs);
      } catch (err) {
        const msg = extractApiErrorMessage(err, 'Failed to load students and marks.');
        setCourseError(msg);
        toast({ title: 'Load failed', description: msg, variant: 'destructive' });
      } finally {
        setStudentsLoading(false);
      }
    },
    [selectedCourseDetail, toast, user?.role]
  );

  useEffect(() => {
    if (selectedExamId && selectedCourseId) {
      loadCourseMarksData(selectedExamId, selectedCourseId);
    } else {
      setRows([]);
      setMarksInputs({});
      setSelectedConfirmation(null);
      setCourseError(null);
    }
  }, [selectedExamId, selectedCourseId, loadCourseMarksData]);

  // Validation helper for a single row's marks input
  const getRowValidationError = useCallback(
    (row: StudentMarksRow, rawValue: string | undefined): string | null => {
      if (rawValue === undefined || rawValue.trim() === '') {
        return null;
      }
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed)) {
        return 'Enter a valid number.';
      }
      if (parsed < 0) {
        return 'Marks cannot be negative.';
      }
      if (parsed > row.max_marks) {
        return `Marks (${parsed}) cannot exceed max marks (${row.max_marks}).`;
      }
      return null;
    },
    []
  );

  const isRowLocked = useCallback((row: StudentMarksRow): { locked: boolean; reason?: string } => {
    if (row.existing_status === 'confirmed') {
      return { locked: true, reason: 'Confirmed marks cannot be modified' };
    }
    if (row.ufm_status === 'confirmed') {
      return { locked: true, reason: 'Confirmed UFM blocks marks entry' };
    }
    if (row.attendance_status === 'absent') {
      return { locked: true, reason: 'Student was marked absent' };
    }
    if (row.attendance_status === null) {
      return { locked: true, reason: 'Attendance must be present to submit marks' };
    }
    return { locked: false };
  }, []);

  const handleMarkInputChange = (studentId: number, value: string) => {
    setMarksInputs((prev) => ({
      ...prev,
      [studentId]: value,
    }));
    // Clear previous API error for this student when edited
    setServerRowErrors((prev) => {
      if (!prev[studentId]) return prev;
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
  };

  // Determine entries eligible to submit and validation errors across all rows
  const submissionPreview = useMemo(() => {
    const entries: { student_id: number; marks_obtained: number }[] = [];
    const validationErrors: { student_id: number; student_name: string; message: string }[] = [];
    let modifiedCount = 0;
    let verifiedOverwriteCount = 0;
    let pendingUfmCount = 0;

    for (const row of rows) {
      const lockInfo = isRowLocked(row);
      if (lockInfo.locked) continue;

      const raw = (marksInputs[row.student_id] ?? '').trim();
      if (raw === '') continue;

      const err = getRowValidationError(row, raw);
      if (err) {
        validationErrors.push({
          student_id: row.student_id,
          student_name: row.student_name,
          message: err,
        });
        continue;
      }

      const numericVal = Number(raw);
      entries.push({
        student_id: row.student_id,
        marks_obtained: numericVal,
      });

      if (row.existing_marks !== numericVal || row.existing_status === null) {
        modifiedCount += 1;
      }
      if (row.existing_status === 'verified') {
        verifiedOverwriteCount += 1;
      }
      if (row.ufm_status === 'reported' || row.ufm_status === 'under_investigation') {
        pendingUfmCount += 1;
      }
    }

    return {
      entries,
      validationErrors,
      modifiedCount,
      verifiedOverwriteCount,
      pendingUfmCount,
    };
  }, [rows, marksInputs, isRowLocked, getRowValidationError]);

  const handleOpenSubmitConfirm = () => {
    if (!selectedExamId || !selectedCourseId) {
      toast({
        title: 'Selection required',
        description: 'Please select both an examination and a course.',
        variant: 'destructive',
      });
      return;
    }

    if (submissionPreview.validationErrors.length > 0) {
      const firstErr = submissionPreview.validationErrors[0];
      toast({
        title: 'Validation error',
        description: `${firstErr.student_name}: ${firstErr.message}`,
        variant: 'destructive',
      });
      return;
    }

    if (submissionPreview.entries.length === 0) {
      toast({
        title: 'No marks to submit',
        description: 'Enter marks for at least one eligible present student before submitting.',
        variant: 'destructive',
      });
      return;
    }

    setConfirmOpen(true);
  };

  const handleSubmitMarks = async () => {
    if (!selectedExamId || !selectedCourseId || submissionPreview.entries.length === 0) {
      setConfirmOpen(false);
      return;
    }

    setSubmitting(true);
    setServerRowErrors({});
    setServerWarnings([]);

    try {
      const res = await api.post<{
        message: string;
        count: number;
        success_count: number;
        max_marks: number;
        errors?: SubmitApiErrorItem[];
        warnings?: SubmitApiWarningItem[];
      }>('/marks', {
        examination_id: Number(selectedExamId),
        course_id: Number(selectedCourseId),
        marks_entries: submissionPreview.entries,
      });

      const apiErrors = res.data.errors || [];
      const apiWarnings = res.data.warnings || [];

      if (apiErrors.length > 0) {
        const mappedErrors: Record<number, string> = {};
        for (const errItem of apiErrors) {
          if (errItem.student_id && errItem.error) {
            mappedErrors[errItem.student_id] = errItem.error;
          }
        }
        setServerRowErrors(mappedErrors);
      }

      if (apiWarnings.length > 0) {
        setServerWarnings(apiWarnings);
      }

      toast({
        title: 'Marks submitted',
        description:
          res.data.message ||
          `Submitted marks for ${res.data.success_count} student(s).`,
        variant: 'success',
      });

      setConfirmOpen(false);
      await Promise.all([
        loadCourseMarksData(selectedExamId, selectedCourseId),
        fetchConfirmationStatusAll(),
      ]);
    } catch (err) {
      const apiErr = err as ApiErrorShape;
      const errList = apiErr?.response?.data?.errors;
      if (Array.isArray(errList) && errList.length > 0) {
        const mappedErrors: Record<number, string> = {};
        for (const item of errList) {
          if (item.student_id && (item.error || item.message)) {
            mappedErrors[item.student_id] = item.error || item.message || 'Invalid entry';
          }
        }
        setServerRowErrors(mappedErrors);
      }

      const msg = extractApiErrorMessage(err, 'Failed to submit marks.');
      toast({
        title: 'Submission failed',
        description: msg,
        variant: 'destructive',
      });
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  // Filter rows by search & workflow status
  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesSearch =
        !query ||
        row.student_display_id.toLowerCase().includes(query) ||
        row.student_name.toLowerCase().includes(query);

      if (!matchesSearch) return false;

      if (statusFilter === 'all') return true;
      if (statusFilter === 'unentered') return row.existing_status === null;
      if (statusFilter === 'locked') return isRowLocked(row).locked;
      return row.existing_status === statusFilter;
    });
  }, [rows, searchQuery, statusFilter, isRowLocked]);

  // Derived metrics for selected course
  const courseStats = useMemo(() => {
    const counts: Record<MarksWorkflowStatus, number> = {
      draft: 0,
      submitted: 0,
      verified: 0,
      confirmed: 0,
      rejected: 0,
    };
    let presentCount = 0;
    let absentCount = 0;
    let ufmCount = 0;

    for (const row of rows) {
      if (row.existing_status) {
        counts[row.existing_status] += 1;
      }
      if (row.attendance_status === 'present') presentCount += 1;
      if (row.attendance_status === 'absent') absentCount += 1;
      if (row.ufm_status && row.ufm_status !== 'dismissed') ufmCount += 1;
    }

    return {
      totalStudents: rows.length,
      presentCount,
      absentCount,
      ufmCount,
      counts,
    };
  }, [rows]);

  const examOptions = useMemo(
    () =>
      examinations.map((exam) => ({
        value: String(exam.id),
        label: `${exam.name}${exam.semester_name ? ` (${exam.semester_name})` : ''}`,
      })),
    [examinations]
  );

  const courseOptions = useMemo(
    () =>
      (selectedExamDetail?.courses || []).map((c) => ({
        value: String(c.course_id),
        label: `${c.course_code} - ${c.course_name} (Max: ${c.max_marks})`,
      })),
    [selectedExamDetail]
  );

  const handleSelectSummaryCombo = (item: ConfirmationStatusItem) => {
    setSelectedExamId(String(item.examination_id));
    setSelectedCourseId(String(item.course_id));
  };

  if (initialLoading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ClipboardCheck className="h-7 w-7 text-blue-600" />
            Marks Entry
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Enter, review, and track student marks for your assigned examination courses
            {user ? ` (${user.firstName} ${user.lastName})` : ''}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              fetchInitialData();
              if (selectedExamId && selectedCourseId) {
                loadCourseMarksData(selectedExamId, selectedCourseId);
              }
            }}
            disabled={studentsLoading || submitting}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${studentsLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {selectedExamId && selectedCourseId && rows.length > 0 && (
            <Button
              onClick={handleOpenSubmitConfirm}
              disabled={submitting || studentsLoading || submissionPreview.entries.length === 0}
            >
              {submitting ? (
                <Spinner className="h-4 w-4 mr-2 border-white" />
              ) : (
                <Save className="h-4 w-4 mr-2" />
              )}
              Submit Marks ({submissionPreview.entries.length})
            </Button>
          )}
        </div>
      </div>

      {/* Top-level Error */}
      {pageError && (
        <Alert variant="destructive">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{pageError}</span>
          </div>
        </Alert>
      )}

      {/* Selection Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Select Examination & Course</CardTitle>
          <CardDescription>
            Choose an examination and one of your assigned courses to load registered students and
            existing marks.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {examinations.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-10 w-10" />}
              title="No active examinations found"
              description="You currently have no active examinations linked to your assigned courses."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="examination-select">Examination</Label>
                <Select
                  id="examination-select"
                  value={selectedExamId}
                  onChange={(e) => handleExamSelectChange(e.target.value)}
                  options={examOptions}
                  placeholder="Select an examination..."
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="course-select">Course</Label>
                <div className="relative">
                  <Select
                    id="course-select"
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    options={courseOptions}
                    placeholder={
                      !selectedExamId
                        ? 'Select an examination first...'
                        : examLoading
                        ? 'Loading courses...'
                        : courseOptions.length === 0
                        ? 'No courses available'
                        : 'Select a course...'
                    }
                    disabled={!selectedExamId || examLoading || courseOptions.length === 0}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Selected Exam + Course Details Banner */}
          {selectedExamDetail && selectedCourseDetail && (
            <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-4 flex flex-wrap items-center justify-between gap-4 text-sm">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-1.5 text-gray-700">
                  <BookOpen className="h-4 w-4 text-blue-600" />
                  <span className="font-semibold">{selectedCourseDetail.course_code}</span>
                  <span>— {selectedCourseDetail.course_name}</span>
                </div>
                {selectedCourseDetail.exam_date && (
                  <div className="flex items-center gap-1.5 text-gray-600">
                    <Calendar className="h-4 w-4 text-gray-500" />
                    <span>{selectedCourseDetail.exam_date}</span>
                    {selectedCourseDetail.exam_time && (
                      <span>at {selectedCourseDetail.exam_time}</span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3">
                <Badge variant="outline" className="bg-white">
                  <Award className="h-3.5 w-3.5 mr-1 text-blue-600" />
                  Max Marks: {selectedCourseDetail.max_marks}
                </Badge>
                {selectedCourseDetail.passing_marks !== null &&
                  selectedCourseDetail.passing_marks !== undefined && (
                    <Badge variant="outline" className="bg-white">
                      Passing: {selectedCourseDetail.passing_marks}
                    </Badge>
                  )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Course Error Alert (e.g., not assigned or network error) */}
      {courseError && (
        <Alert variant="destructive">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{courseError}</span>
          </div>
        </Alert>
      )}

      {/* Server warnings (e.g., pending UFM flagged) */}
      {serverWarnings.length > 0 && (
        <Alert variant="warning">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Marks submitted with UFM flags ({serverWarnings.length})</span>
            </div>
            <ul className="list-disc list-inside text-xs space-y-0.5 pl-1">
              {serverWarnings.map((w, idx) => {
                const student = rows.find((r) => r.student_id === w.student_id);
                return (
                  <li key={`${w.student_id}-${idx}`}>
                    <strong>{student ? student.student_name : `Student #${w.student_id}`}</strong>:{' '}
                    {w.warning}
                  </li>
                );
              })}
            </ul>
          </div>
        </Alert>
      )}

      {/* Selected Exam+Course Marks Confirmation Status Card */}
      {selectedExamId && selectedCourseId && !courseError && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <FileCheck className="h-5 w-5 text-blue-600" />
                  Marks Confirmation Status
                </CardTitle>
                <CardDescription>
                  Workflow status breakdown for the selected examination and course
                </CardDescription>
              </div>
              {selectedConfirmation && (
                <Badge variant="outline">
                  Recorded Entries: {selectedConfirmation.total}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <StatCard
                title="Students Loaded"
                value={courseStats.totalStudents}
                icon={<Users className="h-5 w-5" />}
                description={`${courseStats.presentCount} present, ${courseStats.absentCount} absent`}
              />
              {ALL_MARKS_STATUSES.map((statusKey) => {
                const cfg = STATUS_BADGE_CONFIG[statusKey];
                const count = selectedConfirmation
                  ? Number(selectedConfirmation[statusKey] || 0)
                  : courseStats.counts[statusKey];
                return (
                  <div
                    key={statusKey}
                    className="rounded-lg border border-gray-200 bg-white p-4 flex flex-col justify-between shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">
                        {cfg.label}
                      </span>
                      <Badge variant={cfg.variant}>{count}</Badge>
                    </div>
                    <p className="text-xs text-gray-500 mt-2">{cfg.description}</p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main Marks Entry Table */}
      {selectedExamId && selectedCourseId && !courseError && (
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <CardTitle className="text-lg">Student Marks Sheet</CardTitle>
                <CardDescription>
                  Enter marks for present students (0 to{' '}
                  {selectedCourseDetail?.max_marks ?? rows[0]?.max_marks ?? 100}). Absent students
                  and confirmed records are locked.
                </CardDescription>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <div className="w-full sm:w-64">
                  <SearchInput
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Search student ID or name..."
                  />
                </div>
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full sm:w-44"
                  options={[
                    { value: 'all', label: 'All Students' },
                    { value: 'unentered', label: 'Unentered Only' },
                    { value: 'draft', label: 'Draft' },
                    { value: 'submitted', label: 'Submitted' },
                    { value: 'verified', label: 'Verified' },
                    { value: 'confirmed', label: 'Confirmed' },
                    { value: 'rejected', label: 'Rejected' },
                    { value: 'locked', label: 'Absent / Locked' },
                  ]}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {studentsLoading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3 text-gray-500">
                <Spinner className="h-8 w-8" />
                <span className="text-sm">Loading registered students and marks...</span>
              </div>
            ) : rows.length === 0 ? (
              <EmptyState
                icon={<Users className="h-10 w-10" />}
                title="No registered students or attendance records found"
                description="No attendance records, seating allocations, or existing marks were found for this examination and course yet. Record exam attendance first so present students appear for marks entry."
              />
            ) : filteredRows.length === 0 ? (
              <EmptyState
                icon={<Info className="h-10 w-10" />}
                title="No matching students"
                description="Try clearing your search query or status filter."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                  >
                    Reset Filters
                  </Button>
                }
              />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student ID</TableHead>
                      <TableHead>Student Name</TableHead>
                      <TableHead>Attendance Status</TableHead>
                      <TableHead>UFM Status</TableHead>
                      <TableHead className="w-[220px]">Marks</TableHead>
                      <TableHead className="text-right">Max Marks</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((row) => {
                      const rawInput = marksInputs[row.student_id] ?? '';
                      const validationError = getRowValidationError(row, rawInput);
                      const apiRowError = serverRowErrors[row.student_id];
                      const lockState = isRowLocked(row);
                      const effectiveError = validationError || apiRowError;

                      return (
                        <TableRow
                          key={row.student_id}
                          className={
                            row.existing_status === 'rejected'
                              ? 'bg-red-50/40'
                              : lockState.locked
                              ? 'bg-gray-50/70'
                              : undefined
                          }
                        >
                          <TableCell className="font-mono text-sm font-medium text-gray-900">
                            {row.student_display_id}
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-gray-900">{row.student_name}</div>
                            {row.existing_status && (
                              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                <Badge variant={STATUS_BADGE_CONFIG[row.existing_status].variant}>
                                  {STATUS_BADGE_CONFIG[row.existing_status].label}
                                </Badge>
                                {row.remarks && (
                                  <span
                                    className="text-xs text-gray-500 truncate max-w-[200px]"
                                    title={row.remarks}
                                  >
                                    {row.remarks}
                                  </span>
                                )}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {row.attendance_status === 'present' ? (
                              <Badge variant="success" className="gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                Present
                              </Badge>
                            ) : row.attendance_status === 'absent' ? (
                              <Badge variant="destructive" className="gap-1">
                                <XCircle className="h-3 w-3" />
                                Absent
                              </Badge>
                            ) : (
                              <Badge variant="warning" className="gap-1">
                                <Clock className="h-3 w-3" />
                                Not Recorded
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            {row.ufm_status ? (
                              <div className="space-y-1">
                                <Badge variant={getUfmBadgeVariant(row.ufm_status)} className="gap-1">
                                  <ShieldAlert className="h-3 w-3" />
                                  {formatUfmStatusLabel(row.ufm_status)}
                                </Badge>
                                {row.ufm_type && (
                                  <p
                                    className="text-xs text-gray-500 truncate max-w-[160px]"
                                    title={row.ufm_description || row.ufm_type}
                                  >
                                    {row.ufm_type}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400">No UFM</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Input
                                type="number"
                                min={0}
                                max={row.max_marks}
                                step="any"
                                value={rawInput}
                                onChange={(e) =>
                                  handleMarkInputChange(row.student_id, e.target.value)
                                }
                                disabled={lockState.locked || submitting}
                                placeholder={lockState.locked ? 'Locked' : `0 - ${row.max_marks}`}
                                aria-label={`Marks for ${row.student_name}`}
                                className={
                                  effectiveError
                                    ? 'border-red-500 focus-visible:ring-red-500'
                                    : undefined
                                }
                              />
                              {effectiveError && (
                                <p className="text-xs text-red-600">{effectiveError}</p>
                              )}
                              {!effectiveError && lockState.locked && lockState.reason && (
                                <p className="text-xs text-gray-500">{lockState.reason}</p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-medium text-gray-700">
                            {row.max_marks}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-gray-200 pt-4">
                  <div className="text-sm text-gray-600">
                    Showing {filteredRows.length} of {rows.length} student(s) &bull; Ready to
                    submit:{' '}
                    <span className="font-semibold text-gray-900">
                      {submissionPreview.entries.length}
                    </span>
                    {submissionPreview.validationErrors.length > 0 && (
                      <span className="text-red-600 ml-2">
                        ({submissionPreview.validationErrors.length} invalid input)
                      </span>
                    )}
                  </div>
                  <Button
                    onClick={handleOpenSubmitConfirm}
                    disabled={
                      submitting ||
                      studentsLoading ||
                      submissionPreview.entries.length === 0
                    }
                  >
                    {submitting ? (
                      <Spinner className="h-4 w-4 mr-2 border-white" />
                    ) : (
                      <Save className="h-4 w-4 mr-2" />
                    )}
                    Submit Marks ({submissionPreview.entries.length})
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Overall Faculty Marks Confirmation Status Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Overall Marks Confirmation Status</CardTitle>
          <CardDescription>
            Summary of all submitted marks batches across your examinations and courses
          </CardDescription>
        </CardHeader>
        <CardContent>
          {confirmationSummaries.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-10 w-10" />}
              title="No marks submitted yet"
              description="Once you submit marks for an examination course, confirmation counts across draft, submitted, verified, confirmed, and rejected statuses will appear here."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Examination</TableHead>
                  <TableHead>Course</TableHead>
                  <TableHead className="text-center">Total</TableHead>
                  <TableHead className="text-center">Draft</TableHead>
                  <TableHead className="text-center">Submitted</TableHead>
                  <TableHead className="text-center">Verified</TableHead>
                  <TableHead className="text-center">Confirmed</TableHead>
                  <TableHead className="text-center">Rejected</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {confirmationSummaries.map((item) => {
                  const isCurrent =
                    String(item.examination_id) === selectedExamId &&
                    String(item.course_id) === selectedCourseId;
                  return (
                    <TableRow
                      key={`${item.examination_id}-${item.course_id}`}
                      className={isCurrent ? 'bg-blue-50/60' : undefined}
                    >
                      <TableCell className="font-medium text-gray-900">
                        {item.examination_name}
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-xs font-semibold mr-1.5 text-gray-700">
                          {item.course_code}
                        </span>
                        <span className="text-sm text-gray-600">{item.course_name}</span>
                      </TableCell>
                      <TableCell className="text-center font-medium">{item.total}</TableCell>
                      <TableCell className="text-center">
                        <Badge variant="secondary">{item.draft}</Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="default">{item.submitted}</Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="warning">{item.verified}</Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="success">{item.confirmed}</Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant={item.rejected > 0 ? 'destructive' : 'outline'}>
                          {item.rejected}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant={isCurrent ? 'secondary' : 'outline'}
                          size="sm"
                          onClick={() => handleSelectSummaryCombo(item)}
                        >
                          {isCurrent ? 'Selected' : 'Open'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Submit Confirmation Dialog */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => !submitting && setConfirmOpen(false)}
        onConfirm={handleSubmitMarks}
        title="Confirm Marks Submission"
        description={`Submit marks for ${submissionPreview.entries.length} student(s) in ${
          selectedCourseDetail
            ? `${selectedCourseDetail.course_code} - ${selectedCourseDetail.course_name}`
            : 'this course'
        }?${
          submissionPreview.verifiedOverwriteCount > 0
            ? ` Note: ${submissionPreview.verifiedOverwriteCount} previously verified mark(s) will return to submitted status for re-verification.`
            : ''
        }${
          submissionPreview.pendingUfmCount > 0
            ? ` ${submissionPreview.pendingUfmCount} student(s) have pending UFM cases that will be flagged.`
            : ''
        }`}
        confirmText="Submit Marks"
        loading={submitting}
      />
    </div>
  );
}
