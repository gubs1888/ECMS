import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  CreditCard,
  FileText,
  Award,
  Bell,
  BellOff,
  Calendar,
  BookOpen,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Badge,
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  StatCard,
  useToast,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface Registration {
  id: number;
  registration_number: string;
  student_id: number;
  examination_id: number;
  registration_date: string;
  total_fee: number;
  payment_status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded';
  registration_status: 'pending' | 'confirmed' | 'cancelled' | 'rejected';
  examination_name: string;
  examination_status:
    | 'draft'
    | 'registration_open'
    | 'registration_closed'
    | 'ongoing'
    | 'completed'
    | 'results_published';
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  course_count?: number;
  created_at: string;
  updated_at?: string;
}

interface RegistrationsResponse {
  registrations: Registration[];
  total: number;
}

interface Examination {
  id: number;
  name: string;
  start_date?: string | null;
  end_date?: string | null;
  registration_start_date?: string | null;
  registration_end_date?: string | null;
  status: string;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
}

interface ExaminationsResponse {
  examinations: Examination[];
}

interface HallTicket {
  id: number;
  hall_ticket_number: string;
  registration_id: number;
  student_id: number;
  examination_id: number;
  issued_date: string;
  is_valid: number;
  examination_name: string;
  exam_start_date?: string | null;
  exam_end_date?: string | null;
  registration_number?: string;
}

interface HallTicketsResponse {
  hall_tickets: HallTicket[];
}

interface PublishedResult {
  id: number;
  examination_id: number;
  course_id: number;
  marks_obtained: number;
  max_marks: number;
  percentage: number;
  grade?: string | null;
  status: 'generated' | 'published' | 'withheld';
  examination_name: string;
  course_code: string;
  course_name: string;
}

interface ResultsResponse {
  results: PublishedResult[];
  count: number;
}

interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  is_read: number | boolean;
  link?: string | null;
  created_at: string;
}

interface NotificationsResponse {
  notifications: NotificationItem[];
  total: number;
  limit: number;
  offset: number;
}

interface ApiValidationError {
  field?: string;
  message: string;
}

interface ApiErrorResponse {
  error?: string;
  message?: string;
  errors?: ApiValidationError[];
}

interface AxiosLikeError {
  response?: {
    data?: ApiErrorResponse;
    status?: number;
  };
  message?: string;
}

