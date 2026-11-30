import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ShieldAlert,
  Plus,
  Eye,
  FileText,
  ExternalLink,
  Calendar,
  BookOpen,
  User,
  Filter,
  RefreshCw,
  AlertCircle,
  Upload,
  X,
  Clock,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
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
  Textarea,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Dialog,
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type UfmStatus = 'reported' | 'under_investigation' | 'confirmed' | 'dismissed';
type UfmType = 'copying' | 'impersonation' | 'smuggling_material' | 'other';

interface UfmRecord {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  reported_by: number;
  ufm_type: string;
  description: string;
  evidence_file: string | null;
  status: UfmStatus;
  action_taken: string | null;
  reviewed_by: number | null;
  review_date: string | null;
  created_at: string;
  updated_at: string;
  student_name: string;
  student_user_code: string | null;
  student_roll_number: string | null;
  student_email?: string | null;
  course_name: string;
  course_code: string;
  examination_name: string;
  reporter_name: string;
  reporter_email?: string | null;
  reviewer_name: string | null;
}

interface ExaminationOption {
  id: number;
  name: string;
  code?: string | null;
  status?: string;
  start_date?: string | null;
  end_date?: string | null;
}

interface ExamCourseItem {
  id: number;
  examination_id: number;
  course_id: number;
  course_code: string;
  course_name: string;
  exam_date?: string | null;
}

interface ExaminationDetailResponse {
  examination: ExaminationOption & {
    courses?: ExamCourseItem[];
  };
}

interface StudentOption {
  id: number;
  name: string;
  identifier: string | null;
}

interface AttendanceStudentRecord {
  student_id: number;
  student_name: string;
  student_user_code?: string | null;
  roll_number?: string | null;
}

interface SeatingPlanSummary {
  id: number;
  examination_id: number;
  course_id: number | null;
}

interface SeatingAllocationStudent {
  student_id: number;
  student_name: string;
  user_code?: string | null;
  roll_number?: string | null;
}

interface MarksStudentRecord {
  student_id: number;
  student_name: string;
  student_user_id?: string | null;
  student_code?: string | null;
}

interface ReportFormState {
  examination_id: string;
  course_id: string;
  student_id: string;
  ufm_type: UfmType;
  description: string;
}

interface ApiValidationError {
  field?: string;
  message: string;
}

interface ApiErrorPayload {
  error?: string;
  message?: string;
  errors?: ApiValidationError[];
}

const ITEMS_PER_PAGE = 10;
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EVIDENCE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
];

const UFM_TYPE_OPTIONS: { value: UfmType; label: string }[] = [
  { value: 'copying', label: 'Copying' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'smuggling_material', label: 'Smuggling Material' },
  { value: 'other', label: 'Other' },
];

const UFM_STATUS_OPTIONS: { value: UfmStatus; label: string }[] = [
  { value: 'reported', label: 'Reported' },
  { value: 'under_investigation', label: 'Under Investigation' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'dismissed', label: 'Dismissed' },
];

const INITIAL_REPORT_FORM: ReportFormState = {
  examination_id: '',
  course_id: '',
  student_id: '',
  ufm_type: 'copying',
  description: '',
};

function extractApiError(err: unknown, fallback: string): string {
  const axiosError = err as {
    response?: { data?: ApiErrorPayload };
    message?: string;
  };
  const data = axiosError?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e) => e.message).join(', ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosError?.message) return axiosError.message;
  return fallback;
}

