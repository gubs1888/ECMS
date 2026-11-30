import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ClipboardCheck,
  CreditCard,
  UserCheck,
  Award,
  FileBarChart,
  RefreshCw,
  AlertCircle,
  Download,
  Filter,
  X,
  CheckCircle2,
  XCircle,
  Clock,
  IndianRupee,
  TrendingUp,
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
  useToast,
  Pagination,
  SearchInput,
  StatCard,
  Label,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type ReportType = 'registrations' | 'payments' | 'attendance' | 'results';

interface ExaminationOption {
  id: number;
  name: string;
  status?: string;
  academic_session_name?: string | null;
  semester_name?: string | null;
  department_name?: string | null;
}

interface RegistrationSummary {
  total_registrations: number;
  pending: number;
  confirmed: number;
  cancelled: number;
  rejected: number;
  total_fee_amount: number;
  paid_fee_amount: number;
}

interface RegistrationRecord {
  id: number;
  registration_number: string;
  student_user_id: number;
  examination_id: number;
  registration_date: string;
  total_fee: number;
  payment_status: string;
  registration_status: string;
  student_roll_number?: string | null;
  student_name: string;
  student_email?: string | null;
  department_name?: string | null;
  department_code?: string | null;
  examination_name: string;
  courses_count: number;
}

interface PaymentSummary {
  total_transactions: number;
  completed_count: number;
  pending_count: number;
  failed_count: number;
  refunded_count: number;
  total_collected: number;
  total_refunded: number;
}

interface PaymentRecord {
  id: number;
  transaction_id: string;
  registration_id: number;
  registration_number?: string | null;
  student_id: number;
  examination_id: number;
  examination_name: string;
  student_roll_number?: string | null;
  student_name: string;
  student_email?: string | null;
  department_name?: string | null;
  amount: number;
  currency?: string | null;
  payment_method?: string | null;
  payment_gateway?: string | null;
  payment_status: string;
  payment_date?: string | null;
  created_at?: string | null;
  failure_reason?: string | null;
}

interface AttendanceSummary {
  total_records: number;
  present_count: number;
  absent_count: number;
  attendance_percentage: number;
}

interface AttendanceRecord {
  id: number;
  examination_id: number;
  examination_name: string;
  course_id: number;
  course_code: string;
  course_name: string;
  department_name?: string | null;
  student_id: number;
  student_roll_number?: string | null;
  student_name: string;
  faculty_id: number;
  faculty_name: string;
  status: 'present' | 'absent';
  remarks?: string | null;
  recorded_date: string;
}

interface ResultSummary {
  total_results: number;
  published_count: number;
  withheld_count: number;
  pass_count: number;
  fail_count: number;
  pass_percentage: number;
  average_percentage: number;
  highest_percentage: number;
  lowest_percentage: number;
}

interface ResultRecord {
  id: number;
  examination_id: number;
  examination_name: string;
  student_id: number;
  student_roll_number?: string | null;
  student_name: string;
  course_id: number;
  course_code: string;
  course_name: string;
  course_passing_marks?: number | null;
  department_name?: string | null;
  marks_obtained: number;
  max_marks: number;
  percentage: number;
  grade?: string | null;
  grade_point?: number | null;
  status: 'generated' | 'published' | 'withheld';
  published_date?: string | null;
}

interface ReportResponse<TSummary, TRecord> {
  summary: TSummary;
  records: TRecord[];
}

