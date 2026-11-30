import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  FileQuestion,
  ClipboardCheck,
  PenTool,
  Upload,
  Calendar,
  Clock,
  Bell,
  BellOff,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  FileCheck2,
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

interface FacultyProfileData {
  faculty_id?: string;
  designation?: string | null;
  specialization?: string | null;
  department_name?: string | null;
  department_code?: string | null;
}

interface AuthUserWithProfile {
  id: number;
  userId: string;
  email: string;
  role: 'student' | 'faculty' | 'admin';
  firstName: string;
  lastName: string;
  facultyProfile?: FacultyProfileData | null;
  profile?: FacultyProfileData | null;
}

type ExamStatus =
  | 'draft'
  | 'registration_open'
  | 'registration_closed'
  | 'ongoing'
  | 'completed'
  | 'results_published';

interface Examination {
  id: number;
  name: string;
  status: ExamStatus;
  start_date?: string | null;
  end_date?: string | null;
  registration_start_date?: string | null;
  registration_end_date?: string | null;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  department_name?: string | null;
  department_code?: string | null;
  course_count?: number;
  created_at?: string;
}

interface ExaminationsResponse {
  examinations: Examination[];
}

type QuestionPaperStatus = 'submitted' | 'under_review' | 'approved' | 'rejected';

interface QuestionPaper {
  id: number;
  course_id: number;
  examination_id: number;
  faculty_id: number;
  reviewed_by?: number | null;
  file_name: string;
  status: QuestionPaperStatus;
  submission_date: string;
  course_code: string;
  course_name: string;
  examination_name: string;
  faculty_name?: string;
  review_comments?: string | null;
}

interface QuestionPapersResponse {
  question_papers: QuestionPaper[];
  total: number;
}

interface MarkRecord {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  faculty_id: number;
  marks_obtained: number | null;
  max_marks: number;
  status: 'draft' | 'submitted' | 'verified' | 'confirmed' | 'rejected';
  course_code?: string;
  course_name?: string;
}

interface MarksResponse {
  marks: MarkRecord[];
  count: number;
}

interface AttendanceRecord {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  status: 'present' | 'absent';
}

interface AttendanceResponse {
  records: AttendanceRecord[];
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
  const normalized =
    dateStr.includes(' ') && !dateStr.includes('T')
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
  const normalized =
    dateStr.includes(' ') && !dateStr.includes('T')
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

function formatStatusLabel(status: string): string {
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function getExamStatusBadgeVariant(
  status: ExamStatus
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

export default function FacultyDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [questionPapers, setQuestionPapers] = useState<QuestionPaper[]>([]);
  const [pendingScrutinyPapers, setPendingScrutinyPapers] = useState<QuestionPaper[]>([]);
  const [pendingScrutinyTotal, setPendingScrutinyTotal] = useState<number>(0);
  const [marks, setMarks] = useState<MarkRecord[]>([]);
  const [marksCount, setMarksCount] = useState<number>(0);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [markingNotificationId, setMarkingNotificationId] = useState<number | null>(null);
  const [markingAllRead, setMarkingAllRead] = useState<boolean>(false);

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

      const [examsRes, papersRes, scrutinyRes, marksRes, attendanceRes, notifRes] =
        await Promise.allSettled([
          api.get<ExaminationsResponse>('/examinations'),
          api.get<QuestionPapersResponse>('/questionpapers'),
          api.get<QuestionPapersResponse>('/questionpapers/scrutiny/pending'),
          api.get<MarksResponse>('/marks'),
          api.get<AttendanceResponse>('/seating/attendance'),
          api.get<NotificationsResponse>('/notifications', { params: { limit: 5 } }),
        ]);

      const errors: string[] = [];

      if (examsRes.status === 'fulfilled') {
        const examList = Array.isArray(examsRes.value.data?.examinations)
          ? examsRes.value.data.examinations
          : [];
        setExaminations(examList);
      } else {
        errors.push(extractApiErrorMessage(examsRes.reason, 'Failed to load examinations.'));
      }

      if (papersRes.status === 'fulfilled') {
        const paperList = Array.isArray(papersRes.value.data?.question_papers)
          ? papersRes.value.data.question_papers
          : [];
        setQuestionPapers(paperList);
      } else {
        errors.push(extractApiErrorMessage(papersRes.reason, 'Failed to load question papers.'));
      }

      if (scrutinyRes.status === 'fulfilled') {
        const scrutinyList = Array.isArray(scrutinyRes.value.data?.question_papers)
          ? scrutinyRes.value.data.question_papers
          : [];
        setPendingScrutinyPapers(scrutinyList);
        setPendingScrutinyTotal(
          typeof scrutinyRes.value.data?.total === 'number'
            ? scrutinyRes.value.data.total
            : scrutinyList.length
        );
      } else {
        errors.push(
          extractApiErrorMessage(scrutinyRes.reason, 'Failed to load pending scrutiny papers.')
        );
      }

      if (marksRes.status === 'fulfilled') {
        const marksList = Array.isArray(marksRes.value.data?.marks)
          ? marksRes.value.data.marks
          : [];
        setMarks(marksList);
        setMarksCount(
          typeof marksRes.value.data?.count === 'number'
            ? marksRes.value.data.count
            : marksList.length
        );
      } else {
        errors.push(extractApiErrorMessage(marksRes.reason, 'Failed to load marks summary.'));
      }

      if (attendanceRes.status === 'fulfilled') {
        const records = Array.isArray(attendanceRes.value.data?.records)
          ? attendanceRes.value.data.records
          : [];
        setAttendanceRecords(records);
      }

      if (notifRes.status === 'fulfilled') {
        const notifList = Array.isArray(notifRes.value.data?.notifications)
          ? notifRes.value.data.notifications
          : [];
        setNotifications(notifList);
      } else {
        errors.push(extractApiErrorMessage(notifRes.reason, 'Failed to load notifications.'));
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
          item.id === notification.id ? updated ?? { ...item, is_read: 1 } : item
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

  const handleMarkAllRead = async () => {
    if (markingAllRead) return;
    setMarkingAllRead(true);
    try {
      await api.put('/notifications/mark-all-read');
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: 1 })));
      toast({
        title: 'Notifications updated',
        description: 'All notifications marked as read.',
        variant: 'success',
      });
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err, 'Failed to mark all notifications as read.');
      toast({
        title: 'Update failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setMarkingAllRead(false);
    }
  };

