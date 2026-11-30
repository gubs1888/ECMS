import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import {
  ClipboardCheck,
  CreditCard,
  Eye,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  Filter,
  X,
  Calendar,
  BookOpen,
  User,
  Receipt,
  IndianRupee,
  Clock,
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
  Tabs,
  ConfirmDialog,
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type PaymentStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded';
type TransactionStatus = 'initiated' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded';
type RegistrationStatus = 'pending' | 'confirmed' | 'cancelled' | 'rejected';

interface ExaminationOption {
  id: number;
  name: string;
  status: string;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
}

interface PaymentTransaction {
  id: number;
  transaction_id: string;
  registration_id: number;
  student_id: number;
  amount: number;
  currency?: string;
  payment_method?: string | null;
  payment_gateway?: string | null;
  gateway_transaction_id?: string | null;
  gateway_order_id?: string | null;
  payment_status: TransactionStatus;
  payment_date?: string | null;
  failure_reason?: string | null;
  metadata?: string | null;
  created_at: string;
  updated_at?: string;
}

interface RegistrationCourse {
  id: number;
  code: string;
  name: string;
  credits?: number | null;
  semester_number?: number | null;
  exam_date?: string | null;
  exam_time?: string | null;
  duration_minutes?: number | null;
  max_marks?: number | null;
  passing_marks?: number | null;
}

interface ExamRegistration {
  id: number;
  registration_number: string;
  student_id: number;
  student_user_id?: string;
  student_name: string;
  student_first_name?: string;
  student_last_name?: string;
  student_email?: string;
  student_phone?: string | null;
  roll_number?: string | null;
  department_name?: string | null;
  department_code?: string | null;
  student_semester?: number | null;
  examination_id: number;
  examination_name: string;
  examination_status?: string;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  examination_start_date?: string | null;
  examination_end_date?: string | null;
  registration_date: string;
  total_fee: number;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  course_count?: number;
  created_at: string;
  updated_at?: string;
  latest_payment?: PaymentTransaction | null;
}

interface RegistrationDetail extends ExamRegistration {
  courses: RegistrationCourse[];
  payments: PaymentTransaction[];
  latest_payment: PaymentTransaction | null;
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

interface ConfirmPaymentForm {
  payment_method: string;
  gateway_transaction_id: string;
  notes: string;
}

const ITEMS_PER_PAGE = 10;

const PAYMENT_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'refunded', label: 'Refunded' },
];

const REGISTRATION_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'rejected', label: 'Rejected' },
];

