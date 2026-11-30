import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  BookOpen,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Building2,
  CheckCircle2,
  RefreshCw,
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
  Dialog,
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  Tabs,
  ConfirmDialog,
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface Examination {
  id: number;
  name: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  department_name?: string | null;
  course_count?: number;
}

interface TimetableEntry {
  id: number;
  examination_id: number;
  course_id: number;
  course_code: string;
  course_name: string;
  credits?: number | null;
  semester_number?: number | null;
  department_name?: string | null;
  department_code?: string | null;
  exam_date: string | null;
  exam_time: string | null;
  duration_minutes: number | null;
  hall_id: number | null;
  hall_name: string | null;
  hall_code?: string | null;
  hall_building?: string | null;
  hall_floor?: string | null;
  hall_capacity?: number | null;
  max_marks?: number | null;
  passing_marks?: number | null;
}

interface CourseOption {
  id: number;
  code: string;
  name: string;
  credits?: number | null;
  semester_number?: number | null;
  department_name?: string | null;
  department_code?: string | null;
  is_active: number;
}

interface HallOption {
  id: number;
  name: string;
  code: string;
  building?: string | null;
  floor?: string | null;
  capacity?: number | null;
  is_active: number;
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

interface AxiosErrorShape {
  response?: {
    data?: ApiErrorPayload;
    status?: number;
  };
  message?: string;
}

interface EditScheduleForm {
  exam_date: string;
  exam_time: string;
  duration_minutes: string;
  hall_id: string;
}

interface AddCourseForm {
  course_id: string;
  exam_date: string;
  exam_time: string;
  duration_minutes: string;
  hall_id: string;
}

const ITEMS_PER_PAGE = 10;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosErrorShape;
  const data = axiosErr?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e) => e.message).join(', ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosErr?.message) return axiosErr.message;
  return fallback;
}

function getStatusBadgeVariant(
  status: string
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch (status) {
    case 'registration_open':
    case 'results_published':
      return 'success';
    case 'ongoing':
      return 'warning';
    case 'completed':
      return 'default';
    case 'registration_closed':
      return 'destructive';
    default:
      return 'secondary';
  }
}

