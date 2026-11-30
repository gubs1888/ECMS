import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ClipboardCheck,
  ShieldAlert,
  UserCheck,
  UserX,
  Eye,
  Edit3,
  FileText,
  ExternalLink,
  Calendar,
  BookOpen,
  User,
  Filter,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  Button,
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
  Tabs,
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type AttendanceStatus = 'present' | 'absent';
type UfmStatus = 'reported' | 'under_investigation' | 'confirmed' | 'dismissed';
type ActiveTab = 'attendance' | 'ufm';

interface Examination {
  id: number;
  name: string;
  code?: string | null;
  status?: string;
  start_date?: string | null;
  end_date?: string | null;
}

interface AttendanceRecord {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  faculty_id: number;
  status: AttendanceStatus;
  remarks: string | null;
  recorded_date: string;
  created_at: string;
  student_name: string;
  student_user_code: string | null;
  roll_number: string | null;
  course_name: string;
  course_code: string;
  examination_name: string;
  faculty_name: string;
}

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

const ITEMS_PER_PAGE = 10;

const UFM_STATUS_OPTIONS: { value: UfmStatus; label: string }[] = [
  { value: 'reported', label: 'Reported' },
  { value: 'under_investigation', label: 'Under Investigation' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'dismissed', label: 'Dismissed' },
];

const ATTENDANCE_STATUS_OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
];

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];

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

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value.trim())
    ? `${value.trim().replace(' ', 'T')}Z`
    : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isImageEvidence(path: string): boolean {
  const lower = path.toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function getAttendanceBadgeVariant(status: AttendanceStatus): 'success' | 'destructive' {
  return status === 'present' ? 'success' : 'destructive';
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
  }
}

