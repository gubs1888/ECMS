import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GraduationCap, Mail, Lock, Eye, EyeOff, AlertCircle, LogIn } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Input,
  Label,
  Button,
  Alert,
  Spinner,
  LoadingPage,
} from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';

interface LoginFormState {
  identifier: string;
  password: string;
}

interface FieldErrors {
  identifier?: string;
  password?: string;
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

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const { user, loading: authLoading, login } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState<LoginFormState>({
    identifier: '',
    password: '',
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(`/${user.role}/dashboard`, { replace: true });
    }
  }, [user, navigate]);

  const validateForm = useCallback((values: LoginFormState): FieldErrors => {
    const errors: FieldErrors = {};
    const identifier = values.identifier.trim();

    if (!identifier) {
      errors.identifier = 'Email or faculty ID is required';
    }

    if (!values.password) {
      errors.password = 'Password is required';
    }

    return errors;
  }, []);

  const handleChange = useCallback(
    (field: keyof LoginFormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setFormData((prev) => ({ ...prev, [field]: value }));
      setFieldErrors((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
      if (apiError) {
        setApiError(null);
      }
    },
    [apiError]
  );

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setApiError(null);

    const validationErrors = validateForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const identifier = formData.identifier.trim();
      const credentials = EMAIL_REGEX.test(identifier) ? { email: identifier } : { faculty_id: identifier };
      await login(credentials, formData.password);
    } catch (err: unknown) {
      const axiosErr = err as AxiosLikeError;
      const responseData = axiosErr?.response?.data;

      if (responseData?.errors && Array.isArray(responseData.errors) && responseData.errors.length > 0) {
        const nextFieldErrors: FieldErrors = {};
        for (const item of responseData.errors) {
          if (item.field === 'email' || item.field === 'faculty_id') {
            nextFieldErrors.identifier = item.message;
          } else if (item.field === 'password') {
            nextFieldErrors.password = item.message;
          }
        }
        if (Object.keys(nextFieldErrors).length > 0) {
          setFieldErrors(nextFieldErrors);
        }
        setApiError(responseData.message || responseData.errors[0].message);
      } else if (responseData?.message) {
        setApiError(responseData.message);
      } else if (responseData?.error) {
        setApiError(responseData.error);
      } else {
        setApiError('Unable to sign in. Please check your credentials and try again.');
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-gray-100 flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        {/* ECMS Branding */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center shadow-md">
            <GraduationCap className="text-white h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">ECMS</h1>
            <p className="text-sm text-gray-500">Examination Cell Management System</p>
          </div>
        </div>

        <Card className="shadow-md border-gray-200">
          <CardHeader className="space-y-1">
            <CardTitle className="text-xl text-center">Sign in to your account</CardTitle>
            <CardDescription className="text-center">
              Sign in with your email address or faculty ID
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit} noValidate>
            <CardContent className="space-y-4">
              {apiError && (
                <Alert variant="destructive" className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{apiError}</span>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="identifier">Email or Faculty ID</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                  <Input
                    id="identifier"
                    name="identifier"
                    type="text"
                    autoComplete="username"
                    value={formData.identifier}
                    onChange={handleChange('identifier')}
                    disabled={submitting}
                    aria-invalid={Boolean(fieldErrors.identifier)}
                    className={`pl-10 ${fieldErrors.identifier ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                  />
                </div>
                {fieldErrors.identifier && (
                  <p className="text-xs text-red-600">{fieldErrors.identifier}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={formData.password}
                    onChange={handleChange('password')}
                    disabled={submitting}
                    aria-invalid={Boolean(fieldErrors.password)}
                    className={`pl-10 pr-10 ${fieldErrors.password ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none"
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

              <Button
                type="submit"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Spinner className="h-4 w-4 mr-2 border-white" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4 mr-2" />
                    Sign In
                  </>
                )}
              </Button>
            </CardContent>

            <CardFooter className="flex flex-col space-y-2 border-t border-gray-100 pt-4">
              <p className="text-sm text-center text-gray-600">
                New student?{' '}
                <Link
                  to="/register"
                  className="font-medium text-blue-600 hover:text-blue-700 hover:underline"
                >
                  Create an account
                </Link>
              </p>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
}
