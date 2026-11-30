import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Building2,
  Upload,
  Save,
  Award,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Image as ImageIcon,
  RefreshCw,
  Star,
  Globe,
  Mail,
  Phone,
  MapPin,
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
  useToast,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface InstitutionConfigItem {
  id: number;
  config_key: string;
  config_value: string | null;
  config_type: string;
  description: string | null;
  updated_at: string;
}

interface ConfigUpdatePayloadItem {
  config_key: string;
  config_value: string;
}

interface GeneralFormValues {
  institution_name: string;
  institution_address: string;
  institution_phone: string;
  institution_email: string;
  institution_website: string;
}

interface GradeRule {
  id: number;
  grading_system_id: number;
  grade: string;
  min_percentage: number;
  max_percentage: number;
  grade_point: number | null;
  description: string | null;
  created_at?: string;
}

interface GradingSystem {
  id: number;
  name: string;
  is_default: number;
  is_active: number;
  created_at?: string;
  grade_rules: GradeRule[];
}

interface GradeRuleDraft {
  grade: string;
  min_percentage: string;
  max_percentage: string;
  grade_point: string;
  description: string;
}

interface ApiErrorShape {
  response?: {
    data?: {
      error?: string;
      message?: string;
      errors?: Array<{ field?: string; message: string }>;
    };
  };
  message?: string;
}

const PRIMARY_CONFIG_KEYS: Array<keyof GeneralFormValues> = [
  'institution_name',
  'institution_address',
  'institution_phone',
  'institution_email',
  'institution_website',
];

const EMPTY_GENERAL_FORM: GeneralFormValues = {
  institution_name: '',
  institution_address: '',
  institution_phone: '',
  institution_email: '',
  institution_website: '',
};

const createEmptyRuleDraft = (): GradeRuleDraft => ({
  grade: '',
  min_percentage: '',
  max_percentage: '',
  grade_point: '',
  description: '',
});

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as ApiErrorShape;
  const data = axiosErr?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e) => e.message).join(' ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosErr?.message) return axiosErr.message;
  return fallback;
}

