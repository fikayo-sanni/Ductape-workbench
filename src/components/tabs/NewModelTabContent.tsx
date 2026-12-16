import { useState, useEffect, useMemo } from 'react';
import {
  Brain,
  Info,
  Loader2,
  Save,
  Eye,
  EyeOff,
  Check,
  ArrowLeft,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Slider } from '@/components/ui/slider';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { useAuth } from '@/store/useAuth';
import { useSDKProxy } from '@/services/sdkProxy';
import { extractSdkProxyErrorMessage } from '@/utils/sdkProxyError';

export type LLMProvider = 'anthropic' | 'openai' | 'google' | 'cohere' | 'custom';

export const LLM_PROVIDERS: {
  value: LLMProvider;
  label: string;
  defaultBaseUrl?: string;
  models: string[];
}[] = [
  {
    value: 'anthropic',
    label: 'Anthropic',
    defaultBaseUrl: 'https://api.anthropic.com',
    models: [
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
      'claude-opus-4-8',
      'claude-opus-4-6',
      'claude-sonnet-4-6',
      'claude-haiku-4-5',
      'claude-sonnet-4-20250514',
    ],
  },
  {
    value: 'openai',
    label: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com',
    models: [
      'gpt-6.3-astra',
      'gpt-6.2-sol',
      'gpt-6.1-terra',
      'gpt-6-luna',
      'gpt-5.3-codex',
      'gpt-5',
      'gpt-5-mini',
      'gpt-5-nano',
      'gpt-4.1',
      'gpt-4.1-mini',
    ],
  },
  {
    value: 'google',
    label: 'Google',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    models: [
      'gemini-4-carbon',
      'gemini-4-argon',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-3.8-flash',
      'gemini-3.1-pro-preview',
      'gemini-3.1-flash-lite',
      'gemini-2.5-pro',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
    ],
  },
  {
    value: 'cohere',
    label: 'Cohere',
    defaultBaseUrl: 'https://api.cohere.com',
    models: [
      'command-a-plus-05-2026',
      'command-a-03-2025',
      'command-a-reasoning-08-2025',
      'command-a-vision-07-2025',
      'command-r-plus-08-2024',
      'command-r-08-2024',
      'command-r7b-12-2024',
    ],
  },
  {
    value: 'custom',
    label: 'Custom (OpenAI-compatible)',
    models: [],
  },
];

interface ModelEnvConfig {
  slug: string;
  envName: string;
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  dailyBudgetUsd: string;
  active: boolean;
}

interface NewModelTabContentProps {
  tabId?: string;
  data?: {
    productId?: string;
    productTag?: string;
    productName?: string;
    productEnvs?: Array<{ slug: string; env_name?: string; name?: string; active?: boolean }>;
  };
  productId?: string;
  productTag?: string;
  productEnvs?: Array<{ slug: string; env_name?: string; name?: string; active?: boolean }>;
  onSave?: (data: any) => void;
  onCancel?: () => void;
  onSuccess?: () => void;
}

const CUSTOM_MODEL_OPTION = '__custom__';

