import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  BookOpen,
  ClipboardCheck,
  CreditCard,
  Calendar,
  FileQuestion,
  PenTool,
  Plus,
  UserCog,
  BarChart3,
  RefreshCw,
  AlertCircle,
  LayoutDashboard,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  StatCard,
  useToast,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface AdminDashboardStats {
  total_students: number;
  total_faculty: number;
  total_exams: number;
  active_registrations: number;
  pending_payments: number;
  upcoming_exams: number;
  pending_scrutiny: number;
  pending_marks_confirmation: number;
  published_results?: number;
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

interface StatCardConfig {
  key: keyof AdminDashboardStats;
  title: string;
  icon: React.ReactNode;
  description: string;
}

function extractApiErrorMessage(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosLikeError;
  const data = axiosErr?.response?.data;

  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e) => e.message).join(', ');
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

export default function AdminDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboardStats = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await api.get<AdminDashboardStats>('/admin/dashboard');
        const data = res.data;
        if (data && typeof data === 'object') {
          setStats(data);
        } else {
          setStats(null);
        }
      } catch (err: unknown) {
        const message = extractApiErrorMessage(err, 'Failed to load dashboard statistics.');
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
    fetchDashboardStats(false);
  }, [fetchDashboardStats]);

  const statCards: StatCardConfig[] = [
    {
      key: 'total_students',
      title: 'Total Students',
      icon: <Users className="h-6 w-6 text-blue-600" />,
      description: 'Active registered students',
    },
    {
      key: 'total_faculty',
      title: 'Total Faculty',
      icon: <Users className="h-6 w-6 text-indigo-600" />,
      description: 'Active faculty members',
    },
    {
      key: 'total_exams',
      title: 'Active Examinations',
      icon: <BookOpen className="h-6 w-6 text-emerald-600" />,
      description: 'Active examination cycles',
    },
    {
      key: 'active_registrations',
      title: 'Total Registrations',
      icon: <ClipboardCheck className="h-6 w-6 text-violet-600" />,
      description: 'Pending & confirmed registrations',
    },
    {
      key: 'pending_payments',
      title: 'Pending Payments',
      icon: <CreditCard className="h-6 w-6 text-amber-600" />,
      description: 'Awaiting payment confirmation',
    },
    {
      key: 'upcoming_exams',
      title: 'Upcoming Exams',
      icon: <Calendar className="h-6 w-6 text-cyan-600" />,
      description: 'Scheduled upcoming examinations',
    },
    {
      key: 'pending_scrutiny',
      title: 'Pending Scrutiny',
      icon: <FileQuestion className="h-6 w-6 text-orange-600" />,
      description: 'Question papers awaiting review',
    },
    {
      key: 'pending_marks_confirmation',
      title: 'Pending Marks Confirmation',
      icon: <PenTool className="h-6 w-6 text-rose-600" />,
      description: 'Submitted & verified marks entries',
    },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Admin Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Loading examination cell overview...</p>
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
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Admin Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">
            {user
              ? `Welcome back, ${user.firstName} ${user.lastName}. Here is the current overview of the examination cell.`
              : 'Current overview of the examination cell.'}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchDashboardStats(true)}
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

      {/* Error Alert */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchDashboardStats(Boolean(stats))}
            disabled={refreshing}
            className="shrink-0 bg-white"
          >
            Retry
          </Button>
        </Alert>
      )}

      {/* Empty State when no stats are available */}
      {!stats && !error && (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={<LayoutDashboard className="h-12 w-12" />}
              title="No dashboard statistics available"
              description="Dashboard metrics could not be found. Try refreshing to fetch the latest data."
              action={
                <Button onClick={() => fetchDashboardStats(false)}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Reload Dashboard
                </Button>
              }
            />
          </CardContent>
        </Card>
      )}

      {/* Stats Grid: 2 cols on mobile, 4 on desktop */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((card) => (
            <StatCard
              key={card.key}
              title={card.title}
              value={stats[card.key] ?? 0}
              icon={card.icon}
              description={card.description}
            />
          ))}
        </div>
      )}

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Quick Actions</CardTitle>
          <CardDescription>
            Jump directly to common examination cell administration tasks
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => navigate('/admin/examinations')}>
              <Plus className="h-4 w-4 mr-2" />
              Create Examination
            </Button>
            <Button variant="outline" onClick={() => navigate('/admin/users')}>
              <UserCog className="h-4 w-4 mr-2" />
              Manage Users
            </Button>
            <Button variant="outline" onClick={() => navigate('/admin/reports')}>
              <BarChart3 className="h-4 w-4 mr-2" />
              View Reports
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
