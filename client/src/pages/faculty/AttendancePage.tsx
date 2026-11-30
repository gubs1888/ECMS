import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ClipboardCheck,
  UserCheck,
  UserX,
  Users,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Calendar,
  BookOpen,
  Clock,
  Building2,
  RotateCcw,
  Save,
  Percent,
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
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type AttendanceStatus = 'present' | 'absent';
type StatusFilter = 'all' | AttendanceStatus;

interface Examination {
  id: number;
  name: string;
  status: string;
  start_date?: string | null;
  end_date?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  department_name?: string | null;
}

interface ExaminationCourse {
  id: number;
  examination_id: number;
  course_id: number;
  course_code: string;
  course_name: string;
  exam_date?: string | null;
  exam_time?: string | null;
  duration_minutes?: number | null;
  hall_id?: number | null;
  hall_name?: string | null;
  hall_code?: string | null;
}

interface RegistrationRecord {
  id: number;
  examination_id: number;
  student_id: number;
  registration_number?: string | null;
  registration_status: string;
  payment_status?: string;
  student_user_id?: string | null;
  student_name: string;
  student_email?: string | null;
  roll_number?: string | null;
}

interface ExistingAttendanceRecord {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  faculty_id: number;
  status: AttendanceStatus;
  remarks: string | null;
  recorded_date: string;
  student_name: string;
  student_user_code?: string | null;
  roll_number?: string | null;
  faculty_name?: string | null;
}

interface AttendanceSummary {
  total: number;
  present: number;
  absent: number;
}

