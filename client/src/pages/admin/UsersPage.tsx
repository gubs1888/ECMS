import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Users,
  UserPlus,
  UserCheck,
  UserX,
  RefreshCw,
  AlertCircle,
  Power,
  Eye,
  EyeOff,
  GraduationCap,
  Shield,
  Briefcase,
} from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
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

type UserRole = 'student' | 'faculty' | 'admin';

interface ManagedUser {
  id: number;
  user_id: string;
  email: string;
  role: UserRole;
  first_name: string;
  last_name: string;
  phone?: string | null;
  is_active: number | boolean;
  created_at?: string;
  updated_at?: string;
  student_id?: string | null;
  current_semester?: number | null;
  enrollment_year?: number | null;
  enrollment_status?: string | null;
  faculty_id?: string | null;
  designation?: string | null;
  specialization?: string | null;
  date_of_joining?: string | null;
  department_id?: number | null;
  department_name?: string | null;
  department_code?: string | null;
}

interface Department {
  id: number;
  name: string;
  code: string;
  description?: string | null;
  is_active?: number | boolean;
}

interface CreateFacultyFormData {
  faculty_id: string;
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  department_id: string;
  designation: string;
}

type CreateFacultyFormErrors = Partial<Record<keyof CreateFacultyFormData, string>>;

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

const INITIAL_FACULTY_FORM: CreateFacultyFormData = {
  faculty_id: '',
  first_name: '',
  last_name: '',
  email: '',
  password: '',
  department_id: '',
  designation: '',
};

const ROLE_TABS: { id: UserRole; label: string }[] = [
  { id: 'student', label: 'Students' },
  { id: 'faculty', label: 'Faculty' },
  { id: 'admin', label: 'Admins' },
];

const PAGE_SIZE = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isUserActive(isActive: number | boolean | undefined): boolean {
  return isActive === 1 || isActive === true;
}

function getDisplayUserId(user: ManagedUser): string {
  if (user.role === 'student' && user.student_id) {
    return user.student_id;
  }
  if (user.role === 'faculty' && user.faculty_id) {
    return user.faculty_id;
  }
  return user.user_id;
}

function extractApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError<ApiErrorPayload>(err)) {
    const data = err.response?.data;
    if (Array.isArray(data?.errors) && data.errors.length > 0) {
      return data.message || data.errors[0].message || fallback;
    }
    return data?.error || data?.message || fallback;
  }
  return fallback;
}

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<UserRole>('student');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Status toggle confirmation state
  const [confirmTarget, setConfirmTarget] = useState<ManagedUser | null>(null);
  const [togglingStatus, setTogglingStatus] = useState<boolean>(false);

  // Create Faculty dialog state
  const [createDialogOpen, setCreateDialogOpen] = useState<boolean>(false);
  const [facultyForm, setFacultyForm] = useState<CreateFacultyFormData>(INITIAL_FACULTY_FORM);
  const [facultyErrors, setFacultyErrors] = useState<CreateFacultyFormErrors>({});
  const [facultyApiError, setFacultyApiError] = useState<string | null>(null);
  const [creatingFaculty, setCreatingFaculty] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);

  // Departments state for Create Faculty dropdown
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentsLoading, setDepartmentsLoading] = useState<boolean>(false);
  const [departmentsError, setDepartmentsError] = useState<string | null>(null);

  const fetchUsers = useCallback(async (role: UserRole) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<{ users?: ManagedUser[] } | ManagedUser[]>('/admin/users', {
        params: { role },
      });
      const list = Array.isArray(response.data)
        ? response.data
        : response.data?.users ?? [];
      setUsers(list);
    } catch (err) {
      const message = extractApiErrorMessage(err, 'Failed to load users. Please try again.');
      setError(message);
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchDepartments = useCallback(async () => {
    setDepartmentsLoading(true);
    setDepartmentsError(null);
    try {
      const response = await api.get<{ departments?: Department[] } | Department[]>(
        '/admin/departments'
      );
      const rawList = Array.isArray(response.data)
        ? response.data
        : response.data?.departments ?? [];
      const activeList = rawList.filter(
        (dept) => dept.is_active === undefined || Boolean(dept.is_active)
      );
      setDepartments(activeList);
    } catch (err) {
      const message = extractApiErrorMessage(err, 'Unable to load departments.');
      setDepartmentsError(message);
      setDepartments([]);
    } finally {
      setDepartmentsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers(activeTab);
  }, [activeTab, fetchUsers]);

  const handleTabChange = (tabId: string) => {
    const nextRole = tabId as UserRole;
    setActiveTab(nextRole);
    setCurrentPage(1);
    setSearchQuery('');
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const handleOpenCreateDialog = () => {
    setFacultyForm(INITIAL_FACULTY_FORM);
    setFacultyErrors({});
    setFacultyApiError(null);
    setShowPassword(false);
    setCreateDialogOpen(true);
    fetchDepartments();
  };

  const handleCloseCreateDialog = () => {
    if (creatingFaculty) return;
    setCreateDialogOpen(false);
    setFacultyErrors({});
    setFacultyApiError(null);
  };

  const handleFacultyFieldChange = (field: keyof CreateFacultyFormData, value: string) => {
    setFacultyForm((prev) => ({ ...prev, [field]: value }));
    if (facultyErrors[field]) {
      setFacultyErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (facultyApiError) {
      setFacultyApiError(null);
    }
  };

  const validateFacultyForm = (): boolean => {
    const errors: CreateFacultyFormErrors = {};

    if (!facultyForm.faculty_id.trim()) {
      errors.faculty_id = 'Faculty ID is required';
    } else if (facultyForm.faculty_id.trim().length > 50) {
      errors.faculty_id = 'Faculty ID must be at most 50 characters';
    }

    if (!facultyForm.first_name.trim()) {
      errors.first_name = 'First name is required';
    } else if (facultyForm.first_name.trim().length > 100) {
      errors.first_name = 'First name must be at most 100 characters';
    }

    if (!facultyForm.last_name.trim()) {
      errors.last_name = 'Last name is required';
    } else if (facultyForm.last_name.trim().length > 100) {
      errors.last_name = 'Last name must be at most 100 characters';
    }

    if (!facultyForm.email.trim()) {
      errors.email = 'Email is required';
    } else if (!EMAIL_REGEX.test(facultyForm.email.trim())) {
      errors.email = 'Please enter a valid email address';
    }

    if (!facultyForm.password) {
      errors.password = 'Password is required';
    } else if (facultyForm.password.length < 6) {
      errors.password = 'Password must be at least 6 characters long';
    }

    if (facultyForm.designation.trim().length > 100) {
      errors.designation = 'Designation must be at most 100 characters';
    }

    setFacultyErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreateFaculty = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFacultyApiError(null);

    if (!validateFacultyForm()) {
      return;
    }

    setCreatingFaculty(true);
    try {
      const payload: Record<string, unknown> = {
        faculty_id: facultyForm.faculty_id.trim(),
        first_name: facultyForm.first_name.trim(),
        last_name: facultyForm.last_name.trim(),
        email: facultyForm.email.trim().toLowerCase(),
        password: facultyForm.password,
      };

      if (facultyForm.department_id) {
        payload.department_id = Number(facultyForm.department_id);
      }
      if (facultyForm.designation.trim()) {
        payload.designation = facultyForm.designation.trim();
      }

      const response = await api.post<{ message?: string; user?: ManagedUser }>(
        '/admin/users/faculty',
        payload
      );

      toast({
        title: 'Faculty member created',
        description:
          response.data?.message ||
          `${facultyForm.first_name.trim()} ${facultyForm.last_name.trim()} has been added.`,
        variant: 'success',
      });

      setCreateDialogOpen(false);
      setFacultyForm(INITIAL_FACULTY_FORM);

      if (activeTab === 'faculty') {
        await fetchUsers('faculty');
      } else {
        setActiveTab('faculty');
        setCurrentPage(1);
        setSearchQuery('');
      }
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        const data = err.response?.data;
        if (Array.isArray(data?.errors) && data.errors.length > 0) {
          const serverErrors: CreateFacultyFormErrors = {};
          for (const item of data.errors) {
            const key = (item.field || item.param) as keyof CreateFacultyFormData | undefined;
            if (key && key in INITIAL_FACULTY_FORM) {
              serverErrors[key] = item.message;
            }
          }
          if (Object.keys(serverErrors).length > 0) {
            setFacultyErrors((prev) => ({ ...prev, ...serverErrors }));
          }
          setFacultyApiError(data.message || data.errors[0].message || 'Validation failed.');
        } else {
          setFacultyApiError(
            data?.error || data?.message || 'Failed to create faculty user. Please try again.'
          );
        }
      } else {
        setFacultyApiError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setCreatingFaculty(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!confirmTarget) return;

    const currentlyActive = isUserActive(confirmTarget.is_active);
    const nextStatus = !currentlyActive;

    setTogglingStatus(true);
    try {
      const response = await api.put<{ message?: string; user?: ManagedUser }>(
        `/admin/users/${confirmTarget.id}/status`,
        { is_active: nextStatus ? 1 : 0 }
      );

      const updatedUser = response.data?.user;
      setUsers((prev) =>
        prev.map((u) =>
          u.id === confirmTarget.id
            ? {
                ...u,
                is_active: updatedUser ? updatedUser.is_active : nextStatus ? 1 : 0,
                updated_at: updatedUser?.updated_at ?? u.updated_at,
              }
            : u
        )
      );

      toast({
        title: nextStatus ? 'User activated' : 'User deactivated',
        description: `${confirmTarget.first_name} ${confirmTarget.last_name} is now ${
          nextStatus ? 'active' : 'inactive'
        }.`,
        variant: 'success',
      });

      setConfirmTarget(null);
    } catch (err) {
      const message = extractApiErrorMessage(err, 'Failed to update user status.');
      toast({
        title: 'Status update failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setTogglingStatus(false);
    }
  };

  // Filter users by name, email, or user ID
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredUsers = normalizedSearch
    ? users.filter((u) => {
        const fullName = `${u.first_name} ${u.last_name}`.toLowerCase();
        const email = (u.email || '').toLowerCase();
        const displayId = getDisplayUserId(u).toLowerCase();
        const rawUserId = (u.user_id || '').toLowerCase();
        return (
          fullName.includes(normalizedSearch) ||
          email.includes(normalizedSearch) ||
          displayId.includes(normalizedSearch) ||
          rawUserId.includes(normalizedSearch)
        );
      })
    : users;

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * PAGE_SIZE;
  const paginatedUsers = filteredUsers.slice(startIndex, startIndex + PAGE_SIZE);

  const activeCount = users.filter((u) => isUserActive(u.is_active)).length;
  const inactiveCount = users.length - activeCount;

  const departmentOptions = departments.map((dept) => ({
    value: String(dept.id),
    label: dept.code ? `${dept.name} (${dept.code})` : dept.name,
  }));

  const tabsWithCounts = ROLE_TABS.map((tab) => ({
    ...tab,
    count: activeTab === tab.id && !loading && !error ? users.length : undefined,
  }));

  const getEmptyStateContent = () => {
    if (normalizedSearch) {
      return {
        icon: <Users className="h-12 w-12" />,
        title: 'No matching users found',
        description: `No ${activeTab === 'student' ? 'students' : activeTab === 'faculty' ? 'faculty members' : 'admins'} matched "${searchQuery.trim()}".`,
        action: (
          <Button variant="outline" onClick={() => handleSearchChange('')}>
            Clear Search
          </Button>
        ),
      };
    }

    if (activeTab === 'student') {
      return {
        icon: <GraduationCap className="h-12 w-12" />,
        title: 'No students found',
        description: 'Registered student accounts will appear here once students sign up.',
      };
    }

    if (activeTab === 'faculty') {
      return {
        icon: <Briefcase className="h-12 w-12" />,
        title: 'No faculty members found',
        description: 'Get started by creating a faculty account for your institution.',
        action: (
          <Button onClick={handleOpenCreateDialog}>
            <UserPlus className="h-4 w-4 mr-2" />
            Create Faculty
          </Button>
        ),
      };
    }

    return {
      icon: <Shield className="h-12 w-12" />,
      title: 'No administrators found',
      description: 'Administrator accounts configured in the system will appear here.',
    };
  };

  const roleLabelSingular =
    activeTab === 'student' ? 'Student' : activeTab === 'faculty' ? 'Faculty' : 'Admin';
  const roleLabelPlural =
    activeTab === 'student' ? 'Students' : activeTab === 'faculty' ? 'Faculty' : 'Admins';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">User Management</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage students, faculty members, and administrator accounts across the institution.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => fetchUsers(activeTab)}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button onClick={handleOpenCreateDialog}>
            <UserPlus className="h-4 w-4 mr-2" />
            Create Faculty
          </Button>
        </div>
      </div>

      {/* Role Summary Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title={`Total ${roleLabelPlural}`}
          value={loading ? '—' : users.length}
          icon={<Users className="h-6 w-6 text-blue-600" />}
          description={`Registered ${roleLabelPlural.toLowerCase()}`}
        />
        <StatCard
          title={`Active ${roleLabelPlural}`}
          value={loading ? '—' : activeCount}
          icon={<UserCheck className="h-6 w-6 text-green-600" />}
          description="Accounts enabled for login"
        />
        <StatCard
          title={`Inactive ${roleLabelPlural}`}
          value={loading ? '—' : inactiveCount}
          icon={<UserX className="h-6 w-6 text-red-600" />}
          description="Deactivated accounts"
        />
      </div>

      {/* Main Card with Tabs, Search, Table & Pagination */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-lg">{roleLabelPlural} Directory</CardTitle>
              <CardDescription>
                View {roleLabelPlural.toLowerCase()}, search by name or email, and manage account status.
              </CardDescription>
            </div>
            <div className="w-full sm:w-72">
              <SearchInput
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Search by name or email..."
              />
            </div>
          </div>
          <div className="pt-2">
            <Tabs tabs={tabsWithCounts} activeTab={activeTab} onChange={handleTabChange} />
          </div>
        </CardHeader>

        <CardContent>
          {error && (
            <Alert variant="destructive" className="mb-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              <Button variant="outline" size="sm" onClick={() => fetchUsers(activeTab)}>
                Retry
              </Button>
            </Alert>
          )}

          {loading ? (
            <LoadingPage />
          ) : filteredUsers.length === 0 ? (
            <EmptyState {...getEmptyStateContent()} />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User ID</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedUsers.map((managedUser) => {
                    const active = isUserActive(managedUser.is_active);
                    const isSelf = currentUser?.id === managedUser.id;
                    const displayId = getDisplayUserId(managedUser);
                    const departmentLabel = managedUser.department_name
                      ? managedUser.department_code
                        ? `${managedUser.department_name} (${managedUser.department_code})`
                        : managedUser.department_name
                      : '—';

                    return (
                      <TableRow key={managedUser.id}>
                        <TableCell className="font-mono text-xs sm:text-sm font-medium text-gray-900">
                          {displayId}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-gray-900">
                              {managedUser.first_name} {managedUser.last_name}
                            </span>
                            {isSelf && (
                              <Badge variant="outline" className="text-[11px]">
                                You
                              </Badge>
                            )}
                          </div>
                          {managedUser.role === 'faculty' && managedUser.designation && (
                            <p className="text-xs text-gray-500 mt-0.5">
                              {managedUser.designation}
                            </p>
                          )}
                          {managedUser.role === 'student' &&
                            managedUser.current_semester !== null &&
                            managedUser.current_semester !== undefined && (
                              <p className="text-xs text-gray-500 mt-0.5">
                                Semester {managedUser.current_semester}
                              </p>
                            )}
                        </TableCell>
                        <TableCell className="text-gray-600">{managedUser.email}</TableCell>
                        <TableCell className="text-gray-600">{departmentLabel}</TableCell>
                        <TableCell>
                          <Badge variant={active ? 'success' : 'destructive'}>
                            {active ? 'Active' : 'Inactive'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant={active ? 'outline' : 'default'}
                            size="sm"
                            disabled={isSelf}
                            title={
                              isSelf
                                ? 'You cannot change your own active status'
                                : active
                                  ? `Deactivate ${roleLabelSingular.toLowerCase()}`
                                  : `Activate ${roleLabelSingular.toLowerCase()}`
                            }
                            onClick={() => setConfirmTarget(managedUser)}
                          >
                            <Power className="h-3.5 w-3.5 mr-1.5" />
                            {active ? 'Deactivate' : 'Activate'}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-gray-500">
                  Showing {startIndex + 1}–
                  {Math.min(startIndex + PAGE_SIZE, filteredUsers.length)} of{' '}
                  {filteredUsers.length} {filteredUsers.length === 1 ? 'user' : 'users'}
                </p>
                <Pagination
                  currentPage={safeCurrentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Confirm Toggle Active Status Dialog */}
      <ConfirmDialog
        open={confirmTarget !== null}
        onClose={() => {
          if (!togglingStatus) setConfirmTarget(null);
        }}
        onConfirm={handleConfirmToggleStatus}
        loading={togglingStatus}
        variant={
          confirmTarget && isUserActive(confirmTarget.is_active) ? 'destructive' : 'default'
        }
        title={
          confirmTarget && isUserActive(confirmTarget.is_active)
            ? 'Deactivate User Account'
            : 'Activate User Account'
        }
        description={
          confirmTarget
            ? isUserActive(confirmTarget.is_active)
              ? `Are you sure you want to deactivate ${confirmTarget.first_name} ${confirmTarget.last_name} (${confirmTarget.email})? They will no longer be able to log in.`
              : `Are you sure you want to activate ${confirmTarget.first_name} ${confirmTarget.last_name} (${confirmTarget.email})? They will regain access to the system.`
            : ''
        }
        confirmText={
          confirmTarget && isUserActive(confirmTarget.is_active) ? 'Deactivate' : 'Activate'
        }
      />

      {/* Create Faculty Dialog */}
      <Dialog
        open={createDialogOpen}
        onClose={handleCloseCreateDialog}
        title="Create Faculty Account"
        description="Add a new faculty member. They will be able to sign in immediately with these credentials."
      >
        <form onSubmit={handleCreateFaculty} noValidate className="space-y-4">
          {facultyApiError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{facultyApiError}</span>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="faculty_id">
              Faculty ID <span className="text-red-500">*</span>
            </Label>
            <Input
              id="faculty_id"
              placeholder="e.g. FAC2026001"
              value={facultyForm.faculty_id}
              onChange={(e) => handleFacultyFieldChange('faculty_id', e.target.value)}
              disabled={creatingFaculty}
              aria-invalid={Boolean(facultyErrors.faculty_id)}
            />
            {facultyErrors.faculty_id && (
              <p className="text-xs text-red-600">{facultyErrors.faculty_id}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="first_name">
                First Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="first_name"
                placeholder="First name"
                value={facultyForm.first_name}
                onChange={(e) => handleFacultyFieldChange('first_name', e.target.value)}
                disabled={creatingFaculty}
                aria-invalid={Boolean(facultyErrors.first_name)}
              />
              {facultyErrors.first_name && (
                <p className="text-xs text-red-600">{facultyErrors.first_name}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="last_name">
                Last Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="last_name"
                placeholder="Last name"
                value={facultyForm.last_name}
                onChange={(e) => handleFacultyFieldChange('last_name', e.target.value)}
                disabled={creatingFaculty}
                aria-invalid={Boolean(facultyErrors.last_name)}
              />
              {facultyErrors.last_name && (
                <p className="text-xs text-red-600">{facultyErrors.last_name}</p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">
              Email <span className="text-red-500">*</span>
            </Label>
            <Input
              id="email"
              type="email"
              placeholder="faculty@institution.edu"
              value={facultyForm.email}
              onChange={(e) => handleFacultyFieldChange('email', e.target.value)}
              disabled={creatingFaculty}
              aria-invalid={Boolean(facultyErrors.email)}
            />
            {facultyErrors.email && (
              <p className="text-xs text-red-600">{facultyErrors.email}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">
              Password <span className="text-red-500">*</span>
            </Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Minimum 6 characters"
                value={facultyForm.password}
                onChange={(e) => handleFacultyFieldChange('password', e.target.value)}
                disabled={creatingFaculty}
                className="pr-10"
                aria-invalid={Boolean(facultyErrors.password)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {facultyErrors.password && (
              <p className="text-xs text-red-600">{facultyErrors.password}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="department_id">Department</Label>
              {departmentsLoading ? (
                <div className="flex h-10 items-center gap-2 rounded-md border border-gray-300 px-3 text-sm text-gray-500">
                  <Spinner className="h-4 w-4" />
                  <span>Loading departments...</span>
                </div>
              ) : departmentsError ? (
                <div className="space-y-1">
                  <Alert variant="destructive" className="py-2 px-3 text-xs flex items-center justify-between gap-2">
                    <span>{departmentsError}</span>
                    <button
                      type="button"
                      onClick={fetchDepartments}
                      className="underline font-medium shrink-0"
                    >
                      Retry
                    </button>
                  </Alert>
                </div>
              ) : (
                <Select
                  id="department_id"
                  value={facultyForm.department_id}
                  onChange={(e) => handleFacultyFieldChange('department_id', e.target.value)}
                  options={departmentOptions}
                  placeholder="Select department"
                  disabled={creatingFaculty}
                />
              )}
              {facultyErrors.department_id && (
                <p className="text-xs text-red-600">{facultyErrors.department_id}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="designation">Designation</Label>
              <Input
                id="designation"
                placeholder="e.g. Assistant Professor"
                value={facultyForm.designation}
                onChange={(e) => handleFacultyFieldChange('designation', e.target.value)}
                disabled={creatingFaculty}
                aria-invalid={Boolean(facultyErrors.designation)}
              />
              {facultyErrors.designation && (
                <p className="text-xs text-red-600">{facultyErrors.designation}</p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseCreateDialog}
              disabled={creatingFaculty}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={creatingFaculty}>
              {creatingFaculty && <Spinner className="h-4 w-4 mr-2 border-white" />}
              Create Faculty
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
