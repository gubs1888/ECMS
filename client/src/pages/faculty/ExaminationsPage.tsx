import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BookOpen,
  Calendar,
  Clock,
  MapPin,
  AlertCircle,
  RefreshCw,
  CalendarDays,
  Eye,
  Building2,
  CheckCircle2,
  GraduationCap,
} from 'lucide-react';
import {
  Button,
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
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type ExamStatus =
  | 'draft'
  | 'registration_open'
  | 'registration_closed'
  | 'ongoing'
  | 'completed'
  | 'results_published'
  | string;

interface Examination {
  id: number;
  name: string;
  examination_type_id: number | null;
  examination_type_name?: string | null;
  academic_session_id: number;
  academic_session_name?: string | null;
  academic_session_start_date?: string | null;
  academic_session_end_date?: string | null;
  academic_session_is_current?: number;
  semester_id: number | null;
  semester_name?: string | null;
  semester_number?: number | null;
  department_id: number | null;
  department_name?: string | null;
  department_code?: string | null;
  start_date: string | null;
  end_date: string | null;
  registration_start_date?: string | null;
  registration_end_date?: string | null;
  status: ExamStatus;
  course_count?: number;
  is_active?: number;
  created_at?: string;
  updated_at?: string;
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

interface ExamWithTimetable {
  examination: Examination;
  timetable: TimetableEntry[];
  timetableError?: string | null;
}

interface ScheduleRow {
  rowKey: string;
  examination: Examination;
  entry: TimetableEntry | null;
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

const ITEMS_PER_PAGE = 10;

const EXAM_STATUS_META: Record<
  string,
  {
    label: string;
    variant: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning';
  }
> = {
  draft: { label: 'Draft', variant: 'secondary' },
  registration_open: { label: 'Registration Open', variant: 'success' },
  registration_closed: { label: 'Registration Closed', variant: 'warning' },
  ongoing: { label: 'Ongoing', variant: 'default' },
  completed: { label: 'Completed', variant: 'outline' },
  results_published: { label: 'Results Published', variant: 'success' },
};

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'registration_open', label: 'Registration Open' },
  { value: 'registration_closed', label: 'Registration Closed' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'completed', label: 'Completed' },
  { value: 'results_published', label: 'Results Published' },
];

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosErrorShape;
  const data = axiosErr?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors
      .map((item) => (item.field ? `${item.field}: ${item.message}` : item.message))
      .join('; ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosErr?.message) return axiosErr.message;
  return fallback;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isUpcomingDate(dateStr: string | null, todayIso: string): boolean {
  if (!dateStr) return false;
  const normalized = dateStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return false;
  return normalized >= todayIso;
}

function formatDateDisplay(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Not scheduled';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return dateStr;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatTimeDisplay(timeStr: string | null | undefined): string {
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

function formatDuration(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} mins`;
  if (mins === 0) return `${hrs} hr${hrs > 1 ? 's' : ''}`;
  return `${hrs}h ${mins}m`;
}

function formatStatusLabel(status: string): string {
  if (EXAM_STATUS_META[status]) {
    return EXAM_STATUS_META[status].label;
  }
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function getStatusVariant(
  status: string
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  return EXAM_STATUS_META[status]?.variant ?? 'secondary';
}

function formatHallDisplay(entry: TimetableEntry): { primary: string; secondary: string | null } {
  if (!entry.hall_name && !entry.hall_code) {
    return { primary: 'TBA', secondary: null };
  }
  const primary = entry.hall_code
    ? `${entry.hall_name || 'Hall'} (${entry.hall_code})`
    : entry.hall_name || 'TBA';
  const details: string[] = [];
  if (entry.hall_building) details.push(entry.hall_building);
  if (entry.hall_floor) details.push(`Floor ${entry.hall_floor}`);
  return {
    primary,
    secondary: details.length > 0 ? details.join(' • ') : null,
  };
}

export default function ExaminationsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [examBundles, setExamBundles] = useState<ExamWithTimetable[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewTab, setViewTab] = useState<'schedule' | 'cards'>('schedule');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // Timetable modal state
  const [timetableOpen, setTimetableOpen] = useState(false);
  const [selectedExam, setSelectedExam] = useState<Examination | null>(null);
  const [modalTimetable, setModalTimetable] = useState<TimetableEntry[]>([]);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const fetchExaminations = useCallback(
    async (isManualRefresh = false, activeStatusFilter = '') => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params: Record<string, string> = {};
        if (activeStatusFilter) {
          params.status = activeStatusFilter;
        }

        const res = await api.get<{ examinations: Examination[] }>('/examinations', {
          params,
        });
        const examinations = Array.isArray(res.data?.examinations)
          ? res.data.examinations
          : [];

        if (examinations.length === 0) {
          setExamBundles([]);
          return;
        }

        const timetableResults = await Promise.allSettled(
          examinations.map(async (exam) => {
            const ttRes = await api.get<{
              examination?: Examination;
              timetable?: TimetableEntry[];
            }>(`/examinations/${exam.id}/timetable`);
            return {
              examination: {
                ...exam,
                ...(ttRes.data?.examination || {}),
              },
              timetable: Array.isArray(ttRes.data?.timetable)
                ? ttRes.data.timetable
                : [],
              timetableError: null,
            } as ExamWithTimetable;
          })
        );

        const bundles: ExamWithTimetable[] = timetableResults.map((result, idx) => {
          const exam = examinations[idx];
          if (result.status === 'fulfilled') {
            return result.value;
          }
          return {
            examination: exam,
            timetable: [],
            timetableError: extractApiError(
              result.reason,
              `Failed to load schedule for ${exam.name}.`
            ),
          };
        });

        setExamBundles(bundles);

        if (isManualRefresh) {
          toast({
            title: 'Examinations refreshed',
            description: 'Latest assigned examinations and timetables loaded.',
            variant: 'success',
          });
        }
      } catch (err) {
        const msg = extractApiError(err, 'Failed to load your assigned examinations.');
        setError(msg);
        if (isManualRefresh) {
          toast({
            title: 'Refresh failed',
            description: msg,
            variant: 'destructive',
          });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    if (user) {
      fetchExaminations(false, statusFilter);
    }
  }, [user, statusFilter, fetchExaminations]);

  const handleOpenTimetable = useCallback(
    async (exam: Examination, cachedEntries?: TimetableEntry[]) => {
      setSelectedExam(exam);
      setModalTimetable(cachedEntries || []);
      setModalError(null);
      setTimetableOpen(true);
      setModalLoading(true);

      try {
        const res = await api.get<{
          examination?: Examination;
          timetable?: TimetableEntry[];
        }>(`/examinations/${exam.id}/timetable`);
        if (res.data?.examination) {
          setSelectedExam((prev) => ({
            ...(prev || exam),
            ...res.data.examination,
          }));
        }
        setModalTimetable(Array.isArray(res.data?.timetable) ? res.data.timetable : []);
      } catch (err) {
        const msg = extractApiError(err, 'Failed to load examination timetable.');
        setModalError(msg);
        toast({
          title: 'Could not load timetable',
          description: msg,
          variant: 'destructive',
        });
      } finally {
        setModalLoading(false);
      }
    },
    [toast]
  );

  const handleCloseTimetable = () => {
    setTimetableOpen(false);
    setModalError(null);
  };

  // Build flattened schedule rows so every assigned exam & scheduled course appears in the main table
  const allScheduleRows = useMemo<ScheduleRow[]>(() => {
    const rows: ScheduleRow[] = [];
    for (const bundle of examBundles) {
      if (bundle.timetable.length === 0) {
        rows.push({
          rowKey: `exam-${bundle.examination.id}-empty`,
          examination: bundle.examination,
          entry: null,
        });
      } else {
        for (const entry of bundle.timetable) {
          rows.push({
            rowKey: `exam-${bundle.examination.id}-course-${entry.course_id}-${entry.id}`,
            examination: bundle.examination,
            entry,
          });
        }
      }
    }
    return rows;
  }, [examBundles]);

  const filteredScheduleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allScheduleRows;
    return allScheduleRows.filter(({ examination, entry }) => {
      const examMatch =
        examination.name.toLowerCase().includes(q) ||
        (examination.examination_type_name &&
          examination.examination_type_name.toLowerCase().includes(q)) ||
        (examination.academic_session_name &&
          examination.academic_session_name.toLowerCase().includes(q)) ||
        (examination.department_name &&
          examination.department_name.toLowerCase().includes(q)) ||
        formatStatusLabel(examination.status).toLowerCase().includes(q);

      if (examMatch) return true;
      if (!entry) return false;

      return (
        entry.course_code.toLowerCase().includes(q) ||
        entry.course_name.toLowerCase().includes(q) ||
        (entry.hall_name && entry.hall_name.toLowerCase().includes(q)) ||
        (entry.hall_code && entry.hall_code.toLowerCase().includes(q)) ||
        (entry.hall_building && entry.hall_building.toLowerCase().includes(q)) ||
        (entry.exam_date && entry.exam_date.toLowerCase().includes(q))
      );
    });
  }, [allScheduleRows, searchQuery]);

  const filteredBundles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return examBundles;
    return examBundles.filter(({ examination, timetable }) => {
      const examMatch =
        examination.name.toLowerCase().includes(q) ||
        (examination.examination_type_name &&
          examination.examination_type_name.toLowerCase().includes(q)) ||
        (examination.academic_session_name &&
          examination.academic_session_name.toLowerCase().includes(q)) ||
        (examination.department_name &&
          examination.department_name.toLowerCase().includes(q)) ||
        formatStatusLabel(examination.status).toLowerCase().includes(q);

      if (examMatch) return true;

      return timetable.some(
        (entry) =>
          entry.course_code.toLowerCase().includes(q) ||
          entry.course_name.toLowerCase().includes(q) ||
          (entry.hall_name && entry.hall_name.toLowerCase().includes(q)) ||
          (entry.hall_code && entry.hall_code.toLowerCase().includes(q))
      );
    });
  }, [examBundles, searchQuery]);

  const stats = useMemo(() => {
    const totalExams = examBundles.length;
    const allEntries = examBundles.flatMap((b) => b.timetable);
    const totalCourses = allEntries.length;
    const upcomingCount = allEntries.filter((e) =>
      isUpcomingDate(e.exam_date, todayIso)
    ).length;
    const activeCount = examBundles.filter(
      (b) =>
        b.examination.status === 'ongoing' ||
        b.examination.status === 'registration_open'
    ).length;

    return { totalExams, totalCourses, upcomingCount, activeCount };
  }, [examBundles, todayIso]);

  const activeItems = viewTab === 'schedule' ? filteredScheduleRows : filteredBundles;
  const totalPages = Math.max(1, Math.ceil(activeItems.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedScheduleRows = useMemo(() => {
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredScheduleRows.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredScheduleRows, safePage]);

  const paginatedBundles = useMemo(() => {
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredBundles.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredBundles, safePage]);

  const handleTabChange = (tabId: string) => {
    setViewTab(tabId === 'cards' ? 'cards' : 'schedule');
    setCurrentPage(1);
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setStatusFilter('');
    setCurrentPage(1);
  };

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            My Examinations
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            View examinations linked to your assigned courses, schedules, hall allocations,
            and full timetables.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => fetchExaminations(true, statusFilter)}
          disabled={refreshing}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      {/* Error Alert */}
      {error && (
        <Alert variant="destructive" className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">Unable to load examinations</p>
              <p className="text-xs mt-1">{error}</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchExaminations(false, statusFilter)}
          >
            Retry
          </Button>
        </Alert>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Assigned Examinations"
          value={stats.totalExams}
          icon={<BookOpen className="h-6 w-6 text-blue-600" />}
          description="Examinations with your courses"
        />
        <StatCard
          title="Scheduled Papers"
          value={stats.totalCourses}
          icon={<CalendarDays className="h-6 w-6 text-indigo-600" />}
          description="Total timetable entries"
        />
        <StatCard
          title="Upcoming Papers"
          value={stats.upcomingCount}
          icon={<Clock className="h-6 w-6 text-amber-600" />}
          description="Scheduled today or later"
        />
        <StatCard
          title="Active Examinations"
          value={stats.activeCount}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
          description="Open registration or ongoing"
        />
      </div>

      {/* Filters & View Tabs */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="w-full md:max-w-sm">
              <SearchInput
                value={searchQuery}
                onChange={(val) => {
                  setSearchQuery(val);
                  setCurrentPage(1);
                }}
                placeholder="Search by exam name, course, hall, or date..."
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="w-full sm:w-52">
                <Select
                  aria-label="Filter by examination status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  options={STATUS_FILTER_OPTIONS}
                />
              </div>
              {(searchQuery || statusFilter) && (
                <Button variant="ghost" size="sm" onClick={handleClearFilters}>
                  Clear Filters
                </Button>
              )}
            </div>
          </div>

          <Tabs
            tabs={[
              {
                id: 'schedule',
                label: 'Schedule Table',
                count: filteredScheduleRows.length,
              },
              {
                id: 'cards',
                label: 'By Examination',
                count: filteredBundles.length,
              },
            ]}
            activeTab={viewTab}
            onChange={handleTabChange}
          />
        </CardContent>
      </Card>

      {/* Main Content */}
      {!error && examBundles.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<GraduationCap className="h-12 w-12" />}
              title={
                statusFilter
                  ? 'No examinations match this status'
                  : 'No assigned examinations found'
              }
              description={
                statusFilter
                  ? 'Try selecting a different status filter or view all examinations.'
                  : 'You do not have any examinations associated with your assigned courses in the current academic sessions yet.'
              }
              action={
                statusFilter ? (
                  <Button variant="outline" onClick={handleClearFilters}>
                    Show All Examinations
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : activeItems.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<BookOpen className="h-10 w-10" />}
              title="No matching examinations"
              description="No examinations or scheduled courses match your current search or filter."
              action={
                <Button variant="outline" size="sm" onClick={handleClearFilters}>
                  Clear Filters
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : viewTab === 'schedule' ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Examination Schedule</CardTitle>
            <CardDescription>
              Showing {filteredScheduleRows.length} scheduled item
              {filteredScheduleRows.length === 1 ? '' : 's'} across{' '}
              {examBundles.length} assigned examination
              {examBundles.length === 1 ? '' : 's'}.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Exam Name</TableHead>
                  <TableHead>Course</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>Hall</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Timetable</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedScheduleRows.map(({ rowKey, examination, entry }) => {
                  const hall = entry ? formatHallDisplay(entry) : null;
                  return (
                    <TableRow key={rowKey}>
                      <TableCell>
                        <div className="font-medium text-gray-900">
                          {examination.name}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5">
                          {[
                            examination.examination_type_name,
                            examination.academic_session_name,
                          ]
                            .filter(Boolean)
                            .join(' • ') || 'Examination'}
                        </div>
                      </TableCell>
                      <TableCell>
                        {entry ? (
                          <div>
                            <div className="font-medium text-gray-900">
                              {entry.course_code} — {entry.course_name}
                            </div>
                            <div className="text-xs text-gray-500 mt-0.5">
                              {[
                                entry.department_code || entry.department_name,
                                entry.semester_number
                                  ? `Sem ${entry.semester_number}`
                                  : null,
                                entry.credits ? `${entry.credits} Credits` : null,
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">
                            No courses scheduled yet
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {entry ? (
                          <div className="flex items-center gap-1.5 text-sm text-gray-700">
                            <Calendar className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                            <span>{formatDateDisplay(entry.exam_date)}</span>
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {entry ? (
                          <div>
                            <div className="flex items-center gap-1.5 text-sm text-gray-700">
                              <Clock className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                              <span>{formatTimeDisplay(entry.exam_time)}</span>
                            </div>
                            {entry.duration_minutes ? (
                              <div className="text-xs text-gray-500 ml-5">
                                {formatDuration(entry.duration_minutes)}
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {entry && hall ? (
                          <div>
                            <div className="flex items-center gap-1.5 text-sm text-gray-700">
                              <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                              <span>{hall.primary}</span>
                            </div>
                            {hall.secondary && (
                              <div className="text-xs text-gray-500 ml-5">
                                {hall.secondary}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge variant={getStatusVariant(examination.status)}>
                          {formatStatusLabel(examination.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            handleOpenTimetable(
                              examination,
                              examBundles.find((b) => b.examination.id === examination.id)
                                ?.timetable
                            )
                          }
                        >
                          <Eye className="h-3.5 w-3.5 mr-1.5" />
                          View Timetable
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <div className="px-4 pb-4">
              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {paginatedBundles.map(({ examination, timetable, timetableError }) => (
              <Card key={examination.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-lg text-gray-900">
                        {examination.name}
                      </CardTitle>
                      <CardDescription className="mt-1">
                        {[
                          examination.examination_type_name,
                          examination.academic_session_name,
                          examination.semester_name,
                        ]
                          .filter(Boolean)
                          .join(' • ') || 'Examination details'}
                      </CardDescription>
                    </div>
                    <Badge variant={getStatusVariant(examination.status)}>
                      {formatStatusLabel(examination.status)}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 rounded-md bg-gray-50 p-3 text-sm">
                    <div>
                      <p className="text-xs font-medium text-gray-500">Exam Window</p>
                      <p className="mt-0.5 text-gray-800">
                        {examination.start_date || examination.end_date
                          ? `${formatDateDisplay(examination.start_date)} — ${formatDateDisplay(examination.end_date)}`
                          : 'Dates TBA'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-gray-500">Department</p>
                      <p className="mt-0.5 text-gray-800">
                        {examination.department_name || 'All Departments'}
                      </p>
                    </div>
                  </div>

                  {timetableError ? (
                    <Alert variant="warning">{timetableError}</Alert>
                  ) : timetable.length === 0 ? (
                    <p className="text-sm text-gray-500 italic">
                      No courses have been scheduled in this examination timetable yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Scheduled Courses ({timetable.length})
                      </p>
                      <div className="divide-y divide-gray-100 rounded-md border border-gray-200">
                        {timetable.slice(0, 3).map((item) => {
                          const hall = formatHallDisplay(item);
                          return (
                            <div
                              key={item.id}
                              className="flex flex-col gap-1 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0">
                                <span className="font-medium text-gray-900">
                                  {item.course_code}
                                </span>{' '}
                                <span className="text-gray-600">{item.course_name}</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 shrink-0">
                                <span>{formatDateDisplay(item.exam_date)}</span>
                                <span>{formatTimeDisplay(item.exam_time)}</span>
                                <span>{hall.primary}</span>
                              </div>
                            </div>
                          );
                        })}
                        {timetable.length > 3 && (
                          <div className="bg-gray-50 px-3 py-1.5 text-xs text-gray-500">
                            +{timetable.length - 3} more course
                            {timetable.length - 3 === 1 ? '' : 's'} in timetable
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                    <span className="text-xs text-gray-500">
                      {examination.course_count ?? timetable.length} total course
                      {(examination.course_count ?? timetable.length) === 1 ? '' : 's'}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenTimetable(examination, timetable)}
                    >
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                      View Timetable
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* Examination Timetable Dialog */}
      <Dialog
        open={timetableOpen}
        onClose={handleCloseTimetable}
        title={selectedExam ? `${selectedExam.name} — Timetable` : 'Examination Timetable'}
        description={
          selectedExam
            ? [
                selectedExam.examination_type_name,
                selectedExam.academic_session_name,
                selectedExam.semester_name,
              ]
                .filter(Boolean)
                .join(' • ') || 'Full examination schedule'
            : undefined
        }
        className="max-w-4xl"
      >
        <div className="space-y-4">
          {selectedExam && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-4 text-gray-600">
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-gray-400" />
                  {selectedExam.start_date || selectedExam.end_date
                    ? `${formatDateDisplay(selectedExam.start_date)} — ${formatDateDisplay(selectedExam.end_date)}`
                    : 'Exam dates TBA'}
                </span>
                {selectedExam.department_name && (
                  <span className="flex items-center gap-1.5">
                    <Building2 className="h-4 w-4 text-gray-400" />
                    {selectedExam.department_name}
                  </span>
                )}
              </div>
              <Badge variant={getStatusVariant(selectedExam.status)}>
                {formatStatusLabel(selectedExam.status)}
              </Badge>
            </div>
          )}

          {modalError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{modalError}</span>
            </Alert>
          )}

          {modalLoading ? (
            <div className="flex items-center justify-center py-10">
              <Spinner className="h-7 w-7" />
              <span className="ml-3 text-sm text-gray-500">Loading timetable...</span>
            </div>
          ) : modalTimetable.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="h-10 w-10" />}
              title="No timetable entries available"
              description="No courses have been scheduled for this examination yet."
            />
          ) : (
            <div className="rounded-md border border-gray-200 overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Course</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Time &amp; Duration</TableHead>
                    <TableHead>Hall</TableHead>
                    <TableHead className="text-right">Marks (Max / Pass)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {modalTimetable.map((item) => {
                    const hall = formatHallDisplay(item);
                    return (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="font-medium text-gray-900">
                            {item.course_code} — {item.course_name}
                          </div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            {[
                              item.department_name,
                              item.semester_number
                                ? `Semester ${item.semester_number}`
                                : null,
                              item.credits ? `${item.credits} Credits` : null,
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDateDisplay(item.exam_date)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div>{formatTimeDisplay(item.exam_time)}</div>
                          {item.duration_minutes ? (
                            <div className="text-xs text-gray-500">
                              {formatDuration(item.duration_minutes)}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <div>{hall.primary}</div>
                          {hall.secondary && (
                            <div className="text-xs text-gray-500">{hall.secondary}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap text-gray-700">
                          {item.max_marks !== null && item.max_marks !== undefined
                            ? `${item.max_marks} / ${item.passing_marks ?? '—'}`
                            : '—'}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button variant="outline" onClick={handleCloseTimetable}>
              Close
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