const PAYMENT_METHOD_OPTIONS = [
  { value: 'manual', label: 'Manual / Counter Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer / NEFT / RTGS' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Debit / Credit Card' },
  { value: 'cheque', label: 'Cheque / Demand Draft' },
];

function extractApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError<ApiErrorPayload>(err)) {
    const data = err.response?.data;
    if (Array.isArray(data?.errors) && data.errors.length > 0) {
      return data.errors.map((e) => e.message).join('; ');
    }
    return data?.error || data?.message || err.message || fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

function getPaymentStatusVariant(
  status?: string
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch (status) {
    case 'completed':
      return 'success';
    case 'pending':
    case 'initiated':
      return 'warning';
    case 'processing':
      return 'default';
    case 'failed':
      return 'destructive';
    case 'cancelled':
    case 'refunded':
    default:
      return 'secondary';
  }
}

function getRegistrationStatusVariant(
  status?: string
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch (status) {
    case 'confirmed':
      return 'success';
    case 'pending':
      return 'warning';
    case 'rejected':
      return 'destructive';
    case 'cancelled':
    default:
      return 'secondary';
  }
}

function formatLabel(value?: string | null): string {
  if (!value) return '—';
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatDate(value?: string | null, includeTime = false): string {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? value.replace(' ', 'T') + 'Z'
    : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

function formatCurrency(amount?: number | null, currency = 'INR'): string {
  const num = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency || 'INR'} ${num.toFixed(2)}`;
  }
}

function canConfirmPayment(reg: ExamRegistration): boolean {
  if (reg.registration_status === 'cancelled' || reg.registration_status === 'rejected') {
    return false;
  }
  return reg.payment_status === 'pending' || reg.payment_status === 'processing' || reg.payment_status === 'failed';
}

export default function RegistrationsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const location = useLocation();

  const initialTab = location.pathname.endsWith('/payments') ? 'payments' : 'registrations';
  const [activeTab, setActiveTab] = useState<string>(initialTab);

  useEffect(() => {
    if (location.pathname.endsWith('/payments')) {
      setActiveTab('payments');
    } else if (location.pathname.endsWith('/registrations')) {
      setActiveTab('registrations');
    }
  }, [location.pathname]);

  // Core data states
  const [registrations, setRegistrations] = useState<ExamRegistration[]>([]);
  const [examinations, setExaminations] = useState<ExaminationOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [examinationFilter, setExaminationFilter] = useState<string>('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('');
  const [registrationStatusFilter, setRegistrationStatusFilter] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Detail modal state
  const [detailOpen, setDetailOpen] = useState<boolean>(false);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<RegistrationDetail | null>(null);

  // Confirm payment modal & quick confirm dialog state
  const [confirmTarget, setConfirmTarget] = useState<ExamRegistration | null>(null);
  const [confirmForm, setConfirmForm] = useState<ConfirmPaymentForm>({
    payment_method: 'manual',
    gateway_transaction_id: '',
    notes: '',
  });
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmSubmitting, setConfirmSubmitting] = useState<boolean>(false);
  const [quickConfirmOpen, setQuickConfirmOpen] = useState<boolean>(false);

  // Fetch examinations for filter dropdown
  const fetchExaminations = useCallback(async () => {
    try {
      const res = await api.get<{ examinations?: ExaminationOption[] }>('/examinations');
      setExaminations(res.data?.examinations ?? []);
    } catch {
      // Non-blocking: filter dropdown simply remains empty if examinations fail to load
    }
  }, []);

  // Fetch registrations and enrich with payment transactions
  const fetchRegistrations = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const regParams: Record<string, string> = {};
        if (examinationFilter) regParams.examination_id = examinationFilter;
        if (paymentStatusFilter) regParams.payment_status = paymentStatusFilter;
        if (registrationStatusFilter) regParams.registration_status = registrationStatusFilter;

        const paymentParams: Record<string, string> = {};
        if (examinationFilter) paymentParams.examination_id = examinationFilter;

        const [regResult, paymentResult] = await Promise.allSettled([
          api.get<{ registrations?: ExamRegistration[]; total?: number }>('/registrations', {
            params: regParams,
          }),
          api.get<{ records?: Array<PaymentTransaction & { registration_id: number }> }>(
            '/admin/reports/payments',
            { params: paymentParams }
          ),
        ]);

        if (regResult.status === 'rejected') {
          throw regResult.reason;
        }

        const rawRegistrations = regResult.value.data?.registrations ?? [];

        // Map latest payment transaction per registration_id
        const paymentMap = new Map<number, PaymentTransaction>();
        if (paymentResult.status === 'fulfilled') {
          const paymentRecords = paymentResult.value.data?.records ?? [];
          for (const txn of paymentRecords) {
            if (!paymentMap.has(txn.registration_id)) {
              paymentMap.set(txn.registration_id, txn);
            }
          }
        }

        const enriched = rawRegistrations.map((reg) => ({
          ...reg,
          latest_payment: paymentMap.get(reg.id) ?? null,
        }));

        setRegistrations(enriched);
      } catch (err) {
        setError(extractApiError(err, 'Failed to load exam registrations and payments.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [examinationFilter, paymentStatusFilter, registrationStatusFilter]
  );

  useEffect(() => {
    fetchExaminations();
  }, [fetchExaminations]);

  useEffect(() => {
    fetchRegistrations(false);
  }, [fetchRegistrations]);

  // Reset pagination when filters, search, or tab change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, examinationFilter, paymentStatusFilter, registrationStatusFilter, activeTab]);

  // Open detail modal
  const handleViewDetails = useCallback(async (registration: ExamRegistration) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);

    try {
      const res = await api.get<{ registration: RegistrationDetail }>(
        `/registrations/${registration.id}`
      );
      setSelectedDetail(res.data.registration);
    } catch (err) {
      setDetailError(extractApiError(err, 'Failed to load registration details.'));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Open confirm payment dialog
  const openConfirmPaymentModal = useCallback((registration: ExamRegistration) => {
    setConfirmTarget(registration);
    setConfirmForm({
      payment_method: registration.latest_payment?.payment_method || 'manual',
      gateway_transaction_id: registration.latest_payment?.gateway_transaction_id || '',
      notes: '',
    });
    setConfirmError(null);
    setQuickConfirmOpen(false);
  }, []);

  const closeConfirmPaymentModal = useCallback(() => {
    if (confirmSubmitting) return;
    setConfirmTarget(null);
    setConfirmError(null);
    setQuickConfirmOpen(false);
  }, [confirmSubmitting]);

  const handleConfirmPaymentSubmit = async () => {
    if (!confirmTarget) return;

    setConfirmSubmitting(true);
    setConfirmError(null);

    try {
      const payload: Record<string, string> = {};
      if (confirmForm.payment_method.trim()) {
        payload.payment_method = confirmForm.payment_method.trim();
      }
      if (confirmForm.gateway_transaction_id.trim()) {
        payload.gateway_transaction_id = confirmForm.gateway_transaction_id.trim();
      }
      if (confirmForm.notes.trim()) {
        payload.notes = confirmForm.notes.trim();
      }

      const res = await api.post<{
        message?: string;
        registration?: ExamRegistration;
        payment?: PaymentTransaction;
      }>(`/registrations/${confirmTarget.id}/confirm-payment`, payload);

      toast({
        title: 'Payment Confirmed',
        description:
          res.data?.message ||
          `Payment confirmed for ${confirmTarget.student_name} (${confirmTarget.registration_number}).`,
        variant: 'success',
      });

      const confirmedId = confirmTarget.id;
      setConfirmTarget(null);
      setQuickConfirmOpen(false);

      await fetchRegistrations(true);

      if (detailOpen && selectedDetail?.id === confirmedId) {
        try {
          const detailRes = await api.get<{ registration: RegistrationDetail }>(
            `/registrations/${confirmedId}`
          );
          setSelectedDetail(detailRes.data.registration);
        } catch {
          // Ignore secondary detail refresh error
        }
      }
    } catch (err) {
      const msg = extractApiError(err, 'Failed to confirm payment.');
      setConfirmError(msg);
      toast({
        title: 'Confirmation Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setConfirmSubmitting(false);
    }
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setExaminationFilter('');
    setPaymentStatusFilter('');
    setRegistrationStatusFilter('');
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() || examinationFilter || paymentStatusFilter || registrationStatusFilter
  );

  // Client-side search by student name, registration number, roll number, or transaction ID
  const filteredRegistrations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return registrations;
    return registrations.filter((reg) => {
      const studentName = (reg.student_name || '').toLowerCase();
      const regNumber = (reg.registration_number || '').toLowerCase();
      const rollNumber = (reg.roll_number || '').toLowerCase();
      const txnId = (reg.latest_payment?.transaction_id || '').toLowerCase();
      return (
        studentName.includes(q) ||
        regNumber.includes(q) ||
        rollNumber.includes(q) ||
        txnId.includes(q)
      );
    });
  }, [registrations, searchQuery]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredRegistrations.length / ITEMS_PER_PAGE));
  const paginatedRegistrations = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredRegistrations.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredRegistrations, currentPage]);

  // Summary stats computed from fetched API data
  const stats = useMemo(() => {
    let confirmedCount = 0;
    let pendingPaymentsCount = 0;
    let totalCollected = 0;

    for (const reg of filteredRegistrations) {
      if (reg.registration_status === 'confirmed') {
        confirmedCount += 1;
      }
      if (
        (reg.payment_status === 'pending' || reg.payment_status === 'processing') &&
        reg.registration_status !== 'cancelled' &&
        reg.registration_status !== 'rejected'
      ) {
        pendingPaymentsCount += 1;
      }
      if (reg.payment_status === 'completed') {
        totalCollected += Number(reg.latest_payment?.amount ?? reg.total_fee ?? 0);
      }
    }

    return {
      total: filteredRegistrations.length,
      confirmedCount,
      pendingPaymentsCount,
      totalCollected,
    };
  }, [filteredRegistrations]);

  const examinationSelectOptions = useMemo(
    () =>
      examinations.map((exam) => ({
        value: String(exam.id),
        label: exam.academic_session_name
          ? `${exam.name} (${exam.academic_session_name})`
          : exam.name,
      })),
    [examinations]
  );

  if (loading && registrations.length === 0) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Exam Registrations &amp; Payments
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Review student exam registrations and track payment status. Payment confirmation is unavailable until a verified payment provider is configured.
            {user?.firstName ? ` Signed in as ${user.firstName} ${user.lastName}.` : ''}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => fetchRegistrations(true)}
          disabled={refreshing || loading}
          className="self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Registrations"
          value={stats.total}
          icon={<ClipboardCheck className="h-6 w-6 text-blue-600" />}
          description="Matching current filters"
        />
        <StatCard
          title="Confirmed Registrations"
          value={stats.confirmedCount}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
          description="Approved for examination"
        />
        <StatCard
          title="Pending Payments"
          value={stats.pendingPaymentsCount}
          icon={<Clock className="h-6 w-6 text-yellow-600" />}
          description="Awaiting fee confirmation"
        />
        <StatCard
          title="Fee Collected"
          value={formatCurrency(stats.totalCollected)}
          icon={<IndianRupee className="h-6 w-6 text-emerald-600" />}
          description="Completed payments total"
        />
      </div>

      {/* API Error Alert */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchRegistrations(false)}
            className="shrink-0 bg-white"
          >
            Retry
          </Button>
        </Alert>
      )}

      {/* Main Card with Tabs & Filters */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <CardTitle className="text-lg">
                {activeTab === 'registrations' ? 'Student Registrations' : 'Payment Records'}
              </CardTitle>
              <CardDescription>
                {activeTab === 'registrations'
                  ? 'Inspect student exam registrations and manage payment approvals.'
                  : 'Monitor payment transactions, gateway statuses, and confirm pending fee payments.'}
              </CardDescription>
            </div>
          </div>

          <div className="mt-4">
            <Tabs
              activeTab={activeTab}
              onChange={setActiveTab}
              tabs={[
                { id: 'registrations', label: 'Registrations', count: filteredRegistrations.length },
                { id: 'payments', label: 'Payments', count: filteredRegistrations.length },
              ]}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Search and Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-4">
              <Label className="text-xs text-gray-500 mb-1.5 block">Search</Label>
              <SearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search student name or registration #..."
              />
            </div>

            <div className="lg:col-span-3">
              <Label htmlFor="filter-exam" className="text-xs text-gray-500 mb-1.5 block">
                Examination
              </Label>
              <Select
                id="filter-exam"
                value={examinationFilter}
                onChange={(e) => setExaminationFilter(e.target.value)}
                options={examinationSelectOptions}
                placeholder="All Examinations"
              />
            </div>

            <div className="lg:col-span-2">
              <Label htmlFor="filter-payment-status" className="text-xs text-gray-500 mb-1.5 block">
                Payment Status
              </Label>
              <Select
                id="filter-payment-status"
                value={paymentStatusFilter}
                onChange={(e) => setPaymentStatusFilter(e.target.value)}
                options={PAYMENT_STATUS_OPTIONS}
                placeholder="All Statuses"
              />
            </div>

            <div className="lg:col-span-2">
              <Label htmlFor="filter-reg-status" className="text-xs text-gray-500 mb-1.5 block">
                Registration Status
              </Label>
              <Select
                id="filter-reg-status"
                value={registrationStatusFilter}
                onChange={(e) => setRegistrationStatusFilter(e.target.value)}
                options={REGISTRATION_STATUS_OPTIONS}
                placeholder="All Statuses"
              />
            </div>

            <div className="lg:col-span-1 flex justify-end">
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="w-full h-10 text-gray-600"
                  title="Clear filters"
                >
                  <X className="h-4 w-4 mr-1" />
                  Clear
                </Button>
              ) : (
                <div className="hidden lg:flex h-10 items-center justify-center text-gray-400">
                  <Filter className="h-4 w-4" />
                </div>
              )}
            </div>
          </div>

          {/* Content Area */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-500 gap-3">
              <Spinner className="h-7 w-7" />
              <span className="text-sm">Loading records...</span>
            </div>
          ) : filteredRegistrations.length === 0 ? (
            activeTab === 'registrations' ? (
              <EmptyState
                icon={<ClipboardCheck className="h-12 w-12 text-gray-400" />}
                title={
                  hasActiveFilters
                    ? 'No matching exam registrations found'
                    : 'No exam registrations yet'
                }
                description={
                  hasActiveFilters
                    ? 'Try adjusting your search query or filter selections.'
                    : 'Student examination registrations will appear here once submitted.'
                }
                action={
                  hasActiveFilters ? (
                    <Button variant="outline" onClick={handleClearFilters}>
                      Clear Filters
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <EmptyState
                icon={<CreditCard className="h-12 w-12 text-gray-400" />}
                title={
                  hasActiveFilters ? 'No matching payment records found' : 'No payment records yet'
                }
                description={
                  hasActiveFilters
                    ? 'Try adjusting your search query or status filters.'
                    : 'Payment transactions and pending fee records will appear here.'
                }
                action={
                  hasActiveFilters ? (
                    <Button variant="outline" onClick={handleClearFilters}>
                      Clear Filters
                    </Button>
                  ) : undefined
                }
              />
            )
          ) : activeTab === 'registrations' ? (
            /* REGISTRATIONS TAB TABLE */
            <div className="rounded-md border border-gray-200 overflow-hidden">
              <Table>
                <TableHeader className="bg-gray-50">
                  <TableRow>
                    <TableHead>Registration #</TableHead>
                    <TableHead>Student Name</TableHead>
                    <TableHead>Examination</TableHead>
                    <TableHead>Registration Date</TableHead>
                    <TableHead>Payment Status</TableHead>
                    <TableHead>Registration Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedRegistrations.map((reg) => (
                    <TableRow key={reg.id}>
                      <TableCell className="font-medium text-gray-900">
                        <div>{reg.registration_number}</div>
                        <div className="text-xs text-gray-500">
                          {reg.course_count ?? 0}{' '}
                          {reg.course_count === 1 ? 'course' : 'courses'} &bull;{' '}
                          {formatCurrency(reg.total_fee)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-gray-900">{reg.student_name}</div>
                        <div className="text-xs text-gray-500">
                          {reg.roll_number || reg.student_user_id || reg.student_email || '—'}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-gray-900">{reg.examination_name}</div>
                        {reg.academic_session_name && (
                          <div className="text-xs text-gray-500">{reg.academic_session_name}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-gray-600 whitespace-nowrap">
                        {formatDate(reg.registration_date)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getPaymentStatusVariant(reg.payment_status)}>
                          {formatLabel(reg.payment_status)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={getRegistrationStatusVariant(reg.registration_status)}>
                          {formatLabel(reg.registration_status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleViewDetails(reg)}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1.5" />
                            View
                          </Button>
                          {canConfirmPayment(reg) && (
                            <Button size="sm" disabled title="Configure verified payment provider callbacks to enable payment confirmation">
                              Payment provider required
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            /* PAYMENTS TAB TABLE */
            <div className="rounded-md border border-gray-200 overflow-hidden">
              <Table>
                <TableHeader className="bg-gray-50">
                  <TableRow>
                    <TableHead>Transaction ID</TableHead>
                    <TableHead>Student &amp; Registration</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Payment Date</TableHead>
                    <TableHead>Gateway</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedRegistrations.map((reg) => {
                    const txn = reg.latest_payment;
                    const amount = txn?.amount ?? reg.total_fee;
                    const currency = txn?.currency || 'INR';
                    const paymentDate = txn?.payment_date || (txn ? txn.created_at : null);
                    const gatewayLabel = txn?.payment_gateway
                      ? formatLabel(txn.payment_gateway)
                      : txn?.payment_method
                        ? formatLabel(txn.payment_method)
                        : 'Not Initiated';

                    return (
                      <TableRow key={reg.id}>
                        <TableCell className="font-mono text-xs sm:text-sm text-gray-900">
                          {txn?.transaction_id ? (
                            <div>
                              <span className="font-medium">{txn.transaction_id}</span>
                              {txn.gateway_transaction_id && (
                                <div className="text-xs text-gray-500">
                                  Ref: {txn.gateway_transaction_id}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400 font-sans">No transaction yet</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-gray-900">{reg.student_name}</div>
                          <div className="text-xs text-gray-500">
                            {reg.registration_number} &bull; {reg.examination_name}
                          </div>
                        </TableCell>
                        <TableCell className="font-medium text-gray-900 whitespace-nowrap">
                          {formatCurrency(amount, currency)}
                        </TableCell>
                        <TableCell className="text-gray-600 whitespace-nowrap">
                          {formatDate(paymentDate, Boolean(txn?.payment_date))}
                        </TableCell>
                        <TableCell className="text-gray-700">
                          <div>{gatewayLabel}</div>
                          {txn?.payment_method && txn?.payment_gateway && (
                            <div className="text-xs text-gray-500">
                              via {formatLabel(txn.payment_method)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={getPaymentStatusVariant(reg.payment_status)}>
                            {formatLabel(reg.payment_status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleViewDetails(reg)}
                            >
                              <Eye className="h-3.5 w-3.5 mr-1.5" />
                              Details
                            </Button>
                            {canConfirmPayment(reg) && (
                              <Button size="sm" disabled title="Configure verified payment provider callbacks to enable payment confirmation">
                                Payment provider required
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Pagination */}
          {!loading && filteredRegistrations.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2">
              <p className="text-xs text-gray-500">
                Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–
                {Math.min(currentPage * ITEMS_PER_PAGE, filteredRegistrations.length)} of{' '}
                {filteredRegistrations.length}{' '}
                {filteredRegistrations.length === 1 ? 'record' : 'records'}
              </p>
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Registration Details Dialog */}
      <Dialog
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={
          selectedDetail
            ? `Registration ${selectedDetail.registration_number}`
            : 'Registration Details'
        }
        description="Complete student, examination, course, and payment transaction breakdown."
        className="max-w-2xl"
      >
        {detailLoading ? (
          <div className="flex flex-col items-center justify-center py-10 gap-3 text-gray-500">
            <Spinner className="h-7 w-7" />
            <span className="text-sm">Loading registration details...</span>
          </div>
        ) : detailError ? (
          <div className="space-y-4">
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{detailError}</span>
            </Alert>
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setDetailOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        ) : selectedDetail ? (
          <div className="space-y-5">
            {/* Status Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gray-50 p-4 border border-gray-200">
              <div>
                <p className="text-xs text-gray-500">Total Fee</p>
                <p className="text-xl font-bold text-gray-900">
                  {formatCurrency(
                    selectedDetail.total_fee,
                    selectedDetail.latest_payment?.currency || 'INR'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-right mr-2">
                  <span className="text-xs text-gray-500 block mb-1">Payment</span>
                  <Badge variant={getPaymentStatusVariant(selectedDetail.payment_status)}>
                    {formatLabel(selectedDetail.payment_status)}
                  </Badge>
                </div>
                <div className="text-right">
                  <span className="text-xs text-gray-500 block mb-1">Registration</span>
                  <Badge variant={getRegistrationStatusVariant(selectedDetail.registration_status)}>
                    {formatLabel(selectedDetail.registration_status)}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Student & Exam Info Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-lg border border-gray-200 p-3.5 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-gray-900">
                  <User className="h-4 w-4 text-blue-600" />
                  <span>Student Information</span>
                </div>
                <div className="space-y-1 text-gray-600">
                  <p>
                    <span className="text-gray-400">Name:</span>{' '}
                    <span className="font-medium text-gray-900">{selectedDetail.student_name}</span>
                  </p>
                  <p>
                    <span className="text-gray-400">Roll / ID:</span>{' '}
                    {selectedDetail.roll_number || selectedDetail.student_user_id || '—'}
                  </p>
                  <p>
                    <span className="text-gray-400">Email:</span>{' '}
                    {selectedDetail.student_email || '—'}
                  </p>
                  {selectedDetail.department_name && (
                    <p>
                      <span className="text-gray-400">Department:</span>{' '}
                      {selectedDetail.department_name}
                      {selectedDetail.department_code ? ` (${selectedDetail.department_code})` : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-gray-200 p-3.5 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-gray-900">
                  <Calendar className="h-4 w-4 text-blue-600" />
                  <span>Examination Information</span>
                </div>
                <div className="space-y-1 text-gray-600">
                  <p>
                    <span className="text-gray-400">Exam:</span>{' '}
                    <span className="font-medium text-gray-900">
                      {selectedDetail.examination_name}
                    </span>
                  </p>
                  <p>
                    <span className="text-gray-400">Type:</span>{' '}
                    {selectedDetail.examination_type_name || '—'}
                  </p>
                  <p>
                    <span className="text-gray-400">Session:</span>{' '}
                    {selectedDetail.academic_session_name || '—'}
                  </p>
                  <p>
                    <span className="text-gray-400">Registered On:</span>{' '}
                    {formatDate(selectedDetail.registration_date, true)}
                  </p>
                </div>
              </div>
            </div>

            {/* Registered Courses */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                <BookOpen className="h-4 w-4 text-blue-600" />
                <span>Registered Courses ({selectedDetail.courses?.length ?? 0})</span>
              </div>
              {selectedDetail.courses && selectedDetail.courses.length > 0 ? (
                <div className="rounded-md border border-gray-200 overflow-hidden">
                  <Table>
                    <TableHeader className="bg-gray-50">
                      <TableRow>
                        <TableHead className="h-9 text-xs">Code</TableHead>
                        <TableHead className="h-9 text-xs">Course Name</TableHead>
                        <TableHead className="h-9 text-xs">Credits</TableHead>
                        <TableHead className="h-9 text-xs">Exam Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedDetail.courses.map((course) => (
                        <TableRow key={course.id}>
                          <TableCell className="py-2 font-mono text-xs font-medium">
                            {course.code}
                          </TableCell>
                          <TableCell className="py-2 text-xs text-gray-900">{course.name}</TableCell>
                          <TableCell className="py-2 text-xs text-gray-600">
                            {course.credits ?? '—'}
                          </TableCell>
                          <TableCell className="py-2 text-xs text-gray-600">
                            {formatDate(course.exam_date)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-xs text-gray-500">No courses attached to this registration.</p>
              )}
            </div>

            {/* Payment Transactions History */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                <Receipt className="h-4 w-4 text-blue-600" />
                <span>Payment Transactions ({selectedDetail.payments?.length ?? 0})</span>
              </div>
              {selectedDetail.payments && selectedDetail.payments.length > 0 ? (
                <div className="rounded-md border border-gray-200 overflow-hidden">
                  <Table>
                    <TableHeader className="bg-gray-50">
                      <TableRow>
                        <TableHead className="h-9 text-xs">Transaction ID</TableHead>
                        <TableHead className="h-9 text-xs">Amount</TableHead>
                        <TableHead className="h-9 text-xs">Gateway / Method</TableHead>
                        <TableHead className="h-9 text-xs">Date</TableHead>
                        <TableHead className="h-9 text-xs">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedDetail.payments.map((txn) => (
                        <TableRow key={txn.id}>
                          <TableCell className="py-2 font-mono text-xs">
                            {txn.transaction_id}
                          </TableCell>
                          <TableCell className="py-2 text-xs font-medium">
                            {formatCurrency(txn.amount, txn.currency || 'INR')}
                          </TableCell>
                          <TableCell className="py-2 text-xs text-gray-600">
                            {formatLabel(txn.payment_gateway)}
                            {txn.payment_method ? ` (${formatLabel(txn.payment_method)})` : ''}
                          </TableCell>
                          <TableCell className="py-2 text-xs text-gray-600">
                            {formatDate(txn.payment_date || txn.created_at, true)}
                          </TableCell>
                          <TableCell className="py-2">
                            <Badge variant={getPaymentStatusVariant(txn.payment_status)}>
                              {formatLabel(txn.payment_status)}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-xs text-gray-500">
                  No payment transactions recorded yet for this registration.
                </p>
              )}
            </div>

            {/* Detail Footer Actions */}
            <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
              {canConfirmPayment(selectedDetail) && (
                <Button disabled title="Configure verified payment provider callbacks to enable payment confirmation">
                  Payment provider required
                </Button>
              )}
              <Button variant="outline" onClick={() => setDetailOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Manual Payment Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmTarget) && !quickConfirmOpen}
        onClose={closeConfirmPaymentModal}
        title="Confirm Fee Payment"
        description={
          confirmTarget
            ? `Manually verify and confirm payment for ${confirmTarget.student_name} (${confirmTarget.registration_number}).`
            : undefined
        }
      >
        {confirmTarget && (
          <div className="space-y-4">
            <div className="rounded-lg bg-gray-50 border border-gray-200 p-3.5 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-500">Student:</span>
                <span className="font-medium text-gray-900">{confirmTarget.student_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Examination:</span>
                <span className="font-medium text-gray-900">{confirmTarget.examination_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Fee Amount:</span>
                <span className="font-semibold text-gray-900">
                  {formatCurrency(
                    confirmTarget.latest_payment?.amount ?? confirmTarget.total_fee,
                    confirmTarget.latest_payment?.currency || 'INR'
                  )}
                </span>
              </div>
              {confirmTarget.latest_payment?.transaction_id && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Existing Transaction:</span>
                  <span className="font-mono text-xs text-gray-700">
                    {confirmTarget.latest_payment.transaction_id}
                  </span>
                </div>
              )}
            </div>

            {confirmError && (
              <Alert variant="destructive" className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{confirmError}</span>
              </Alert>
            )}

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="confirm-payment-method">Payment Method</Label>
                <Select
                  id="confirm-payment-method"
                  value={confirmForm.payment_method}
                  onChange={(e) =>
                    setConfirmForm((prev) => ({ ...prev, payment_method: e.target.value }))
                  }
                  options={PAYMENT_METHOD_OPTIONS}
                  disabled={confirmSubmitting}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-gateway-ref">
                  Receipt / Gateway Reference ID (Optional)
                </Label>
                <Input
                  id="confirm-gateway-ref"
                  value={confirmForm.gateway_transaction_id}
                  onChange={(e) =>
                    setConfirmForm((prev) => ({
                      ...prev,
                      gateway_transaction_id: e.target.value,
                    }))
                  }
                  placeholder="e.g. UTR / Bank Ref / Receipt #"
                  disabled={confirmSubmitting}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-notes">Admin Notes (Optional)</Label>
                <Textarea
                  id="confirm-notes"
                  value={confirmForm.notes}
                  onChange={(e) =>
                    setConfirmForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Optional verification remarks..."
                  disabled={confirmSubmitting}
                  className="min-h-[70px]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeConfirmPaymentModal}
                disabled={confirmSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => setQuickConfirmOpen(true)}
                disabled={confirmSubmitting}
              >
                <CheckCircle2 className="h-4 w-4 mr-2" />
                Confirm Payment
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Final Confirmation Prompt */}
      <ConfirmDialog
        open={Boolean(confirmTarget) && quickConfirmOpen}
        onClose={() => {
          if (!confirmSubmitting) setQuickConfirmOpen(false);
        }}
        onConfirm={handleConfirmPaymentSubmit}
        title="Finalize Payment Confirmation"
        description={
          confirmTarget
            ? `Are you sure you want to mark payment as completed and confirm registration ${confirmTarget.registration_number} for ${confirmTarget.student_name}?`
            : ''
        }
        confirmText="Yes, Confirm Payment"
        cancelText="Back"
        loading={confirmSubmitting}
      />
    </div>
  );
}