function extractApiErrorMessage(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosLikeError;
  const data = axiosErr?.response?.data;

  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors
      .map((e) => (e.field ? `${e.field}: ${e.message}` : e.message))
      .join(', ');
  }
  if (data?.error) {
    return data.error;
  }
  if (data?.message) {
    return data.message;
  }
  if (axiosErr?.message) {
    return axiosErr.message;
  }
  return fallback;
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return 'TBA';
  const normalized = dateStr.includes(' ') && !dateStr.includes('T')
    ? dateStr.replace(' ', 'T') + 'Z'
    : dateStr;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatRelativeOrDateTime(dateStr?: string | null): string {
  if (!dateStr) return '';
  const normalized = dateStr.includes(' ') && !dateStr.includes('T')
    ? dateStr.replace(' ', 'T') + 'Z'
    : dateStr;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return dateStr;

  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins >= 0 && diffMins < 1) return 'Just now';
  if (diffMins >= 1 && diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours >= 1 && diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays >= 1 && diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getRegistrationBadgeVariant(
  status: Registration['registration_status']
): 'success' | 'warning' | 'destructive' | 'secondary' {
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

function getPaymentBadgeVariant(
  status: Registration['payment_status']
): 'success' | 'warning' | 'destructive' | 'secondary' | 'default' {
  switch (status) {
    case 'completed':
      return 'success';
    case 'pending':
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

function getExamStatusBadgeVariant(
  status: Registration['examination_status']
): 'default' | 'success' | 'warning' | 'secondary' {
  switch (status) {
    case 'registration_open':
      return 'success';
    case 'ongoing':
      return 'default';
    case 'registration_closed':
      return 'warning';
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

function getNotificationIcon(type: NotificationItem['type']) {
  switch (type) {
    case 'success':
      return <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 mt-0.5" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />;
    case 'error':
      return <XCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />;
    case 'info':
    default:
      return <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />;
  }
}

export default function StudentDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [registrationsTotal, setRegistrationsTotal] = useState<number>(0);
  const [examinationsById, setExaminationsById] = useState<Record<number, Examination>>({});
  const [hallTickets, setHallTickets] = useState<HallTicket[]>([]);
  const [resultsCount, setResultsCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [markingNotificationId, setMarkingNotificationId] = useState<number | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboardData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const [regRes, hallTicketRes, resultsRes, notifRes, examsRes] = await Promise.allSettled([
        api.get<RegistrationsResponse>('/registrations'),
        api.get<HallTicketsResponse>('/halltickets'),
        api.get<ResultsResponse>('/marks/results'),
        api.get<NotificationsResponse>('/notifications', { params: { limit: 5 } }),
        api.get<ExaminationsResponse>('/examinations'),
      ]);

      const errors: string[] = [];

      if (regRes.status === 'fulfilled') {
        const regList = Array.isArray(regRes.value.data?.registrations)
          ? regRes.value.data.registrations
          : [];
        setRegistrations(regList);
        setRegistrationsTotal(
          typeof regRes.value.data?.total === 'number'
            ? regRes.value.data.total
            : regList.length
        );
      } else {
        errors.push(extractApiErrorMessage(regRes.reason, 'Failed to load registrations.'));
      }

      if (hallTicketRes.status === 'fulfilled') {
        const tickets = Array.isArray(hallTicketRes.value.data?.hall_tickets)
          ? hallTicketRes.value.data.hall_tickets
          : [];
        setHallTickets(tickets);
      } else {
        errors.push(extractApiErrorMessage(hallTicketRes.reason, 'Failed to load hall tickets.'));
      }

      if (resultsRes.status === 'fulfilled') {
        const resultsList = Array.isArray(resultsRes.value.data?.results)
          ? resultsRes.value.data.results
          : [];
        const total =
          typeof resultsRes.value.data?.count === 'number'
            ? resultsRes.value.data.count
            : resultsList.length;
        setResultsCount(total);
      } else {
        errors.push(extractApiErrorMessage(resultsRes.reason, 'Failed to load published results.'));
      }

      if (notifRes.status === 'fulfilled') {
        const notifList = Array.isArray(notifRes.value.data?.notifications)
          ? notifRes.value.data.notifications
          : [];
        setNotifications(notifList);
      } else {
        errors.push(extractApiErrorMessage(notifRes.reason, 'Failed to load notifications.'));
      }

      if (examsRes.status === 'fulfilled') {
        const examList = Array.isArray(examsRes.value.data?.examinations)
          ? examsRes.value.data.examinations
          : [];
        const examMap: Record<number, Examination> = {};
        for (const exam of examList) {
          examMap[exam.id] = exam;
        }
        setExaminationsById(examMap);
      }

      if (errors.length > 0) {
        const combined = errors.join(' | ');
        setError(combined);
        if (isRefresh) {
          toast({
            title: 'Partial refresh failure',
            description: combined,
            variant: 'destructive',
          });
        }
      }

      setLoading(false);
      setRefreshing(false);
    },
    [toast]
  );

  useEffect(() => {
    fetchDashboardData(false);
  }, [fetchDashboardData]);

  const handleNotificationClick = async (notification: NotificationItem) => {
    const alreadyRead = Boolean(notification.is_read);
    if (alreadyRead || markingNotificationId === notification.id) {
      return;
    }

    setMarkingNotificationId(notification.id);
    try {
      const res = await api.put<{ message: string; notification: NotificationItem }>(
        `/notifications/${notification.id}/read`
      );
      const updated = res.data?.notification;
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notification.id
            ? updated ?? { ...item, is_read: 1 }
            : item
        )
      );
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err, 'Failed to mark notification as read.');
      toast({
        title: 'Notification update failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setMarkingNotificationId(null);
    }
  };

  const pendingPaymentsCount = registrations.filter(
    (reg) =>
      reg.registration_status !== 'cancelled' &&
      reg.registration_status !== 'rejected' &&
      (reg.payment_status === 'pending' ||
        reg.payment_status === 'processing' ||
        reg.payment_status === 'failed')
  ).length;

  const availableHallTicketsCount = hallTickets.filter((ht) => ht.is_valid !== 0).length;

  const upcomingExams = registrations
    .filter((reg) => {
      if (reg.registration_status === 'cancelled' || reg.registration_status === 'rejected') {
        return false;
      }
      if (
        reg.examination_status === 'completed' ||
        reg.examination_status === 'results_published'
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const startA = examinationsById[a.examination_id]?.start_date;
      const startB = examinationsById[b.examination_id]?.start_date;
      if (startA && startB) {
        return new Date(startA).getTime() - new Date(startB).getTime();
      }
      if (startA) return -1;
      if (startB) return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  const unreadNotificationsCount = notifications.filter((n) => !n.is_read).length;

  const studentFullName = user
    ? `${user.firstName} ${user.lastName}`.trim()
    : 'Student';

  const quickActions = [
    {
      title: 'Register for Exam',
      description: 'Browse open examinations and submit your course registration.',
      icon: <ClipboardCheck className="h-5 w-5 text-blue-600" />,
      iconBg: 'bg-blue-50',
      path: '/student/registration',
      buttonLabel: 'Go to Registration',
    },
    {
      title: 'Download Hall Ticket',
      description: 'Access and download your generated examination admit cards.',
      icon: <FileText className="h-5 w-5 text-emerald-600" />,
      iconBg: 'bg-emerald-50',
      path: '/student/halltickets',
      buttonLabel: 'View Hall Tickets',
    },
    {
      title: 'View Results',
      description: 'Check published marks, grades, and download grade cards.',
      icon: <Award className="h-5 w-5 text-violet-600" />,
      iconBg: 'bg-violet-50',
      path: '/student/results',
      buttonLabel: 'Check Results',
    },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Student Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Loading your examination overview...</p>
        </div>
        <LoadingPage />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header / Welcome */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Welcome back, {studentFullName}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Track your exam registrations, upcoming schedules, hall tickets, and published results.
            {user?.studentProfile?.student_id
              ? ` Student ID: ${user.studentProfile.student_id}`
              : user?.userId
              ? ` ID: ${user.userId}`
              : ''}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchDashboardData(true)}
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

      {/* API Error Banner */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchDashboardData(true)}
            disabled={refreshing}
            className="shrink-0 bg-white"
          >
            Retry
          </Button>
        </Alert>
      )}

      {/* Stat Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="My Registrations"
          value={registrationsTotal}
          icon={<ClipboardCheck className="h-6 w-6 text-blue-600" />}
          description="Total exam registrations"
        />
        <StatCard
          title="Pending Payments"
          value={pendingPaymentsCount}
          icon={<CreditCard className="h-6 w-6 text-amber-600" />}
          description="Awaiting fee completion"
        />
        <StatCard
          title="Hall Tickets Available"
          value={availableHallTicketsCount}
          icon={<FileText className="h-6 w-6 text-emerald-600" />}
          description="Ready for download"
        />
        <StatCard
          title="Published Results"
          value={resultsCount}
          icon={<Award className="h-6 w-6 text-violet-600" />}
          description="Course results declared"
        />
      </div>

      {/* Quick Action Cards */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-3">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {quickActions.map((action) => (
            <Card
              key={action.path}
              className="hover:border-blue-300 transition-colors flex flex-col justify-between"
            >
              <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-lg ${action.iconBg}`}>{action.icon}</div>
                  <CardTitle className="text-base font-semibold">{action.title}</CardTitle>
                </div>
                <CardDescription className="pt-2">{action.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  variant="outline"
                  className="w-full justify-between"
                  onClick={() => navigate(action.path)}
                >
                  <span>{action.buttonLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Main Two-Column Section: Upcoming Exams & Recent Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upcoming Exams from Registrations */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <div>
              <CardTitle className="text-lg">Upcoming Exams</CardTitle>
              <CardDescription>
                Active and upcoming examinations from your registrations
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/student/timetable')}
              className="text-blue-600 hover:text-blue-700"
            >
              View Timetable
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </CardHeader>
          <CardContent>
            {upcomingExams.length === 0 ? (
              <EmptyState
                icon={<Calendar className="h-10 w-10" />}
                title="No upcoming exams"
                description="You do not have any upcoming examinations in your active registrations."
                action={
                  <Button size="sm" onClick={() => navigate('/student/registration')}>
                    Register for Exam
                  </Button>
                }
              />
            ) : (
              <div className="space-y-3">
                {upcomingExams.map((reg) => {
                  const examDetails = examinationsById[reg.examination_id];
                  const hasPendingPayment =
                    reg.payment_status === 'pending' ||
                    reg.payment_status === 'processing' ||
                    reg.payment_status === 'failed';

                  return (
                    <div
                      key={reg.id}
                      className="rounded-lg border border-gray-200 p-4 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-gray-900">
                              {reg.examination_name}
                            </h3>
                            <Badge variant={getExamStatusBadgeVariant(reg.examination_status)}>
                              {formatStatusLabel(reg.examination_status)}
                            </Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                            <span>Reg #: {reg.registration_number}</span>
                            {reg.examination_type_name && (
                              <span>Type: {reg.examination_type_name}</span>
                            )}
                            {reg.academic_session_name && (
                              <span>Session: {reg.academic_session_name}</span>
                            )}
                            {typeof reg.course_count === 'number' && (
                              <span className="inline-flex items-center gap-1">
                                <BookOpen className="h-3.5 w-3.5" />
                                {reg.course_count} {reg.course_count === 1 ? 'course' : 'courses'}
                              </span>
                            )}
                          </div>

                          {examDetails && (examDetails.start_date || examDetails.end_date) && (
                            <div className="flex items-center gap-1.5 text-xs text-gray-600 pt-1">
                              <Clock className="h-3.5 w-3.5 text-gray-400" />
                              <span>
                                Exam Window: {formatDate(examDetails.start_date)}
                                {examDetails.end_date
                                  ? ` – ${formatDate(examDetails.end_date)}`
                                  : ''}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Badge variant={getRegistrationBadgeVariant(reg.registration_status)}>
                            Reg: {formatStatusLabel(reg.registration_status)}
                          </Badge>
                          <Badge variant={getPaymentBadgeVariant(reg.payment_status)}>
                            Pay: {formatStatusLabel(reg.payment_status)}
                          </Badge>
                        </div>
                      </div>

                      {hasPendingPayment && (
                        <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                          <span className="text-xs text-amber-700">
                            Complete fee payment to finalize registration and hall ticket generation.
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate('/student/payments')}
                          >
                            Pay Now
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Notifications */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <Bell className="h-5 w-5 text-blue-600" />
                Recent Notifications
              </CardTitle>
              <CardDescription>
                {unreadNotificationsCount > 0
                  ? `${unreadNotificationsCount} unread in latest updates`
                  : 'Click an unread item to mark as read'}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {notifications.length === 0 ? (
              <EmptyState
                icon={<BellOff className="h-10 w-10" />}
                title="No notifications"
                description="You are all caught up. New exam cell alerts will appear here."
              />
            ) : (
              <div className="space-y-2.5">
                {notifications.map((notif) => {
                  const isRead = Boolean(notif.is_read);
                  const isMarking = markingNotificationId === notif.id;

                  return (
                    <button
                      key={notif.id}
                      type="button"
                      onClick={() => handleNotificationClick(notif)}
                      disabled={isMarking}
                      className={`w-full text-left rounded-lg border p-3 transition-colors ${
                        isRead
                          ? 'border-gray-200 bg-white hover:bg-gray-50'
                          : 'border-blue-200 bg-blue-50/60 hover:bg-blue-50 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {getNotificationIcon(notif.type)}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={`text-sm leading-snug ${
                                isRead
                                  ? 'font-medium text-gray-800'
                                  : 'font-semibold text-gray-900'
                              }`}
                            >
                              {notif.title}
                            </p>
                            <Badge variant={isRead ? 'secondary' : 'default'} className="shrink-0">
                              {isMarking ? 'Updating...' : isRead ? 'Read' : 'Unread'}
                            </Badge>
                          </div>
                          <p className="text-xs text-gray-600 mt-1 line-clamp-2">
                            {notif.message}
                          </p>
                          <p className="text-[11px] text-gray-400 mt-1.5">
                            {formatRelativeOrDateTime(notif.created_at)}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
