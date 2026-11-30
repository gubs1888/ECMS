import React, { useState, useEffect, useCallback } from 'react';
import {
  User,
  Mail,
  Phone,
  Building2,
  Calendar,
  Hash,
  Briefcase,
  Sparkles,
  Edit2,
  Save,
  X,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  RefreshCw,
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
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  useToast,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface FacultyProfile {
  id: number;
  user_id: number;
  faculty_id: string;
  department_id: number | null;
  designation: string | null;
  specialization: string | null;
  date_of_joining: string | null;
  department_name: string | null;
  department_code: string | null;
  created_at?: string;
  updated_at?: string;
}

interface UserProfileData {
  id: number;
  user_id: string;
  userId: string;
  email: string;
  role: 'student' | 'faculty' | 'admin';
  first_name: string;
  last_name: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  profile: FacultyProfile | null;
}

interface ProfileFormValues {
  first_name: string;
  last_name: string;
  phone: string;
  specialization: string;
}

interface PasswordFormValues {
  current_password: string;
  new_password: string;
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

interface AxiosLikeError {
  response?: {
    data?: ApiErrorPayload;
    status?: number;
  };
  message?: string;
}

type ProfileFieldErrors = Partial<Record<keyof ProfileFormValues, string>>;
type PasswordFieldErrors = Partial<Record<keyof PasswordFormValues, string>>;

const EMPTY_PROFILE_FORM: ProfileFormValues = {
  first_name: '',
  last_name: '',
  phone: '',
  specialization: '',
};

const EMPTY_PASSWORD_FORM: PasswordFormValues = {
  current_password: '',
  new_password: '',
  confirm_password: '',
};

function extractErrorDetails(err: unknown, fallback: string): {
  message: string;
  errors: ApiValidationError[];
} {
  const axiosErr = err as AxiosLikeError;
  const data = axiosErr?.response?.data;
  const errors = Array.isArray(data?.errors) ? data.errors : [];

  if (errors.length > 0) {
    return {
      message: data?.message || errors.map((item) => item.message).join(' '),
      errors,
    };
  }
  if (data?.message) {
    return { message: data.message, errors: [] };
  }
  if (data?.error) {
    return { message: data.error, errors: [] };
  }
  if (axiosErr?.message) {
    return { message: axiosErr.message, errors: [] };
  }
  return { message: fallback, errors: [] };
}

function toProfileFormValues(data: UserProfileData): ProfileFormValues {
  const profile = data.profile;
  return {
    first_name: data.first_name || data.firstName || '',
    last_name: data.last_name || data.lastName || '',
    phone: data.phone || '',
    specialization: profile?.specialization || '',
  };
}

function formatDateDisplay(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Not provided';
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const localDate = new Date(year, month, day);
    if (!Number.isNaN(localDate.getTime())) {
      return localDate.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    }
  }
  return dateStr;
}

export default function ProfilePage() {
  const { updateUser } = useAuth();
  const { toast } = useToast();

  // Profile state
  const [profileData, setProfileData] = useState<UserProfileData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Edit profile state
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [formValues, setFormValues] = useState<ProfileFormValues>(EMPTY_PROFILE_FORM);
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});
  const [profileApiError, setProfileApiError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState<boolean>(false);

  // Change password state
  const [passwordForm, setPasswordForm] = useState<PasswordFormValues>(EMPTY_PASSWORD_FORM);
  const [passwordErrors, setPasswordErrors] = useState<PasswordFieldErrors>({});
  const [passwordApiError, setPasswordApiError] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState<boolean>(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState<boolean>(false);
  const [showNewPassword, setShowNewPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.get<{ user?: UserProfileData }>('/auth/me');
      const fetchedUser = res.data?.user || (res.data as unknown as UserProfileData | undefined);

      if (!fetchedUser || !fetchedUser.id) {
        setProfileData(null);
        return;
      }

      setProfileData(fetchedUser);
      setFormValues(toProfileFormValues(fetchedUser));
    } catch (err) {
      const { message } = extractErrorDetails(err, 'Failed to load profile information.');
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const handleOpenEdit = () => {
    if (!profileData) return;
    setFormValues(toProfileFormValues(profileData));
    setProfileErrors({});
    setProfileApiError(null);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    if (profileData) {
      setFormValues(toProfileFormValues(profileData));
    }
    setProfileErrors({});
    setProfileApiError(null);
    setIsEditing(false);
  };

  const handleProfileFieldChange =
    (field: keyof ProfileFormValues) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setFormValues((prev) => ({ ...prev, [field]: value }));
      if (profileErrors[field]) {
        setProfileErrors((prev) => {
          const next = { ...prev };
          delete next[field];
          return next;
        });
      }
      if (profileApiError) {
        setProfileApiError(null);
      }
    };

  const validateProfileForm = (): boolean => {
    const errors: ProfileFieldErrors = {};

    const firstName = formValues.first_name.trim();
    if (!firstName) {
      errors.first_name = 'First name is required';
    } else if (firstName.length > 100) {
      errors.first_name = 'First name must be at most 100 characters';
    }

    const lastName = formValues.last_name.trim();
    if (!lastName) {
      errors.last_name = 'Last name is required';
    } else if (lastName.length > 100) {
      errors.last_name = 'Last name must be at most 100 characters';
    }

    const phone = formValues.phone.trim();
    if (phone && (phone.length < 7 || phone.length > 20)) {
      errors.phone = 'Phone number must be between 7 and 20 characters';
    }

    const specialization = formValues.specialization.trim();
    if (specialization.length > 200) {
      errors.specialization = 'Specialization must be at most 200 characters';
    }

    setProfileErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setProfileApiError(null);

    if (!validateProfileForm()) {
      return;
    }

    const payload = {
      first_name: formValues.first_name.trim(),
      last_name: formValues.last_name.trim(),
      phone: formValues.phone.trim() || null,
      specialization: formValues.specialization.trim() || null,
    };

    setSavingProfile(true);
    try {
      const res = await api.put<{ message?: string; user?: UserProfileData }>('/auth/me', payload);
      const updatedUser = res.data?.user;

      if (updatedUser) {
        setProfileData(updatedUser);
        setFormValues(toProfileFormValues(updatedUser));
        updateUser({
          firstName: updatedUser.firstName || updatedUser.first_name,
          lastName: updatedUser.lastName || updatedUser.last_name,
          phone: updatedUser.phone || undefined,
        });
        localStorage.setItem('ecms_user', JSON.stringify(updatedUser));
      } else {
        await fetchProfile();
      }

      setIsEditing(false);
      toast({
        title: 'Profile updated',
        description: res.data?.message || 'Your profile details have been saved.',
        variant: 'success',
      });
    } catch (err) {
      const { message, errors } = extractErrorDetails(err, 'Failed to update profile.');
      if (errors.length > 0) {
        const mappedErrors: ProfileFieldErrors = {};
        for (const item of errors) {
          const fieldKey = (item.field || item.param) as keyof ProfileFormValues | undefined;
          if (fieldKey && fieldKey in EMPTY_PROFILE_FORM) {
            mappedErrors[fieldKey] = item.message;
          }
        }
        if (Object.keys(mappedErrors).length > 0) {
          setProfileErrors((prev) => ({ ...prev, ...mappedErrors }));
        }
      }
      setProfileApiError(message);
      toast({
        title: 'Update failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordFieldChange =
    (field: keyof PasswordFormValues) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setPasswordForm((prev) => ({ ...prev, [field]: value }));
      if (passwordErrors[field]) {
        setPasswordErrors((prev) => {
          const next = { ...prev };
          delete next[field];
          return next;
        });
      }
      if (passwordApiError) {
        setPasswordApiError(null);
      }
    };

  const validatePasswordForm = (): boolean => {
    const errors: PasswordFieldErrors = {};

    if (!passwordForm.current_password) {
      errors.current_password = 'Current password is required';
    }

    if (!passwordForm.new_password) {
      errors.new_password = 'New password is required';
    } else if (passwordForm.new_password.length < 6) {
      errors.new_password = 'New password must be at least 6 characters long';
    } else if (
      passwordForm.current_password &&
      passwordForm.current_password === passwordForm.new_password
    ) {
      errors.new_password = 'New password must be different from current password';
    }

    if (!passwordForm.confirm_password) {
      errors.confirm_password = 'Please confirm your new password';
    } else if (passwordForm.new_password !== passwordForm.confirm_password) {
      errors.confirm_password = 'Passwords do not match';
    }

    setPasswordErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleChangePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPasswordApiError(null);

    if (!validatePasswordForm()) {
      return;
    }

    setChangingPassword(true);
    try {
      const res = await api.put<{ message?: string }>('/auth/change-password', {
        current_password: passwordForm.current_password,
        new_password: passwordForm.new_password,
      });

      setPasswordForm(EMPTY_PASSWORD_FORM);
      setPasswordErrors({});
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);

      toast({
        title: 'Password changed',
        description: res.data?.message || 'Your password has been updated successfully.',
        variant: 'success',
      });
    } catch (err) {
      const { message, errors } = extractErrorDetails(err, 'Failed to change password.');
      if (errors.length > 0) {
        const mappedErrors: PasswordFieldErrors = {};
        for (const item of errors) {
          const fieldKey = (item.field || item.param) as keyof PasswordFormValues | undefined;
          if (fieldKey && fieldKey in EMPTY_PASSWORD_FORM) {
            mappedErrors[fieldKey] = item.message;
          }
        }
        if (Object.keys(mappedErrors).length > 0) {
          setPasswordErrors((prev) => ({ ...prev, ...mappedErrors }));
        }
      }
      setPasswordApiError(message);
      toast({
        title: 'Password change failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setChangingPassword(false);
    }
  };

  if (loading) {
    return <LoadingPage />;
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">My Profile</h1>
          <p className="text-sm text-gray-500 mt-1">
            View and manage your faculty profile and account security.
          </p>
        </div>

        <Card>
          <CardContent className="p-6">
            <Alert variant="destructive" className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">Unable to load profile</p>
                  <p className="text-xs mt-1">{loadError}</p>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={fetchProfile}>
                <RefreshCw className="h-4 w-4 mr-1.5" />
                Retry
              </Button>
            </Alert>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!profileData) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">My Profile</h1>
          <p className="text-sm text-gray-500 mt-1">
            View and manage your faculty profile and account security.
          </p>
        </div>

        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<User className="h-12 w-12" />}
              title="Profile not found"
              description="Your faculty profile data could not be retrieved."
              action={
                <Button variant="outline" onClick={fetchProfile}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Reload Profile
                </Button>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const facultyProfile = profileData.profile;
  const fullName = `${profileData.first_name || profileData.firstName} ${
    profileData.last_name || profileData.lastName
  }`.trim();
  const facultyId = facultyProfile?.faculty_id || profileData.user_id || profileData.userId;
  const departmentDisplay = facultyProfile?.department_name
    ? facultyProfile.department_code
      ? `${facultyProfile.department_name} (${facultyProfile.department_code})`
      : facultyProfile.department_name
    : 'Not assigned';
  const designationDisplay = facultyProfile?.designation || 'Not assigned';
  const dateOfJoiningDisplay = facultyProfile?.date_of_joining
    ? formatDateDisplay(facultyProfile.date_of_joining)
    : 'Not provided';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">My Profile</h1>
          <p className="text-sm text-gray-500 mt-1">
            View and update your personal details, academic profile, and password.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Badge variant={profileData.is_active ? 'success' : 'destructive'}>
            Status: {profileData.is_active ? 'Active' : 'Inactive'}
          </Badge>
        </div>
      </div>

      {/* Profile Overview & Edit Card */}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-gray-100 pb-5">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
              <span className="text-lg font-bold text-blue-700">
                {(profileData.first_name || profileData.firstName || '?')[0]}
                {(profileData.last_name || profileData.lastName || '')[0] || ''}
              </span>
            </div>
            <div>
              <CardTitle className="text-xl">{fullName || 'Faculty'}</CardTitle>
              <CardDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <Hash className="h-3.5 w-3.5" />
                  {facultyId}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5" />
                  {profileData.email}
                </span>
                {facultyProfile?.designation && (
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5" />
                    {facultyProfile.designation}
                  </span>
                )}
              </CardDescription>
            </div>
          </div>

          {!isEditing && (
            <Button onClick={handleOpenEdit} className="self-start sm:self-auto">
              <Edit2 className="h-4 w-4 mr-2" />
              Edit Profile
            </Button>
          )}
        </CardHeader>

        <CardContent className="pt-6">
          {!isEditing ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <User className="h-3.5 w-3.5" />
                  Name
                </div>
                <p className="text-sm font-medium text-gray-900">{fullName || 'Not provided'}</p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <Hash className="h-3.5 w-3.5" />
                  Faculty ID
                </div>
                <p className="text-sm font-medium text-gray-900">{facultyId || 'Not assigned'}</p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <Mail className="h-3.5 w-3.5" />
                  Email
                </div>
                <p className="text-sm font-medium text-gray-900 break-all">{profileData.email}</p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <Phone className="h-3.5 w-3.5" />
                  Phone
                </div>
                <p className="text-sm font-medium text-gray-900">
                  {profileData.phone || <span className="text-gray-400 font-normal">Not provided</span>}
                </p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <Building2 className="h-3.5 w-3.5" />
                  Department
                </div>
                <p className="text-sm font-medium text-gray-900">{departmentDisplay}</p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <Briefcase className="h-3.5 w-3.5" />
                  Designation
                </div>
                <p className="text-sm font-medium text-gray-900">
                  {facultyProfile?.designation || (
                    <span className="text-gray-400 font-normal">Not assigned</span>
                  )}
                </p>
              </div>

              <div className="space-y-1 md:col-span-2">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <Sparkles className="h-3.5 w-3.5" />
                  Specialization
                </div>
                <p className="text-sm font-medium text-gray-900">
                  {facultyProfile?.specialization || (
                    <span className="text-gray-400 font-normal">Not provided</span>
                  )}
                </p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                  <Calendar className="h-3.5 w-3.5" />
                  Date of Joining
                </div>
                <p className="text-sm font-medium text-gray-900">
                  {facultyProfile?.date_of_joining ? (
                    dateOfJoiningDisplay
                  ) : (
                    <span className="text-gray-400 font-normal">Not provided</span>
                  )}
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveProfile} noValidate className="space-y-5">
              {profileApiError && (
                <Alert variant="destructive" className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{profileApiError}</span>
                </Alert>
              )}

              {/* Read-only faculty identifiers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 rounded-lg bg-gray-50 p-4 border border-gray-200">
                <div className="space-y-1">
                  <Label className="text-xs text-gray-500">Faculty ID</Label>
                  <p className="text-sm font-medium text-gray-900">{facultyId}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-gray-500">Email</Label>
                  <p className="text-sm font-medium text-gray-900 break-all">
                    {profileData.email}
                  </p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-gray-500">Department</Label>
                  <p className="text-sm font-medium text-gray-900">{departmentDisplay}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-gray-500">Designation</Label>
                  <p className="text-sm font-medium text-gray-900">{designationDisplay}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-gray-500">Date of Joining</Label>
                  <p className="text-sm font-medium text-gray-900">{dateOfJoiningDisplay}</p>
                </div>
              </div>

              {/* Editable Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="first_name">
                    First Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="first_name"
                    name="first_name"
                    value={formValues.first_name}
                    onChange={handleProfileFieldChange('first_name')}
                    disabled={savingProfile}
                    aria-invalid={Boolean(profileErrors.first_name)}
                    className={
                      profileErrors.first_name ? 'border-red-500 focus-visible:ring-red-500' : ''
                    }
                  />
                  {profileErrors.first_name && (
                    <p className="text-xs text-red-600">{profileErrors.first_name}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="last_name">
                    Last Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="last_name"
                    name="last_name"
                    value={formValues.last_name}
                    onChange={handleProfileFieldChange('last_name')}
                    disabled={savingProfile}
                    aria-invalid={Boolean(profileErrors.last_name)}
                    className={
                      profileErrors.last_name ? 'border-red-500 focus-visible:ring-red-500' : ''
                    }
                  />
                  {profileErrors.last_name && (
                    <p className="text-xs text-red-600">{profileErrors.last_name}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    placeholder="+1 234 567 8900"
                    value={formValues.phone}
                    onChange={handleProfileFieldChange('phone')}
                    disabled={savingProfile}
                    aria-invalid={Boolean(profileErrors.phone)}
                    className={
                      profileErrors.phone ? 'border-red-500 focus-visible:ring-red-500' : ''
                    }
                  />
                  {profileErrors.phone && (
                    <p className="text-xs text-red-600">{profileErrors.phone}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="specialization">Specialization</Label>
                  <Input
                    id="specialization"
                    name="specialization"
                    placeholder="e.g. Machine Learning, Distributed Systems"
                    value={formValues.specialization}
                    onChange={handleProfileFieldChange('specialization')}
                    disabled={savingProfile}
                    aria-invalid={Boolean(profileErrors.specialization)}
                    className={
                      profileErrors.specialization
                        ? 'border-red-500 focus-visible:ring-red-500'
                        : ''
                    }
                  />
                  {profileErrors.specialization && (
                    <p className="text-xs text-red-600">{profileErrors.specialization}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCancelEdit}
                  disabled={savingProfile}
                >
                  <X className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
                <Button type="submit" disabled={savingProfile}>
                  {savingProfile ? (
                    <>
                      <Spinner className="h-4 w-4 mr-2 border-white" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-2" />
                      Save Changes
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Change Password Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Lock className="h-5 w-5 text-blue-600" />
            Change Password
          </CardTitle>
          <CardDescription>
            Keep your account secure by updating your password periodically. Must be at least 6
            characters long.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleChangePassword} noValidate className="space-y-4 max-w-2xl">
            {passwordApiError && (
              <Alert variant="destructive" className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{passwordApiError}</span>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="current_password">
                Current Password <span className="text-red-500">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="current_password"
                  name="current_password"
                  type={showCurrentPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your current password"
                  value={passwordForm.current_password}
                  onChange={handlePasswordFieldChange('current_password')}
                  disabled={changingPassword}
                  aria-invalid={Boolean(passwordErrors.current_password)}
                  className={`pr-10 ${
                    passwordErrors.current_password
                      ? 'border-red-500 focus-visible:ring-red-500'
                      : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                  tabIndex={-1}
                >
                  {showCurrentPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {passwordErrors.current_password && (
                <p className="text-xs text-red-600">{passwordErrors.current_password}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="new_password">
                  New Password <span className="text-red-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="new_password"
                    name="new_password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Min. 6 characters"
                    value={passwordForm.new_password}
                    onChange={handlePasswordFieldChange('new_password')}
                    disabled={changingPassword}
                    aria-invalid={Boolean(passwordErrors.new_password)}
                    className={`pr-10 ${
                      passwordErrors.new_password
                        ? 'border-red-500 focus-visible:ring-red-500'
                        : ''
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    tabIndex={-1}
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {passwordErrors.new_password && (
                  <p className="text-xs text-red-600">{passwordErrors.new_password}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm_password">
                  Confirm New Password <span className="text-red-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="confirm_password"
                    name="confirm_password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    value={passwordForm.confirm_password}
                    onChange={handlePasswordFieldChange('confirm_password')}
                    disabled={changingPassword}
                    aria-invalid={Boolean(passwordErrors.confirm_password)}
                    className={`pr-10 ${
                      passwordErrors.confirm_password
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
                {passwordErrors.confirm_password && (
                  <p className="text-xs text-red-600">{passwordErrors.confirm_password}</p>
                )}
              </div>
            </div>

            <div className="pt-2">
              <Button type="submit" disabled={changingPassword}>
                {changingPassword ? (
                  <>
                    <Spinner className="h-4 w-4 mr-2 border-white" />
                    Updating Password...
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4 mr-2" />
                    Update Password
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