interface StudentAttendanceRow {
  student_id: number;
  display_id: string;
  secondary_id: string | null;
  student_name: string;
  student_email: string | null;
  registration_status: string | null;
  status: AttendanceStatus;
  remarks: string;
  saved_status: AttendanceStatus | null;
  saved_remarks: string;
  recorded_date: string | null;
  faculty_name: string | null;
  has_existing: boolean;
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

interface AxiosErrorLike {
  response?: {
    data?: ApiErrorPayload;
    status?: number;
  };
  message?: string;
}

const ITEMS_PER_PAGE = 20;

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosErrorLike;
  const data = axiosErr?.response?.data;
  if (data) {
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      return data.errors.map((item) => item.message).join(', ');
    }
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error;
    }
    if (typeof data.message === 'string' && data.message.trim()) {
      return data.message;
    }
  }
  if (axiosErr?.message) {
    return axiosErr.message;
  }
  return fallback;
}

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value.trim())
    ? `${value.trim().replace(' ', 'T')}Z`
    : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AttendancePage() {
  const { user } = useAuth();
  const { toast } = useToast();

  // Examinations & Courses selection state
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [examsLoading, setExamsLoading] = useState<boolean>(true);
  const [examsError, setExamsError] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  const [courses, setCourses] = useState<ExaminationCourse[]>([]);
  const [coursesLoading, setCoursesLoading] = useState<boolean>(false);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');

  // Students & Attendance data state
  const [rows, setRows] = useState<StudentAttendanceRow[]>([]);
  const [existingSummary, setExistingSummary] = useState<AttendanceSummary | null>(null);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [registrationsWarning, setRegistrationsWarning] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Filter & pagination state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Load faculty's examinations on mount
  const fetchExaminations = useCallback(async () => {
    setExamsLoading(true);
    setExamsError(null);
    try {
      const res = await api.get<{ examinations: Examination[] }>('/examinations');
      setExaminations(res.data.examinations || []);
    } catch (err) {
      setExamsError(extractApiError(err, 'Failed to load examinations.'));
    } finally {
      setExamsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchExaminations();
  }, [fetchExaminations]);

  // Load courses for the selected examination
  const fetchExamCourses = useCallback(async (examId: string) => {
    if (!examId) {
      setCourses([]);
      setCoursesError(null);
      return;
    }

    setCoursesLoading(true);
    setCoursesError(null);
    try {
      const res = await api.get<{ examination: { courses?: ExaminationCourse[] } }>(
        `/examinations/${examId}`
      );
      setCourses(res.data.examination?.courses || []);
    } catch (err) {
      setCourses([]);
      setCoursesError(extractApiError(err, 'Failed to load courses for the selected examination.'));
    } finally {
      setCoursesLoading(false);
    }
  }, []);

  // Load registered students and existing attendance when both exam & course are selected
  const fetchAttendanceSheet = useCallback(async (examId: string, courseId: string) => {
    if (!examId || !courseId) {
      setRows([]);
      setExistingSummary(null);
      setAttendanceError(null);
      setRegistrationsWarning(null);
      setSubmitError(null);
      return;
    }

    setDataLoading(true);
    setAttendanceError(null);
    setRegistrationsWarning(null);
    setSubmitError(null);

    const [regResult, attResult] = await Promise.allSettled([
      api.get<{ registrations: RegistrationRecord[] }>('/registrations', {
        params: { examination_id: examId },
      }),
      api.get<{
        records: ExistingAttendanceRecord[];
        summary?: AttendanceSummary;
      }>(`/seating/attendance/exam/${examId}/course/${courseId}`),
    ]);

    let registrations: RegistrationRecord[] = [];
    let regErrMessage: string | null = null;
    if (regResult.status === 'fulfilled') {
      registrations = (regResult.value.data.registrations || []).filter(
        (r) => r.registration_status !== 'cancelled'
      );
    } else {
      regErrMessage = extractApiError(
        regResult.reason,
        'Unable to load registered students for this examination.'
      );
    }

    let existingRecords: ExistingAttendanceRecord[] = [];
    let summary: AttendanceSummary | null = null;
    let attErrMessage: string | null = null;
    if (attResult.status === 'fulfilled') {
      existingRecords = attResult.value.data.records || [];
      summary = attResult.value.data.summary || null;
    } else {
      attErrMessage = extractApiError(
        attResult.reason,
        'Failed to load existing attendance records.'
      );
    }

    if (attErrMessage) {
      setAttendanceError(attErrMessage);
      setRows([]);
      setExistingSummary(null);
      setDataLoading(false);
      return;
    }

    if (regErrMessage) {
      setRegistrationsWarning(regErrMessage);
    }

    const existingByStudent = new Map<number, ExistingAttendanceRecord>();
    for (const rec of existingRecords) {
      existingByStudent.set(rec.student_id, rec);
    }

    const mergedMap = new Map<number, StudentAttendanceRow>();

    for (const reg of registrations) {
      if (mergedMap.has(reg.student_id)) continue;
      const existing = existingByStudent.get(reg.student_id);
      const displayId = reg.roll_number || reg.student_user_id || `#${reg.student_id}`;
      const secondaryId =
        reg.roll_number && reg.student_user_id && reg.roll_number !== reg.student_user_id
          ? reg.student_user_id
          : null;

      mergedMap.set(reg.student_id, {
        student_id: reg.student_id,
        display_id: displayId,
        secondary_id: secondaryId,
        student_name: reg.student_name,
        student_email: reg.student_email || null,
        registration_status: reg.registration_status || null,
        status: existing ? existing.status : 'present',
        remarks: existing?.remarks ?? '',
        saved_status: existing ? existing.status : null,
        saved_remarks: existing?.remarks ?? '',
        recorded_date: existing?.recorded_date ?? null,
        faculty_name: existing?.faculty_name ?? null,
        has_existing: Boolean(existing),
      });
    }

    for (const existing of existingRecords) {
      if (mergedMap.has(existing.student_id)) continue;
      const displayId =
        existing.roll_number || existing.student_user_code || `#${existing.student_id}`;
      const secondaryId =
        existing.roll_number &&
        existing.student_user_code &&
        existing.roll_number !== existing.student_user_code
          ? existing.student_user_code
          : null;

      mergedMap.set(existing.student_id, {
        student_id: existing.student_id,
        display_id: displayId,
        secondary_id: secondaryId,
        student_name: existing.student_name,
        student_email: null,
        registration_status: null,
        status: existing.status,
        remarks: existing.remarks ?? '',
        saved_status: existing.status,
        saved_remarks: existing.remarks ?? '',
        recorded_date: existing.recorded_date,
        faculty_name: existing.faculty_name ?? null,
        has_existing: true,
      });
    }

    const sortedRows = Array.from(mergedMap.values()).sort((a, b) =>
      a.display_id.localeCompare(b.display_id, undefined, { numeric: true }) ||
      a.student_name.localeCompare(b.student_name)
    );

    setRows(sortedRows);
    setExistingSummary(summary);
    setCurrentPage(1);
    setDataLoading(false);
  }, []);

  const handleExamChange = (examId: string) => {
    setSelectedExamId(examId);
    setSelectedCourseId('');
    setRows([]);
    setExistingSummary(null);
    setAttendanceError(null);
    setRegistrationsWarning(null);
    setSubmitError(null);
    setSearchQuery('');
    setStatusFilter('all');
    fetchExamCourses(examId);
  };

  const handleCourseChange = (courseId: string) => {
    setSelectedCourseId(courseId);
    setSearchQuery('');
    setStatusFilter('all');
    if (selectedExamId && courseId) {
      fetchAttendanceSheet(selectedExamId, courseId);
    } else {
      setRows([]);
      setExistingSummary(null);
      setAttendanceError(null);
      setRegistrationsWarning(null);
      setSubmitError(null);
    }
  };

  const handleStatusChange = (studentId: number, status: AttendanceStatus) => {
    setRows((prev) =>
      prev.map((row) => (row.student_id === studentId ? { ...row, status } : row))
    );
  };

  const handleRemarksChange = (studentId: number, remarks: string) => {
    setRows((prev) =>
      prev.map((row) => (row.student_id === studentId ? { ...row, remarks } : row))
    );
  };

  const handleMarkAll = (status: AttendanceStatus) => {
    setRows((prev) => prev.map((row) => ({ ...row, status })));
  };

  const handleResetChanges = () => {
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        status: row.saved_status ?? 'present',
        remarks: row.saved_remarks,
      }))
    );
    setSubmitError(null);
  };

  const handleSubmitAll = async () => {
    if (!selectedExamId || !selectedCourseId || rows.length === 0) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload = {
        examination_id: Number(selectedExamId),
        course_id: Number(selectedCourseId),
        records: rows.map((row) => ({
          student_id: row.student_id,
          status: row.status,
          remarks: row.remarks.trim(),
        })),
      };

      const res = await api.post<{ message?: string; count?: number }>(
        '/seating/attendance',
        payload
      );

      toast({
        title: 'Attendance Recorded',
        description:
          res.data.message ||
          `Successfully saved attendance for ${rows.length} student${rows.length === 1 ? '' : 's'}.`,
        variant: 'success',
      });

      await fetchAttendanceSheet(selectedExamId, selectedCourseId);
    } catch (err) {
      const message = extractApiError(err, 'Failed to submit attendance.');
      setSubmitError(message);
      toast({
        title: 'Submission Failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const selectedExam = useMemo(
    () => examinations.find((e) => String(e.id) === selectedExamId) || null,
    [examinations, selectedExamId]
  );

  const selectedCourse = useMemo(
    () => courses.find((c) => String(c.course_id) === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

  const hasUnsavedChanges = useMemo(
    () =>
      rows.some(
        (row) =>
          !row.has_existing ||
          row.status !== row.saved_status ||
          row.remarks.trim() !== row.saved_remarks.trim()
      ),
    [rows]
  );

  const stats = useMemo(() => {
    const total = rows.length;
    const present = rows.filter((r) => r.status === 'present').length;
    const absent = rows.filter((r) => r.status === 'absent').length;
    const recordedCount = rows.filter((r) => r.has_existing).length;
    const percentage = total > 0 ? Math.round((present / total) * 100) : 0;
    return { total, present, absent, recordedCount, percentage };
  }, [rows]);

  const latestRecordedInfo = useMemo(() => {
    const recordedRows = rows.filter((r) => r.has_existing && r.recorded_date);
    if (recordedRows.length === 0) return null;
    const latest = recordedRows.reduce((best, curr) =>
      (curr.recorded_date || '') > (best.recorded_date || '') ? curr : best
    );
    return {
      recorded_date: latest.recorded_date,
      faculty_name: latest.faculty_name,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      return (
        row.student_name.toLowerCase().includes(query) ||
        row.display_id.toLowerCase().includes(query) ||
        (row.secondary_id && row.secondary_id.toLowerCase().includes(query)) ||
        row.remarks.toLowerCase().includes(query)
      );
    });
  }, [rows, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / ITEMS_PER_PAGE));

  const paginatedRows = useMemo(() => {
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredRows.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredRows, currentPage, totalPages]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const examOptions = useMemo(
    () =>
      examinations.map((exam) => ({
        value: String(exam.id),
        label: exam.academic_session_name
          ? `${exam.name} (${exam.academic_session_name})`
          : exam.name,
      })),
    [examinations]
  );

  const courseOptions = useMemo(
    () =>
      courses.map((course) => ({
        value: String(course.course_id),
        label: `${course.course_code} - ${course.course_name}`,
      })),
    [courses]
  );

  if (examsLoading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ClipboardCheck className="h-7 w-7 text-blue-600" />
            Record Attendance
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Mark and update student attendance for your assigned examination courses
            {user?.firstName ? ` — ${user.firstName} ${user.lastName}` : ''}.
          </p>
        </div>

        {selectedExamId && selectedCourseId && (
          <Button
            variant="outline"
            onClick={() => fetchAttendanceSheet(selectedExamId, selectedCourseId)}
            disabled={dataLoading || submitting}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${dataLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        )}
      </div>

      {/* Examination & Course Selection Errors */}
      {examsError && (
        <Alert variant="destructive" className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium">Could not load examinations</p>
            <p className="mt-1">{examsError}</p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchExaminations}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Examination & Course Selector Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Select Examination &amp; Course</CardTitle>
          <CardDescription>
            Choose an examination and one of your assigned courses to view registered students and record attendance.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="examination-select">Examination</Label>
              <Select
                id="examination-select"
                value={selectedExamId}
                onChange={(e) => handleExamChange(e.target.value)}
                options={examOptions}
                placeholder={
                  examinations.length === 0
                    ? 'No examinations assigned'
                    : 'Select an examination...'
                }
                disabled={examinations.length === 0}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="course-select">Course</Label>
              <div className="relative">
                <Select
                  id="course-select"
                  value={selectedCourseId}
                  onChange={(e) => handleCourseChange(e.target.value)}
                  options={courseOptions}
                  placeholder={
                    !selectedExamId
                      ? 'Select an examination first...'
                      : coursesLoading
                      ? 'Loading courses...'
                      : courses.length === 0
                      ? 'No courses scheduled for this examination'
                      : 'Select a course...'
                  }
                  disabled={!selectedExamId || coursesLoading || courses.length === 0}
                />
              </div>
            </div>
          </div>

          {coursesError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{coursesError}</span>
            </Alert>
          )}

          {/* Selected Exam / Course Details Strip */}
          {selectedExam && selectedCourse && (
            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-gray-100 text-sm text-gray-600">
              <div className="flex items-center gap-1.5">
                <BookOpen className="h-4 w-4 text-blue-500" />
                <span className="font-medium text-gray-900">
                  {selectedCourse.course_code}
                </span>
                <span>— {selectedCourse.course_name}</span>
              </div>
              {selectedCourse.exam_date && (
                <div className="flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-gray-400" />
                  <span>{formatDate(selectedCourse.exam_date)}</span>
                </div>
              )}
              {selectedCourse.exam_time && (
                <div className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-gray-400" />
                  <span>{selectedCourse.exam_time}</span>
                </div>
              )}
              {selectedCourse.hall_name && (
                <div className="flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-gray-400" />
                  <span>
                    {selectedCourse.hall_name}
                    {selectedCourse.hall_code ? ` (${selectedCourse.hall_code})` : ''}
                  </span>
                </div>
              )}
              <Badge variant="outline" className="capitalize">
                {selectedExam.status.replace(/_/g, ' ')}
              </Badge>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Empty State when Exam or Course is not selected */}
      {!selectedExamId || !selectedCourseId ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={<ClipboardCheck className="h-12 w-12 text-gray-400" />}
              title="No Examination or Course Selected"
              description="Select both an examination and a course above to load the registered students and manage their attendance."
            />
          </CardContent>
        </Card>
      ) : dataLoading ? (
        <Card>
          <CardContent className="py-12 flex flex-col items-center justify-center gap-3">
            <Spinner className="h-8 w-8" />
            <p className="text-sm text-gray-500">
              Loading registered students and existing attendance...
            </p>
          </CardContent>
        </Card>
      ) : attendanceError ? (
        <Alert variant="destructive" className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium">Unable to load attendance sheet</p>
            <p className="mt-1">{attendanceError}</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchAttendanceSheet(selectedExamId, selectedCourseId)}
          >
            Retry
          </Button>
        </Alert>
      ) : (
        <>
          {/* Warning if registrations endpoint returned an error */}
          {registrationsWarning && (
            <Alert variant="warning" className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-medium">Registered students list unavailable</p>
                <p className="mt-0.5">
                  {registrationsWarning}
                  {rows.length > 0
                    ? ' Showing existing recorded attendance entries below for viewing and editing.'
                    : ''}
                </p>
              </div>
            </Alert>
          )}

          {/* Existing Attendance Notice */}
          {existingSummary && existingSummary.total > 0 && (
            <Alert variant="default" className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">
                    Existing Attendance Found ({existingSummary.total} recorded:{' '}
                    {existingSummary.present} present, {existingSummary.absent} absent)
                  </p>
                  {latestRecordedInfo && (
                    <p className="text-xs opacity-80 mt-0.5">
                      Last recorded on {formatDateTime(latestRecordedInfo.recorded_date)}
                      {latestRecordedInfo.faculty_name
                        ? ` by ${latestRecordedInfo.faculty_name}`
                        : ''}
                      . You can modify any student&apos;s status or remarks below and click Submit All to update.
                    </p>
                  )}
                </div>
              </div>
              {hasUnsavedChanges && (
                <Badge variant="warning" className="self-start sm:self-center">
                  Unsaved Changes
                </Badge>
              )}
            </Alert>
          )}

          {/* Summary Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Total Students"
              value={stats.total}
              icon={<Users className="h-6 w-6 text-blue-500" />}
              description={
                stats.recordedCount > 0
                  ? `${stats.recordedCount} previously recorded`
                  : 'Not yet recorded'
              }
            />
            <StatCard
              title="Present"
              value={stats.present}
              icon={<UserCheck className="h-6 w-6 text-green-500" />}
              description="Marked as present"
            />
            <StatCard
              title="Absent"
              value={stats.absent}
              icon={<UserX className="h-6 w-6 text-red-500" />}
              description="Marked as absent"
            />
            <StatCard
              title="Attendance Rate"
              value={`${stats.percentage}%`}
              icon={<Percent className="h-6 w-6 text-indigo-500" />}
              description="Current selection"
            />
          </div>

          {/* Submit Validation Error Alert */}
          {submitError && (
            <Alert variant="destructive" className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Failed to save attendance</p>
                <p className="mt-1">{submitError}</p>
              </div>
            </Alert>
          )}

          {/* Attendance Table Card */}
          <Card>
            <CardHeader className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <CardTitle className="text-lg">Student Attendance List</CardTitle>
                  <CardDescription>
                    Toggle each student&apos;s attendance status between Present and Absent and add optional remarks.
                  </CardDescription>
                </div>

                {rows.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleMarkAll('present')}
                      disabled={submitting}
                    >
                      <CheckCircle2 className="h-4 w-4 mr-1.5 text-green-600" />
                      Mark All Present
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleMarkAll('absent')}
                      disabled={submitting}
                    >
                      <XCircle className="h-4 w-4 mr-1.5 text-red-600" />
                      Mark All Absent
                    </Button>
                    {hasUnsavedChanges && existingSummary && existingSummary.total > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleResetChanges}
                        disabled={submitting}
                      >
                        <RotateCcw className="h-4 w-4 mr-1.5" />
                        Reset
                      </Button>
                    )}
                    <Button
                      type="button"
                      onClick={handleSubmitAll}
                      disabled={submitting || rows.length === 0}
                    >
                      {submitting ? (
                        <Spinner className="h-4 w-4 mr-2 border-white" />
                      ) : (
                        <Save className="h-4 w-4 mr-2" />
                      )}
                      {submitting ? 'Submitting...' : 'Submit All'}
                    </Button>
                  </div>
                )}
              </div>

              {rows.length > 0 && (
                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <div className="flex-1">
                    <SearchInput
                      value={searchQuery}
                      onChange={setSearchQuery}
                      placeholder="Search by Student ID, name, or remarks..."
                    />
                  </div>
                  <div className="w-full sm:w-48">
                    <Select
                      aria-label="Filter by attendance status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                      options={[
                        { value: 'all', label: `All Students (${rows.length})` },
                        { value: 'present', label: `Present (${stats.present})` },
                        { value: 'absent', label: `Absent (${stats.absent})` },
                      ]}
                    />
                  </div>
                </div>
              )}
            </CardHeader>

            <CardContent>
              {rows.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-12 w-12 text-gray-400" />}
                  title="No Registered Students Found"
                  description="There are no registered students or existing attendance records for this examination and course."
                />
              ) : filteredRows.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-10 w-10 text-gray-400" />}
                  title="No Matching Students"
                  description="No students match your current search or status filter."
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                      }}
                    >
                      Clear Filters
                    </Button>
                  }
                />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[160px]">Student ID</TableHead>
                        <TableHead>Student Name</TableHead>
                        <TableHead className="w-[230px]">Status</TableHead>
                        <TableHead>Remarks</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedRows.map((row) => {
                        const isPresent = row.status === 'present';
                        const isModified =
                          row.has_existing &&
                          (row.status !== row.saved_status ||
                            row.remarks.trim() !== row.saved_remarks.trim());

                        return (
                          <TableRow key={row.student_id}>
                            <TableCell className="font-mono text-sm font-medium text-gray-900">
                              <div>{row.display_id}</div>
                              {row.secondary_id && (
                                <div className="text-xs text-gray-400 font-normal">
                                  {row.secondary_id}
                                </div>
                              )}
                            </TableCell>

                            <TableCell>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-gray-900">
                                  {row.student_name}
                                </span>
                                {row.has_existing && !isModified && (
                                  <Badge variant="secondary" className="text-[11px]">
                                    Saved
                                  </Badge>
                                )}
                                {isModified && (
                                  <Badge variant="warning" className="text-[11px]">
                                    Modified
                                  </Badge>
                                )}
                              </div>
                              {row.student_email && (
                                <div className="text-xs text-gray-500">{row.student_email}</div>
                              )}
                            </TableCell>

                            <TableCell>
                              <div
                                role="radiogroup"
                                aria-label={`Attendance status for ${row.student_name}`}
                                className="inline-flex rounded-md border border-gray-200 bg-gray-50 p-0.5"
                              >
                                <label
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                                    isPresent
                                      ? 'bg-green-600 text-white shadow-sm'
                                      : 'text-gray-600 hover:text-gray-900'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`attendance-status-${row.student_id}`}
                                    value="present"
                                    checked={isPresent}
                                    onChange={() =>
                                      handleStatusChange(row.student_id, 'present')
                                    }
                                    disabled={submitting}
                                    className="sr-only"
                                  />
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Present
                                </label>
                                <label
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                                    !isPresent
                                      ? 'bg-red-600 text-white shadow-sm'
                                      : 'text-gray-600 hover:text-gray-900'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`attendance-status-${row.student_id}`}
                                    value="absent"
                                    checked={!isPresent}
                                    onChange={() =>
                                      handleStatusChange(row.student_id, 'absent')
                                    }
                                    disabled={submitting}
                                    className="sr-only"
                                  />
                                  <XCircle className="h-3.5 w-3.5" />
                                  Absent
                                </label>
                              </div>
                            </TableCell>

                            <TableCell>
                              <Input
                                type="text"
                                value={row.remarks}
                                onChange={(e) =>
                                  handleRemarksChange(row.student_id, e.target.value)
                                }
                                placeholder="Optional remarks..."
                                disabled={submitting}
                                aria-label={`Remarks for ${row.student_name}`}
                                className="h-9"
                              />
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

                  {/* Bottom Submit Bar for convenience on long tables */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 mt-4 border-t border-gray-200">
                    <p className="text-sm text-gray-500">
                      Showing {paginatedRows.length} of {filteredRows.length} student
                      {filteredRows.length === 1 ? '' : 's'}
                      {filteredRows.length !== rows.length
                        ? ` (${rows.length} total)`
                        : ''}
                      . Submitting saves all {rows.length} record
                      {rows.length === 1 ? '' : 's'}.
                    </p>
                    <Button
                      type="button"
                      onClick={handleSubmitAll}
                      disabled={submitting || rows.length === 0}
                    >
                      {submitting ? (
                        <Spinner className="h-4 w-4 mr-2 border-white" />
                      ) : (
                        <Save className="h-4 w-4 mr-2" />
                      )}
                      {submitting ? 'Submitting...' : 'Submit All'}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
