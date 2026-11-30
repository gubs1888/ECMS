import React, { useState, useEffect, useCallback } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  GraduationCap,
  UserPlus,
  AlertCircle,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import {
  Button,
  Input,
  Label,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
  Select,
  Alert,
  Spinner,
  LoadingPage,
  useToast,
} from '@/components/ui';

interface Department {
  id: number;
  name: string;
  code: string;
  description?: string | null;
  is_active?: number | boolean;
}

interface RegisterFormData {
  student_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  department_id: string;
  password: string;
  confirm_password: string;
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

type FormErrors = Partial<Record<keyof RegisterFormData, string>>;

const INITIAL_FORM_DATA: RegisterFormData = {
  student_id: '',
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  department_id: '',
  password: '',
  confirm_password: '',
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterPage() {
  const { user, loading: authLoading, register } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [formData, setFormData] = useState<RegisterFormData>(INITIAL_FORM_DATA);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(true);
  const [departmentsError, setDepartmentsError] = useState<string | null>(null);

  const fetchDepartments = useCallback(async () => {
    setDepartmentsLoading(true);
    setDepartmentsError(null);
    try {
      const response = await api.get<{ departments?: Department[] } | Department[]>(
        '/auth/departments'
      );
      const rawList = Array.isArray(response.data)
        ? response.data
        : response.data?.departments ?? [];
      const activeDepartments = rawList.filter(
        (dept) => dept.is_active === undefined || Boolean(dept.is_active)
      );
      setDepartments(activeDepartments);
    } catch (err) {
      let message = 'Unable to load departments. Please try again.';
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        message =
          err.response?.data?.message ||
          err.response?.data?.error ||
          message;
      }
      setDepartmentsError(message);
      setDepartments([]);
    } finally {
      setDepartmentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      fetchDepartments();
    }
  }, [authLoading, user, fetchDepartments]);

  const handleFieldChange = (field: keyof RegisterFormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (apiError) {
      setApiError(null);
    }
  };

  const validateForm = (): boolean => {
    const errors: FormErrors = {};

    if (!formData.student_id.trim()) {
      errors.student_id = 'Student ID is required';
    } else if (formData.student_id.trim().length > 50) {
      errors.student_id = 'Student ID must be at most 50 characters';
    }

    if (!formData.first_name.trim()) {
      errors.first_name = 'First name is required';
    } else if (formData.first_name.trim().length > 100) {
      errors.first_name = 'First name must be at most 100 characters';
    }

    if (!formData.last_name.trim()) {
      errors.last_name = 'Last name is required';
    } else if (formData.last_name.trim().length > 100) {
      errors.last_name = 'Last name must be at most 100 characters';
    }

    if (!formData.email.trim()) {
      errors.email = 'Email is required';
    } else if (!EMAIL_REGEX.test(formData.email.trim())) {
      errors.email = 'Please provide a valid email address';
    }

    if (!formData.phone.trim()) {
      errors.phone = 'Phone number is required';
    } else if (formData.phone.trim().length < 7 || formData.phone.trim().length > 20) {
      errors.phone = 'Phone number must be between 7 and 20 characters';
    }

    if (!formData.department_id) {
      errors.department_id = 'Department is required';
    }

    if (!formData.password) {
      errors.password = 'Password is required';
    } else if (formData.password.length < 6) {
      errors.password = 'Password must be at least 6 characters long';
    }

    if (!formData.confirm_password) {
      errors.confirm_password = 'Please confirm your password';
    } else if (formData.password !== formData.confirm_password) {
      errors.confirm_password = 'Passwords do not match';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setApiError(null);

    if (!validateForm()) {
      return;
    }

    setSubmitting(true);
    try {
      await register({
        student_id: formData.student_id.trim(),
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: formData.phone.trim(),
        department_id: Number(formData.department_id),
        password: formData.password,
      });

      toast({
        title: 'Registration successful',
        description: 'Your student account has been created.',
        variant: 'success',
      });
      navigate('/student/dashboard', { replace: true });
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        const data = err.response?.data;
        if (Array.isArray(data?.errors) && data.errors.length > 0) {
          const serverFieldErrors: FormErrors = {};
          for (const item of data.errors) {
            const key = (item.field || item.param) as keyof RegisterFormData | undefined;
            if (key && key in INITIAL_FORM_DATA) {
              serverFieldErrors[key] = item.message;
            }
          }
          if (Object.keys(serverFieldErrors).length > 0) {
            setFieldErrors((prev) => ({ ...prev, ...serverFieldErrors }));
          }
          setApiError(data.message || data.errors[0].message || 'Validation failed');
        } else {
          setApiError(
            data?.message ||
              data?.error ||
              'Failed to create account. Please check your details and try again.'
          );
        }
      } else {
        setApiError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <LoadingPage />
      </div>
    );
  }

  if (user) {
    const dashboardPath =
      user.role === 'admin'
        ? '/admin/dashboard'
        : user.role === 'faculty'
          ? '/faculty/dashboard'
          : '/student/dashboard';
    return <Navigate to={dashboardPath} replace />;
  }

  const departmentOptions = departments.map((dept) => ({
    value: String(dept.id),
    label: dept.code ? `${dept.name} (${dept.code})` : dept.name,
  }));

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
      <div className="w-full max-w-lg">
        {/* Branding Header */}
        <div className="flex flex-col items-center mb-6 text-center">
          <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center shadow-sm mb-3">
            <GraduationCap className="text-white" size={26} />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">
            Examination Cell Management System
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Create your student account to access exams, hall tickets, and results
          </p>
        </div>

        <Card>
          <CardHeader className="space-y-1">
            <CardTitle className="text-xl flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-blue-600" />
              Student Registration
            </CardTitle>
            <CardDescription>
              Fill in your details below to register as a student
            </CardDescription>
          </CardHeader>

          <CardContent>
            {apiError && (
              <Alert variant="destructive" className="mb-5 flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <div>{apiError}</div>
              </Alert>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {/* Student ID */}
              <div className="space-y-1.5">
                <Label htmlFor="student_id">
                  Student ID <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="student_id"
                  name="student_id"
                  type="text"
                  placeholder="e.g. STU2026001"
                  value={formData.student_id}
                  onChange={(e) => handleFieldChange('student_id', e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.student_id)}
                  className={fieldErrors.student_id ? 'border-red-500 focus-visible:ring-red-500' : ''}
                />
                {fieldErrors.student_id && (
                  <p className="text-xs text-red-600">{fieldErrors.student_id}</p>
                )}
              </div>

              {/* First Name & Last Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="first_name">
                    First Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="first_name"
                    name="first_name"
                    type="text"
                    placeholder="John"
                    value={formData.first_name}
                    onChange={(e) => handleFieldChange('first_name', e.target.value)}
                    disabled={submitting}
                    aria-invalid={Boolean(fieldErrors.first_name)}
                    className={fieldErrors.first_name ? 'border-red-500 focus-visible:ring-red-500' : ''}
                  />
                  {fieldErrors.first_name && (
                    <p className="text-xs text-red-600">{fieldErrors.first_name}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="last_name">
                    Last Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="last_name"
                    name="last_name"
                    type="text"
                    placeholder="Doe"
                    value={formData.last_name}
                    onChange={(e) => handleFieldChange('last_name', e.target.value)}
                    disabled={submitting}
                    aria-invalid={Boolean(fieldErrors.last_name)}
                    className={fieldErrors.last_name ? 'border-red-500 focus-visible:ring-red-500' : ''}
                  />
                  {fieldErrors.last_name && (
                    <p className="text-xs text-red-600">{fieldErrors.last_name}</p>
                  )}
                </div>
              </div>

              {/* Email */}
              <div className="space-y-1.5">
                <Label htmlFor="email">
                  Email Address <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="student@institution.edu"
                  value={formData.email}
                  onChange={(e) => handleFieldChange('email', e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={fieldErrors.email ? 'border-red-500 focus-visible:ring-red-500' : ''}
                />
                {fieldErrors.email && (
                  <p className="text-xs text-red-600">{fieldErrors.email}</p>
                )}
              </div>

              {/* Phone */}
              <div className="space-y-1.5">
                <Label htmlFor="phone">
                  Phone Number <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+1 234 567 8900"
                  value={formData.phone}
                  onChange={(e) => handleFieldChange('phone', e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  className={fieldErrors.phone ? 'border-red-500 focus-visible:ring-red-500' : ''}
                />
                {fieldErrors.phone && (
                  <p className="text-xs text-red-600">{fieldErrors.phone}</p>
                )}
              </div>

              {/* Department */}
              <div className="space-y-1.5">
                <Label htmlFor="department_id">
                  Department <span className="text-red-500">*</span>
                </Label>

                {departmentsLoading ? (
                  <div className="flex items-center gap-2 h-10 px-3 rounded-md border border-gray-300 bg-gray-50 text-sm text-gray-500">
                    <Spinner className="h-4 w-4" />
                    <span>Loading departments...</span>
                  </div>
                ) : departmentsError ? (
                  <div className="space-y-2">
                    <Alert variant="warning" className="py-2.5 px-3 flex items-center justify-between gap-2">
                      <span className="text-xs">{departmentsError}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={fetchDepartments}
                        className="h-7 px-2 text-xs shrink-0"
                      >
                        <RefreshCw className="h-3 w-3 mr-1" />
                        Retry
                      </Button>
                    </Alert>
                  </div>
                ) : departments.length === 0 ? (
                  <Alert variant="warning" className="py-2.5 px-3 text-xs">
                    Department is required, but no active departments are configured yet. An administrator must add a department before registration can continue.
                  </Alert>
                ) : (
                  <Select
                    id="department_id"
                    name="department_id"
                    value={formData.department_id}
                    onChange={(e) => handleFieldChange('department_id', e.target.value)}
                    options={departmentOptions}
                    placeholder="Select your department"
                    disabled={submitting}
                    aria-invalid={Boolean(fieldErrors.department_id)}
                    className={
                      fieldErrors.department_id
                        ? 'border-red-500 focus-visible:ring-red-500'
                        : ''
                    }
                  />
                )}

                {fieldErrors.department_id && (
                  <p className="text-xs text-red-600">{fieldErrors.department_id}</p>
                )}
              </div>

              {/* Password & Confirm Password */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="password">
                    Password <span className="text-red-500">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Min. 6 characters"
                      value={formData.password}
                      onChange={(e) => handleFieldChange('password', e.target.value)}
                      disabled={submitting}
                      aria-invalid={Boolean(fieldErrors.password)}
                      className={`pr-10 ${
                        fieldErrors.password
                          ? 'border-red-500 focus-visible:ring-red-500'
                          : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p className="text-xs text-red-600">{fieldErrors.password}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm_password">
                    Confirm Password <span className="text-red-500">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      id="confirm_password"
                      name="confirm_password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={formData.confirm_password}
                      onChange={(e) => handleFieldChange('confirm_password', e.target.value)}
                      disabled={submitting}
                      aria-invalid={Boolean(fieldErrors.confirm_password)}
                      className={`pr-10 ${
                        fieldErrors.confirm_password
                          ? 'border-red-500 focus-visible:ring-red-500'
                          : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      aria-label={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                      tabIndex={-1}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.confirm_password && (
                    <p className="text-xs text-red-600">{fieldErrors.confirm_password}</p>
                  )}
                </div>
              </div>

              <Button
                type="submit"
                className="w-full mt-2"
                disabled={submitting || departmentsLoading || Boolean(departmentsError) || departments.length === 0}
              >
                {submitting ? (
                  <>
                    <Spinner className="h-4 w-4 mr-2 border-white" />
                    Creating Account...
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4 mr-2" />
                    Register
                  </>
                )}
              </Button>
            </form>

            <div className="mt-6 text-center text-sm text-gray-600">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-medium text-blue-600 hover:text-blue-700 hover:underline"
              >
                Sign in here
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