function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T');
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatUfmType(type: string): string {
  const matched = UFM_TYPE_OPTIONS.find((opt) => opt.value === type);
  if (matched) return matched.label;
  return type
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function getUfmStatusBadge(status: UfmStatus): {
  label: string;
  variant: 'warning' | 'default' | 'destructive' | 'secondary';
} {
  switch (status) {
    case 'reported':
      return { label: 'Reported', variant: 'warning' };
    case 'under_investigation':
      return { label: 'Under Investigation', variant: 'default' };
    case 'confirmed':
      return { label: 'Confirmed', variant: 'destructive' };
    case 'dismissed':
      return { label: 'Dismissed', variant: 'secondary' };
    default:
      return { label: status, variant: 'secondary' };
  }
}

function isImageEvidence(path: string | null | undefined): boolean {
  if (!path) return false;
  return /\.(jpg|jpeg|png|gif|webp)$/i.test(path);
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UFMPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Main UFM records state
  const [ufmRecords, setUfmRecords] = useState<UfmRecord[]>([]);
  const [examinations, setExaminations] = useState<ExaminationOption[]>([]);
  const [initialLoading, setInitialLoading] = useState<boolean>(true);
  const [listLoading, setListLoading] = useState<boolean>(false);
  const [listError, setListError] = useState<string | null>(null);

  // Filters & pagination state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [examFilter, setExamFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Report UFM dialog state
  const [reportDialogOpen, setReportDialogOpen] = useState<boolean>(false);
  const [formData, setFormData] = useState<ReportFormState>(INITIAL_REPORT_FORM);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Dynamic options for Report UFM dialog
  const [examCourses, setExamCourses] = useState<ExamCourseItem[]>([]);
  const [coursesLoading, setCoursesLoading] = useState<boolean>(false);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [studentsLoading, setStudentsLoading] = useState<boolean>(false);
  const [manualStudentEntry, setManualStudentEntry] = useState<boolean>(false);

  // View details dialog state
  const [detailDialogOpen, setDetailDialogOpen] = useState<boolean>(false);
  const [selectedUfm, setSelectedUfm] = useState<UfmRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const fetchExaminations = useCallback(async () => {
    try {
      const res = await api.get<{ examinations: ExaminationOption[] }>('/examinations');
      setExaminations(Array.isArray(res.data?.examinations) ? res.data.examinations : []);
    } catch (err) {
      toast({
        title: 'Failed to load examinations',
        description: extractApiError(err, 'Could not load examination options.'),
        variant: 'destructive',
      });
    }
  }, [toast]);

  const fetchUfmRecords = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const params: Record<string, string> = {};
      if (examFilter) params.examination_id = examFilter;
      if (statusFilter) params.status = statusFilter;

      const res = await api.get<{ records: UfmRecord[] }>('/seating/ufm', { params });
      setUfmRecords(Array.isArray(res.data?.records) ? res.data.records : []);
      setCurrentPage(1);
    } catch (err) {
      setListError(extractApiError(err, 'Failed to fetch UFM reports.'));
    } finally {
      setListLoading(false);
    }
  }, [examFilter, statusFilter]);

  useEffect(() => {
    fetchExaminations();
  }, [fetchExaminations]);

  useEffect(() => {
    let active = true;
    const loadRecords = async () => {
      await fetchUfmRecords();
      if (active) {
        setInitialLoading(false);
      }
    };
    loadRecords();
    return () => {
      active = false;
    };
  }, [fetchUfmRecords]);

  // Fetch courses when examination changes in Report UFM dialog
  const loadCoursesForExam = useCallback(async (examId: string) => {
    if (!examId) {
      setExamCourses([]);
      return;
    }
    setCoursesLoading(true);
    try {
      const res = await api.get<ExaminationDetailResponse>(`/examinations/${examId}`);
      const coursesList = res.data?.examination?.courses;
      setExamCourses(Array.isArray(coursesList) ? coursesList : []);
    } catch (err) {
      setExamCourses([]);
      setFormError(extractApiError(err, 'Failed to load courses for the selected examination.'));
    } finally {
      setCoursesLoading(false);
    }
  }, []);

  // Fetch students from faculty-accessible endpoints (attendance, seating plans, marks)
  const loadStudentsForExamCourse = useCallback(
    async (examId: string, courseId: string) => {
      if (!examId || !courseId) {
        setStudents([]);
        return;
      }

      setStudentsLoading(true);
      try {
        const studentMap = new Map<number, StudentOption>();

        const addStudent = (id: number, name: string, identifier: string | null) => {
          if (!id || !name) return;
          const existing = studentMap.get(id);
          if (!existing) {
            studentMap.set(id, { id, name, identifier });
          } else if (!existing.identifier && identifier) {
            studentMap.set(id, { ...existing, identifier });
          }
        };

        const [attendanceResult, marksResult, plansResult] = await Promise.allSettled([
          api.get<{ records: AttendanceStudentRecord[] }>('/seating/attendance', {
            params: { examination_id: examId, course_id: courseId },
          }),
          api.get<{ marks: MarksStudentRecord[] }>(`/marks/course/${examId}/${courseId}`),
          api.get<{ plans: SeatingPlanSummary[] }>('/seating/plans', {
            params: { examination_id: examId },
          }),
        ]);

        if (attendanceResult.status === 'fulfilled') {
          const records = attendanceResult.value.data?.records || [];
          for (const rec of records) {
            addStudent(
              rec.student_id,
              rec.student_name,
              rec.roll_number || rec.student_user_code || null
            );
          }
        }

        if (marksResult.status === 'fulfilled') {
          const marks = marksResult.value.data?.marks || [];
          for (const m of marks) {
            addStudent(
              m.student_id,
              m.student_name,
              m.student_code || m.student_user_id || null
            );
          }
        }

        if (plansResult.status === 'fulfilled') {
          const plans = (plansResult.value.data?.plans || []).filter(
            (p) => p.course_id === null || String(p.course_id) === courseId
          );
          if (plans.length > 0) {
            const detailResults = await Promise.allSettled(
              plans.map((p) =>
                api.get<{ plan: { allocations?: SeatingAllocationStudent[] } }>(
                  `/seating/plans/${p.id}`
                )
              )
            );
            for (const detailRes of detailResults) {
              if (detailRes.status === 'fulfilled') {
                const allocations = detailRes.value.data?.plan?.allocations || [];
                for (const alloc of allocations) {
                  addStudent(
                    alloc.student_id,
                    alloc.student_name,
                    alloc.roll_number || alloc.user_code || null
                  );
                }
              }
            }
          }
        }

        // Fallback: if no students found specifically for this exam+course, check general faculty attendance
        if (studentMap.size === 0) {
          const fallbackAttendance = await Promise.allSettled([
            api.get<{ records: AttendanceStudentRecord[] }>('/seating/attendance'),
          ]);
          if (fallbackAttendance[0].status === 'fulfilled') {
            const records = fallbackAttendance[0].value.data?.records || [];
            for (const rec of records) {
              addStudent(
                rec.student_id,
                rec.student_name,
                rec.roll_number || rec.student_user_code || null
              );
            }
          }
        }

        const list = Array.from(studentMap.values()).sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        setStudents(list);
        setManualStudentEntry(list.length === 0);
      } catch {
        setStudents([]);
        setManualStudentEntry(true);
      } finally {
        setStudentsLoading(false);
      }
    },
    []
  );

  const examinationOptions = useMemo(
    () =>
      examinations.map((exam) => ({
        value: String(exam.id),
        label: exam.code ? `${exam.name} (${exam.code})` : exam.name,
      })),
    [examinations]
  );

  const courseOptions = useMemo(
    () =>
      examCourses.map((course) => ({
        value: String(course.course_id),
        label: `${course.course_code} — ${course.course_name}`,
      })),
    [examCourses]
  );

  const studentOptions = useMemo(
    () =>
      students.map((student) => ({
        value: String(student.id),
        label: student.identifier ? `${student.name} (${student.identifier})` : student.name,
      })),
    [students]
  );

  const filteredRecords = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return ufmRecords;
    return ufmRecords.filter((rec) => {
      return (
        rec.student_name.toLowerCase().includes(query) ||
        (rec.student_roll_number && rec.student_roll_number.toLowerCase().includes(query)) ||
        (rec.student_user_code && rec.student_user_code.toLowerCase().includes(query)) ||
        rec.course_name.toLowerCase().includes(query) ||
        rec.course_code.toLowerCase().includes(query) ||
        rec.examination_name.toLowerCase().includes(query) ||
        rec.ufm_type.toLowerCase().includes(query) ||
        formatUfmType(rec.ufm_type).toLowerCase().includes(query)
      );
    });
  }, [ufmRecords, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / ITEMS_PER_PAGE));
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredRecords.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredRecords, currentPage]);

  const stats = useMemo(() => {
    const reported = ufmRecords.filter((r) => r.status === 'reported').length;
    const investigating = ufmRecords.filter(
      (r) => r.status === 'under_investigation'
    ).length;
    const confirmed = ufmRecords.filter((r) => r.status === 'confirmed').length;
    const dismissed = ufmRecords.filter((r) => r.status === 'dismissed').length;
    return {
      total: ufmRecords.length,
      open: reported + investigating,
      confirmed,
      dismissed,
    };
  }, [ufmRecords]);

  // Dialog handlers
  const handleOpenReportDialog = useCallback(() => {
    setFormData(INITIAL_REPORT_FORM);
    setEvidenceFile(null);
    setExamCourses([]);
    setStudents([]);
    setManualStudentEntry(false);
    setFormError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setReportDialogOpen(true);
    if (examinations.length === 0) {
      fetchExaminations();
    }
  }, [examinations.length, fetchExaminations]);

  const handleCloseReportDialog = useCallback(() => {
    if (submitting) return;
    setReportDialogOpen(false);
    setFormError(null);
  }, [submitting]);

  const handleExamChange = useCallback(
    (examId: string) => {
      setFormData((prev) => ({
        ...prev,
        examination_id: examId,
        course_id: '',
        student_id: '',
      }));
      setStudents([]);
      setManualStudentEntry(false);
      setFormError(null);
      loadCoursesForExam(examId);
    },
    [loadCoursesForExam]
  );

  const handleCourseChange = useCallback(
    (courseId: string) => {
      setFormData((prev) => ({
        ...prev,
        course_id: courseId,
        student_id: '',
      }));
      setFormError(null);
      loadStudentsForExamCourse(formData.examination_id, courseId);
    },
    [formData.examination_id, loadStudentsForExamCourse]
  );

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setEvidenceFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_EVIDENCE_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasValidExt) {
      setFormError(
        'Invalid evidence file type. Allowed: jpg, jpeg, png, gif, webp, pdf, doc, docx, txt.'
      );
      e.target.value = '';
      setEvidenceFile(null);
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFormError('Evidence file size exceeds the maximum allowed limit of 10 MB.');
      e.target.value = '';
      setEvidenceFile(null);
      return;
    }

    setFormError(null);
    setEvidenceFile(file);
  }, []);

  const handleClearFile = useCallback(() => {
    setEvidenceFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleReportSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setFormError(null);

      if (!formData.examination_id) {
        setFormError('Please select an examination.');
        return;
      }
      if (!formData.course_id) {
        setFormError('Please select a course.');
        return;
      }
      const parsedStudentId = Number(formData.student_id.trim());
      if (!formData.student_id.trim() || !Number.isInteger(parsedStudentId) || parsedStudentId <= 0) {
        setFormError('Please select a valid student.');
        return;
      }
      if (!formData.ufm_type) {
        setFormError('Please select a UFM type.');
        return;
      }
      if (!formData.description.trim()) {
        setFormError('Please provide a description of the incident.');
        return;
      }

      setSubmitting(true);
      try {
        let res;
        if (evidenceFile) {
          const payload = new FormData();
          payload.append('examination_id', formData.examination_id);
          payload.append('course_id', formData.course_id);
          payload.append('student_id', String(parsedStudentId));
          payload.append('ufm_type', formData.ufm_type);
          payload.append('description', formData.description.trim());
          payload.append('evidence_file', evidenceFile);

          res = await api.post<{ message?: string; ufm: UfmRecord }>('/seating/ufm', payload, {
            headers: {
              'Content-Type': 'multipart/form-data',
            },
          });
        } else {
          res = await api.post<{ message?: string; ufm: UfmRecord }>('/seating/ufm', {
            examination_id: Number(formData.examination_id),
            course_id: Number(formData.course_id),
            student_id: parsedStudentId,
            ufm_type: formData.ufm_type,
            description: formData.description.trim(),
          });
        }

        toast({
          title: 'UFM Report Submitted',
          description:
            res.data?.message || 'The unfair means incident has been reported to the examination cell.',
          variant: 'success',
        });

        setReportDialogOpen(false);
        setFormData(INITIAL_REPORT_FORM);
        setEvidenceFile(null);
        await fetchUfmRecords();
      } catch (err) {
        const message = extractApiError(err, 'Failed to submit UFM report.');
        setFormError(message);
        toast({
          title: 'Submission Failed',
          description: message,
          variant: 'destructive',
        });
      } finally {
        setSubmitting(false);
      }
    },
    [formData, evidenceFile, fetchUfmRecords, toast]
  );

  const handleOpenDetails = useCallback(async (record: UfmRecord) => {
    setSelectedUfm(record);
    setDetailError(null);
    setDetailDialogOpen(true);
    setDetailLoading(true);
    try {
      const res = await api.get<{ ufm: UfmRecord }>(`/seating/ufm/${record.id}`);
      if (res.data?.ufm) {
        setSelectedUfm(res.data.ufm);
      }
    } catch (err) {
      setDetailError(extractApiError(err, 'Failed to load full UFM case details.'));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleCloseDetails = useCallback(() => {
    setDetailDialogOpen(false);
    setSelectedUfm(null);
    setDetailError(null);
  }, []);

  const hasActiveFilters = Boolean(examFilter || statusFilter || searchQuery.trim());

  const handleClearFilters = useCallback(() => {
    setExamFilter('');
    setStatusFilter('');
    setSearchQuery('');
    setCurrentPage(1);
  }, []);

  if (initialLoading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">UFM Reports</h1>
          <p className="mt-1 text-sm text-gray-500">
            Report and track Unfair Means (UFM) cases submitted{user ? ` by ${user.firstName} ${user.lastName}` : ''}.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            onClick={fetchUfmRecords}
            disabled={listLoading}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${listLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button onClick={handleOpenReportDialog}>
            <Plus className="mr-2 h-4 w-4" />
            Report UFM
          </Button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Reports"
          value={stats.total}
          icon={<ShieldAlert className="h-6 w-6 text-blue-600" />}
          description="Cases submitted by you"
        />
        <StatCard
          title="Open / Under Review"
          value={stats.open}
          icon={<Clock className="h-6 w-6 text-yellow-600" />}
          description="Pending committee decision"
        />
        <StatCard
          title="Confirmed"
          value={stats.confirmed}
          icon={<CheckCircle2 className="h-6 w-6 text-red-600" />}
          description="Violations upheld"
        />
        <StatCard
          title="Dismissed"
          value={stats.dismissed}
          icon={<XCircle className="h-6 w-6 text-gray-500" />}
          description="Closed without action"
        />
      </div>

      {/* UFM Reports Table Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="text-lg">Submitted UFM Cases</CardTitle>
              <CardDescription>
                View status, evidence, and examination committee actions on your reported cases.
              </CardDescription>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="w-full sm:w-64">
                <SearchInput
                  value={searchQuery}
                  onChange={(val) => {
                    setSearchQuery(val);
                    setCurrentPage(1);
                  }}
                  placeholder="Search student, course, type..."
                />
              </div>
              <div className="w-full sm:w-56">
                <Select
                  aria-label="Filter by examination"
                  value={examFilter}
                  onChange={(e) => setExamFilter(e.target.value)}
                  options={examinationOptions}
                  placeholder="All Examinations"
                />
              </div>
              <div className="w-full sm:w-48">
                <Select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={UFM_STATUS_OPTIONS}
                  placeholder="All Statuses"
                />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {listError && (
            <Alert variant="destructive" className="mb-4 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{listError}</span>
            </Alert>
          )}

          {listLoading ? (
            <div className="flex items-center justify-center py-12">
              <Spinner className="h-8 w-8" />
            </div>
          ) : filteredRecords.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="h-12 w-12" />}
              title={hasActiveFilters ? 'No matching UFM reports' : 'No UFM reports yet'}
              description={
                hasActiveFilters
                  ? 'No UFM reports match your current search or filter criteria.'
                  : 'You have not reported any Unfair Means incidents. Use "Report UFM" to file a new report.'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="outline" size="sm" onClick={handleClearFilters}>
                    <Filter className="mr-2 h-4 w-4" />
                    Clear Filters
                  </Button>
                ) : (
                  <Button size="sm" onClick={handleOpenReportDialog}>
                    <Plus className="mr-2 h-4 w-4" />
                    Report UFM
                  </Button>
                )
              }
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Course</TableHead>
                    <TableHead>Examination</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedRecords.map((record) => {
                    const statusBadge = getUfmStatusBadge(record.status);
                    return (
                      <TableRow key={record.id}>
                        <TableCell>
                          <div className="font-medium text-gray-900">{record.student_name}</div>
                          {(record.student_roll_number || record.student_user_code) && (
                            <div className="text-xs text-gray-500">
                              {record.student_roll_number || record.student_user_code}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-gray-900">{record.course_name}</div>
                          <div className="text-xs text-gray-500">{record.course_code}</div>
                        </TableCell>
                        <TableCell className="text-gray-700">{record.examination_name}</TableCell>
                        <TableCell>
                          <span className="font-medium text-gray-800">
                            {formatUfmType(record.ufm_type)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-gray-500">
                          {formatDateTime(record.created_at)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenDetails(record)}
                          >
                            <Eye className="mr-1.5 h-3.5 w-3.5" />
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Report UFM Dialog */}
      <Dialog
        open={reportDialogOpen}
        onClose={handleCloseReportDialog}
        title="Report Unfair Means (UFM)"
        description="Submit a UFM incident report for an examination candidate. Supporting evidence can be attached optionally."
        className="max-w-xl"
      >
        <form onSubmit={handleReportSubmit} className="space-y-4">
          {formError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </Alert>
          )}

          {/* Examination */}
          <div className="space-y-1.5">
            <Label htmlFor="ufm-examination">Examination *</Label>
            <Select
              id="ufm-examination"
              value={formData.examination_id}
              onChange={(e) => handleExamChange(e.target.value)}
              options={examinationOptions}
              placeholder="Select examination"
              disabled={submitting}
              required
            />
          </div>

          {/* Course */}
          <div className="space-y-1.5">
            <Label htmlFor="ufm-course">Course *</Label>
            {coursesLoading ? (
              <div className="flex items-center gap-2 rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-500">
                <Spinner className="h-4 w-4" />
                <span>Loading courses...</span>
              </div>
            ) : (
              <Select
                id="ufm-course"
                value={formData.course_id}
                onChange={(e) => handleCourseChange(e.target.value)}
                options={courseOptions}
                placeholder={
                  formData.examination_id
                    ? courseOptions.length > 0
                      ? 'Select course'
                      : 'No courses scheduled for this examination'
                    : 'Select an examination first'
                }
                disabled={submitting || !formData.examination_id || courseOptions.length === 0}
                required
              />
            )}
          </div>

          {/* Student */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="ufm-student">Student *</Label>
              {formData.course_id && students.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setManualStudentEntry((prev) => !prev);
                    setFormData((prev) => ({ ...prev, student_id: '' }));
                  }}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  {manualStudentEntry ? 'Choose from student list' : 'Enter Student ID manually'}
                </button>
              )}
            </div>

            {studentsLoading ? (
              <div className="flex items-center gap-2 rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-500">
                <Spinner className="h-4 w-4" />
                <span>Loading students...</span>
              </div>
            ) : !manualStudentEntry && studentOptions.length > 0 ? (
              <Select
                id="ufm-student"
                value={formData.student_id}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, student_id: e.target.value }))
                }
                options={studentOptions}
                placeholder="Select student"
                disabled={submitting || !formData.course_id}
                required
              />
            ) : (
              <div className="space-y-1">
                <Input
                  id="ufm-student"
                  type="number"
                  min={1}
                  step={1}
                  value={formData.student_id}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, student_id: e.target.value }))
                  }
                  placeholder={
                    formData.course_id
                      ? 'Enter student numeric user ID'
                      : 'Select examination and course first'
                  }
                  disabled={submitting || !formData.course_id}
                  required
                />
                {formData.course_id && students.length === 0 && (
                  <p className="text-xs text-gray-500">
                    No student roster found in attendance, seating plans, or marks for this course. Enter the student&apos;s numeric user ID.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* UFM Type */}
          <div className="space-y-1.5">
            <Label htmlFor="ufm-type">UFM Type *</Label>
            <Select
              id="ufm-type"
              value={formData.ufm_type}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, ufm_type: e.target.value as UfmType }))
              }
              options={UFM_TYPE_OPTIONS}
              disabled={submitting}
              required
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label htmlFor="ufm-description">Incident Description *</Label>
            <Textarea
              id="ufm-description"
              rows={4}
              value={formData.description}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Describe the incident, seat/hall details, and confiscated materials if any..."
              disabled={submitting}
              required
            />
          </div>

          {/* Evidence File Upload */}
          <div className="space-y-1.5">
            <Label htmlFor="ufm-evidence">Evidence File (Optional)</Label>
            <div className="flex items-center gap-2">
              <Input
                ref={fileInputRef}
                id="ufm-evidence"
                type="file"
                accept={ALLOWED_EVIDENCE_EXTENSIONS.join(',')}
                onChange={handleFileChange}
                disabled={submitting}
                className="cursor-pointer file:mr-3 file:rounded file:bg-blue-50 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
              />
            </div>
            {evidenceFile ? (
              <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                <div className="flex items-center gap-2 truncate">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span className="truncate font-medium">{evidenceFile.name}</span>
                  <span className="shrink-0 text-blue-700">
                    ({formatFileSize(evidenceFile.size)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleClearFile}
                  disabled={submitting}
                  className="ml-2 rounded p-0.5 text-blue-700 hover:bg-blue-100"
                  aria-label="Remove selected evidence file"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <p className="text-xs text-gray-500">
                Accepted formats: JPG, PNG, GIF, WebP, PDF, DOC, DOCX, TXT (max 10 MB).
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-gray-200 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseReportDialog}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Spinner className="mr-2 h-4 w-4 border-white" />
                  Submitting...
                </>
              ) : (
                <>
                  <ShieldAlert className="mr-2 h-4 w-4" />
                  Submit Report
                </>
              )}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* View UFM Details Dialog */}
      <Dialog
        open={detailDialogOpen}
        onClose={handleCloseDetails}
        title="UFM Case Details"
        description={
          selectedUfm
            ? `Case #${selectedUfm.id} — ${formatUfmType(selectedUfm.ufm_type)}`
            : undefined
        }
        className="max-w-2xl"
      >
        {detailError && (
          <Alert variant="destructive" className="mb-4 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{detailError}</span>
          </Alert>
        )}

        {detailLoading && !selectedUfm ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : selectedUfm ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
              <div className="flex items-center gap-2">
                <Badge variant={getUfmStatusBadge(selectedUfm.status).variant}>
                  {getUfmStatusBadge(selectedUfm.status).label}
                </Badge>
                <span className="text-sm font-medium text-gray-700">
                  {formatUfmType(selectedUfm.ufm_type)}
                </span>
              </div>
              <span className="text-xs text-gray-500">
                Reported {formatDateTime(selectedUfm.created_at)}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <User className="h-3.5 w-3.5" />
                  Student
                </div>
                <p className="mt-1 text-sm font-semibold text-gray-900">
                  {selectedUfm.student_name}
                </p>
                {(selectedUfm.student_roll_number || selectedUfm.student_user_code) && (
                  <p className="text-xs text-gray-600">
                    ID: {selectedUfm.student_roll_number || selectedUfm.student_user_code}
                  </p>
                )}
                {selectedUfm.student_email && (
                  <p className="text-xs text-gray-500">{selectedUfm.student_email}</p>
                )}
              </div>

              <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <BookOpen className="h-3.5 w-3.5" />
                  Examination &amp; Course
                </div>
                <p className="mt-1 text-sm font-semibold text-gray-900">
                  {selectedUfm.course_name} ({selectedUfm.course_code})
                </p>
                <p className="text-xs text-gray-600">{selectedUfm.examination_name}</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="text-sm">
                <span className="font-medium text-gray-700">Reported By: </span>
                <span className="text-gray-900">{selectedUfm.reporter_name}</span>
                {selectedUfm.reporter_email && (
                  <span className="block text-xs text-gray-500">
                    {selectedUfm.reporter_email}
                  </span>
                )}
              </div>
              {selectedUfm.reviewer_name && (
                <div className="text-sm">
                  <span className="font-medium text-gray-700">Reviewed By: </span>
                  <span className="text-gray-900">{selectedUfm.reviewer_name}</span>
                  {selectedUfm.review_date && (
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
                      <Calendar className="h-3 w-3" />
                      {formatDateTime(selectedUfm.review_date)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div>
              <Label className="text-gray-700">Incident Description</Label>
              <div className="mt-1.5 whitespace-pre-wrap rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800">
                {selectedUfm.description}
              </div>
            </div>

            <div>
              <Label className="text-gray-700">Evidence</Label>
              {selectedUfm.evidence_file ? (
                <div className="mt-1.5 space-y-2 rounded-md border border-gray-200 p-3">
                  {isImageEvidence(selectedUfm.evidence_file) && (
                    <img
                      src={selectedUfm.evidence_file}
                      alt={`Evidence for UFM case ${selectedUfm.id}`}
                      className="max-h-64 w-full rounded bg-gray-100 object-contain"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 truncate text-sm text-gray-700">
                      <FileText className="h-4 w-4 shrink-0 text-blue-600" />
                      <span className="truncate">
                        {selectedUfm.evidence_file.split('/').pop() || selectedUfm.evidence_file}
                      </span>
                    </div>
                    <a
                      href={selectedUfm.evidence_file}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-blue-600 hover:underline"
                    >
                      Open File
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-sm italic text-gray-500">No evidence file attached.</p>
              )}
            </div>

            <div>
              <Label className="text-gray-700">Action Taken</Label>
              <div className="mt-1.5 whitespace-pre-wrap rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800">
                {selectedUfm.action_taken ? (
                  selectedUfm.action_taken
                ) : (
                  <span className="italic text-gray-500">No action recorded yet.</span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-gray-200 pt-4">
              {detailLoading && <Spinner className="mr-auto h-4 w-4" />}
              <Button variant="outline" onClick={handleCloseDetails}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
