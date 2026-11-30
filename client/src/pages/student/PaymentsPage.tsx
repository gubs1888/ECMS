import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  CreditCard,
  RefreshCw,
  Eye,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Clock,
  Receipt,
  IndianRupee,
  Info,
  X,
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

type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'refunded';

type TransactionStatus =
  | 'initiated'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'refunded';

type RegistrationStatus = 'pending' | 'confirmed' | 'cancelled' | 'rejected';

interface PaymentTransaction {
  id: number;
  transaction_id: string;
  registration_id: number;
  student_id: number;
  amount: number;
  currency?: string | null;
  payment_method?: string | null;
  payment_gateway?: string | null;
  gateway_transaction_id?: string | null;
  gateway_order_id?: string | null;
  payment_status: TransactionStatus;
  payment_date?: string | null;
  failure_reason?: string | null;
  metadata?: string | null;
  created_at: string;
  updated_at?: string | null;
}

interface StudentRegistrationPayment {
  id: number;
  registration_number: string;
  student_id: number;
  examination_id: number;
  examination_name: string;
  examination_status?: string | null;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  registration_date: string;
  total_fee: number;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  course_count?: number;
  created_at: string;
  updated_at?: string | null;
  gateway_configured?: boolean;
  latest_transaction?: PaymentTransaction | null;
  transactions?: PaymentTransaction[];
}

interface PaymentStatusResponse {
  registration_id: number;
  registration_number: string;
  examination_id: number;
  examination_name: string;
  total_fee: number;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  gateway_configured: boolean;
  latest_transaction: PaymentTransaction | null;
  transactions: PaymentTransaction[];
}

interface InitiatePaymentResponse {
  message: string;
  payment: PaymentTransaction;
  gateway_configured: boolean;
  note?: string;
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

const ITEMS_PER_PAGE = 10;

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
  status?: string | null
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch (status) {
    case 'completed':
      return 'success';
    case 'pending':
    case 'initiated':
      return 'warning';
    case 'failed':
      return 'destructive';
    case 'processing':
      return 'default';
    case 'cancelled':
    case 'refunded':
    default:
      return 'secondary';
  }
}

function getRegistrationStatusVariant(
  status?: string | null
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
  const numeric = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numeric);
  } catch {
    return `${currency || 'INR'} ${numeric.toFixed(2)}`;
  }
}

function canInitiatePayment(reg: StudentRegistrationPayment): boolean {
  if (reg.registration_status === 'cancelled' || reg.registration_status === 'rejected') {
    return false;
  }
  return reg.payment_status === 'pending' || reg.payment_status === 'failed';
}