interface ApiValidationError {
  field?: string;
  param?: string;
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

interface ReportCardConfig {
  type: ReportType;
  title: string;
  description: string;
  icon: React.ReactNode;
  accentClass: string;
  iconBgClass: string;
}

interface AttendanceCourseStat {
  key: string;
  examination_name: string;
  course_code: string;
  course_name: string;
  department_name: string;
  total: number;
  present: number;
  absent: number;
  percentage: number;
}

interface ResultCourseStat {
  key: string;
  examination_name: string;
  course_code: string;
  course_name: string;
  total: number;
  pass_count: number;
  fail_count: number;
  pass_percentage: number;
  average_percentage: number;
  published_count: number;
  withheld_count: number;
}

const PAGE_SIZE = 15;

const REPORT_CARDS: ReportCardConfig[] = [
  {
    type: 'registrations',
    title: 'Registration Report',
    description: 'View student examination registrations, payment statuses, and approval states.',
    icon: <ClipboardCheck className="h-6 w-6 text-blue-600" />,
    accentClass: 'border-blue-500 ring-2 ring-blue-500/20',
    iconBgClass: 'bg-blue-50',
  },
  {
    type: 'payments',
    title: 'Payment Report',
    description: 'Track fee transactions, payment statuses, collected totals, and refunds.',
    icon: <CreditCard className="h-6 w-6 text-emerald-600" />,
    accentClass: 'border-emerald-500 ring-2 ring-emerald-500/20',
    iconBgClass: 'bg-emerald-50',
  },
  {
    type: 'attendance',
    title: 'Attendance Report',
    description: 'Analyze exam attendance rates, present and absent counts across courses.',
    icon: <UserCheck className="h-6 w-6 text-indigo-600" />,
    accentClass: 'border-indigo-500 ring-2 ring-indigo-500/20',
    iconBgClass: 'bg-indigo-50',
  },
  {
    type: 'results',
    title: 'Results Report',
    description: 'Review result statistics, pass/fail counts, grades, and score averages.',
    icon: <Award className="h-6 w-6 text-amber-600" />,
    accentClass: 'border-amber-500 ring-2 ring-amber-500/20',
    iconBgClass: 'bg-amber-50',
  },
];

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosErrorLike;
  const data = axiosErr?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e) => e.message).join(' ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosErr?.message) return axiosErr.message;
  return fallback;
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCurrency(amount: number | string | null | undefined, currency?: string | null): string {
  const num = Number(amount ?? 0);
  const code = (currency || 'INR').toUpperCase();
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${code} ${num.toFixed(2)}`;
  }
}

function formatLabel(value?: string | null): string {
  if (!value) return '—';
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getStatusBadgeVariant(
  status?: string | null
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch ((status || '').toLowerCase()) {
    case 'completed':
    case 'confirmed':
    case 'present':
    case 'published':
    case 'pass':
      return 'success';
    case 'pending':
    case 'processing':
    case 'initiated':
    case 'generated':
    case 'withheld':
      return 'warning';
    case 'failed':
    case 'cancelled':
    case 'rejected':
    case 'absent':
    case 'fail':
      return 'destructive';
    case 'refunded':
      return 'secondary';
    default:
      return 'outline';
  }
}

function isResultPassed(row: ResultRecord): boolean {
  const passingMarks = row.course_passing_marks ?? row.max_marks * 0.4;
  return row.grade !== 'F' && Number(row.marks_obtained) >= Number(passingMarks);
}

function escapeCsvValue(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function ReportsPage() {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [examinations, setExaminations] = useState<ExaminationOption[]>([]);
  const [examsLoading, setExamsLoading] = useState(true);
  const [examsError, setExamsError] = useState<string | null>(null);

  const [activeReport, setActiveReport] = useState<ReportType | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [reportLoading, setReportLoading] = useState<boolean>(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const [registrationsData, setRegistrationsData] = useState<ReportResponse<RegistrationSummary, RegistrationRecord> | null>(null);
  const [paymentsData, setPaymentsData] = useState<ReportResponse<PaymentSummary, PaymentRecord> | null>(null);
  const [attendanceData, setAttendanceData] = useState<ReportResponse<AttendanceSummary, AttendanceRecord> | null>(null);
  const [resultsData, setResultsData] = useState<ReportResponse<ResultSummary, ResultRecord> | null>(null);

  const fetchExaminations = useCallback(async () => {
    setExamsLoading(true);
    setExamsError(null);
    try {
      const response = await api.get<{ examinations?: ExaminationOption[] } | ExaminationOption[]>(
        '/examinations'
      );
      const list = Array.isArray(response.data)
        ? response.data
        : response.data?.examinations ?? [];
      setExaminations(list);
    } catch (err) {
      setExamsError(extractApiError(err, 'Failed to load examinations list.'));
    } finally {
      setExamsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchExaminations();
    }
  }, [user, fetchExaminations]);

  const fetchReport = useCallback(
    async (reportType: ReportType, examId: string) => {
      setReportLoading(true);
      setReportError(null);

      const params: Record<string, string> = {};
      if (examId) {
        params.examination_id = examId;
      }

      try {
        if (reportType === 'registrations') {
          const res = await api.get<ReportResponse<RegistrationSummary, RegistrationRecord>>(
            '/admin/reports/registrations',
            { params }
          );
          setRegistrationsData(res.data);
        } else if (reportType === 'payments') {
          const res = await api.get<ReportResponse<PaymentSummary, PaymentRecord>>(
            '/admin/reports/payments',
            { params }
          );
          setPaymentsData(res.data);
        } else if (reportType === 'attendance') {
          const res = await api.get<ReportResponse<AttendanceSummary, AttendanceRecord>>(
            '/admin/reports/attendance',
            { params }
          );
          setAttendanceData(res.data);
        } else if (reportType === 'results') {
          const res = await api.get<ReportResponse<ResultSummary, ResultRecord>>(
            '/admin/reports/results',
            { params }
          );
          setResultsData(res.data);
        }
      } catch (err) {
        const message = extractApiError(err, 'Failed to generate report.');
        setReportError(message);
        toast({
          title: 'Report Generation Failed',
          description: message,
          variant: 'destructive',
        });
      } finally {
        setReportLoading(false);
      }
    },
    [toast]
  );

  const handleSelectReport = useCallback(
    (type: ReportType) => {
      setActiveReport(type);
      setSearchQuery('');
      setCurrentPage(1);
      fetchReport(type, selectedExamId);
    },
    [fetchReport, selectedExamId]
  );

  const handleExamFilterChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const nextExamId = e.target.value;
      setSelectedExamId(nextExamId);
      setCurrentPage(1);
      if (activeReport) {
        fetchReport(activeReport, nextExamId);
      }
    },
    [activeReport, fetchReport]
  );

  const handleClearFilter = useCallback(() => {
    setSelectedExamId('');
    setSearchQuery('');
    setCurrentPage(1);
    if (activeReport) {
      fetchReport(activeReport, '');
    }
  }, [activeReport, fetchReport]);

  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  }, []);

  const examinationOptions = useMemo(
    () =>
      examinations.map((exam) => ({
        value: String(exam.id),
        label: exam.academic_session_name
          ? `${exam.name} (${exam.academic_session_name})`
          : exam.name,
      })),
    [examinations]
  );

  const filteredRegistrations = useMemo(() => {
    const records = registrationsData?.records ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      [
        r.student_name,
        r.student_roll_number,
        r.student_email,
        r.registration_number,
        r.examination_name,
        r.payment_status,
        r.registration_status,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [registrationsData, searchQuery]);

  const filteredPayments = useMemo(() => {
    const records = paymentsData?.records ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      [
        r.transaction_id,
        r.student_name,
        r.student_roll_number,
        r.registration_number,
        r.examination_name,
        r.payment_status,
        r.payment_method,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [paymentsData, searchQuery]);

  const filteredAttendance = useMemo(() => {
    const records = attendanceData?.records ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      [
        r.student_name,
        r.student_roll_number,
        r.examination_name,
        r.course_code,
        r.course_name,
        r.faculty_name,
        r.status,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [attendanceData, searchQuery]);

  const filteredResults = useMemo(() => {
    const records = resultsData?.records ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      [
        r.student_name,
        r.student_roll_number,
        r.examination_name,
        r.course_code,
        r.course_name,
        r.grade,
        r.status,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [resultsData, searchQuery]);

  const attendanceCourseStats = useMemo<AttendanceCourseStat[]>(() => {
    const records = attendanceData?.records ?? [];
    const grouped = new Map<string, AttendanceCourseStat>();

    for (const row of records) {
      const key = `${row.examination_id}-${row.course_id}`;
      let entry = grouped.get(key);
      if (!entry) {
        entry = {
          key,
          examination_name: row.examination_name,
          course_code: row.course_code,
          course_name: row.course_name,
          department_name: row.department_name || '—',
          total: 0,
          present: 0,
          absent: 0,
          percentage: 0,
        };
        grouped.set(key, entry);
      }
      entry.total += 1;
      if (row.status === 'present') entry.present += 1;
      else entry.absent += 1;
      entry.percentage = entry.total > 0 ? Number(((entry.present / entry.total) * 100).toFixed(2)) : 0;
    }

    return Array.from(grouped.values());
  }, [attendanceData]);

  const resultsCourseStats = useMemo<ResultCourseStat[]>(() => {
    const records = resultsData?.records ?? [];
    const grouped = new Map<string, ResultCourseStat & { pctSum: number }>();

    for (const row of records) {
      const key = `${row.examination_id}-${row.course_id}`;
      let entry = grouped.get(key);
      if (!entry) {
        entry = {
          key,
          examination_name: row.examination_name,
          course_code: row.course_code,
          course_name: row.course_name,
          total: 0,
          pass_count: 0,
          fail_count: 0,
          pass_percentage: 0,
          average_percentage: 0,
          published_count: 0,
          withheld_count: 0,
          pctSum: 0,
        };
        grouped.set(key, entry);
      }
      entry.total += 1;
      if (isResultPassed(row)) entry.pass_count += 1;
      else entry.fail_count += 1;
      if (row.status === 'published') entry.published_count += 1;
      if (row.status === 'withheld') entry.withheld_count += 1;
      entry.pctSum += Number(row.percentage || 0);
      entry.pass_percentage = entry.total > 0 ? Number(((entry.pass_count / entry.total) * 100).toFixed(2)) : 0;
      entry.average_percentage = entry.total > 0 ? Number((entry.pctSum / entry.total).toFixed(2)) : 0;
    }

    return Array.from(grouped.values()).map(({ pctSum: _pctSum, ...rest }) => rest);
  }, [resultsData]);

  const activeRecordsCount = useMemo(() => {
    switch (activeReport) {
      case 'registrations':
        return filteredRegistrations.length;
      case 'payments':
        return filteredPayments.length;
      case 'attendance':
        return filteredAttendance.length;
      case 'results':
        return filteredResults.length;
      default:
        return 0;
    }
  }, [
    activeReport,
    filteredRegistrations.length,
    filteredPayments.length,
    filteredAttendance.length,
    filteredResults.length,
  ]);

  const totalPages = Math.max(1, Math.ceil(activeRecordsCount / PAGE_SIZE));

  const paginate = useCallback(
    <T,>(items: T[]): T[] => {
      const start = (currentPage - 1) * PAGE_SIZE;
      return items.slice(start, start + PAGE_SIZE);
    },
    [currentPage]
  );

  const handleExportCsv = useCallback(() => {
    if (!activeReport) return;

    let headers: string[] = [];
    let rows: unknown[][] = [];

    if (activeReport === 'registrations') {
      headers = [
        'Registration Number',
        'Student Name',
        'Roll Number',
        'Examination',
        'Registration Date',
        'Total Fee',
        'Payment Status',
        'Registration Status',
      ];
      rows = filteredRegistrations.map((r) => [
        r.registration_number,
        r.student_name,
        r.student_roll_number || '',
        r.examination_name,
        r.registration_date,
        r.total_fee,
        r.payment_status,
        r.registration_status,
      ]);
    } else if (activeReport === 'payments') {
      headers = [
        'Transaction ID',
        'Student Name',
        'Roll Number',
        'Examination',
        'Amount',
        'Currency',
        'Method',
        'Status',
        'Date',
      ];
      rows = filteredPayments.map((r) => [
        r.transaction_id,
        r.student_name,
        r.student_roll_number || '',
        r.examination_name,
        r.amount,
        r.currency || 'INR',
        r.payment_method || '',
        r.payment_status,
        r.payment_date || r.created_at || '',
      ]);
    } else if (activeReport === 'attendance') {
      headers = [
        'Student Name',
        'Roll Number',
        'Examination',
        'Course Code',
        'Course Name',
        'Faculty',
        'Status',
        'Recorded Date',
        'Remarks',
      ];
      rows = filteredAttendance.map((r) => [
        r.student_name,
        r.student_roll_number || '',
        r.examination_name,
        r.course_code,
        r.course_name,
        r.faculty_name,
        r.status,
        r.recorded_date,
        r.remarks || '',
      ]);
    } else if (activeReport === 'results') {
      headers = [
        'Student Name',
        'Roll Number',
        'Examination',
        'Course Code',
        'Course Name',
        'Marks Obtained',
        'Max Marks',
        'Percentage',
        'Grade',
        'Outcome',
        'Status',
      ];
      rows = filteredResults.map((r) => [
        r.student_name,
        r.student_roll_number || '',
        r.examination_name,
        r.course_code,
        r.course_name,
        r.marks_obtained,
        r.max_marks,
        r.percentage,
        r.grade || '',
        isResultPassed(r) ? 'Pass' : 'Fail',
        r.status,
      ]);
    }

    if (rows.length === 0) return;

    const csvContent = [headers, ...rows]
      .map((line) => line.map(escapeCsvValue).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeReport}-report${selectedExamId ? `-exam-${selectedExamId}` : ''}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast({
      title: 'Report Exported',
      description: `Exported ${rows.length} row${rows.length === 1 ? '' : 's'} to CSV.`,
      variant: 'success',
    });
  }, [
    activeReport,
    filteredRegistrations,
    filteredPayments,
    filteredAttendance,
    filteredResults,
    selectedExamId,
    toast,
  ]);

  if (authLoading) {
    return <LoadingPage />;
  }

  const activeCardConfig = REPORT_CARDS.find((card) => card.type === activeReport) || null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
          <p className="text-sm text-gray-500 mt-1">
            Generate and inspect administrative reports across registrations, payments, attendance, and results.
          </p>
        </div>
      </div>

      {examsError && (
        <Alert variant="warning" className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{examsError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={fetchExaminations}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Report Type Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {REPORT_CARDS.map((card) => {
          const isSelected = activeReport === card.type;
          const isLoadingThis = reportLoading && isSelected;

          return (
            <Card
              key={card.type}
              className={`flex flex-col justify-between transition-all hover:shadow-md ${
                isSelected ? card.accentClass : ''
              }`}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className={`p-2.5 rounded-lg ${card.iconBgClass}`}>{card.icon}</div>
                  {isSelected && <Badge variant="default">Selected</Badge>}
                </div>
                <CardTitle className="text-lg pt-3">{card.title}</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  {card.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                <Button
                  type="button"
                  variant={isSelected ? 'default' : 'outline'}
                  className="w-full"
                  onClick={() => handleSelectReport(card.type)}
                  disabled={isLoadingThis}
                >
                  {isLoadingThis ? (
                    <>
                      <Spinner className="h-4 w-4 mr-2 border-white" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <FileBarChart className="h-4 w-4 mr-2" />
                      {isSelected ? 'Refresh Report' : 'Generate Report'}
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Selected Report Section */}
      {!activeReport ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<FileBarChart className="h-12 w-12" />}
              title="Select a report to generate"
              description="Choose one of the report cards above (Registration, Payment, Attendance, or Results) to view statistics and detailed records."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Filters & Actions Card */}
          <Card>
            <CardHeader className="pb-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <CardTitle className="text-xl flex items-center gap-2">
                    {activeCardConfig?.title}
                  </CardTitle>
                  <CardDescription className="mt-1">
                    {activeCardConfig?.description}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fetchReport(activeReport, selectedExamId)}
                    disabled={reportLoading}
                  >
                    <RefreshCw className={`h-4 w-4 mr-2 ${reportLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleExportCsv}
                    disabled={reportLoading || activeRecordsCount === 0}
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Export CSV
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="border-t border-gray-100 pt-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-5 space-y-1.5">
                  <Label htmlFor="report-exam-filter" className="flex items-center gap-1.5 text-gray-700">
                    <Filter className="h-3.5 w-3.5" />
                    Filter by Examination
                  </Label>
                  <Select
                    id="report-exam-filter"
                    value={selectedExamId}
                    onChange={handleExamFilterChange}
                    options={examinationOptions}
                    placeholder={examsLoading ? 'Loading examinations...' : 'All Examinations'}
                    disabled={examsLoading || reportLoading}
                  />
                </div>

                <div className="md:col-span-5 space-y-1.5">
                  <Label htmlFor="report-search" className="text-gray-700">
                    Search Records
                  </Label>
                  <SearchInput
                    value={searchQuery}
                    onChange={handleSearchChange}
                    placeholder="Filter by student, roll no, ID, course, or status..."
                  />
                </div>

                <div className="md:col-span-2 flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full md:w-auto"
                    onClick={handleClearFilter}
                    disabled={reportLoading || (!selectedExamId && !searchQuery)}
                  >
                    <X className="h-4 w-4 mr-1.5" />
                    Clear
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Error Alert */}
          {reportError && (
            <Alert variant="destructive" className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{reportError}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fetchReport(activeReport, selectedExamId)}
              >
                Retry
              </Button>
            </Alert>
          )}

          {/* Report Loading State */}
          {reportLoading ? (
            <Card>
              <CardContent className="py-16 flex flex-col items-center justify-center gap-3">
                <Spinner className="h-8 w-8" />
                <p className="text-sm text-gray-500">Generating {activeCardConfig?.title}...</p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* REGISTRATION REPORT */}
              {activeReport === 'registrations' && registrationsData && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard
                      title="Total Registrations"
                      value={registrationsData.summary.total_registrations}
                      icon={<ClipboardCheck className="h-7 w-7 text-blue-500" />}
                      description={`${registrationsData.summary.cancelled} cancelled, ${registrationsData.summary.rejected} rejected`}
                    />
                    <StatCard
                      title="Confirmed"
                      value={registrationsData.summary.confirmed}
                      icon={<CheckCircle2 className="h-7 w-7 text-green-500" />}
                    />
                    <StatCard
                      title="Pending"
                      value={registrationsData.summary.pending}
                      icon={<Clock className="h-7 w-7 text-yellow-500" />}
                    />
                    <StatCard
                      title="Paid Fee Amount"
                      value={formatCurrency(registrationsData.summary.paid_fee_amount)}
                      icon={<IndianRupee className="h-7 w-7 text-emerald-500" />}
                      description={`of ${formatCurrency(registrationsData.summary.total_fee_amount)} total fee`}
                    />
                  </div>

                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg">Registration Records</CardTitle>
                        <span className="text-sm text-gray-500">
                          {filteredRegistrations.length} record{filteredRegistrations.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {filteredRegistrations.length === 0 ? (
                        <EmptyState
                          icon={<ClipboardCheck className="h-10 w-10" />}
                          title="No registration records found"
                          description={
                            selectedExamId || searchQuery
                              ? 'Try clearing or adjusting your examination filter or search query.'
                              : 'No exam registrations have been submitted yet.'
                          }
                        />
                      ) : (
                        <>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Student</TableHead>
                                <TableHead>Examination</TableHead>
                                <TableHead>Registration Date</TableHead>
                                <TableHead>Payment Status</TableHead>
                                <TableHead>Registration Status</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {paginate(filteredRegistrations).map((row) => (
                                <TableRow key={row.id}>
                                  <TableCell>
                                    <div className="font-medium text-gray-900">{row.student_name}</div>
                                    <div className="text-xs text-gray-500">
                                      {row.student_roll_number || 'No Roll No'}
                                      {row.department_code ? ` · ${row.department_code}` : ''}
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    <div className="font-medium text-gray-900">{row.examination_name}</div>
                                    <div className="text-xs text-gray-500">
                                      {row.registration_number} · {row.courses_count} course{row.courses_count === 1 ? '' : 's'} · {formatCurrency(row.total_fee)}
                                    </div>
                                  </TableCell>
                                  <TableCell className="text-gray-600">
                                    {formatDateTime(row.registration_date)}
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant={getStatusBadgeVariant(row.payment_status)}>
                                      {formatLabel(row.payment_status)}
                                    </Badge>
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant={getStatusBadgeVariant(row.registration_status)}>
                                      {formatLabel(row.registration_status)}
                                    </Badge>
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
                </div>
              )}

              {/* PAYMENT REPORT */}
              {activeReport === 'payments' && paymentsData && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard
                      title="Total Transactions"
                      value={paymentsData.summary.total_transactions}
                      icon={<CreditCard className="h-7 w-7 text-blue-500" />}
                    />
                    <StatCard
                      title="Completed Payments"
                      value={paymentsData.summary.completed_count}
                      icon={<CheckCircle2 className="h-7 w-7 text-green-500" />}
                      description={`${paymentsData.summary.pending_count} pending · ${paymentsData.summary.failed_count} failed`}
                    />
                    <StatCard
                      title="Total Collected"
                      value={formatCurrency(paymentsData.summary.total_collected)}
                      icon={<IndianRupee className="h-7 w-7 text-emerald-500" />}
                    />
                    <StatCard
                      title="Total Refunded"
                      value={formatCurrency(paymentsData.summary.total_refunded)}
                      icon={<XCircle className="h-7 w-7 text-gray-500" />}
                      description={`${paymentsData.summary.refunded_count} refunded transaction${paymentsData.summary.refunded_count === 1 ? '' : 's'}`}
                    />
                  </div>

                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg">Payment Transactions</CardTitle>
                        <span className="text-sm text-gray-500">
                          {filteredPayments.length} record{filteredPayments.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {filteredPayments.length === 0 ? (
                        <EmptyState
                          icon={<CreditCard className="h-10 w-10" />}
                          title="No payment transactions found"
                          description={
                            selectedExamId || searchQuery
                              ? 'Try clearing or adjusting your examination filter or search query.'
                              : 'No payment transactions have been recorded yet.'
                          }
                        />
                      ) : (
                        <>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Transaction ID</TableHead>
                                <TableHead>Student</TableHead>
                                <TableHead>Amount</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Date</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {paginate(filteredPayments).map((row) => (
                                <TableRow key={row.id}>
                                  <TableCell>
                                    <div className="font-mono text-xs font-medium text-gray-900">
                                      {row.transaction_id}
                                    </div>
                                    <div className="text-xs text-gray-500 mt-0.5">
                                      {row.examination_name}
                                      {row.payment_method ? ` · ${formatLabel(row.payment_method)}` : ''}
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    <div className="font-medium text-gray-900">{row.student_name}</div>
                                    <div className="text-xs text-gray-500">
                                      {row.student_roll_number || 'No Roll No'}
                                      {row.registration_number ? ` · ${row.registration_number}` : ''}
                                    </div>
                                  </TableCell>
                                  <TableCell className="font-medium text-gray-900">
                                    {formatCurrency(row.amount, row.currency)}
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant={getStatusBadgeVariant(row.payment_status)}>
                                      {formatLabel(row.payment_status)}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="text-gray-600">
                                    {formatDateTime(row.payment_date || row.created_at)}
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
                </div>
              )}

              {/* ATTENDANCE REPORT */}
              {activeReport === 'attendance' && attendanceData && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard
                      title="Total Records"
                      value={attendanceData.summary.total_records}
                      icon={<UserCheck className="h-7 w-7 text-indigo-500" />}
                    />
                    <StatCard
                      title="Present"
                      value={attendanceData.summary.present_count}
                      icon={<CheckCircle2 className="h-7 w-7 text-green-500" />}
                    />
                    <StatCard
                      title="Absent"
                      value={attendanceData.summary.absent_count}
                      icon={<XCircle className="h-7 w-7 text-red-500" />}
                    />
                    <StatCard
                      title="Attendance Rate"
                      value={`${attendanceData.summary.attendance_percentage}%`}
                      icon={<TrendingUp className="h-7 w-7 text-blue-500" />}
                    />
                  </div>

                  {/* Course-wise Attendance Stats Table */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg">Attendance Statistics by Course</CardTitle>
                      <CardDescription>
                        Aggregated present, absent, and attendance percentage per examination and course.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {attendanceCourseStats.length === 0 ? (
                        <EmptyState
                          icon={<UserCheck className="h-10 w-10" />}
                          title="No attendance statistics available"
                          description={
                            selectedExamId
                              ? 'No attendance has been recorded for the selected examination.'
                              : 'No attendance records have been recorded yet.'
                          }
                        />
                      ) : (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Examination</TableHead>
                              <TableHead>Course</TableHead>
                              <TableHead>Total</TableHead>
                              <TableHead>Present</TableHead>
                              <TableHead>Absent</TableHead>
                              <TableHead>Attendance %</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {attendanceCourseStats.map((stat) => (
                              <TableRow key={stat.key}>
                                <TableCell className="font-medium text-gray-900">
                                  {stat.examination_name}
                                </TableCell>
                                <TableCell>
                                  <div className="font-medium text-gray-900">
                                    {stat.course_code} — {stat.course_name}
                                  </div>
                                  <div className="text-xs text-gray-500">{stat.department_name}</div>
                                </TableCell>
                                <TableCell>{stat.total}</TableCell>
                                <TableCell className="text-green-700 font-medium">{stat.present}</TableCell>
                                <TableCell className="text-red-600 font-medium">{stat.absent}</TableCell>
                                <TableCell>
                                  <Badge
                                    variant={
                                      stat.percentage >= 75
                                        ? 'success'
                                        : stat.percentage >= 50
                                        ? 'warning'
                                        : 'destructive'
                                    }
                                  >
                                    {stat.percentage}%
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </CardContent>
                  </Card>

                  {/* Detailed Attendance Records */}
                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg">Detailed Attendance Records</CardTitle>
                        <span className="text-sm text-gray-500">
                          {filteredAttendance.length} record{filteredAttendance.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {filteredAttendance.length === 0 ? (
                        <EmptyState
                          icon={<UserCheck className="h-10 w-10" />}
                          title="No attendance records found"
                          description={
                            selectedExamId || searchQuery
                              ? 'Try clearing or adjusting your examination filter or search query.'
                              : 'No attendance records are available yet.'
                          }
                        />
                      ) : (
                        <>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Student</TableHead>
                                <TableHead>Examination</TableHead>
                                <TableHead>Course</TableHead>
                                <TableHead>Recorded By</TableHead>
                                <TableHead>Date</TableHead>
                                <TableHead>Status</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {paginate(filteredAttendance).map((row) => (
                                <TableRow key={row.id}>
                                  <TableCell>
                                    <div className="font-medium text-gray-900">{row.student_name}</div>
                                    <div className="text-xs text-gray-500">
                                      {row.student_roll_number || 'No Roll No'}
                                    </div>
                                  </TableCell>
                                  <TableCell className="text-gray-900">{row.examination_name}</TableCell>
                                  <TableCell>
                                    <div className="font-medium text-gray-900">
                                      {row.course_code} — {row.course_name}
                                    </div>
                                    {row.remarks && (
                                      <div className="text-xs text-gray-500">Note: {row.remarks}</div>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-gray-600">{row.faculty_name}</TableCell>
                                  <TableCell className="text-gray-600">
                                    {formatDateTime(row.recorded_date)}
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant={getStatusBadgeVariant(row.status)}>
                                      {formatLabel(row.status)}
                                    </Badge>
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
                </div>
              )}

              {/* RESULTS REPORT */}
              {activeReport === 'results' && resultsData && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard
                      title="Total Results"
                      value={resultsData.summary.total_results}
                      icon={<Award className="h-7 w-7 text-amber-500" />}
                      description={`${resultsData.summary.published_count} published · ${resultsData.summary.withheld_count} withheld`}
                    />
                    <StatCard
                      title="Pass Count"
                      value={resultsData.summary.pass_count}
                      icon={<CheckCircle2 className="h-7 w-7 text-green-500" />}
                      description={`${resultsData.summary.pass_percentage}% pass rate`}
                    />
                    <StatCard
                      title="Fail Count"
                      value={resultsData.summary.fail_count}
                      icon={<XCircle className="h-7 w-7 text-red-500" />}
                    />
                    <StatCard
                      title="Average Score"
                      value={`${resultsData.summary.average_percentage}%`}
                      icon={<TrendingUp className="h-7 w-7 text-blue-500" />}
                      description={`Range: ${resultsData.summary.lowest_percentage}% – ${resultsData.summary.highest_percentage}%`}
                    />
                  </div>

                  {/* Course-wise Result Stats & Pass/Fail Counts Table */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg">Result Statistics & Pass/Fail Counts</CardTitle>
                      <CardDescription>
                        Course-wise pass/fail counts, pass rate, and average percentage.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {resultsCourseStats.length === 0 ? (
                        <EmptyState
                          icon={<Award className="h-10 w-10" />}
                          title="No result statistics available"
                          description={
                            selectedExamId
                              ? 'No results have been generated for the selected examination.'
                              : 'No examination results have been generated yet.'
                          }
                        />
                      ) : (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Examination</TableHead>
                              <TableHead>Course</TableHead>
                              <TableHead>Total</TableHead>
                              <TableHead>Pass</TableHead>
                              <TableHead>Fail</TableHead>
                              <TableHead>Pass Rate</TableHead>
                              <TableHead>Avg %</TableHead>
                              <TableHead>Published / Withheld</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {resultsCourseStats.map((stat) => (
                              <TableRow key={stat.key}>
                                <TableCell className="font-medium text-gray-900">
                                  {stat.examination_name}
                                </TableCell>
                                <TableCell>
                                  <div className="font-medium text-gray-900">
                                    {stat.course_code} — {stat.course_name}
                                  </div>
                                </TableCell>
                                <TableCell>{stat.total}</TableCell>
                                <TableCell className="text-green-700 font-medium">{stat.pass_count}</TableCell>
                                <TableCell className="text-red-600 font-medium">{stat.fail_count}</TableCell>
                                <TableCell>
                                  <Badge
                                    variant={
                                      stat.pass_percentage >= 70
                                        ? 'success'
                                        : stat.pass_percentage >= 40
                                        ? 'warning'
                                        : 'destructive'
                                    }
                                  >
                                    {stat.pass_percentage}%
                                  </Badge>
                                </TableCell>
                                <TableCell className="font-medium">{stat.average_percentage}%</TableCell>
                                <TableCell className="text-xs text-gray-600">
                                  {stat.published_count} published · {stat.withheld_count} withheld
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </CardContent>
                  </Card>

                  {/* Detailed Result Records */}
                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg">Detailed Result Records</CardTitle>
                        <span className="text-sm text-gray-500">
                          {filteredResults.length} record{filteredResults.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {filteredResults.length === 0 ? (
                        <EmptyState
                          icon={<Award className="h-10 w-10" />}
                          title="No result records found"
                          description={
                            selectedExamId || searchQuery
                              ? 'Try clearing or adjusting your examination filter or search query.'
                              : 'No result records are available yet.'
                          }
                        />
                      ) : (
                        <>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Student</TableHead>
                                <TableHead>Examination & Course</TableHead>
                                <TableHead>Marks</TableHead>
                                <TableHead>Percentage</TableHead>
                                <TableHead>Grade</TableHead>
                                <TableHead>Outcome</TableHead>
                                <TableHead>Status</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {paginate(filteredResults).map((row) => {
                                const passed = isResultPassed(row);
                                return (
                                  <TableRow key={row.id}>
                                    <TableCell>
                                      <div className="font-medium text-gray-900">{row.student_name}</div>
                                      <div className="text-xs text-gray-500">
                                        {row.student_roll_number || 'No Roll No'}
                                      </div>
                                    </TableCell>
                                    <TableCell>
                                      <div className="font-medium text-gray-900">{row.examination_name}</div>
                                      <div className="text-xs text-gray-500">
                                        {row.course_code} — {row.course_name}
                                      </div>
                                    </TableCell>
                                    <TableCell className="text-gray-900">
                                      {row.marks_obtained} / {row.max_marks}
                                    </TableCell>
                                    <TableCell className="font-medium">{Number(row.percentage).toFixed(2)}%</TableCell>
                                    <TableCell>
                                      <Badge variant="outline">{row.grade || '—'}</Badge>
                                    </TableCell>
                                    <TableCell>
                                      <Badge variant={passed ? 'success' : 'destructive'}>
                                        {passed ? 'Pass' : 'Fail'}
                                      </Badge>
                                    </TableCell>
                                    <TableCell>
                                      <Badge variant={getStatusBadgeVariant(row.status)}>
                                        {formatLabel(row.status)}
                                      </Badge>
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
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
