import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  BookOpen,
  AlertCircle,
  RefreshCw,
  CalendarCheck,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
  Badge,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Alert,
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

interface Registration {
  id: number;
  registration_number: string;
  student_id: number;
  examination_id: number;
  registration_status: 'pending' | 'confirmed' | 'cancelled' | 'rejected' | string;
  payment_status: string;
  examination_name: string;
  examination_status: string;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  course_count?: number;
}

interface ExaminationSummary {
  id: number;
  name: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  department_name?: string | null;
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

interface ExamTimetableBundle {
  registration: Registration;
  examination: ExaminationSummary;
  timetable: TimetableEntry[];
  error?: string | null;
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

function isTodayDate(dateStr: string | null, todayIso: string): boolean {
  if (!dateStr) return false;
  return dateStr.trim().slice(0, 10) === todayIso;
}

function formatDateDisplay(dateStr: string | null): string {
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

function formatDuration(minutes: number | null): string {
  if (!minutes || minutes <= 0) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} mins`;
  if (mins === 0) return `${hrs} hr${hrs > 1 ? 's' : ''}`;
  return `${hrs}h ${mins}m`;
}

function formatStatusLabel(status: string): string {
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function getRegistrationBadgeVariant(
  status: string
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch (status) {
    case 'confirmed':
      return 'success';
    case 'pending':
      return 'warning';
    case 'cancelled':
    case 'rejected':
      return 'destructive';
    default:
      return 'secondary';
  }
}

export default function TimetablePage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [examBundles, setExamBundles] = useState<ExamTimetableBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [upcomingOnly, setUpcomingOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const fetchStudentTimetables = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const regRes = await api.get<{ registrations: Registration[] }>('/registrations');
        const allRegistrations = regRes.data.registrations || [];

        // Keep active (non-cancelled, non-rejected) registrations and deduplicate by examination_id
        const activeByExam = new Map<number, Registration>();
        for (const reg of allRegistrations) {
          if (
            reg.registration_status === 'cancelled' ||
            reg.registration_status === 'rejected'
          ) {
            continue;
          }
          const existing = activeByExam.get(reg.examination_id);
          if (!existing || reg.registration_status === 'confirmed') {
            activeByExam.set(reg.examination_id, reg);
          }
        }

        const uniqueRegistrations = Array.from(activeByExam.values());

        if (uniqueRegistrations.length === 0) {
          setExamBundles([]);
          setActiveTab('all');
          return;
        }

        const results = await Promise.allSettled(
          uniqueRegistrations.map(async (reg) => {
            const ttRes = await api.get<{
              examination: ExaminationSummary;
              timetable: TimetableEntry[];
            }>(`/examinations/${reg.examination_id}/timetable`);

            return {
              registration: reg,
              examination: ttRes.data.examination || {
                id: reg.examination_id,
                name: reg.examination_name,
                status: reg.examination_status,
                start_date: null,
                end_date: null,
                examination_type_name: reg.examination_type_name,
                academic_session_name: reg.academic_session_name,
              },
              timetable: ttRes.data.timetable || [],
              error: null,
            } as ExamTimetableBundle;
          })
        );

        const bundles: ExamTimetableBundle[] = results.map((result, idx) => {
          const reg = uniqueRegistrations[idx];
          if (result.status === 'fulfilled') {
            return result.value;
          }
          return {
            registration: reg,
            examination: {
              id: reg.examination_id,
              name: reg.examination_name,
              status: reg.examination_status,
              start_date: null,
              end_date: null,
              examination_type_name: reg.examination_type_name,
              academic_session_name: reg.academic_session_name,
            },
            timetable: [],
            error: extractApiError(
              result.reason,
              `Failed to load timetable for ${reg.examination_name}.`
            ),
          };
        });

        setExamBundles(bundles);
        setActiveTab((prev) => {
          if (bundles.length === 1) {
            return String(bundles[0].examination.id);
          }
          if (
            prev !== 'all' &&
            bundles.some((b) => String(b.examination.id) === prev)
          ) {
            return prev;
          }
          return 'all';
        });

        if (isManualRefresh) {
          toast({
            title: 'Timetable updated',
            description: 'Latest examination schedules loaded.',
            variant: 'success',
          });
        }
      } catch (err) {
        const msg = extractApiError(err, 'Failed to load your examination registrations.');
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
      fetchStudentTimetables(false);
    }
  }, [user, fetchStudentTimetables]);

  const filterEntries = useCallback(
    (entries: TimetableEntry[]) => {
      const q = searchQuery.trim().toLowerCase();
      return entries.filter((entry) => {
        if (upcomingOnly && !isUpcomingDate(entry.exam_date, todayIso)) {
          return false;
        }
        if (!q) return true;
        return (
          entry.course_code.toLowerCase().includes(q) ||
          entry.course_name.toLowerCase().includes(q) ||
          (entry.hall_name && entry.hall_name.toLowerCase().includes(q)) ||
          (entry.hall_code && entry.hall_code.toLowerCase().includes(q)) ||
          (entry.hall_building && entry.hall_building.toLowerCase().includes(q)) ||
          (entry.exam_date && entry.exam_date.toLowerCase().includes(q))
        );
      });
    },
    [searchQuery, upcomingOnly, todayIso]
  );

  const stats = useMemo(() => {
    const allEntries = examBundles.flatMap((b) => b.timetable);
    const totalCourses = allEntries.length;
    const upcomingEntries = allEntries.filter((e) =>
      isUpcomingDate(e.exam_date, todayIso)
    );
    const sortedUpcomingDates = upcomingEntries
      .map((e) => e.exam_date)
      .filter((d): d is string => Boolean(d))
      .sort();

    return {
      registeredExams: examBundles.length,
      totalCourses,
      upcomingCount: upcomingEntries.length,
      nextExamDate: sortedUpcomingDates[0] || null,
    };
  }, [examBundles, todayIso]);

  const visibleBundles = useMemo(() => {
    if (examBundles.length <= 1 || activeTab === 'all') {
      return examBundles;
    }
    return examBundles.filter((b) => String(b.examination.id) === activeTab);
  }, [examBundles, activeTab]);

  const tabs = useMemo(() => {
    if (examBundles.length <= 1) return [];
    const totalCount = examBundles.reduce((sum, b) => sum + b.timetable.length, 0);
    return [
      { id: 'all', label: 'All Registered Exams', count: totalCount },
      ...examBundles.map((b) => ({
        id: String(b.examination.id),
        label: b.examination.name,
        count: b.timetable.length,
      })),
    ];
  }, [examBundles]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    setCurrentPage(1);
  };

  const renderTimetableTable = (entries: TimetableEntry[], paginate: boolean) => {
    const filtered = filterEntries(entries);

    if (entries.length === 0) {
      return (
        <EmptyState
          icon={<BookOpen className="h-10 w-10" />}
          title="No timetable data available"
          description="The schedule for this examination has not been published yet. Please check back later."
        />
      );
    }

    if (filtered.length === 0) {
      return (
        <EmptyState
          icon={<BookOpen className="h-10 w-10" />}
          title="No matching exam papers"
          description="No courses match your current search or filter criteria."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setUpcomingOnly(false);
                setCurrentPage(1);
              }}
            >
              Clear Filters
            </Button>
          }
        />
      );
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
    const safePage = Math.min(currentPage, totalPages);
    const displayRows = paginate
      ? filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)
      : filtered;

    return (
      <>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Course Code</TableHead>
              <TableHead>Course Name</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Time</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Hall</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayRows.map((entry) => {
              const upcoming = isUpcomingDate(entry.exam_date, todayIso);
              const isToday = isTodayDate(entry.exam_date, todayIso);
              const isPast = Boolean(entry.exam_date && !upcoming);

              return (
                <TableRow
                  key={`${entry.examination_id}-${entry.id}`}
                  className={
                    isToday
                      ? 'bg-amber-50/70 hover:bg-amber-50'
                      : upcoming
                        ? 'bg-blue-50/50 hover:bg-blue-50/80'
                        : isPast
                          ? 'opacity-80'
                          : undefined
                  }
                >
                  <TableCell className="font-medium whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Badge variant={upcoming ? 'default' : 'outline'}>
                        {entry.course_code}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-gray-900">{entry.course_name}</div>
                    {(entry.department_name || entry.semester_number) && (
                      <div className="text-xs text-gray-500">
                        {[
                          entry.department_name,
                          entry.semester_number ? `Sem ${entry.semester_number}` : null,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {entry.exam_date ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            upcoming ? 'font-medium text-gray-900' : 'text-gray-600'
                          }`}
                        >
                          <CalendarIcon
                            className={`h-3.5 w-3.5 ${
                              isToday
                                ? 'text-amber-600'
                                : upcoming
                                  ? 'text-blue-600'
                                  : 'text-gray-400'
                            }`}
                          />
                          {formatDateDisplay(entry.exam_date)}
                        </span>
                        {isToday ? (
                          <Badge variant="warning">Today</Badge>
                        ) : upcoming ? (
                          <Badge variant="success">Upcoming</Badge>
                        ) : (
                          <Badge variant="secondary">Completed</Badge>
                        )}
                      </div>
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
                        {(entry.hall_code || entry.hall_building || entry.hall_floor) && (
                          <div className="text-xs text-gray-500 pl-5">
                            {[entry.hall_code, entry.hall_building, entry.hall_floor]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-gray-400 text-sm">To be announced</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        {paginate && (
          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
          />
        )}
      </>
    );
  };

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Examination Timetable</h1>
          <p className="text-sm text-gray-500 mt-1">
            View dates, times, durations, and hall assignments for your registered examinations.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => fetchStudentTimetables(true)}
          disabled={refreshing}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Top-level Error */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchStudentTimetables(false)}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Empty state if student has no active registrations */}
      {!error && examBundles.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={<CalendarIcon className="h-12 w-12" />}
              title="No registered examinations found"
              description="You do not have any active examination registrations yet. Register for an upcoming examination to view its timetable here."
              action={
                <Link to="/student/registration">
                  <Button>Go to Exam Registration</Button>
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : examBundles.length > 0 ? (
        <>
          {/* Summary Stats */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Registered Exams"
              value={stats.registeredExams}
              icon={<Building2 className="h-6 w-6 text-blue-600" />}
              description="Active registrations"
            />
            <StatCard
              title="Total Papers"
              value={stats.totalCourses}
              icon={<BookOpen className="h-6 w-6 text-indigo-600" />}
              description="Across registered exams"
            />
            <StatCard
              title="Upcoming Papers"
              value={stats.upcomingCount}
              icon={<CalendarCheck className="h-6 w-6 text-green-600" />}
              description="Scheduled today or later"
            />
            <StatCard
              title="Next Exam Date"
              value={
                stats.nextExamDate ? formatDateDisplay(stats.nextExamDate) : 'None'
              }
              icon={<CheckCircle2 className="h-6 w-6 text-amber-600" />}
              description={
                stats.nextExamDate
                  ? isTodayDate(stats.nextExamDate, todayIso)
                    ? 'Scheduled for today'
                    : 'Earliest upcoming paper'
                  : 'No upcoming dates'
              }
            />
          </div>

          {/* Search & Filter Controls */}
          <Card>
            <CardContent className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="w-full sm:w-80">
                  <SearchInput
                    value={searchQuery}
                    onChange={(val) => {
                      setSearchQuery(val);
                      setCurrentPage(1);
                    }}
                    placeholder="Search course code, name, hall, date..."
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant={upcomingOnly ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      setUpcomingOnly((prev) => !prev);
                      setCurrentPage(1);
                    }}
                  >
                    <CalendarCheck className="h-4 w-4 mr-1.5" />
                    {upcomingOnly ? 'Showing Upcoming Only' : 'Upcoming Only'}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Tabs when registered for multiple exams */}
          {tabs.length > 0 && (
            <Tabs tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />
          )}

          {/* Exam Timetable Sections */}
          <div className="space-y-6">
            {visibleBundles.map((bundle) => {
              const upcomingInExam = bundle.timetable.filter((item) =>
                isUpcomingDate(item.exam_date, todayIso)
              ).length;

              return (
                <Card key={bundle.examination.id}>
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-lg">
                          {bundle.examination.name}
                        </CardTitle>
                        <Badge
                          variant={getRegistrationBadgeVariant(
                            bundle.registration.registration_status
                          )}
                        >
                          Registration:{' '}
                          {formatStatusLabel(bundle.registration.registration_status)}
                        </Badge>
                        {upcomingInExam > 0 && (
                          <Badge variant="success">
                            {upcomingInExam} Upcoming
                          </Badge>
                        )}
                      </div>
                      <CardDescription className="mt-1">
                        {[
                          bundle.examination.examination_type_name,
                          bundle.examination.academic_session_name,
                          bundle.examination.semester_name,
                          bundle.examination.department_name,
                          bundle.registration.registration_number
                            ? `Reg #${bundle.registration.registration_number}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </CardDescription>
                    </div>

                    {(bundle.examination.start_date || bundle.examination.end_date) && (
                      <div className="text-xs text-gray-500 flex items-center gap-1.5 whitespace-nowrap">
                        <CalendarIcon className="h-3.5 w-3.5 text-gray-400" />
                        <span>
                          {formatDateDisplay(bundle.examination.start_date)} –{' '}
                          {formatDateDisplay(bundle.examination.end_date)}
                        </span>
                      </div>
                    )}
                  </CardHeader>

                  <CardContent>
                    {bundle.error ? (
                      <Alert variant="destructive" className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{bundle.error}</span>
                      </Alert>
                    ) : (
                      renderTimetableTable(
                        bundle.timetable,
                        visibleBundles.length === 1
                      )
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}