function formatConfigLabel(key: string): string {
  return key
    .split('_')
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export default function SettingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<string>('general');

  // General Config State
  const [configs, setConfigs] = useState<InstitutionConfigItem[]>([]);
  const [configLoading, setConfigLoading] = useState<boolean>(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<GeneralFormValues>(EMPTY_GENERAL_FORM);
  const [extraConfigValues, setExtraConfigValues] = useState<Record<string, string>>({});
  const [formValidationError, setFormValidationError] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState<boolean>(false);

  // Logo Upload State
  const [currentLogoPath, setCurrentLogoPath] = useState<string>('');
  const [logoLoadError, setLogoLoadError] = useState<boolean>(false);
  const [selectedLogoFile, setSelectedLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Grading Systems State
  const [gradingSystems, setGradingSystems] = useState<GradingSystem[]>([]);
  const [gradingLoading, setGradingLoading] = useState<boolean>(true);
  const [gradingError, setGradingError] = useState<string | null>(null);
  const [settingDefaultId, setSettingDefaultId] = useState<number | null>(null);

  // Create Grading System Dialog State
  const [createDialogOpen, setCreateDialogOpen] = useState<boolean>(false);
  const [newSystemName, setNewSystemName] = useState<string>('');
  const [newSystemIsDefault, setNewSystemIsDefault] = useState<boolean>(false);
  const [newSystemRules, setNewSystemRules] = useState<GradeRuleDraft[]>([createEmptyRuleDraft()]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creatingSystem, setCreatingSystem] = useState<boolean>(false);

  const applyConfigsToState = useCallback((items: InstitutionConfigItem[]) => {
    setConfigs(items);

    const map = new Map<string, string>();
    for (const item of items) {
      map.set(item.config_key, item.config_value ?? '');
    }

    setFormValues({
      institution_name: map.get('institution_name') ?? '',
      institution_address: map.get('institution_address') ?? '',
      institution_phone: map.get('institution_phone') ?? '',
      institution_email: map.get('institution_email') ?? '',
      institution_website: map.get('institution_website') ?? '',
    });

    const extras: Record<string, string> = {};
    for (const item of items) {
      if (
        item.config_key !== 'institution_logo' &&
        !PRIMARY_CONFIG_KEYS.includes(item.config_key as keyof GeneralFormValues)
      ) {
        extras[item.config_key] = item.config_value ?? '';
      }
    }
    setExtraConfigValues(extras);

    const logoVal = map.get('institution_logo') ?? '';
    setCurrentLogoPath(logoVal);
    setLogoLoadError(false);
  }, []);

  const fetchConfig = useCallback(async () => {
    setConfigLoading(true);
    setConfigError(null);
    try {
      const res = await api.get<{ configs: InstitutionConfigItem[] }>('/admin/config');
      const fetched = Array.isArray(res.data?.configs) ? res.data.configs : [];
      applyConfigsToState(fetched);
    } catch (err) {
      setConfigError(extractApiError(err, 'Failed to load institution settings.'));
    } finally {
      setConfigLoading(false);
    }
  }, [applyConfigsToState]);

  const fetchGradingSystems = useCallback(async () => {
    setGradingLoading(true);
    setGradingError(null);
    try {
      const res = await api.get<{ grading_systems: GradingSystem[] }>('/admin/grading-systems');
      const list = Array.isArray(res.data?.grading_systems) ? res.data.grading_systems : [];
      setGradingSystems(list);
    } catch (err) {
      setGradingError(extractApiError(err, 'Failed to load grading systems.'));
    } finally {
      setGradingLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfig();
    fetchGradingSystems();
  }, [fetchConfig, fetchGradingSystems]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  const handlePrimaryFieldChange =
    (field: keyof GeneralFormValues) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = e.target.value;
      setFormValues((prev) => ({ ...prev, [field]: value }));
      if (formValidationError) {
        setFormValidationError(null);
      }
    };

  const handleExtraFieldChange =
    (key: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setExtraConfigValues((prev) => ({ ...prev, [key]: value }));
      if (formValidationError) {
        setFormValidationError(null);
      }
    };

  const handleSaveConfig = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormValidationError(null);

    if (
      formValues.institution_email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formValues.institution_email.trim())
    ) {
      setFormValidationError('Please enter a valid institution email address.');
      return;
    }

    const payload: ConfigUpdatePayloadItem[] = [
      ...PRIMARY_CONFIG_KEYS.map((key) => ({
        config_key: key,
        config_value: formValues[key].trim(),
      })),
      ...Object.entries(extraConfigValues).map(([key, value]) => ({
        config_key: key,
        config_value: value.trim(),
      })),
    ];

    setSavingConfig(true);
    try {
      const res = await api.put<{ message?: string; configs?: InstitutionConfigItem[] }>(
        '/admin/config',
        payload
      );
      if (Array.isArray(res.data?.configs)) {
        applyConfigsToState(res.data.configs);
      }
      toast({
        title: 'Settings saved',
        description: res.data?.message || 'Institution configuration updated successfully.',
        variant: 'success',
      });
    } catch (err) {
      const message = extractApiError(err, 'Failed to save institution configuration.');
      setFormValidationError(message);
      toast({
        title: 'Save failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLogoError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/svg+xml',
    ];
    if (!allowedTypes.includes(file.type)) {
      setLogoError('Invalid file type. Only JPEG, PNG, GIF, WebP, and SVG images are allowed.');
      return;
    }

    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
    }
    setSelectedLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearSelectedLogo = () => {
    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
    }
    setSelectedLogoFile(null);
    setLogoPreviewUrl(null);
    setLogoError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleLogoUpload = async () => {
    if (!selectedLogoFile) {
      setLogoError('Please select a logo image file to upload.');
      return;
    }

    setLogoError(null);
    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('logo', selectedLogoFile);

      const res = await api.post<{
        message?: string;
        logo_path?: string;
        config?: InstitutionConfigItem;
      }>('/admin/config/logo', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      const updatedPath = res.data?.logo_path || res.data?.config?.config_value || '';
      if (updatedPath) {
        setCurrentLogoPath(updatedPath);
        setLogoLoadError(false);
      }

      handleClearSelectedLogo();
      await fetchConfig();

      toast({
        title: 'Logo uploaded',
        description: res.data?.message || 'Institution logo uploaded successfully.',
        variant: 'success',
      });
    } catch (err) {
      const message = extractApiError(err, 'Failed to upload institution logo.');
      setLogoError(message);
      toast({
        title: 'Upload failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleOpenCreateDialog = () => {
    setNewSystemName('');
    setNewSystemIsDefault(false);
    setNewSystemRules([createEmptyRuleDraft()]);
    setCreateError(null);
    setCreateDialogOpen(true);
  };

  const handleAddRuleRow = () => {
    setNewSystemRules((prev) => [...prev, createEmptyRuleDraft()]);
  };

  const handleRemoveRuleRow = (index: number) => {
    setNewSystemRules((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleRuleFieldChange = (
    index: number,
    field: keyof GradeRuleDraft,
    value: string
  ) => {
    setNewSystemRules((prev) =>
      prev.map((rule, idx) => (idx === index ? { ...rule, [field]: value } : rule))
    );
    if (createError) {
      setCreateError(null);
    }
  };

  const handleCreateGradingSystem = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreateError(null);

    if (!newSystemName.trim()) {
      setCreateError('Grading system name is required.');
      return;
    }

    if (newSystemRules.length === 0) {
      setCreateError('At least one grade rule is required.');
      return;
    }

    const formattedRules = [];
    for (let i = 0; i < newSystemRules.length; i++) {
      const r = newSystemRules[i];
      if (!r.grade.trim()) {
        setCreateError(`Row ${i + 1}: Grade label is required.`);
        return;
      }
      const minPct = Number(r.min_percentage);
      const maxPct = Number(r.max_percentage);
      if (
        r.min_percentage === '' ||
        r.max_percentage === '' ||
        !Number.isFinite(minPct) ||
        !Number.isFinite(maxPct) ||
        minPct < 0 ||
        maxPct > 100 ||
        minPct > maxPct
      ) {
        setCreateError(
          `Row ${i + 1} (${r.grade}): Percentage range must satisfy 0 ≤ Min % ≤ Max % ≤ 100.`
        );
        return;
      }

      let gradePoint: number | null = null;
      if (r.grade_point.trim() !== '') {
        const gp = Number(r.grade_point);
        if (!Number.isFinite(gp) || gp < 0) {
          setCreateError(`Row ${i + 1} (${r.grade}): Grade point must be a non-negative number.`);
          return;
        }
        gradePoint = gp;
      }

      formattedRules.push({
        grade: r.grade.trim(),
        min_percentage: minPct,
        max_percentage: maxPct,
        grade_point: gradePoint,
        description: r.description.trim() || null,
      });
    }

    setCreatingSystem(true);
    try {
      const res = await api.post<{ message?: string; grading_system?: GradingSystem }>(
        '/admin/grading-systems',
        {
          name: newSystemName.trim(),
          is_default: newSystemIsDefault,
          grade_rules: formattedRules,
        }
      );

      setCreateDialogOpen(false);
      await fetchGradingSystems();

      toast({
        title: 'Grading system created',
        description: res.data?.message || 'Grading system created successfully.',
        variant: 'success',
      });
    } catch (err) {
      const message = extractApiError(err, 'Failed to create grading system.');
      setCreateError(message);
      toast({
        title: 'Creation failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setCreatingSystem(false);
    }
  };

  const handleSetDefaultGradingSystem = async (system: GradingSystem) => {
    setSettingDefaultId(system.id);
    try {
      const res = await api.post<{ message?: string; grading_system?: GradingSystem }>(
        `/admin/grading-systems/${system.id}/set-default`
      );
      await fetchGradingSystems();
      toast({
        title: 'Default grading system updated',
        description:
          res.data?.message || `"${system.name}" is now the default grading system.`,
        variant: 'success',
      });
    } catch (err) {
      const message = extractApiError(err, 'Failed to set default grading system.');
      toast({
        title: 'Update failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSettingDefaultId(null);
    }
  };

  const extraConfigItems = configs.filter(
    (item) =>
      item.config_key !== 'institution_logo' &&
      !PRIMARY_CONFIG_KEYS.includes(item.config_key as keyof GeneralFormValues)
  );

  const defaultGradingSystem =
    gradingSystems.find((sys) => sys.is_default === 1) || gradingSystems[0] || null;

  const displayedLogoSrc = logoPreviewUrl || (logoLoadError ? '' : currentLogoPath);

  if (configLoading && gradingLoading && configs.length === 0 && gradingSystems.length === 0) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Institution Settings
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage general institution details, branding logo, and grading systems.
          </p>
        </div>
        {user && (
          <Badge variant="outline" className="self-start sm:self-auto">
            Admin: {user.firstName} {user.lastName}
          </Badge>
        )}
      </div>

      {/* Tabs */}
      <Tabs
        tabs={[
          { id: 'general', label: 'General' },
          {
            id: 'grading',
            label: 'Grading System',
            count: gradingSystems.length > 0 ? gradingSystems.length : undefined,
          },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {/* GENERAL TAB */}
      {activeTab === 'general' && (
        <div className="space-y-6">
          {configLoading ? (
            <LoadingPage />
          ) : configError ? (
            <Card>
              <CardContent className="p-6">
                <Alert variant="destructive" className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium">Unable to load institution settings</p>
                      <p className="text-xs mt-1">{configError}</p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={fetchConfig}>
                    <RefreshCw className="h-4 w-4 mr-1.5" />
                    Retry
                  </Button>
                </Alert>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* General Configuration Form */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Building2 className="h-5 w-5 text-blue-600" />
                    Institution Details
                  </CardTitle>
                  <CardDescription>
                    Update your institution&apos;s official contact information displayed across
                    hall tickets, grade cards, and reports.
                  </CardDescription>
                </CardHeader>

                <form onSubmit={handleSaveConfig} noValidate>
                  <CardContent className="space-y-4">
                    {formValidationError && (
                      <Alert variant="destructive" className="flex items-start gap-2.5">
                        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                        <span>{formValidationError}</span>
                      </Alert>
                    )}

                    <div className="space-y-2">
                      <Label htmlFor="institution_name">Institution Name</Label>
                      <div className="relative">
                        <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                        <Input
                          id="institution_name"
                          name="institution_name"
                          value={formValues.institution_name}
                          onChange={handlePrimaryFieldChange('institution_name')}
                          placeholder="Enter institution name"
                          disabled={savingConfig}
                          className="pl-10"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="institution_address">Institution Address</Label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                        <Textarea
                          id="institution_address"
                          name="institution_address"
                          value={formValues.institution_address}
                          onChange={handlePrimaryFieldChange('institution_address')}
                          placeholder="Enter full institution address"
                          disabled={savingConfig}
                          className="pl-10"
                          rows={3}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="institution_phone">Phone Number</Label>
                        <div className="relative">
                          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                          <Input
                            id="institution_phone"
                            name="institution_phone"
                            type="tel"
                            value={formValues.institution_phone}
                            onChange={handlePrimaryFieldChange('institution_phone')}
                            placeholder="+91 00000 00000"
                            disabled={savingConfig}
                            className="pl-10"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="institution_email">Email Address</Label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                          <Input
                            id="institution_email"
                            name="institution_email"
                            type="email"
                            value={formValues.institution_email}
                            onChange={handlePrimaryFieldChange('institution_email')}
                            placeholder="exams@institution.edu"
                            disabled={savingConfig}
                            className="pl-10"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="institution_website">Website URL</Label>
                      <div className="relative">
                        <Globe className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                        <Input
                          id="institution_website"
                          name="institution_website"
                          type="url"
                          value={formValues.institution_website}
                          onChange={handlePrimaryFieldChange('institution_website')}
                          placeholder="https://www.institution.edu"
                          disabled={savingConfig}
                          className="pl-10"
                        />
                      </div>
                    </div>

                    {extraConfigItems.length > 0 && (
                      <div className="pt-4 border-t border-gray-200 space-y-4">
                        <h4 className="text-sm font-semibold text-gray-700">
                          Additional System Configuration
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {extraConfigItems.map((item) => (
                            <div key={item.config_key} className="space-y-1.5">
                              <Label htmlFor={`extra_${item.config_key}`}>
                                {formatConfigLabel(item.config_key)}
                              </Label>
                              <Input
                                id={`extra_${item.config_key}`}
                                value={extraConfigValues[item.config_key] ?? ''}
                                onChange={handleExtraFieldChange(item.config_key)}
                                placeholder={item.description || item.config_key}
                                disabled={savingConfig}
                              />
                              {item.description && (
                                <p className="text-xs text-gray-400">{item.description}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end pt-4 border-t border-gray-100">
                      <Button type="submit" disabled={savingConfig}>
                        {savingConfig ? (
                          <>
                            <Spinner className="h-4 w-4 mr-2 border-white" />
                            Saving...
                          </>
                        ) : (
                          <>
                            <Save className="h-4 w-4 mr-2" />
                            Save Settings
                          </>
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </form>
              </Card>

              {/* Logo Upload Card */}
              <Card className="h-fit">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <ImageIcon className="h-5 w-5 text-blue-600" />
                    Institution Logo
                  </CardTitle>
                  <CardDescription>
                    Upload an official logo (PNG, JPEG, GIF, WebP, or SVG).
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  {logoError && (
                    <Alert variant="destructive" className="flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                      <span>{logoError}</span>
                    </Alert>
                  )}

                  {/* Current or Preview Logo Display */}
                  <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-200 bg-gray-50/70 p-6 min-h-[180px]">
                    {displayedLogoSrc ? (
                      <div className="flex flex-col items-center gap-3">
                        <img
                          src={displayedLogoSrc}
                          alt="Institution Logo"
                          onError={() => {
                            if (!logoPreviewUrl) {
                              setLogoLoadError(true);
                            }
                          }}
                          className="max-h-32 max-w-full object-contain rounded"
                        />
                        <Badge variant={logoPreviewUrl ? 'warning' : 'success'}>
                          {logoPreviewUrl ? 'New Logo Preview' : 'Current Logo'}
                        </Badge>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center text-center text-gray-400">
                        <ImageIcon className="h-10 w-10 mb-2" />
                        <p className="text-sm font-medium text-gray-600">No logo uploaded</p>
                        <p className="text-xs text-gray-400 mt-1">
                          Select an image file below to upload
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="institution_logo_input">Choose Logo File</Label>
                    <Input
                      ref={fileInputRef}
                      id="institution_logo_input"
                      type="file"
                      accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
                      onChange={handleLogoFileChange}
                      disabled={uploadingLogo}
                      className="cursor-pointer"
                    />
                    {selectedLogoFile && (
                      <p className="text-xs text-gray-500 truncate">
                        Selected: {selectedLogoFile.name} (
                        {(selectedLogoFile.size / 1024).toFixed(1)} KB)
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      onClick={handleLogoUpload}
                      disabled={!selectedLogoFile || uploadingLogo}
                      className="flex-1"
                    >
                      {uploadingLogo ? (
                        <>
                          <Spinner className="h-4 w-4 mr-2 border-white" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4 mr-2" />
                          Upload Logo
                        </>
                      )}
                    </Button>
                    {selectedLogoFile && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleClearSelectedLogo}
                        disabled={uploadingLogo}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* GRADING SYSTEM TAB */}
      {activeTab === 'grading' && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Grading Systems</h2>
              <p className="text-sm text-gray-500">
                View configured grade scales, switch the active default system, or create a new
                grading system.
              </p>
            </div>
            <Button onClick={handleOpenCreateDialog}>
              <Plus className="h-4 w-4 mr-2" />
              New Grading System
            </Button>
          </div>

          {gradingLoading ? (
            <LoadingPage />
          ) : gradingError ? (
            <Card>
              <CardContent className="p-6">
                <Alert variant="destructive" className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium">Unable to load grading systems</p>
                      <p className="text-xs mt-1">{gradingError}</p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={fetchGradingSystems}>
                    <RefreshCw className="h-4 w-4 mr-1.5" />
                    Retry
                  </Button>
                </Alert>
              </CardContent>
            </Card>
          ) : gradingSystems.length === 0 ? (
            <Card>
              <CardContent className="p-6">
                <EmptyState
                  icon={<Award className="h-12 w-12" />}
                  title="No grading systems configured"
                  description="Create your first grading system with percentage ranges and grade points to calculate student results."
                  action={
                    <Button onClick={handleOpenCreateDialog}>
                      <Plus className="h-4 w-4 mr-2" />
                      Create Grading System
                    </Button>
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              {/* Current Default System Summary */}
              {defaultGradingSystem && (
                <Alert className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                    <span>
                      Current Default Grading System:{' '}
                      <strong className="font-semibold">{defaultGradingSystem.name}</strong> (
                      {defaultGradingSystem.grade_rules.length} grade{' '}
                      {defaultGradingSystem.grade_rules.length === 1 ? 'rule' : 'rules'})
                    </span>
                  </div>
                  <Badge variant="default">Active Default</Badge>
                </Alert>
              )}

              {/* Grading System Cards */}
              {gradingSystems.map((system) => {
                const isDefault = system.is_default === 1;
                const isActive = system.is_active === 1;
                const isUpdatingThis = settingDefaultId === system.id;

                return (
                  <Card
                    key={system.id}
                    className={isDefault ? 'border-blue-300 ring-1 ring-blue-100' : undefined}
                  >
                    <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between space-y-0">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-lg">{system.name}</CardTitle>
                          {isDefault && (
                            <Badge variant="success" className="gap-1">
                              <Star className="h-3 w-3" />
                              Default
                            </Badge>
                          )}
                          <Badge variant={isActive ? 'secondary' : 'destructive'}>
                            {isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>
                        <CardDescription>
                          {system.grade_rules.length} grade{' '}
                          {system.grade_rules.length === 1 ? 'rule' : 'rules'} configured
                        </CardDescription>
                      </div>

                      {!isDefault && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!isActive || settingDefaultId !== null}
                          onClick={() => handleSetDefaultGradingSystem(system)}
                        >
                          {isUpdatingThis ? (
                            <>
                              <Spinner className="h-4 w-4 mr-2" />
                              Setting Default...
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-4 w-4 mr-2" />
                              Set as Default
                            </>
                          )}
                        </Button>
                      )}
                    </CardHeader>

                    <CardContent>
                      {system.grade_rules.length === 0 ? (
                        <EmptyState
                          title="No grade rules defined"
                          description="This grading system has no grade rules yet."
                        />
                      ) : (
                        <div className="rounded-md border border-gray-200 overflow-hidden">
                          <Table>
                            <TableHeader className="bg-gray-50">
                              <TableRow className="hover:bg-gray-50">
                                <TableHead>Grade</TableHead>
                                <TableHead>Min %</TableHead>
                                <TableHead>Max %</TableHead>
                                <TableHead>Grade Point</TableHead>
                                <TableHead>Description</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {system.grade_rules.map((rule) => (
                                <TableRow key={rule.id}>
                                  <TableCell className="font-semibold text-gray-900">
                                    <Badge variant="outline">{rule.grade}</Badge>
                                  </TableCell>
                                  <TableCell>{rule.min_percentage}%</TableCell>
                                  <TableCell>{rule.max_percentage}%</TableCell>
                                  <TableCell>
                                    {rule.grade_point !== null && rule.grade_point !== undefined
                                      ? rule.grade_point
                                      : '—'}
                                  </TableCell>
                                  <TableCell className="text-gray-600">
                                    {rule.description || '—'}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATE GRADING SYSTEM DIALOG */}
      <Dialog
        open={createDialogOpen}
        onClose={() => {
          if (!creatingSystem) {
            setCreateDialogOpen(false);
          }
        }}
        title="Create Grading System"
        description="Define a grading system name and percentage rules for each grade."
        className="max-w-3xl"
      >
        <form onSubmit={handleCreateGradingSystem} className="space-y-4" noValidate>
          {createError && (
            <Alert variant="destructive" className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{createError}</span>
            </Alert>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-2">
              <Label htmlFor="grading_system_name">Grading System Name</Label>
              <Input
                id="grading_system_name"
                value={newSystemName}
                onChange={(e) => {
                  setNewSystemName(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder="e.g., 10-Point CBCS Scale"
                disabled={creatingSystem}
              />
            </div>

            <label className="flex items-center gap-2 pb-2.5 text-sm text-gray-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={newSystemIsDefault}
                onChange={(e) => setNewSystemIsDefault(e.target.checked)}
                disabled={creatingSystem}
                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              Set as default grading system
            </label>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>Grade Rules</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddRuleRow}
                disabled={creatingSystem}
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Add Rule
              </Button>
            </div>

            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {newSystemRules.map((rule, index) => (
                <div
                  key={index}
                  className="grid grid-cols-12 gap-2 items-center rounded-md border border-gray-200 bg-gray-50/50 p-2.5"
                >
                  <div className="col-span-4 sm:col-span-2">
                    <Input
                      aria-label={`Rule ${index + 1} Grade`}
                      placeholder="Grade"
                      value={rule.grade}
                      onChange={(e) => handleRuleFieldChange(index, 'grade', e.target.value)}
                      disabled={creatingSystem}
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Input
                      aria-label={`Rule ${index + 1} Min Percentage`}
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      placeholder="Min %"
                      value={rule.min_percentage}
                      onChange={(e) =>
                        handleRuleFieldChange(index, 'min_percentage', e.target.value)
                      }
                      disabled={creatingSystem}
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Input
                      aria-label={`Rule ${index + 1} Max Percentage`}
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      placeholder="Max %"
                      value={rule.max_percentage}
                      onChange={(e) =>
                        handleRuleFieldChange(index, 'max_percentage', e.target.value)
                      }
                      disabled={creatingSystem}
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Input
                      aria-label={`Rule ${index + 1} Grade Point`}
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Point"
                      value={rule.grade_point}
                      onChange={(e) => handleRuleFieldChange(index, 'grade_point', e.target.value)}
                      disabled={creatingSystem}
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-3">
                    <Input
                      aria-label={`Rule ${index + 1} Description`}
                      placeholder="Description"
                      value={rule.description}
                      onChange={(e) => handleRuleFieldChange(index, 'description', e.target.value)}
                      disabled={creatingSystem}
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveRuleRow(index)}
                      disabled={creatingSystem || newSystemRules.length <= 1}
                      aria-label={`Remove rule ${index + 1}`}
                      className="text-gray-500 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateDialogOpen(false)}
              disabled={creatingSystem}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={creatingSystem}>
              {creatingSystem ? (
                <>
                  <Spinner className="h-4 w-4 mr-2 border-white" />
                  Creating...
                </>
              ) : (
                'Create Grading System'
              )}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