export default function PaymentsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [payments, setPayments] = useState<StudentRegistrationPayment[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    variant: 'default' | 'warning' | 'success' | 'destructive';
    title: string;
    message: string;
  } | null>(null);

  // Filters & pagination
  const [activeTab, setActiveTab] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Per-row action loading state
  const [initiatingId, setInitiatingId] = useState<number | null>(null);
  const [checkingId, setCheckingId] = useState<number | null>(null);

  // Detail modal state
  const [detailOpen, setDetailOpen] = useState<boolean>(false);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] =
    useState<StudentRegistrationPayment | null>(null);

  const fetchPayments = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const res = await api.get<{
        registrations?: StudentRegistrationPayment[];
        total?: number;
      }>('/registrations');

      const registrations = res.data?.registrations ?? [];

      if (registrations.length === 0) {
        setPayments([]);
        return;
      }

      const statusResults = await Promise.allSettled(
        registrations.map((reg) =>
          api.get<PaymentStatusResponse>(`/registrations/${reg.id}/payment-status`)
        )
      );

      const enriched = registrations.map((reg, index) => {
        const result = statusResults[index];
        if (result.status === 'fulfilled') {
          const statusData = result.value.data;
          return {
            ...reg,
            payment_status: statusData.payment_status ?? reg.payment_status,
            registration_status:
              statusData.registration_status ?? reg.registration_status,
            gateway_configured: statusData.gateway_configured,
            latest_transaction: statusData.latest_transaction ?? null,
            transactions: statusData.transactions ?? [],
          };
        }
        return reg;
      });

      setPayments(enriched);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load your payment records.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery]);

  const handleInitiatePayment = async (reg: StudentRegistrationPayment) => {
    setInitiatingId(reg.id);
    setActionNotice(null);

    try {
      const res = await api.post<InitiatePaymentResponse>(
        `/registrations/${reg.id}/initiate-payment`,
        {}
      );

      const { message, payment, gateway_configured, note } = res.data;
      const displayMessage = note || message;

      setActionNotice({
        variant: gateway_configured ? 'success' : 'warning',
        title: message || 'Payment Initiated',
        message: displayMessage,
      });

      toast({
        title: message || 'Payment Initiated',
        description: displayMessage,
        variant: gateway_configured ? 'success' : 'default',
      });

      // Refresh status for this registration so transaction list and status stay synced
      try {
        const statusRes = await api.get<PaymentStatusResponse>(
          `/registrations/${reg.id}/payment-status`
        );
        const statusData = statusRes.data;

        setPayments((prev) =>
          prev.map((item) =>
            item.id === reg.id
              ? {
                  ...item,
                  payment_status: statusData.payment_status,
                  registration_status: statusData.registration_status,
                  gateway_configured: statusData.gateway_configured,
                  latest_transaction: statusData.latest_transaction ?? payment,
                  transactions: statusData.transactions ?? [payment],
                }
              : item
          )
        );

        setSelectedPayment((prev) =>
          prev && prev.id === reg.id
            ? {
                ...prev,
                payment_status: statusData.payment_status,
                registration_status: statusData.registration_status,
                gateway_configured: statusData.gateway_configured,
                latest_transaction: statusData.latest_transaction ?? payment,
                transactions: statusData.transactions ?? [payment],
              }
            : prev
        );
      } catch {
        setPayments((prev) =>
          prev.map((item) =>
            item.id === reg.id
              ? {
                  ...item,
                  payment_status: 'processing',
                  gateway_configured,
                  latest_transaction: payment,
                  transactions: [payment, ...(item.transactions ?? [])],
                }
              : item
          )
        );
      }
    } catch (err) {
      const errMsg = extractApiError(err, 'Failed to initiate payment.');
      setActionNotice({
        variant: 'destructive',
        title: 'Payment Initiation Failed',
        message: errMsg,
      });
      toast({
        title: 'Payment Initiation Failed',
        description: errMsg,
        variant: 'destructive',
      });
    } finally {
      setInitiatingId(null);
    }
  };

  const handleCheckPaymentStatus = async (
    reg: StudentRegistrationPayment,
    openModal = true
  ) => {
    setCheckingId(reg.id);
    if (openModal) {
      setSelectedPayment(reg);
      setDetailOpen(true);
      setDetailLoading(true);
      setDetailError(null);
    }

    try {
      const res = await api.get<PaymentStatusResponse>(
        `/registrations/${reg.id}/payment-status`
      );
      const statusData = res.data;

      const updatedReg: StudentRegistrationPayment = {
        ...reg,
        payment_status: statusData.payment_status,
        registration_status: statusData.registration_status,
        gateway_configured: statusData.gateway_configured,
        latest_transaction: statusData.latest_transaction ?? null,
        transactions: statusData.transactions ?? [],
      };

      setPayments((prev) =>
        prev.map((item) => (item.id === reg.id ? updatedReg : item))
      );

      if (openModal) {
        setSelectedPayment(updatedReg);
      }

      toast({
        title: 'Payment Status Updated',
        description: `${reg.registration_number}: ${formatLabel(
          statusData.payment_status
        )}`,
        variant:
          statusData.payment_status === 'completed'
            ? 'success'
            : statusData.payment_status === 'failed'
            ? 'destructive'
            : 'default',
      });
    } catch (err) {
      const errMsg = extractApiError(err, 'Failed to check payment status.');
      if (openModal) {
        setDetailError(errMsg);
      }
      toast({
        title: 'Status Check Failed',
        description: errMsg,
        variant: 'destructive',
      });
    } finally {
      setCheckingId(null);
      if (openModal) {
        setDetailLoading(false);
      }
    }
  };

  const openDetailModal = (reg: StudentRegistrationPayment) => {
    handleCheckPaymentStatus(reg, true);
  };

  // Summary statistics computed from API data
  const stats = useMemo(() => {
    const totalCount = payments.length;
    const completedList = payments.filter((p) => p.payment_status === 'completed');
    const pendingList = payments.filter(
      (p) =>
        (p.payment_status === 'pending' ||
          p.payment_status === 'processing' ||
          p.payment_status === 'failed') &&
        p.registration_status !== 'cancelled' &&
        p.registration_status !== 'rejected'
    );

    const totalFee = payments.reduce((sum, p) => sum + Number(p.total_fee || 0), 0);
    const totalPaid = completedList.reduce(
      (sum, p) => sum + Number(p.total_fee || 0),
      0
    );
    const totalOutstanding = pendingList.reduce(
      (sum, p) => sum + Number(p.total_fee || 0),
      0
    );

    return {
      totalCount,
      completedCount: completedList.length,
      pendingCount: pendingList.length,
      totalFee,
      totalPaid,
      totalOutstanding,
    };
  }, [payments]);

  // Tab counts
  const tabs = useMemo(
    () => [
      { id: 'all', label: 'All', count: payments.length },
      {
        id: 'pending',
        label: 'Pending',
        count: payments.filter((p) => p.payment_status === 'pending').length,
      },
      {
        id: 'processing',
        label: 'Processing',
        count: payments.filter((p) => p.payment_status === 'processing').length,
      },
      {
        id: 'completed',
        label: 'Completed',
        count: payments.filter((p) => p.payment_status === 'completed').length,
      },
      {
        id: 'failed',
        label: 'Failed',
        count: payments.filter((p) => p.payment_status === 'failed').length,
      },
    ],
    [payments]
  );

  // Filtered payments
  const filteredPayments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return payments.filter((item) => {
      if (activeTab !== 'all' && item.payment_status !== activeTab) {
        return false;
      }
      if (!query) return true;
      const txnId = item.latest_transaction?.transaction_id?.toLowerCase() ?? '';
      return (
        item.registration_number.toLowerCase().includes(query) ||
        item.examination_name.toLowerCase().includes(query) ||
        (item.academic_session_name?.toLowerCase().includes(query) ?? false) ||
        txnId.includes(query)
      );
    });
  }, [payments, activeTab, searchQuery]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredPayments.length / ITEMS_PER_PAGE)
  );
  const paginatedPayments = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredPayments.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredPayments, currentPage]);

  if (loading && payments.length === 0) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            My Payments
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            View your examination fee payments, initiate pending transactions, and
            track payment status{user ? ` for ${user.firstName} ${user.lastName}` : ''}.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => fetchPayments(true)}
          disabled={refreshing}
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
          />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      {/* Payment Gateway Configuration Notice */}
      <Alert variant="warning" className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-yellow-700" />
        <div>
          <p className="font-medium text-yellow-900">Payment Gateway Notice</p>
          <p className="mt-0.5 text-yellow-800">
            Payment gateway integration requires configuration. Contact your
            administrator for payment processing.
          </p>
        </div>
      </Alert>

      {/* Action feedback notice (e.g. from Initiate Payment response) */}
      {actionNotice && (
        <Alert
          variant={actionNotice.variant}
          className="flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-medium">{actionNotice.title}</p>
              <p className="mt-0.5">{actionNotice.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="rounded p-1 opacity-70 hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <X className="h-4 w-4" />
          </button>
        </Alert>
      )}

      {/* Error Alert */}
      {error && (
        <Alert
          variant="destructive"
          className="flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchPayments(true)}
          >
            Retry
          </Button>
        </Alert>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Registrations"
          value={stats.totalCount}
          description="Exam fee records"
          icon={<Receipt className="h-6 w-6 text-blue-600" />}
        />
        <StatCard
          title="Completed Payments"
          value={stats.completedCount}
          description={`${formatCurrency(stats.totalPaid)} paid`}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
        />
        <StatCard
          title="Pending / Due"
          value={stats.pendingCount}
          description={`${formatCurrency(stats.totalOutstanding)} outstanding`}
          icon={<Clock className="h-6 w-6 text-yellow-600" />}
        />
        <StatCard
          title="Total Fee Amount"
          value={formatCurrency(stats.totalFee)}
          description="Across all registrations"
          icon={<IndianRupee className="h-6 w-6 text-gray-600" />}
        />
      </div>

      {/* Payments Table Card */}
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-lg">Payment History</CardTitle>
              <CardDescription>
                All examination registration fees and transaction statuses.
              </CardDescription>
            </div>
            <div className="w-full sm:w-72">
              <SearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search reg #, exam, txn ID..."
              />
            </div>
          </div>
          <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
        </CardHeader>

        <CardContent>
          {payments.length === 0 ? (
            <EmptyState
              icon={<CreditCard className="h-12 w-12" />}
              title="No payments found"
              description="You do not have any exam registration payments yet. Register for an examination to view and manage your fee payments here."
            />
          ) : filteredPayments.length === 0 ? (
            <EmptyState
              icon={<CreditCard className="h-10 w-10" />}
              title="No matching payments"
              description="No payment records match the selected status filter or search query."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setActiveTab('all');
                    setSearchQuery('');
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
                    <TableHead>Registration #</TableHead>
                    <TableHead>Examination</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Payment Status</TableHead>
                    <TableHead>Transaction ID</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedPayments.map((reg) => {
                    const latestTxn = reg.latest_transaction;
                    const currency = latestTxn?.currency || 'INR';
                    const displayDate =
                      latestTxn?.payment_date ||
                      latestTxn?.created_at ||
                      reg.registration_date;
                    const isInitiating = initiatingId === reg.id;
                    const isChecking = checkingId === reg.id;

                    return (
                      <TableRow key={reg.id}>
                        <TableCell>
                          <div className="font-mono text-sm font-medium text-gray-900">
                            {reg.registration_number}
                          </div>
                          <div className="mt-0.5">
                            <Badge
                              variant={getRegistrationStatusVariant(
                                reg.registration_status
                              )}
                            >
                              Reg: {formatLabel(reg.registration_status)}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-gray-900">
                            {reg.examination_name}
                          </div>
                          {(reg.examination_type_name ||
                            reg.academic_session_name) && (
                            <div className="text-xs text-gray-500">
                              {[
                                reg.examination_type_name,
                                reg.academic_session_name,
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="font-medium text-gray-900">
                          {formatCurrency(reg.total_fee, currency)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={getPaymentStatusVariant(reg.payment_status)}
                          >
                            {formatLabel(reg.payment_status)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {latestTxn?.transaction_id ? (
                            <span className="font-mono text-xs text-gray-800">
                              {latestTxn.transaction_id}
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-gray-600">
                          {formatDate(displayDate, Boolean(latestTxn?.payment_date))}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {canInitiatePayment(reg) && (
                              <Button
                                size="sm"
                                onClick={() => handleInitiatePayment(reg)}
                                disabled={isInitiating || isChecking}
                              >
                                {isInitiating ? (
                                  <>
                                    <Spinner className="mr-1.5 h-3.5 w-3.5 border-white" />
                                    Initiating...
                                  </>
                                ) : (
                                  <>
                                    <CreditCard className="mr-1.5 h-3.5 w-3.5" />
                                    Initiate Payment
                                  </>
                                )}
                              </Button>
                            )}

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCheckPaymentStatus(reg, true)}
                              disabled={isChecking || isInitiating}
                            >
                              {isChecking ? (
                                <>
                                  <Spinner className="mr-1.5 h-3.5 w-3.5" />
                                  Checking...
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                                  Check Payment Status
                                </>
                              )}
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openDetailModal(reg)}
                              disabled={isChecking}
                              title="View payment details"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </div>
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

      {/* Payment Transaction Detail Dialog */}
      <Dialog
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetailError(null);
        }}
        title="Payment Transaction Details"
        description={
          selectedPayment
            ? `${selectedPayment.examination_name} (${selectedPayment.registration_number})`
            : undefined
        }
        className="max-w-2xl"
      >
        {detailLoading ? (
          <div className="flex items-center justify-center py-10">
            <Spinner className="h-8 w-8" />
          </div>
        ) : detailError ? (
          <Alert variant="destructive" className="my-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{detailError}</span>
            </div>
          </Alert>
        ) : selectedPayment ? (
          <div className="space-y-5">
            {/* Registration & Overall Payment Summary */}
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Registration Number
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-gray-900">
                  {selectedPayment.registration_number}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Examination
                </p>
                <p className="mt-1 text-sm font-medium text-gray-900">
                  {selectedPayment.examination_name}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Total Fee
                </p>
                <p className="mt-1 text-sm font-semibold text-gray-900">
                  {formatCurrency(
                    selectedPayment.total_fee,
                    selectedPayment.latest_transaction?.currency || 'INR'
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Payment Status
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <Badge
                    variant={getPaymentStatusVariant(
                      selectedPayment.payment_status
                    )}
                  >
                    {formatLabel(selectedPayment.payment_status)}
                  </Badge>
                  <Badge
                    variant={getRegistrationStatusVariant(
                      selectedPayment.registration_status
                    )}
                  >
                    Reg: {formatLabel(selectedPayment.registration_status)}
                  </Badge>
                </div>
              </div>
            </div>

            {selectedPayment.gateway_configured === false && (
              <Alert variant="warning">
                Payment gateway integration requires configuration. Contact your
                administrator for payment processing.
              </Alert>
            )}

            {/* Latest Transaction Details */}
            <div>
              <h4 className="mb-2 text-sm font-semibold text-gray-900">
                Latest Transaction Information
              </h4>
              {selectedPayment.latest_transaction ? (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <span className="text-xs text-gray-500">Transaction ID</span>
                    <p className="font-mono font-medium text-gray-900">
                      {selectedPayment.latest_transaction.transaction_id}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">
                      Transaction Status
                    </span>
                    <div className="mt-0.5">
                      <Badge
                        variant={getPaymentStatusVariant(
                          selectedPayment.latest_transaction.payment_status
                        )}
                      >
                        {formatLabel(
                          selectedPayment.latest_transaction.payment_status
                        )}
                      </Badge>
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">Amount</span>
                    <p className="font-medium text-gray-900">
                      {formatCurrency(
                        selectedPayment.latest_transaction.amount,
                        selectedPayment.latest_transaction.currency || 'INR'
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">Payment Method</span>
                    <p className="text-gray-900">
                      {formatLabel(
                        selectedPayment.latest_transaction.payment_method
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">Payment Gateway</span>
                    <p className="text-gray-900">
                      {formatLabel(
                        selectedPayment.latest_transaction.payment_gateway
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">
                      Gateway Transaction ID
                    </span>
                    <p className="font-mono text-gray-900">
                      {selectedPayment.latest_transaction.gateway_transaction_id ||
                        '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">Initiated At</span>
                    <p className="text-gray-900">
                      {formatDate(
                        selectedPayment.latest_transaction.created_at,
                        true
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">Payment Date</span>
                    <p className="text-gray-900">
                      {formatDate(
                        selectedPayment.latest_transaction.payment_date,
                        true
                      )}
                    </p>
                  </div>
                  {selectedPayment.latest_transaction.failure_reason && (
                    <div className="sm:col-span-2">
                      <span className="text-xs text-red-600">
                        Failure Reason
                      </span>
                      <p className="text-red-700">
                        {selectedPayment.latest_transaction.failure_reason}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500">
                  No payment transaction has been initiated for this registration
                  yet.
                </div>
              )}
            </div>

            {/* Full Transaction History */}
            {selectedPayment.transactions &&
              selectedPayment.transactions.length > 0 && (
                <div>
                  <h4 className="mb-2 text-sm font-semibold text-gray-900">
                    Transaction History ({selectedPayment.transactions.length})
                  </h4>
                  <div className="overflow-hidden rounded-lg border border-gray-200">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Transaction ID</TableHead>
                          <TableHead>Amount</TableHead>
                          <TableHead>Method / Gateway</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Date</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedPayment.transactions.map((txn) => (
                          <TableRow key={txn.id}>
                            <TableCell className="font-mono text-xs">
                              {txn.transaction_id}
                            </TableCell>
                            <TableCell className="text-sm font-medium">
                              {formatCurrency(
                                txn.amount,
                                txn.currency || 'INR'
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-gray-600">
                              <div>{formatLabel(txn.payment_method)}</div>
                              <div className="text-gray-400">
                                {formatLabel(txn.payment_gateway)}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={getPaymentStatusVariant(
                                  txn.payment_status
                                )}
                              >
                                {formatLabel(txn.payment_status)}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs text-gray-600">
                              {formatDate(
                                txn.payment_date || txn.created_at,
                                true
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

            {/* Modal Footer Actions */}
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-200 pt-4">
              {canInitiatePayment(selectedPayment) && (
                <Button
                  onClick={() => handleInitiatePayment(selectedPayment)}
                  disabled={initiatingId === selectedPayment.id}
                >
                  {initiatingId === selectedPayment.id ? (
                    <>
                      <Spinner className="mr-2 h-4 w-4 border-white" />
                      Initiating...
                    </>
                  ) : (
                    <>
                      <CreditCard className="mr-2 h-4 w-4" />
                      Initiate Payment
                    </>
                  )}
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() =>
                  handleCheckPaymentStatus(selectedPayment, true)
                }
                disabled={checkingId === selectedPayment.id}
              >
                <RefreshCw
                  className={`mr-2 h-4 w-4 ${
                    checkingId === selectedPayment.id ? 'animate-spin' : ''
                  }`}
                />
                Refresh Status
              </Button>
              <Button
                variant="secondary"
                onClick={() => setDetailOpen(false)}
              >
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