export default function AttendancePage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('attendance');
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);

  // Attendance tab state
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [attendanceExamFilter, setAttendanceExamFilter] = useState('');
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState('');
  const [attendanceSearch, setAttendanceSearch] = useState('');
  const [attendancePage, setAttendancePage] = useState(1);

  // UFM tab state
  const [ufmRecords, setUfmRecords] = useState<UfmRecord[]>([]);
  const [ufmLoading, setUfmLoading] = useState(false);
  const [ufmError, setUfmError] = useState<string | null>(null);
  const [ufmExamFilter, setUfmExamFilter] = useState('');
  const [ufmStatusFilter, setUfmStatusFilter] = useState('');
  const [ufmSearch, setUfmSearch] = useState('');
  const [ufmPage, setUfmPage] = useState(1);

  // UFM View Details Dialog state
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [selectedUfm, setSelectedUfm] = useState<UfmRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // UFM Update Status Dialog state
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const [editingUfm, setEditingUfm] = useState<UfmRecord | null>(null);
  const [nextStatus, setNextStatus] = useState<UfmStatus>('reported');
  const [actionTaken, setActionTaken] = useState('');
  const [updatingUfm, setUpdatingUfm] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const fetchExaminations = useCallback(async () => {
    try {
      const res = await api.get<{ examinations: Examination[] }>('/examinations');
      setExaminations(Array.isArray(res.data?.examinations) ? res.data.examinations : []);
    } catch (err) {
      toast({
        title: 'Failed to load examinations',
        description: extractApiError(err, 'Unable to retrieve examination list.'),
        variant: 'destructive',
      });
    }
  }, [toast]);

  const fetchAttendance = useCallback(async () => {
    setAttendanceLoading(true);
    setAttendanceError(null);
    try {
      const params: Record<string, string> = {};
      if (attendanceExamFilter) params.examination_id = attendanceExamFilter;
      if (attendanceStatusFilter) params.status = attendanceStatusFilter;

      const res = await api.get<{ records: AttendanceRecord[] }>('/seating/attendance', { params });
      setAttendanceRecords(Array.isArray(res.data?.records) ? res.data.records : []);
      setAttendancePage(1);
    } catch (err) {
      const message = extractApiError(err, 'Failed to fetch attendance records');
      setAttendanceError(message);
    } finally {
      setAttendanceLoading(false);
    }
  }, [attendanceExamFilter, attendanceStatusFilter]);

  const fetchUfmRecords = useCallback(async () => {
    setUfmLoading(true);
    setUfmError(null);
    try {
      const params: Record<string, string> = {};
      if (ufmExamFilter) params.examination_id = ufmExamFilter;
      if (ufmStatusFilter) params.status = ufmStatusFilter;

      const res = await api.get<{ records: UfmRecord[] }>('/seating/ufm', { params });
      setUfmRecords(Array.isArray(res.data?.records) ? res.data.records : []);
      setUfmPage(1);
    } catch (err) {
      const message = extractApiError(err, 'Failed to fetch UFM records');
      setUfmError(message);
    } finally {
      setUfmLoading(false);
    }
  }, [ufmExamFilter, ufmStatusFilter]);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      setInitialLoading(true);
      await Promise.all([fetchExaminations(), fetchAttendance(), fetchUfmRecords()]);
      if (active) {
        setInitialLoading(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, [fetchExaminations, fetchAttendance, fetchUfmRecords]);

  // Refetch attendance when its server filters change (after initial mount)
  useEffect(() => {
    if (!initialLoading) {
      fetchAttendance();
    }
  }, [attendanceExamFilter, attendanceStatusFilter, fetchAttendance, initialLoading]);

  // Refetch UFM records when its server filters change (after initial mount)
  useEffect(() => {
    if (!initialLoading) {
      fetchUfmRecords();
    }
  }, [ufmExamFilter, ufmStatusFilter, fetchUfmRecords, initialLoading]);

  const examinationOptions = useMemo(
    () =>
      examinations.map((exam) => ({
        value: String(exam.id),
        label: exam.code ? `${exam.name} (${exam.code})` : exam.name,
      })),
    [examinations]
  );

  const filteredAttendance = useMemo(() => {
    const query = attendanceSearch.trim().toLowerCase();
    if (!query) return attendanceRecords;
    return attendanceRecords.filter((rec) => {
      return (
        rec.student_name.toLowerCase().includes(query) ||
        (rec.roll_number && rec.roll_number.toLowerCase().includes(query)) ||
        (rec.student_user_code && rec.student_user_code.toLowerCase().includes(query)) ||
        rec.course_name.toLowerCase().includes(query) ||
        rec.course_code.toLowerCase().includes(query) ||
        rec.examination_name.toLowerCase().includes(query) ||
        rec.faculty_name.toLowerCase().includes(query)
      );
    });
  }, [attendanceRecords, attendanceSearch]);

  const filteredUfm = useMemo(() => {
    const query = ufmSearch.trim().toLowerCase();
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
        rec.reporter_name.toLowerCase().includes(query)
      );
    });
  }, [ufmRecords, ufmSearch]);

  const attendanceTotalPages = Math.max(1, Math.ceil(filteredAttendance.length / ITEMS_PER_PAGE));
  const paginatedAttendance = useMemo(() => {
    const start = (attendancePage - 1) * ITEMS_PER_PAGE;
    return filteredAttendance.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredAttendance, attendancePage]);

  const ufmTotalPages = Math.max(1, Math.ceil(filteredUfm.length / ITEMS_PER_PAGE));
  const paginatedUfm = useMemo(() => {
    const start = (ufmPage - 1) * ITEMS_PER_PAGE;
    return filteredUfm.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredUfm, ufmPage]);

  // Summary metrics derived from API data
  const attendanceStats = useMemo(() => {
    const present = attendanceRecords.filter((r) => r.status === 'present').length;
    const absent = attendanceRecords.filter((r) => r.status === 'absent').length;
    return {
      total: attendanceRecords.length,
      present,
      absent,
    };
  }, [attendanceRecords]);

  const ufmStats = useMemo(() => {
    const open = ufmRecords.filter(
      (r) => r.status === 'reported' || r.status === 'under_investigation'
    ).length;
    const confirmed = ufmRecords.filter((r) => r.status === 'confirmed').length;
    return {
      total: ufmRecords.length,
      open,
      confirmed,
    };
  }, [ufmRecords]);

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
      setDetailError(extractApiError(err, 'Failed to load full UFM case details'));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleCloseDetails = useCallback(() => {
    setDetailDialogOpen(false);
    setSelectedUfm(null);
    setDetailError(null);
  }, []);

  const handleOpenUpdate = useCallback((record: UfmRecord) => {
    setEditingUfm(record);
    setNextStatus(record.status);
    setActionTaken(record.action_taken ?? '');
    setUpdateError(null);
    setUpdateDialogOpen(true);
  }, []);

  const handleCloseUpdate = useCallback(() => {
    if (updatingUfm) return;
    setUpdateDialogOpen(false);
    setEditingUfm(null);
    setUpdateError(null);
  }, [updatingUfm]);

  const handleUpdateSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingUfm) return;

      setUpdatingUfm(true);
      setUpdateError(null);

      try {
        const res = await api.put<{ message?: string; ufm: UfmRecord }>(
          `/seating/ufm/${editingUfm.id}`,
          {
            status: nextStatus,
            action_taken: actionTaken.trim() || null,
          }
        );

        const updatedRecord = res.data?.ufm;
        if (updatedRecord) {
          setUfmRecords((prev) =>
            prev.map((item) => (item.id === updatedRecord.id ? updatedRecord : item))
          );
          if (selectedUfm?.id === updatedRecord.id) {
            setSelectedUfm(updatedRecord);
          }
        } else {
          await fetchUfmRecords();
        }

        toast({
          title: 'UFM Case Updated',
          description: res.data?.message || 'UFM record status updated successfully.',
          variant: 'success',
        });
        setUpdateDialogOpen(false);
        setEditingUfm(null);
      } catch (err) {
        const message = extractApiError(err, 'Failed to update UFM case');
        setUpdateError(message);
        toast({
          title: 'Update Failed',
          description: message,
          variant: 'destructive',
        });
      } finally {
        setUpdatingUfm(false);
      }
    },
    [editingUfm, nextStatus, actionTaken, selectedUfm, fetchUfmRecords, toast]
  );

  if (initialLoading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Attendance &amp; UFM Records
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Monitor examination attendance logs and review Unfair Means (UFM) cases.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (activeTab === 'attendance') {
              fetchAttendance();
            } else {
              fetchUfmRecords();
            }
          }}
          disabled={attendanceLoading || ufmLoading}
          className="self-start sm:self-auto"
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${attendanceLoading || ufmLoading ? 'animate-spin' : ''}`}
          />
          Refresh
        </Button>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Attendance Records"
          value={attendanceStats.total}
          icon={<ClipboardCheck className="h-6 w-6 text-blue-500" />}
          description={attendanceExamFilter ? 'Filtered by examination' : 'Across all examinations'}
        />
        <StatCard
          title="Present Students"
          value={attendanceStats.present}
          icon={<UserCheck className="h-6 w-6 text-green-500" />}
          description={`${attendanceStats.absent} marked absent`}
        />
        <StatCard
          title="Total UFM Cases"
          value={ufmStats.total}
          icon={<ShieldAlert className="h-6 w-6 text-amber-500" />}
          description={ufmExamFilter ? 'Filtered by examination' : 'Reported incidents'}
        />
        <StatCard
          title="Pending UFM Review"
          value={ufmStats.open}
          icon={<Clock className="h-6 w-6 text-red-500" />}
          description={`${ufmStats.confirmed} confirmed cases`}
        />
      </div>

      {/* Tabs */}
      <Tabs
        tabs={[
          { id: 'attendance', label: 'Attendance', count: attendanceRecords.length },
          { id: 'ufm', label: 'UFM Cases', count: ufmRecords.length },
        ]}
        activeTab={activeTab}
        onChange={(tabId) => setActiveTab(tabId as ActiveTab)}
      />

      {/* ATTENDANCE TAB */}
      {activeTab === 'attendance' && (
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <CardTitle className="text-lg">Attendance Records</CardTitle>
                <CardDescription>
                  View student attendance submitted by faculty across examinations.
                </CardDescription>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="w-full sm:w-64">
                  <SearchInput
                    value={attendanceSearch}
                    onChange={(val) => {
                      setAttendanceSearch(val);
                      setAttendancePage(1);
                    }}
                    placeholder="Search student, roll no, course..."
                  />
                </div>
                <div className="w-full sm:w-56">
                  <Select
                    aria-label="Filter attendance by examination"
                    value={attendanceExamFilter}
                    onChange={(e) => setAttendanceExamFilter(e.target.value)}
                    options={examinationOptions}
                    placeholder="All Examinations"
                  />
                </div>
                <div className="w-full sm:w-44">
                  <Select
                    aria-label="Filter attendance by status"
                    value={attendanceStatusFilter}
                    onChange={(e) => setAttendanceStatusFilter(e.target.value)}
                    options={ATTENDANCE_STATUS_OPTIONS}
                    placeholder="All Statuses"
                  />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {attendanceError && (
              <Alert variant="destructive" className="mb-4 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{attendanceError}</span>
              </Alert>
            )}

            {attendanceLoading ? (
              <div className="flex items-center justify-center py-12">
                <Spinner className="h-8 w-8" />
              </div>
            ) : filteredAttendance.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck className="h-12 w-12" />}
                title="No attendance records found"
                description={
                  attendanceExamFilter || attendanceStatusFilter || attendanceSearch
                    ? 'Try adjusting your examination filter or search criteria.'
                    : 'Attendance records submitted by faculty will appear here.'
                }
                action={
                  attendanceExamFilter || attendanceStatusFilter || attendanceSearch ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAttendanceExamFilter('');
                        setAttendanceStatusFilter('');
                        setAttendanceSearch('');
                      }}
                    >
                      <Filter className="mr-2 h-4 w-4" />
                      Clear Filters
                    </Button>
                  ) : undefined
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
                      <TableHead>Status</TableHead>
                      <TableHead>Recorded By</TableHead>
                      <TableHead>Date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedAttendance.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell>
                          <div className="font-medium text-gray-900">{record.student_name}</div>
                          {(record.roll_number || record.student_user_code) && (
                            <div className="text-xs text-gray-500">
                              {record.roll_number || record.student_user_code}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-gray-900">{record.course_name}</div>
                          <div className="text-xs text-gray-500">{record.course_code}</div>
                        </TableCell>
                        <TableCell className="text-gray-700">{record.examination_name}</TableCell>
                        <TableCell>
                          <Badge variant={getAttendanceBadgeVariant(record.status)}>
                            {record.status === 'present' ? (
                              <UserCheck className="mr-1 h-3 w-3" />
                            ) : (
                              <UserX className="mr-1 h-3 w-3" />
                            )}
                            {record.status === 'present' ? 'Present' : 'Absent'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-gray-700">{record.faculty_name}</TableCell>
                        <TableCell className="text-gray-500 whitespace-nowrap">
                          {formatDateTime(record.recorded_date || record.created_at)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <Pagination
                  currentPage={attendancePage}
                  totalPages={attendanceTotalPages}
                  onPageChange={setAttendancePage}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* UFM CASES TAB */}
      {activeTab === 'ufm' && (
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <CardTitle className="text-lg">UFM Cases</CardTitle>
                <CardDescription>
                  Review Unfair Means reports, inspect evidence, and update investigation outcomes.
                </CardDescription>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="w-full sm:w-64">
                  <SearchInput
                    value={ufmSearch}
                    onChange={(val) => {
                      setUfmSearch(val);
                      setUfmPage(1);
                    }}
                    placeholder="Search student, type, course..."
                  />
                </div>
                <div className="w-full sm:w-56">
                  <Select
                    aria-label="Filter UFM cases by examination"
                    value={ufmExamFilter}
                    onChange={(e) => setUfmExamFilter(e.target.value)}
                    options={examinationOptions}
                    placeholder="All Examinations"
                  />
                </div>
                <div className="w-full sm:w-48">
                  <Select
                    aria-label="Filter UFM cases by status"
                    value={ufmStatusFilter}
                    onChange={(e) => setUfmStatusFilter(e.target.value)}
                    options={UFM_STATUS_OPTIONS}
                    placeholder="All Statuses"
                  />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {ufmError && (
              <Alert variant="destructive" className="mb-4 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{ufmError}</span>
              </Alert>
            )}

            {ufmLoading ? (
              <div className="flex items-center justify-center py-12">
                <Spinner className="h-8 w-8" />
              </div>
            ) : filteredUfm.length === 0 ? (
              <EmptyState
                icon={<ShieldAlert className="h-12 w-12" />}
                title="No UFM cases found"
                description={
                  ufmExamFilter || ufmStatusFilter || ufmSearch
                    ? 'No UFM cases match your current filter or search criteria.'
                    : 'Any Unfair Means cases reported by invigilators will appear here.'
                }
                action={
                  ufmExamFilter || ufmStatusFilter || ufmSearch ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setUfmExamFilter('');
                        setUfmStatusFilter('');
                        setUfmSearch('');
                      }}
                    >
                      <Filter className="mr-2 h-4 w-4" />
                      Clear Filters
                    </Button>
                  ) : undefined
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
                      <TableHead>UFM Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Reported By</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedUfm.map((record) => {
                      const badge = getUfmStatusBadge(record.status);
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
                            <span className="font-medium text-gray-800">{record.ufm_type}</span>
                          </TableCell>
                          <TableCell>
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                          </TableCell>
                          <TableCell className="text-gray-700">{record.reporter_name}</TableCell>
                          <TableCell className="text-gray-500 whitespace-nowrap">
                            {formatDateTime(record.created_at)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenDetails(record)}
                              >
                                <Eye className="mr-1.5 h-3.5 w-3.5" />
                                View
                              </Button>
                              {user?.role === 'admin' && (
                                <Button
                                  variant="default"
                                  size="sm"
                                  onClick={() => handleOpenUpdate(record)}
                                >
                                  <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                                  Update
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                <Pagination
                  currentPage={ufmPage}
                  totalPages={ufmTotalPages}
                  onPageChange={setUfmPage}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* View UFM Details Dialog */}
      <Dialog
        open={detailDialogOpen}
        onClose={handleCloseDetails}
        title="UFM Case Details"
        description={
          selectedUfm ? `Case #${selectedUfm.id} — ${selectedUfm.ufm_type}` : undefined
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
                <span className="text-sm font-medium text-gray-700">{selectedUfm.ufm_type}</span>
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
                  <span className="block text-xs text-gray-500">{selectedUfm.reporter_email}</span>
                )}
              </div>
              {selectedUfm.reviewer_name && (
                <div className="text-sm">
                  <span className="font-medium text-gray-700">Reviewed By: </span>
                  <span className="text-gray-900">{selectedUfm.reviewer_name}</span>
                  {selectedUfm.review_date && (
                    <span className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
                      <Calendar className="h-3 w-3" />
                      {formatDateTime(selectedUfm.review_date)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div>
              <Label className="text-gray-700">Full Description</Label>
              <div className="mt-1.5 rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800 whitespace-pre-wrap">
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
                      className="max-h-64 w-full rounded object-contain bg-gray-100"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm text-gray-700 truncate">
                      <FileText className="h-4 w-4 shrink-0 text-blue-600" />
                      <span className="truncate">
                        {selectedUfm.evidence_file.split('/').pop() || selectedUfm.evidence_file}
                      </span>
                    </div>
                    <a
                      href={selectedUfm.evidence_file}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline shrink-0"
                    >
                      Open File
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-sm text-gray-500 italic">No evidence file attached.</p>
              )}
            </div>

            <div>
              <Label className="text-gray-700">Action Taken</Label>
              <div className="mt-1.5 rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800 whitespace-pre-wrap">
                {selectedUfm.action_taken ? (
                  selectedUfm.action_taken
                ) : (
                  <span className="text-gray-500 italic">No action recorded yet.</span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-gray-200 pt-4">
              {detailLoading && <Spinner className="h-4 w-4 mr-auto" />}
              <Button variant="outline" onClick={handleCloseDetails}>
                Close
              </Button>
              {user?.role === 'admin' && (
                <Button
                  onClick={() => {
                    const current = selectedUfm;
                    handleCloseDetails();
                    handleOpenUpdate(current);
                  }}
                >
                  <Edit3 className="mr-1.5 h-4 w-4" />
                  Update Status
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Update UFM Status Dialog */}
      <Dialog
        open={updateDialogOpen}
        onClose={handleCloseUpdate}
        title="Update UFM Case Status"
        description={
          editingUfm
            ? `${editingUfm.student_name} — ${editingUfm.course_code} (${editingUfm.ufm_type})`
            : undefined
        }
      >
        <form onSubmit={handleUpdateSubmit} className="space-y-4">
          {updateError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{updateError}</span>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="ufm-status-select">Status</Label>
            <Select
              id="ufm-status-select"
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as UfmStatus)}
              options={UFM_STATUS_OPTIONS}
              disabled={updatingUfm}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ufm-action-taken">Action Taken</Label>
            <Textarea
              id="ufm-action-taken"
              value={actionTaken}
              onChange={(e) => setActionTaken(e.target.value)}
              placeholder="Document investigation findings, disciplinary action, or dismissal reason..."
              rows={4}
              disabled={updatingUfm}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseUpdate}
              disabled={updatingUfm}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={updatingUfm}>
              {updatingUfm ? (
                <>
                  <Spinner className="mr-2 h-4 w-4 border-white" />
                  Saving...
                </>
              ) : (
                <>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  Save Changes
                </>
              )}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