export default function NewModelTabContent({
  tabId,
  data,
  productId: propProductId,
  productTag: propProductTag,
  productEnvs: propProductEnvs,
  onSave,
  onCancel,
  onSuccess,
}: NewModelTabContentProps) {
  const { updateTab, activeTabId } = useWorkbenchStore();
  const { user, currentWorkspaceId } = useAuth();
  const queryClient = useQueryClient();

  const resolvedProductId = data?.productId || propProductId || '';
  const resolvedProductTag = data?.productTag || propProductTag || '';
  const resolvedProductName = data?.productName || '';
  const resolvedProductEnvs = useMemo(
    () => data?.productEnvs || propProductEnvs || [],
    [data?.productEnvs, propProductEnvs],
  );

  const sdkProxy = useSDKProxy(
    resolvedProductTag && user?._id
      ? {
          workspace_id: currentWorkspaceId || '',
          user_id: user._id || '',
          token: user.auth_token || '',
          public_key: user.public_key || '',
        }
      : null,
  );

  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [tagTouched, setTagTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [provider, setProvider] = useState<LLMProvider>('anthropic');
  const [model, setModel] = useState('claude-sonnet-5-5');
  const [customModel, setCustomModel] = useState('');
  const [useCustomModelId, setUseCustomModelId] = useState(false);
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState<string>('');
  const [topP, setTopP] = useState<string>('');
  const [timeout, setTimeout] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showBaseUrlOverride, setShowBaseUrlOverride] = useState(false);
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [envConfigs, setEnvConfigs] = useState<ModelEnvConfig[]>(() =>
    resolvedProductEnvs.map((env, idx) => ({
      slug: env.slug,
      envName: env.env_name || env.name || env.slug,
      enabled: idx === 0,
      apiKey: '',
      baseUrl: '',
      dailyBudgetUsd: '',
      active: env.active ?? true,
    })),
  );

  useEffect(() => {
    if (resolvedProductEnvs.length > 0 && envConfigs.length === 0) {
      setEnvConfigs(
        resolvedProductEnvs.map((env, idx) => ({
          slug: env.slug,
          envName: env.env_name || env.name || env.slug,
          enabled: idx === 0,
          apiKey: '',
          baseUrl: '',
          dailyBudgetUsd: '',
          active: env.active ?? true,
        })),
      );
    }
  }, [resolvedProductEnvs, envConfigs.length]);

  const selectedProviderMeta = LLM_PROVIDERS.find((p) => p.value === provider);
  const availableModels = selectedProviderMeta?.models || [];
  const inferredBaseUrl = selectedProviderMeta?.defaultBaseUrl;

  const handleNameChange = (value: string) => {
    setName(value);
    if (!tagTouched) {
      const generatedTag = value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      setTag(generatedTag);
    }
  };

  const handleProviderChange = (newProvider: LLMProvider) => {
    setProvider(newProvider);
    const providerModels =
      LLM_PROVIDERS.find((p) => p.value === newProvider)?.models || [];
    if (providerModels.length > 0) {
      setModel(providerModels[0]);
      setUseCustomModelId(false);
    } else {
      setModel('');
      setUseCustomModelId(true);
    }
  };

  const handleEnvConfigChange = (
    slug: string,
    field: keyof ModelEnvConfig,
    value: string | boolean,
  ) => {
    setEnvConfigs((prev) =>
      prev.map((env) => (env.slug === slug ? { ...env, [field]: value } : env)),
    );
  };

  const effectiveModelId =
    provider === 'custom' || useCustomModelId ? customModel.trim() : model.trim();

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!name.trim()) {
      newErrors.name = 'Name is required';
    }

    if (!tag.trim()) {
      newErrors.tag = 'Tag is required';
    } else if (!/^\S+$/.test(tag)) {
      newErrors.tag = 'Tag cannot contain spaces';
    }

    if (!effectiveModelId) {
      newErrors.model = 'Model ID is required';
    }

    const enabledEnvs = envConfigs.filter((env) => env.enabled);
    if (enabledEnvs.length === 0) {
      newErrors.envs = 'Enable and configure at least one environment';
    } else {
      for (const env of enabledEnvs) {
        if (provider === 'custom') {
          if (!env.baseUrl.trim()) {
            newErrors[`env_${env.slug}_baseUrl`] =
              'Base URL is required for custom providers';
          }
        } else if (!env.apiKey.trim()) {
          newErrors[`env_${env.slug}_apiKey`] =
            'API key (or $Secret{...} reference) is required';
        }
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) {
      toast.error('Please fix the validation errors');
      return;
    }

    if (!sdkProxy && !onSave) {
      toast.error('SDK session is not ready. Please reload and try again.');
      return;
    }

    setIsSaving(true);
    try {
      const configuredEnvs = envConfigs
        .filter((env) => env.enabled)
        .map((env) => {
          const entry: {
            slug: string;
            apiKey?: string;
            baseUrl?: string;
            active: boolean;
            dailyBudgetUsd?: number;
          } = {
            slug: env.slug,
            active: env.active,
          };
          if (env.apiKey.trim()) entry.apiKey = env.apiKey.trim();
          if (env.baseUrl.trim()) entry.baseUrl = env.baseUrl.trim();
          if (env.dailyBudgetUsd.trim()) {
            const parsed = Number(env.dailyBudgetUsd);
            if (!Number.isNaN(parsed) && parsed >= 0) {
              entry.dailyBudgetUsd = parsed;
            }
          }
          return entry;
        });

      const payload = {
        product: resolvedProductTag,
        name: name.trim(),
        tag: tag.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        provider,
        model: effectiveModelId,
        temperature,
        ...(maxTokens.trim() ? { maxTokens: Number(maxTokens) } : {}),
        ...(topP.trim() ? { topP: Number(topP) } : {}),
        ...(timeout.trim() ? { timeout: Number(timeout) } : {}),
        envs: configuredEnvs,
      };

      let created: any = payload;
      if (onSave) {
        await onSave(payload);
      } else if (sdkProxy) {
        created = await sdkProxy.models.create(payload);
      }

      await queryClient.invalidateQueries({ queryKey: ['product'] });
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      await queryClient.invalidateQueries({
        queryKey: ['models', resolvedProductTag],
      });

      toast.success(`Model "${payload.name}" created`);

      if (onSuccess) {
        onSuccess();
        return;
      }

      const targetTabId = tabId || activeTabId;
      if (targetTabId) {
        updateTab(targetTabId, {
          title: payload.name,
          type: 'model',
          isDirty: false,
          data: {
            ...(created && typeof created === 'object' ? created : payload),
            componentType: 'model',
            isNew: false,
            productId: resolvedProductId,
            productTag: resolvedProductTag,
            productName: resolvedProductName,
            productEnvs: resolvedProductEnvs,
          },
        });
      }
    } catch (error: any) {
      const message =
        extractSdkProxyErrorMessage(error) ||
        error?.message ||
        'Failed to create model configuration';
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="h-full overflow-auto bg-grey-100">
      <div className="max-w-3xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {onCancel && (
              <Button variant="ghost" size="icon" onClick={onCancel} className="h-9 w-9">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            )}
            <div className="w-11 h-11 rounded-lg bg-rose-500/10 flex items-center justify-center">
              <Brain className="h-6 w-6 text-rose-600" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-grey">New AI Model</h1>
              <p className="text-sm text-grey-600">
                Configure a reusable LLM model for {resolvedProductName || resolvedProductTag || 'your product'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onCancel && (
              <Button variant="outline" onClick={onCancel} disabled={isSaving}>
                Cancel
              </Button>
            )}
            <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Creating...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                Create Model
              </>
            )}
            </Button>
          </div>
        </div>

        {/* Basic Info */}
        <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-grey">Basic Information</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="model-name" className="flex items-center gap-1">
                Name <span className="text-red">*</span>
              </Label>
              <Input
                id="model-name"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g., Claude Sonnet Primary"
                className={cn('mt-1.5', errors.name && 'border-red')}
              />
              {errors.name && (
                <p className="text-xs text-red mt-1">{errors.name}</p>
              )}
            </div>

            <div>
              <Label htmlFor="model-tag" className="flex items-center gap-1">
                Tag <span className="text-red">*</span>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Info className="h-3.5 w-3.5 text-grey-500 cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p className="text-xs">
                        Unique identifier used in code and agent configs (no spaces)
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </Label>
              <Input
                id="model-tag"
                value={tag}
                onChange={(e) => {
                  setTagTouched(true);
                  setTag(e.target.value);
                }}
                placeholder="e.g., claude-sonnet"
                className={cn('mt-1.5 font-mono text-sm', errors.tag && 'border-red')}
              />
              {errors.tag && (
                <p className="text-xs text-red mt-1">{errors.tag}</p>
              )}
            </div>
          </div>

          <div>
            <Label htmlFor="model-description">Description</Label>
            <Textarea
              id="model-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what this model configuration is used for..."
              rows={2}
              className="mt-1.5"
            />
          </div>
        </div>

        {/* Provider & Model */}
        <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-grey">Provider & Model</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>
                Provider <span className="text-red">*</span>
              </Label>
              <Select
                value={provider}
                onValueChange={(v) => handleProviderChange(v as LLMProvider)}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Select provider" />
                </SelectTrigger>
                <SelectContent>
                  {LLM_PROVIDERS.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>
                Model <span className="text-red">*</span>
              </Label>
              {provider === 'custom' ? (
                <Input
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="e.g., llama-3.3-70b-instruct"
                  className={cn('mt-1.5 font-mono text-sm', errors.model && 'border-red')}
                />
              ) : (
                <div className="space-y-2 mt-1.5">
                  <Select
                    value={useCustomModelId ? CUSTOM_MODEL_OPTION : model}
                    onValueChange={(v) => {
                      if (v === CUSTOM_MODEL_OPTION) {
                        setUseCustomModelId(true);
                      } else {
                        setUseCustomModelId(false);
                        setModel(v);
                      }
                    }}
                  >
                    <SelectTrigger className={cn(errors.model && 'border-red')}>
                      <SelectValue placeholder="Select model" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableModels.map((m) => (
                        <SelectItem key={m} value={m} className="font-mono text-xs">
                          {m}
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_MODEL_OPTION}>
                        Other (enter model ID manually)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {useCustomModelId && (
                    <Input
                      value={customModel}
                      onChange={(e) => setCustomModel(e.target.value)}
                      placeholder="Enter exact provider model ID"
                      className={cn('font-mono text-sm', errors.model && 'border-red')}
                    />
                  )}
                </div>
              )}
              {errors.model && (
                <p className="text-xs text-red mt-1">{errors.model}</p>
              )}
            </div>
          </div>

          {inferredBaseUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-grey-50 border border-grey-200 px-3 py-2 text-xs text-grey-600">
              <span>
                Inferred endpoint:{' '}
                <code className="font-mono text-grey">{inferredBaseUrl}</code>
              </span>
              <button
                type="button"
                onClick={() => setShowBaseUrlOverride((v) => !v)}
                className="text-blue-600 hover:underline font-medium"
              >
                {showBaseUrlOverride ? 'Hide Base URL override' : 'Override Base URL (proxy/gateway)'}
              </button>
            </div>
          )}

          {/* Temperature */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-2">
              <Label>Temperature</Label>
              <span className="text-xs font-mono text-grey-600">{temperature.toFixed(2)}</span>
            </div>
            <Slider
              value={[temperature]}
              min={0}
              max={2}
              step={0.05}
              onValueChange={([v]) => setTemperature(v)}
            />
            <div className="flex justify-between text-[11px] text-grey-500 mt-1">
              <span>0.0 (Deterministic)</span>
              <span>1.0 (Balanced)</span>
              <span>2.0 (Creative)</span>
            </div>
          </div>

          {/* Advanced Parameters */}
          <div className="pt-2 border-t border-grey-200">
            <button
              type="button"
              onClick={() => setShowAdvanced((s) => !s)}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              {showAdvanced ? 'Hide advanced parameters' : 'Show advanced parameters'}
            </button>

            {showAdvanced && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-3">
                <div>
                  <Label htmlFor="max-tokens" className="text-xs">Max Tokens</Label>
                  <Input
                    id="max-tokens"
                    type="number"
                    min={1}
                    max={200000}
                    value={maxTokens}
                    onChange={(e) => setMaxTokens(e.target.value)}
                    placeholder="e.g., 4096"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="top-p" className="text-xs">Top P (0 - 1)</Label>
                  <Input
                    id="top-p"
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={topP}
                    onChange={(e) => setTopP(e.target.value)}
                    placeholder="e.g., 0.9"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="timeout" className="text-xs">Timeout (ms)</Label>
                  <Input
                    id="timeout"
                    type="number"
                    min={1000}
                    max={600000}
                    step={1000}
                    value={timeout}
                    onChange={(e) => setTimeout(e.target.value)}
                    placeholder="e.g., 60000"
                    className="mt-1"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Environments */}
        <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-4">
          <div>
            <h2 className="text-base font-semibold text-grey">Environments</h2>
            <p className="text-xs text-grey-600 mt-0.5">
              Configure credentials for at least one environment now. You can add or update other environments later.
              API keys accept raw values (encrypted at rest) or{' '}
              <code className="font-mono bg-grey-100 px-1 py-0.5 rounded">$Secret&#123;KEY_NAME&#125;</code>.
            </p>
          </div>

          {errors.envs && (
            <p className="text-xs text-red">{errors.envs}</p>
          )}

          {envConfigs.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-grey-300 text-sm text-grey-600">
              No environments found on this product. Add an environment to the product first.
            </div>
          ) : (
            <div className="space-y-3">
              {envConfigs.map((env) => {
                const isKeyVisible = Boolean(showKeys[env.slug]);
                const apiKeyError = errors[`env_${env.slug}_apiKey`];
                const baseUrlError = errors[`env_${env.slug}_baseUrl`];

                return (
                  <div
                    key={env.slug}
                    className={cn(
                      'rounded-lg border p-4 transition-colors',
                      env.enabled
                        ? 'border-grey-400 bg-white'
                        : 'border-grey-200 bg-grey-50/70',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleEnvConfigChange(env.slug, 'enabled', !env.enabled)
                        }
                        className="flex items-center gap-2.5 text-left"
                      >
                        <span
                          className={cn(
                            'w-4 h-4 rounded border flex items-center justify-center transition-colors',
                            env.enabled
                              ? 'bg-grey border-grey text-white'
                              : 'border-grey-400 bg-white',
                          )}
                        >
                          {env.enabled && <Check className="h-3 w-3" />}
                        </span>
                        <span className="font-medium text-sm text-grey">
                          {env.envName}
                        </span>
                        <span className="text-xs font-mono text-grey-500 bg-grey-100 px-1.5 py-0.5 rounded">
                          {env.slug}
                        </span>
                      </button>

                      {env.enabled && (
                        <label className="flex items-center gap-1.5 text-xs text-grey-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={env.active}
                            onChange={(e) =>
                              handleEnvConfigChange(env.slug, 'active', e.target.checked)
                            }
                            className="rounded border-grey-400"
                          />
                          Active
                        </label>
                      )}
                    </div>

                    {env.enabled && (
                      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                          <Label className="text-xs">
                            API Key {provider !== 'custom' && <span className="text-red">*</span>}
                          </Label>
                          <div className="relative mt-1">
                            <Input
                              type={isKeyVisible ? 'text' : 'password'}
                              value={env.apiKey}
                              onChange={(e) =>
                                handleEnvConfigChange(env.slug, 'apiKey', e.target.value)
                              }
                              placeholder={
                                provider === 'anthropic'
                                  ? 'sk-ant-... or $Secret{ANTHROPIC_API_KEY}'
                                  : provider === 'openai'
                                    ? 'sk-... or $Secret{OPENAI_API_KEY}'
                                    : 'API key or $Secret{LLM_API_KEY}'
                              }
                              className={cn(
                                'pr-10 font-mono text-xs',
                                apiKeyError && 'border-red',
                              )}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setShowKeys((prev) => ({
                                  ...prev,
                                  [env.slug]: !prev[env.slug],
                                }))
                              }
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-grey-500 hover:text-grey"
                            >
                              {isKeyVisible ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                          {apiKeyError && (
                            <p className="text-xs text-red mt-1">{apiKeyError}</p>
                          )}
                        </div>

                        {(provider === 'custom' || showBaseUrlOverride) && (
                          <div>
                            <Label className="text-xs">
                              Base URL {provider === 'custom' ? <span className="text-red">*</span> : '(optional override)'}
                            </Label>
                            <Input
                              value={env.baseUrl}
                              onChange={(e) =>
                                handleEnvConfigChange(env.slug, 'baseUrl', e.target.value)
                              }
                              placeholder={inferredBaseUrl || 'https://api.example.com/v1'}
                              className={cn(
                                'mt-1 font-mono text-xs',
                                baseUrlError && 'border-red',
                              )}
                            />
                            {baseUrlError && (
                              <p className="text-xs text-red mt-1">{baseUrlError}</p>
                            )}
                          </div>
                        )}

                        <div>
                          <Label className="text-xs">Daily Budget (USD, optional)</Label>
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            value={env.dailyBudgetUsd}
                            onChange={(e) =>
                              handleEnvConfigChange(
                                env.slug,
                                'dailyBudgetUsd',
                                e.target.value,
                              )
                            }
                            placeholder="e.g., 25"
                            className="mt-1 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Save */}
        <div className="flex justify-end pb-6">
          <Button onClick={handleSave} disabled={isSaving} size="lg">
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Creating Model...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                Create Model
              </>
            )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
