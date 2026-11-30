import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Armchair,
  Calendar,
  Building2,
  BookOpen,
  MapPin,
  Hash,
  Rows3,
  RefreshCw,
  AlertCircle,
  LayoutGrid,
  Table as TableIcon,
  FileText,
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
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  Tabs,
  useToast,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface StudentSeatingItem {
  allocation_id: number;
  seating_plan_id: number;
  student_id: number;
  seat_number: string | null;
  row_number: string | null;
  examination_id: number;
  examination_name: string;
  course_id: number | null;
  course_name: string | null;
  course_code: string | null;
  exam_date: string;
  notes: string | null;
  status: string;
  hall_id: number;
  hall_name: string;
  hall_code: string;
  building: string | null;
  floor: string | null;
}

interface MySeatingResponse {
  seating: StudentSeatingItem[];
}

interface ExamOption {
  value: string;
  label: string;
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

function extractApiError(err: unknown, fallback: string): string {
  const axiosError = err as {
    response?: { data?: ApiErrorPayload };
    message?: string;
  };
  const data = axiosError?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors
      .map((e) => (e.field ? `${e.field}: ${e.message}` : e.message))
      .join(', ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosError?.message) return axiosError.message;
  return fallback;
}

function formatExamDate(dateStr: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getLocalIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getExamTimingBadge(examDate: string): {
  label: string;
  variant: 'default' | 'success' | 'secondary' | 'warning';
} {
  const today = getLocalIsoDate();
  const normalized = examDate.slice(0, 10);
  if (normalized === today) {
    return { label: 'Today', variant: 'warning' };
  }
  if (normalized > today) {
    return { label: 'Upcoming', variant: 'default' };
  }
  return { label: 'Completed', variant: 'secondary' };
}

function formatHallLocation(building: string | null, floor: string | null): string | null {
  const parts: string[] = [];
  if (building) parts.push(building);
  if (floor) parts.push(`Floor ${floor}`);
  return parts.length > 0 ? parts.join(' • ') : null;
}

export default function SeatingPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [seatingList, setSeatingList] = useState<StudentSeatingItem[]>([]);
  const [examOptions, setExamOptions] = useState<ExamOption[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSeating = useCallback(
    async (examFilter: string, isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params = examFilter ? { examination_id: examFilter } : undefined;
        const res = await api.get<MySeatingResponse>('/seating/my-seating', { params });
        const rows = Array.isArray(res.data?.seating) ? res.data.seating : [];
        setSeatingList(rows);

        if (!examFilter) {
          const examMap = new Map<string, string>();
          rows.forEach((item) => {
            const key = String(item.examination_id);
            if (!examMap.has(key)) {
              examMap.set(key, item.examination_name);
            }
          });
          setExamOptions(
            Array.from(examMap.entries()).map(([value, label]) => ({
              value,
              label,
            }))
          );
        }
      } catch (err: unknown) {
        const message = extractApiError(err, 'Failed to fetch seating information.');
        setError(message);
        if (isRefresh) {
          toast({
            title: 'Refresh failed',
            description: message,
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
    fetchSeating(selectedExamId, false);
  }, [fetchSeating, selectedExamId]);

  const filteredSeating = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return seatingList;

    return seatingList.filter((item) => {
      const fields = [
        item.examination_name,
        item.course_name,
        item.course_code,
        item.hall_name,
        item.hall_code,
        item.building,
        item.seat_number,
        item.row_number,
        item.exam_date,
      ];
      return fields.some((field) => field && field.toLowerCase().includes(query));
    });
  }, [seatingList, searchQuery]);

  const summaryStats = useMemo(() => {
    const today = getLocalIsoDate();
    const upcomingCount = seatingList.filter(
      (item) => item.exam_date.slice(0, 10) >= today
    ).length;
    const uniqueHalls = new Set(seatingList.map((item) => item.hall_id)).size;
    const uniqueExams = new Set(seatingList.map((item) => item.examination_id)).size;

    return {
      totalAllocations: seatingList.length,
      upcomingCount,
      uniqueHalls,
      uniqueExams,
    };
  }, [seatingList]);

  const hasActiveFilters = Boolean(selectedExamId || searchQuery.trim());

  const handleClearFilters = () => {
    setSelectedExamId('');
    setSearchQuery('');
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            My Seating Information
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Loading your published examination seating allocations...
          </p>
        </div>
        <LoadingPage />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            My Seating Information
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {user
              ? `View published hall, row, and seat assignments for ${user.firstName} ${user.lastName} (${user.userId}).`
              : 'View your published examination hall, row, and seat assignments.'}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchSeating(selectedExamId, true)}
          disabled={refreshing}
        >
          {refreshing ? (
            <Spinner className="h-4 w-4 mr-2" />
          ) : (
            <RefreshCw className="h-4 w-4 mr-2" />
          )}
          Refresh
        </Button>
      </div>

      {/* API Error Alert */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchSeating(selectedExamId, seatingList.length > 0)}
            disabled={refreshing}
            className="shrink-0 bg-white"
          >
            Retry
          </Button>
        </Alert>
      )}

      {/* Summary Cards */}
      {seatingList.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Published Seats"
            value={summaryStats.totalAllocations}
            icon={<Armchair className="h-6 w-6 text-blue-600" />}
            description="Total seating allocations"
          />
          <StatCard
            title="Examinations"
            value={summaryStats.uniqueExams}
            icon={<GraduationCap className="h-6 w-6 text-indigo-600" />}
            description="Examinations with seating"
          />
          <StatCard
            title="Upcoming Exams"
            value={summaryStats.upcomingCount}
            icon={<Calendar className="h-6 w-6 text-emerald-600" />}
            description="Scheduled today or later"
          />
          <StatCard
            title="Assigned Halls"
            value={summaryStats.uniqueHalls}
            icon={<Building2 className="h-6 w-6 text-violet-600" />}
            description="Distinct examination halls"
          />
        </div>
      )}

      {/* Filters & View Switcher */}
      {(seatingList.length > 0 || hasActiveFilters) && (
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
                <div className="w-full sm:max-w-xs">
                  <SearchInput
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Search exam, course, hall, seat..."
                  />
                </div>
                {examOptions.length > 0 && (
                  <div className="w-full sm:w-64">
                    <Select
                      aria-label="Filter by examination"
                      value={selectedExamId}
                      onChange={(e) => setSelectedExamId(e.target.value)}
                      placeholder="All Examinations"
                      options={examOptions}
                    />
                  </div>
                )}
                {hasActiveFilters && (
                  <Button variant="ghost" size="sm" onClick={handleClearFilters}>
                    Clear filters
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2 self-start md:self-auto">
                <Button
                  type="button"
                  variant={viewMode === 'cards' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setViewMode('cards')}
                >
                  <LayoutGrid className="h-4 w-4 mr-1.5" />
                  Cards
                </Button>
                <Button
                  type="button"
                  variant={viewMode === 'table' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setViewMode('table')}
                >
                  <TableIcon className="h-4 w-4 mr-1.5" />
                  Table
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty State */}
      {!error && filteredSeating.length === 0 && (
        <Card>
          <CardContent className="pt-6">
            {hasActiveFilters ? (
              <EmptyState
                icon={<Armchair className="h-12 w-12" />}
                title="No matching seating allocations"
                description="No published seating records match your current search or examination filter."
                action={
                  <Button variant="outline" onClick={handleClearFilters}>
                    Clear Filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<Armchair className="h-12 w-12" />}
                title="No seating information published yet"
                description="Seating information will be available once published by the examination cell."
                action={
                  <Button
                    variant="outline"
                    onClick={() => fetchSeating(selectedExamId, true)}
                    disabled={refreshing}
                  >
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Check Again
                  </Button>
                }
              />
            )}
          </CardContent>
        </Card>
      )}

      {/* Card View */}
      {filteredSeating.length > 0 && viewMode === 'cards' && (
        <div className="space-y-4">
          <Tabs
            tabs={[
              {
                id: 'cards',
                label: 'Seating Cards',
                count: filteredSeating.length,
              },
              {
                id: 'table',
                label: 'Table View',
                count: filteredSeating.length,
              },
            ]}
            activeTab={viewMode}
            onChange={(id) => setViewMode(id as 'cards' | 'table')}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredSeating.map((item) => {
              const timing = getExamTimingBadge(item.exam_date);
              const hallLocation = formatHallLocation(item.building, item.floor);

              return (
                <Card
                  key={item.allocation_id}
                  className="flex flex-col justify-between overflow-hidden transition-shadow hover:shadow-md"
                >
                  <CardHeader className="pb-3 border-b border-gray-100 bg-gray-50/60">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <CardDescription className="flex items-center gap-1.5 text-xs font-medium text-blue-700">
                          <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{item.examination_name}</span>
                        </CardDescription>
                        <CardTitle className="text-base font-semibold text-gray-900 leading-snug">
                          {item.course_name ? (
                            <span>
                              {item.course_code ? `${item.course_code} — ` : ''}
                              {item.course_name}
                            </span>
                          ) : (
                            'General Examination Seating'
                          )}
                        </CardTitle>
                      </div>
                      <Badge variant={timing.variant} className="shrink-0">
                        {timing.label}
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent className="pt-4 space-y-4">
                    {/* Prominent Seat & Row Callout */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-3">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-blue-700">
                          <Hash className="h-3.5 w-3.5" />
                          <span>Seat Number</span>
                        </div>
                        <p className="mt-1 text-xl font-bold text-blue-950">
                          {item.seat_number || 'Not Assigned'}
                        </p>
                      </div>

                      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-gray-600">
                          <Rows3 className="h-3.5 w-3.5" />
                          <span>Row</span>
                        </div>
                        <p className="mt-1 text-xl font-bold text-gray-900">
                          {item.row_number || '—'}
                        </p>
                      </div>
                    </div>

                    {/* Hall & Exam Date Details */}
                    <div className="space-y-2.5 text-sm">
                      <div className="flex items-start gap-2.5">
                        <Building2 className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-gray-900">
                            {item.hall_name}
                            {item.hall_code ? ` (${item.hall_code})` : ''}
                          </p>
                          {hallLocation && (
                            <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span>{hallLocation}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Calendar className="h-4 w-4 text-gray-400 shrink-0" />
                        <div>
                          <span className="text-gray-500">Exam Date: </span>
                          <span className="font-medium text-gray-900">
                            {formatExamDate(item.exam_date)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <BookOpen className="h-4 w-4 text-gray-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-gray-500">Course: </span>
                          <span className="font-medium text-gray-900">
                            {item.course_name
                              ? `${item.course_code ? `${item.course_code} - ` : ''}${item.course_name}`
                              : 'All / Unspecified'}
                          </span>
                        </div>
                      </div>

                      {item.notes && (
                        <div className="flex items-start gap-2.5 pt-2 border-t border-gray-100">
                          <FileText className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                          <p className="text-xs text-gray-600 leading-relaxed">{item.notes}</p>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Table View */}
      {filteredSeating.length > 0 && viewMode === 'table' && (
        <div className="space-y-4">
          <Tabs
            tabs={[
              {
                id: 'cards',
                label: 'Seating Cards',
                count: filteredSeating.length,
              },
              {
                id: 'table',
                label: 'Table View',
                count: filteredSeating.length,
              },
            ]}
            activeTab={viewMode}
            onChange={(id) => setViewMode(id as 'cards' | 'table')}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Seating Allocations</CardTitle>
              <CardDescription>
                Published examination hall and seat assignments
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Examination</TableHead>
                    <TableHead>Course</TableHead>
                    <TableHead>Hall</TableHead>
                    <TableHead>Seat Number</TableHead>
                    <TableHead>Row</TableHead>
                    <TableHead>Exam Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSeating.map((item) => {
                    const timing = getExamTimingBadge(item.exam_date);
                    const hallLocation = formatHallLocation(item.building, item.floor);

                    return (
                      <TableRow key={item.allocation_id}>
                        <TableCell className="font-medium text-gray-900">
                          <div>{item.examination_name}</div>
                          {item.notes && (
                            <p className="text-xs text-gray-500 font-normal mt-0.5">
                              {item.notes}
                            </p>
                          )}
                        </TableCell>
                        <TableCell>
                          {item.course_name ? (
                            <div>
                              <span className="font-medium text-gray-900">
                                {item.course_name}
                              </span>
                              {item.course_code && (
                                <div className="text-xs text-gray-500">{item.course_code}</div>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-500">General</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-gray-900">
                            {item.hall_name}
                            {item.hall_code ? ` (${item.hall_code})` : ''}
                          </div>
                          {hallLocation && (
                            <div className="text-xs text-gray-500">{hallLocation}</div>
                          )}
                        </TableCell>
                        <TableCell>
                          {item.seat_number ? (
                            <Badge variant="default" className="font-semibold">
                              {item.seat_number}
                            </Badge>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {item.row_number ? (
                            <span className="font-medium text-gray-900">{item.row_number}</span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="text-gray-900">
                              {formatExamDate(item.exam_date)}
                            </span>
                            <Badge variant={timing.variant}>{timing.label}</Badge>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