  const authUser = user as AuthUserWithProfile | null;
  const facultyProfile = authUser?.facultyProfile ?? authUser?.profile ?? null;
  const facultyFullName = authUser
    ? `${authUser.firstName} ${authUser.lastName}`.trim()
    : 'Faculty';

  // Aggregate unique assigned course IDs observed across faculty-scoped endpoints
  const assignedCourseIds = new Set<number>();
  for (const qp of questionPapers) {
    if (!authUser?.id || qp.faculty_id === authUser.id) {
      assignedCourseIds.add(qp.course_id);
    }
  }
  for (const m of marks) {
    assignedCourseIds.add(m.course_id);
  }
  for (const att of attendanceRecords) {
    assignedCourseIds.add(att.course_id);
  }
  const myCoursesCount = assignedCourseIds.size;

  const submittedPapersCount = questionPapers.filter(
    (qp) => !authUser?.id || qp.faculty_id === authUser.id
  ).length;

  const upcomingExams = examinations
    .filter(
      (exam) => exam.status !== 'completed' && exam.status !== 'results_published'
    )
    .sort((a, b) => {
      if (a.start_date && b.start_date) {
        return new Date(a.start_date).getTime() - new Date(b.start_date).getTime();
      }
      if (a.start_date) return -1;
      if (b.start_date) return 1;
      return b.id - a.id;
    });

  const unreadNotificationsCount = notifications.filter((n) => !n.is_read).length;