function formatStatusLabel(status: string): string {
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatDateDisplay(dateStr: string | null): string {
  if (!dateStr) return 'Not scheduled';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatTimeDisplay(timeStr: string | null): string {
  if (!timeStr) return 'Not set';
  const trimmed = timeStr.trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([APap][Mm]))?$/.exec(trimmed);
  if (!match) return trimmed;
  if (match[3]) {
    return `${match[1].padStart(2, '0')}:${match[2]} ${match[3].toUpperCase()}`;
  }
  const hour24 = Number(match[1]);
  const minute = match[2];
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${period}`;
}

/** Convert stored time (HH:MM, HH:MM:SS, or 12h AM/PM) into HH:MM for <input type="time">. */
function toTimeInputValue(timeStr: string | null): string {
  if (!timeStr) return '';
  const trimmed = timeStr.trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([APap][Mm]))?$/.exec(trimmed);
  if (!match) return '';
  let hour = Number(match[1]);
  const minute = match[2];
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${minute}`;
}

function formatDuration(minutes: number | null): string {
  if (!minutes) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} mins`;
  if (mins === 0) return `${hrs} hr${hrs > 1 ? 's' : ''}`;
  return `${hrs}h ${mins}m`;
}

function parseMonthAnchor(dateStr: string | null): { year: number; month: number } {
  if (dateStr) {
    const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(dateStr);
    if (match) {
      return { year: Number(match[1]), month: Number(match[2]) - 1 };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export default function TimetablePage() {
  const { user } = useAuth();
  const { toast } = useToast();

  // Reference & list states
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [halls, setHalls] = useState<HallOption[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [selectedExamDetails, setSelectedExamDetails] = useState<Examination | null>(null);
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);

  // Loading & error states
  const [initialLoading, setInitialLoading] = useState(true);
  const [timetableLoading, setTimetableLoading] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [timetableError, setTimetableError] = useState<string | null>(null);

  // View, filter & pagination states
  const [activeTab, setActiveTab] = useState<string>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // Calendar state
  const [calendarCursor, setCalendarCursor] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Edit schedule dialog state
  const [editingEntry, setEditingEntry] = useState<TimetableEntry | null>(null);
  const [editForm, setEditForm] = useState<EditScheduleForm>({
    exam_date: '',
    exam_time: '',
    duration_minutes: '180',
    hall_id: '',
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Add course dialog state
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addForm, setAddForm] = useState<AddCourseForm>({
    course_id: '',
    exam_date: '',
    exam_time: '',
    duration_minutes: '180',
    hall_id: '',
  });
  const [addError, setAddError] = useState<string | null>(null);
  const [addSubmitting, setAddSubmitting] = useState(false);

  // Remove course confirm dialog state
  const [removingEntry, setRemovingEntry] = useState<TimetableEntry | null>(null);
  const [removeSubmitting, setRemoveSubmitting] = useState(false);

  const isAdmin = user?.role === 'admin';

  const fetchInitialData = useCallback(async () => {
    setInitialLoading(true);
    setPageError(null);
    try {
      const [examsRes, coursesRes, hallsRes] = await Promise.all([
        api.get<{ examinations: Examination[] }>('/examinations'),
        api.get<{ courses: CourseOption[] }>('/admin/courses', { params: { is_active: 1 } }),
        api.get<{ halls: HallOption[] }>('/admin/halls', { params: { is_active: 1 } }),
      ]);

      setExaminations(examsRes.data.examinations || []);
      setCourses(coursesRes.data.courses || []);
      setHalls(hallsRes.data.halls || []);
    } catch (err) {
      setPageError(extractApiError(err, 'Failed to load examinations and reference data.'));
    } finally {
      setInitialLoading(false);
    }
  }, []);

  const fetchTimetable = useCallback(async (examId: string) => {
    if (!examId) {
      setSelectedExamDetails(null);
      setTimetable([]);
      setTimetableError(null);
      return;
    }

    setTimetableLoading(true);
    setTimetableError(null);
    try {
      const res = await api.get<{ examination: Examination; timetable: TimetableEntry[] }>(
        `/examinations/${examId}/timetable`
      );
      const loadedExam = res.data.examination || null;
      const loadedTimetable = res.data.timetable || [];

      setSelectedExamDetails(loadedExam);
      setTimetable(loadedTimetable);
      setCurrentPage(1);

      const firstScheduledDate = loadedTimetable.find((item) => item.exam_date)?.exam_date ?? null;
      const anchorDate = firstScheduledDate || loadedExam?.start_date || null;
      if (anchorDate) {
        setCalendarCursor(parseMonthAnchor(anchorDate));
      }
    } catch (err) {
      setTimetable([]);
      setTimetableError(extractApiError(err, 'Failed to load examination timetable.'));
    } finally {
      setTimetableLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  useEffect(() => {
    if (selectedExamId) {
      fetchTimetable(selectedExamId);
    } else {
      setSelectedExamDetails(null);
      setTimetable([]);
      setTimetableError(null);
    }
  }, [selectedExamId, fetchTimetable]);

  const handleExamChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedExamId(e.target.value);
    setSearchQuery('');
    setCurrentPage(1);
  };

  // Courses not yet in the selected examination's timetable
  const availableCourses = useMemo(() => {
    const existingIds = new Set(timetable.map((item) => item.course_id));
    return courses.filter((course) => !existingIds.has(course.id));
  }, [courses, timetable]);

  // Filtered & paginated table data
  const filteredTimetable = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return timetable;
    return timetable.filter((entry) => {
      return (
        entry.course_code.toLowerCase().includes(q) ||
        entry.course_name.toLowerCase().includes(q) ||
        (entry.hall_name && entry.hall_name.toLowerCase().includes(q)) ||
        (entry.hall_code && entry.hall_code.toLowerCase().includes(q)) ||
        (entry.exam_date && entry.exam_date.includes(q))
      );
    });
  }, [timetable, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredTimetable.length / ITEMS_PER_PAGE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedTimetable = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredTimetable.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredTimetable, currentPage]);

  // Summary statistics
  const stats = useMemo(() => {
    const total = timetable.length;
    const scheduled = timetable.filter((item) => Boolean(item.exam_date && item.exam_time)).length;
    const unscheduled = total - scheduled;
    const hallsAssigned = new Set(timetable.map((item) => item.hall_id).filter(Boolean)).size;
    return { total, scheduled, unscheduled, hallsAssigned };
  }, [timetable]);

  // Calendar grouping
  const timetableByDate = useMemo(() => {
    const map = new Map<string, TimetableEntry[]>();
    for (const entry of timetable) {
      if (!entry.exam_date) continue;
      const list = map.get(entry.exam_date) || [];
      list.push(entry);
      map.set(entry.exam_date, list);
    }
    return map;
  }, [timetable]);

  const unscheduledEntries = useMemo(
    () => timetable.filter((entry) => !entry.exam_date),
    [timetable]
  );

  const calendarDays = useMemo(() => {
    const { year, month } = calendarCursor;
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; isoDate: string | null }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, isoDate: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ day, isoDate: toIsoDate(year, month, day) });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, isoDate: null });
    }
    return cells;
  }, [calendarCursor]);

  const handlePrevMonth = () => {
    setCalendarCursor((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const handleNextMonth = () => {
    setCalendarCursor((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  // Edit schedule handlers
  const openEditDialog = (entry: TimetableEntry) => {
    setEditingEntry(entry);
    setEditForm({
      exam_date: entry.exam_date || '',
      exam_time: toTimeInputValue(entry.exam_time),
      duration_minutes: entry.duration_minutes ? String(entry.duration_minutes) : '180',
      hall_id: entry.hall_id ? String(entry.hall_id) : '',
    });
    setEditError(null);
  };

  const closeEditDialog = () => {
    if (editSubmitting) return;
    setEditingEntry(null);
    setEditError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry || !selectedExamId) return;

    setEditSubmitting(true);
    setEditError(null);
    try {
      const payload: Record<string, string | number | null> = {
        exam_date: editForm.exam_date.trim() || null,
        exam_time: editForm.exam_time.trim() || null,
        hall_id: editForm.hall_id ? Number(editForm.hall_id) : null,
      };
      if (editForm.duration_minutes.trim() !== '') {
        payload.duration_minutes = Number(editForm.duration_minutes);
      }

      await api.put(
        `/examinations/${selectedExamId}/courses/${editingEntry.course_id}`,
        payload
      );

      toast({
        title: 'Schedule updated',
        description: `${editingEntry.course_code} schedule saved successfully.`,
        variant: 'success',
      });
      setEditingEntry(null);
      await fetchTimetable(selectedExamId);
    } catch (err) {
      setEditError(extractApiError(err, 'Failed to update course schedule.'));
    } finally {
      setEditSubmitting(false);
    }
  };

  // Add course handlers
  const openAddDialog = () => {
    setAddForm({
      course_id: '',
      exam_date: selectedExamDetails?.start_date || '',
      exam_time: '09:00',
      duration_minutes: '180',
      hall_id: '',
    });
    setAddError(null);
    setAddDialogOpen(true);
  };

  const closeAddDialog = () => {
    if (addSubmitting) return;
    setAddDialogOpen(false);
    setAddError(null);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId) return;

    if (!addForm.course_id) {
      setAddError('Please select a course to add.');
      return;
    }

    setAddSubmitting(true);
    setAddError(null);
    try {
      const payload: Record<string, string | number | null> = {
        course_id: Number(addForm.course_id),
        exam_date: addForm.exam_date.trim() || null,
        exam_time: addForm.exam_time.trim() || null,
        hall_id: addForm.hall_id ? Number(addForm.hall_id) : null,
      };
      if (addForm.duration_minutes.trim() !== '') {
        payload.duration_minutes = Number(addForm.duration_minutes);
      }

      await api.post(`/examinations/${selectedExamId}/courses`, payload);

      toast({
        title: 'Course added to timetable',
        description: 'The course has been scheduled for this examination.',
        variant: 'success',
      });
      setAddDialogOpen(false);
      await fetchTimetable(selectedExamId);
    } catch (err) {
      setAddError(extractApiError(err, 'Failed to add course to examination timetable.'));
    } finally {
      setAddSubmitting(false);
    }
  };

  // Remove course handler
  const handleConfirmRemove = async () => {
    if (!removingEntry || !selectedExamId) return;
    setRemoveSubmitting(true);
    try {
      await api.delete(`/examinations/${selectedExamId}/courses/${removingEntry.course_id}`);
      toast({
        title: 'Course removed',
        description: `${removingEntry.course_code} has been removed from this timetable.`,
        variant: 'success',
      });
      setRemovingEntry(null);
      await fetchTimetable(selectedExamId);
    } catch (err) {
      toast({
        title: 'Failed to remove course',
        description: extractApiError(err, 'Could not remove course from timetable.'),
        variant: 'destructive',
      });
    } finally {
      setRemoveSubmitting(false);
    }
  };

  if (initialLoading) {
    return <LoadingPage />;
  }

  const examinationOptions = examinations.map((exam) => ({
    value: String(exam.id),
    label: `${exam.name}${exam.academic_session_name ? ` (${exam.academic_session_name})` : ''}`,
  }));

  const hallOptions = halls.map((hall) => ({
    value: String(hall.id),
    label: `${hall.name} (${hall.code})${hall.capacity ? ` — Cap: ${hall.capacity}` : ''}`,
  }));

  const courseOptions = availableCourses.map((course) => ({
    value: String(course.id),
    label: `${course.code} — ${course.name}${course.department_code ? ` (${course.department_code})` : ''}`,
  }));

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Examination Timetable</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage course exam dates, time slots, durations, and examination halls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedExamId && (
            <Button
              variant="outline"
              onClick={() => fetchTimetable(selectedExamId)}
              disabled={timetableLoading}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${timetableLoading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          )}
          {isAdmin && selectedExamId && (
            <Button onClick={openAddDialog} disabled={availableCourses.length === 0}>
              <Plus className="h-4 w-4 mr-2" />
              Add Course to Timetable
            </Button>
          )}
        </div>
      </div>

      {/* Initial Load Error */}
      {pageError && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{pageError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={fetchInitialData}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Examination Selector Card */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">Select Examination</CardTitle>
          <CardDescription>
            Choose an examination to view and manage its course schedule.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-6 space-y-2">
              <Label htmlFor="examination-select">Examination</Label>
              <Select
                id="examination-select"
                value={selectedExamId}
                onChange={handleExamChange}
                options={examinationOptions}
                placeholder={
                  examinations.length === 0
                    ? 'No examinations available'
                    : 'Select an examination...'
                }
                disabled={examinations.length === 0}
              />
            </div>

            {selectedExamDetails && (
              <div className="md:col-span-6 flex flex-wrap items-center gap-2 md:justify-end">
                <Badge variant={getStatusBadgeVariant(selectedExamDetails.status)}>
                  {formatStatusLabel(selectedExamDetails.status)}
                </Badge>
                {selectedExamDetails.examination_type_name && (
                  <Badge variant="outline">{selectedExamDetails.examination_type_name}</Badge>
                )}
                {selectedExamDetails.semester_name && (
                  <Badge variant="secondary">{selectedExamDetails.semester_name}</Badge>
                )}
                {selectedExamDetails.department_name && (
                  <Badge variant="secondary">{selectedExamDetails.department_name}</Badge>
                )}
                {(selectedExamDetails.start_date || selectedExamDetails.end_date) && (
                  <span className="text-xs text-gray-500">
                    {formatDateDisplay(selectedExamDetails.start_date)} –{' '}
                    {formatDateDisplay(selectedExamDetails.end_date)}
                  </span>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* No Examination Selected or No Examinations */}
      {!selectedExamId ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={<CalendarIcon className="h-12 w-12" />}
              title={
                examinations.length === 0
                  ? 'No examinations found'
                  : 'No examination selected'
              }
              description={
                examinations.length === 0
                  ? 'Create an examination first before configuring an examination timetable.'
                  : 'Select an examination from the dropdown above to view, add, or update its course timetable.'
              }
            />
          </CardContent>
        </Card>
      ) : timetableLoading ? (
        <Card>
          <CardContent className="py-16 flex flex-col items-center justify-center gap-3">
            <Spinner className="h-8 w-8" />
            <p className="text-sm text-gray-500">Loading examination timetable...</p>
          </CardContent>
        </Card>
      ) : timetableError ? (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{timetableError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchTimetable(selectedExamId)}>
            Retry
          </Button>
        </Alert>
      ) : timetable.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={<BookOpen className="h-12 w-12" />}
              title="No courses scheduled yet"
              description="This examination does not have any courses added to its timetable yet."
              action={
                isAdmin ? (
                  <Button onClick={openAddDialog} disabled={availableCourses.length === 0}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add Course to Timetable
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Summary Stat Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Courses"
              value={stats.total}
              icon={<BookOpen className="h-6 w-6 text-blue-600" />}
              description="Courses in this examination"
            />
            <StatCard
              title="Fully Scheduled"
              value={stats.scheduled}
              icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
              description="Date & time assigned"
            />
            <StatCard
              title="Pending Schedule"
              value={stats.unscheduled}
              icon={<Clock className="h-6 w-6 text-yellow-600" />}
              description="Missing date or time"
            />
            <StatCard
              title="Halls Assigned"
              value={stats.hallsAssigned}
              icon={<Building2 className="h-6 w-6 text-indigo-600" />}
              description="Distinct examination halls"
            />
          </div>

          {/* Tabs: Table View & Calendar View */}
          <Tabs
            tabs={[
              { id: 'table', label: 'Table View', count: timetable.length },
              {
                id: 'calendar',
                label: 'Calendar View',
                count: timetable.filter((t) => Boolean(t.exam_date)).length,
              },
            ]}
            activeTab={activeTab}
            onChange={setActiveTab}
          />

          {activeTab === 'table' ? (
            <Card>
              <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-lg">Scheduled Courses</CardTitle>
                  <CardDescription>
                    Edit dates, times, durations, and assigned halls for each course.
                  </CardDescription>
                </div>
                <div className="w-full sm:w-72">
                  <SearchInput
                    value={searchQuery}
                    onChange={(val) => {
                      setSearchQuery(val);
                      setCurrentPage(1);
                    }}
                    placeholder="Search code, course, hall, date..."
                  />
                </div>
              </CardHeader>
              <CardContent>
                {filteredTimetable.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen className="h-10 w-10" />}
                    title="No matching courses"
                    description="Try adjusting your search query."
                    action={
                      <Button variant="outline" size="sm" onClick={() => setSearchQuery('')}>
                        Clear Search
                      </Button>
                    }
                  />
                ) : (
                  <>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Course Code</TableHead>
                          <TableHead>Course Name</TableHead>
                          <TableHead>Exam Date</TableHead>
                          <TableHead>Exam Time</TableHead>
                          <TableHead>Duration</TableHead>
                          <TableHead>Hall</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedTimetable.map((entry) => (
                          <TableRow key={entry.id}>
                            <TableCell className="font-medium text-gray-900 whitespace-nowrap">
                              <Badge variant="outline">{entry.course_code}</Badge>
                            </TableCell>
                            <TableCell>
                              <div className="font-medium text-gray-900">{entry.course_name}</div>
                              {entry.department_name && (
                                <div className="text-xs text-gray-500">
                                  {entry.department_name}
                                  {entry.semester_number ? ` • Sem ${entry.semester_number}` : ''}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {entry.exam_date ? (
                                <span className="inline-flex items-center gap-1.5 text-gray-800">
                                  <CalendarIcon className="h-3.5 w-3.5 text-gray-400" />
                                  {formatDateDisplay(entry.exam_date)}
                                </span>
                              ) : (
                                <Badge variant="warning">Not scheduled</Badge>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {entry.exam_time ? (
                                <span className="inline-flex items-center gap-1.5 text-gray-800">
                                  <Clock className="h-3.5 w-3.5 text-gray-400" />
                                  {formatTimeDisplay(entry.exam_time)}
                                </span>
                              ) : (
                                <span className="text-gray-400 text-sm">Not set</span>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-gray-700">
                              {formatDuration(entry.duration_minutes)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {entry.hall_name ? (
                                <div>
                                  <span className="inline-flex items-center gap-1.5 font-medium text-gray-800">
                                    <MapPin className="h-3.5 w-3.5 text-gray-400" />
                                    {entry.hall_name}
                                  </span>
                                  {(entry.hall_code || entry.hall_building) && (
                                    <div className="text-xs text-gray-500 pl-5">
                                      {[entry.hall_code, entry.hall_building]
                                        .filter(Boolean)
                                        .join(' • ')}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-gray-400 text-sm">Unassigned</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              {isAdmin && (
                                <div className="inline-flex items-center justify-end gap-2">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openEditDialog(entry)}
                                  >
                                    <Pencil className="h-3.5 w-3.5 mr-1.5" />
                                    Edit Schedule
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-red-600 hover:text-red-700 hover:bg-red-50"
                                    onClick={() => setRemovingEntry(entry)}
                                    aria-label={`Remove ${entry.course_code}`}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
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
          ) : (
            <div className="space-y-6">
              {/* Visual Monthly Calendar */}
              <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-lg">
                      {MONTH_NAMES[calendarCursor.month]} {calendarCursor.year}
                    </CardTitle>
                    <CardDescription>
                      Click any scheduled course pill to update its date, time, or hall.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={handlePrevMonth}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleNextMonth}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <div className="min-w-[700px] border border-gray-200 rounded-lg overflow-hidden">
                      <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
                        {WEEKDAYS.map((dayName) => (
                          <div
                            key={dayName}
                            className="py-2.5 px-3 text-xs font-semibold uppercase tracking-wider text-gray-500 text-center border-r last:border-r-0 border-gray-200"
                          >
                            {dayName}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7">
                        {calendarDays.map((cell, idx) => {
                          const dayEntries = cell.isoDate
                            ? timetableByDate.get(cell.isoDate) || []
                            : [];
                          const hasExams = dayEntries.length > 0;

                          return (
                            <div
                              key={cell.isoDate || `empty-${idx}`}
                              className={`min-h-[115px] p-2 border-b border-r last:border-r-0 border-gray-200 ${
                                cell.day === null
                                  ? 'bg-gray-50/70'
                                  : hasExams
                                  ? 'bg-blue-50/30'
                                  : 'bg-white'
                              }`}
                            >
                              {cell.day !== null && (
                                <>
                                  <div className="flex items-center justify-between mb-1.5">
                                    <span
                                      className={`text-xs font-semibold ${
                                        hasExams
                                          ? 'inline-flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white'
                                          : 'text-gray-600'
                                      }`}
                                    >
                                      {cell.day}
                                    </span>
                                    {hasExams && (
                                      <span className="text-[11px] font-medium text-blue-700">
                                        {dayEntries.length} exam{dayEntries.length > 1 ? 's' : ''}
                                      </span>
                                    )}
                                  </div>

                                  <div className="space-y-1.5">
                                    {dayEntries.map((entry) => (
                                      <button
                                        key={entry.id}
                                        type="button"
                                        onClick={() => isAdmin && openEditDialog(entry)}
                                        className="w-full text-left rounded-md border border-blue-200 bg-white px-2 py-1.5 shadow-sm hover:border-blue-400 hover:bg-blue-50/50 transition-colors"
                                      >
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-xs font-semibold text-blue-800 truncate">
                                            {entry.course_code}
                                          </span>
                                          {entry.exam_time && (
                                            <span className="text-[10px] font-medium text-gray-500 shrink-0">
                                              {formatTimeDisplay(entry.exam_time)}
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-gray-700 truncate">
                                          {entry.course_name}
                                        </div>
                                        {entry.hall_name && (
                                          <div className="text-[10px] text-gray-500 truncate flex items-center gap-1 mt-0.5">
                                            <MapPin className="h-2.5 w-2.5 shrink-0" />
                                            {entry.hall_name}
                                          </div>
                                        )}
                                      </button>
                                    ))}
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Unscheduled Courses Section */}
              {unscheduledEntries.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Unscheduled Courses</CardTitle>
                    <CardDescription>
                      These courses are in the examination but do not have an exam date yet.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {unscheduledEntries.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-yellow-200 bg-yellow-50/50 p-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-gray-900">
                              {entry.course_code}
                            </div>
                            <div className="text-xs text-gray-600 truncate">
                              {entry.course_name}
                            </div>
                          </div>
                          {isAdmin && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openEditDialog(entry)}
                            >
                              Schedule
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </>
      )}

      {/* Edit Schedule Dialog */}
      <Dialog
        open={Boolean(editingEntry)}
        onClose={closeEditDialog}
        title={
          editingEntry
            ? `Edit Schedule — ${editingEntry.course_code}`
            : 'Edit Schedule'
        }
        description={
          editingEntry
            ? `Update exam date, time, duration, and hall for ${editingEntry.course_name}.`
            : undefined
        }
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {editError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{editError}</span>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="edit-exam-date">Exam Date</Label>
              <Input
                id="edit-exam-date"
                type="date"
                value={editForm.exam_date}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, exam_date: e.target.value }))
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-exam-time">Exam Time</Label>
              <Input
                id="edit-exam-time"
                type="time"
                value={editForm.exam_time}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, exam_time: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="edit-duration">Duration (minutes)</Label>
              <Input
                id="edit-duration"
                type="number"
                min={1}
                max={1440}
                value={editForm.duration_minutes}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, duration_minutes: e.target.value }))
                }
                placeholder="180"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-hall">Examination Hall</Label>
              <Select
                id="edit-hall"
                value={editForm.hall_id}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, hall_id: e.target.value }))
                }
                options={hallOptions}
                placeholder="No hall assigned"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={closeEditDialog}
              disabled={editSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={editSubmitting}>
              {editSubmitting && <Spinner className="h-4 w-4 mr-2 border-white" />}
              Save Schedule
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Course to Timetable Dialog */}
      <Dialog
        open={addDialogOpen}
        onClose={closeAddDialog}
        title="Add Course to Timetable"
        description={
          selectedExamDetails
            ? `Schedule a course for ${selectedExamDetails.name}.`
            : 'Select a course and assign its examination schedule.'
        }
      >
        <form onSubmit={handleAddSubmit} className="space-y-4">
          {addError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{addError}</span>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="add-course">Course *</Label>
            <Select
              id="add-course"
              value={addForm.course_id}
              onChange={(e) =>
                setAddForm((prev) => ({ ...prev, course_id: e.target.value }))
              }
              options={courseOptions}
              placeholder={
                courseOptions.length === 0
                  ? 'All active courses are already scheduled'
                  : 'Select a course...'
              }
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="add-exam-date">Exam Date</Label>
              <Input
                id="add-exam-date"
                type="date"
                value={addForm.exam_date}
                onChange={(e) =>
                  setAddForm((prev) => ({ ...prev, exam_date: e.target.value }))
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="add-exam-time">Exam Time</Label>
              <Input
                id="add-exam-time"
                type="time"
                value={addForm.exam_time}
                onChange={(e) =>
                  setAddForm((prev) => ({ ...prev, exam_time: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="add-duration">Duration (minutes)</Label>
              <Input
                id="add-duration"
                type="number"
                min={1}
                max={1440}
                value={addForm.duration_minutes}
                onChange={(e) =>
                  setAddForm((prev) => ({ ...prev, duration_minutes: e.target.value }))
                }
                placeholder="180"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="add-hall">Examination Hall</Label>
              <Select
                id="add-hall"
                value={addForm.hall_id}
                onChange={(e) =>
                  setAddForm((prev) => ({ ...prev, hall_id: e.target.value }))
                }
                options={hallOptions}
                placeholder="No hall assigned"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={closeAddDialog}
              disabled={addSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={addSubmitting || courseOptions.length === 0}>
              {addSubmitting && <Spinner className="h-4 w-4 mr-2 border-white" />}
              Add Course
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Confirm Remove Course Dialog */}
      <ConfirmDialog
        open={Boolean(removingEntry)}
        onClose={() => !removeSubmitting && setRemovingEntry(null)}
        onConfirm={handleConfirmRemove}
        title="Remove Course from Timetable"
        description={
          removingEntry
            ? `Are you sure you want to remove ${removingEntry.course_code} (${removingEntry.course_name}) from this examination timetable?`
            : ''
        }
        confirmText="Remove Course"
        variant="destructive"
        loading={removeSubmitting}
      />
    </div>
  );
}