  const quickActions = [
    {
      title: 'Upload Question Paper',
      description: 'Submit question papers for your assigned courses or review scrutiny tasks.',
      icon: <Upload className="h-5 w-5 text-blue-600" />,
      iconBg: 'bg-blue-50',
      path: '/faculty/questionpapers',
      buttonLabel: 'Go to Question Papers',
    },
    {
      title: 'Enter Marks',
      description: 'Submit student marks and track verification and confirmation status.',
      icon: <PenTool className="h-5 w-5 text-emerald-600" />,
      iconBg: 'bg-emerald-50',
      path: '/faculty/marks',
      buttonLabel: 'Go to Marks Entry',
    },
    {
      title: 'Record Attendance',
      description: 'Mark examination hall attendance for students in your assigned courses.',
      icon: <ClipboardCheck className="h-5 w-5 text-violet-600" />,
      iconBg: 'bg-violet-50',
      path: '/faculty/attendance',
      buttonLabel: 'Go to Attendance',
    },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Faculty Dashboard</h1>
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
            Welcome back, {facultyFullName}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage your assigned courses, question papers, scrutiny reviews, attendance, and marks.
            {facultyProfile?.designation ? ` ${facultyProfile.designation}` : ''}
            {facultyProfile?.department_name ? ` • ${facultyProfile.department_name}` : ''}
            {facultyProfile?.faculty_id
              ? ` • Faculty ID: ${facultyProfile.faculty_id}`
              : authUser?.userId
              ? ` • ID: ${authUser.userId}`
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
          title="My Courses"
          value={myCoursesCount}
          icon={<BookOpen className="h-6 w-6 text-blue-600" />}
          description={
            examinations.length > 0
              ? `Across ${examinations.length} assigned ${examinations.length === 1 ? 'exam' : 'exams'}`
              : 'Assigned examination courses'
          }
        />
        <StatCard
          title="Papers Submitted"
          value={submittedPapersCount}
          icon={<FileCheck2 className="h-6 w-6 text-emerald-600" />}
          description="Uploaded question papers"
        />
        <StatCard
          title="Pending Scrutiny"
          value={pendingScrutinyTotal}
          icon={<FileQuestion className="h-6 w-6 text-amber-600" />}
          description="Papers assigned for review"
        />
        <StatCard
          title="Marks Entered"
          value={marksCount}
          icon={<PenTool className="h-6 w-6 text-violet-600" />}
          description="Student marks records"
        />
      </div>

      {/* Quick Actions */}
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

      {/* Pending Scrutiny Alert Section (if any) */}
      {pendingScrutinyPapers.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/30">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <FileQuestion className="h-5 w-5 text-amber-600" />
                Papers Pending Your Scrutiny
              </CardTitle>
              <CardDescription>
                Question papers assigned to you for peer review and approval
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/faculty/questionpapers')}
            >
              Review Papers
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pendingScrutinyPapers.slice(0, 4).map((paper) => (
                <div
                  key={paper.id}
                  className="rounded-lg border border-amber-200 bg-white p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-gray-900">
                        {paper.course_code} — {paper.course_name}
                      </span>
                      <Badge variant="warning">Under Review</Badge>
                    </div>
                    <p className="text-xs text-gray-600 truncate">{paper.examination_name}</p>
                    <p className="text-xs text-gray-400">
                      Submitted {formatDate(paper.submission_date)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate('/faculty/questionpapers')}
                    className="shrink-0 text-blue-600 hover:text-blue-700"
                  >
                    Open
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main Two-Column Section: Upcoming Exams & Recent Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upcoming Exams */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <div>
              <CardTitle className="text-lg">Upcoming Exams</CardTitle>
              <CardDescription>
                Active and upcoming examinations associated with your assigned courses
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/faculty/examinations')}
              className="text-blue-600 hover:text-blue-700"
            >
              View All
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </CardHeader>
          <CardContent>
            {upcomingExams.length === 0 ? (
              <EmptyState
                icon={<Calendar className="h-10 w-10" />}
                title="No upcoming exams"
                description="There are no active or upcoming examinations assigned to your courses right now."
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate('/faculty/examinations')}
                  >
                    View Examinations
                  </Button>
                }
              />
            ) : (
              <div className="space-y-3">
                {upcomingExams.map((exam) => (
                  <div
                    key={exam.id}
                    className="rounded-lg border border-gray-200 p-4 hover:bg-gray-50 transition-colors"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-gray-900">{exam.name}</h3>
                          <Badge variant={getExamStatusBadgeVariant(exam.status)}>
                            {formatStatusLabel(exam.status)}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                          {exam.examination_type_name && (
                            <span>Type: {exam.examination_type_name}</span>
                          )}
                          {exam.academic_session_name && (
                            <span>Session: {exam.academic_session_name}</span>
                          )}
                          {exam.semester_name && <span>Semester: {exam.semester_name}</span>}
                          {exam.department_name && (
                            <span>Dept: {exam.department_name}</span>
                          )}
                          {typeof exam.course_count === 'number' && (
                            <span className="inline-flex items-center gap-1">
                              <BookOpen className="h-3.5 w-3.5" />
                              {exam.course_count} {exam.course_count === 1 ? 'course' : 'courses'}
                            </span>
                          )}
                        </div>

                        {(exam.start_date || exam.end_date) && (
                          <div className="flex items-center gap-1.5 text-xs text-gray-600 pt-1">
                            <Clock className="h-3.5 w-3.5 text-gray-400" />
                            <span>
                              Exam Window: {formatDate(exam.start_date)}
                              {exam.end_date ? ` – ${formatDate(exam.end_date)}` : ''}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate('/faculty/examinations')}
                        >
                          Details
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Notifications */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0 pb-4">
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
            {unreadNotificationsCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleMarkAllRead}
                disabled={markingAllRead}
                className="text-xs text-blue-600 hover:text-blue-700 shrink-0"
              >
                {markingAllRead ? 'Updating...' : 'Mark all read'}
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {notifications.length === 0 ? (
              <EmptyState
                icon={<BellOff className="h-10 w-10" />}
                title="No notifications"
                description="You are all caught up. Question paper, scrutiny, and exam alerts will appear here."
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
