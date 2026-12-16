import { useState, useEffect, useMemo } from 'react';
import {
  Brain,
  Save,
  Trash2,
  Play,
  Loader2,
  Plus,
  Eye,
  EyeOff,
  CheckCircle2,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { useAuth } from '@/store/useAuth';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { useSDKProxy } from '@/services/sdkProxy';
import { extractSdkProxyErrorMessage } from '@/utils/sdkProxyError';
import { LLM_PROVIDERS, type LLMProvider } from './NewModelTabContent';

interface ModelTabContentProps {
  tabId?: string;
  model: any;
}

interface EditableEnvRow {
  slug: string;
  apiKey: string;
  hasExistingKey: boolean;
  baseUrl: string;
  dailyBudgetUsd: string;
  active: boolean;
}

export default function ModelTabContent({ tabId, model: initialModel }: ModelTabContentProps) {
  const { user, currentWorkspaceId } = useAuth();
  const { closeTab, updateTab, activeTabId } = useWorkbenchStore();
  const queryClient = useQueryClient();

  const productTag = initialModel?.productTag || '';
  const modelTag = initialModel?.tag || '';
  const productEnvs: Array<{ slug: string; env_name?: string; name?: string }> =
    initialModel?.productEnvs || initialModel?.product?.envs || [];

  const sdkProxy = useSDKProxy(
    productTag && user?._id
      ? {
          workspace_id: currentWorkspaceId || '',
          user_id: user._id || '',
          token: user.auth_token || '',
          public_key: user.public_key || '',
        }
      : null,
  );

  const { data: fetchedModel, isLoading } = useQuery({
    queryKey: ['model', productTag, modelTag],
    queryFn: async () => {
      if (!sdkProxy || !productTag || !modelTag) return initialModel;
      const res = await sdkProxy.models.fetch({ product: productTag, tag: modelTag });
      return res || initialModel;
    },
    enabled: Boolean(productTag && modelTag),
    initialData: initialModel,
  });

  const modelData = fetchedModel || initialModel;

  const [activeView, setActiveView] = useState<'config' | 'playground'>('config');
  const [name, setName] = useState(modelData?.name || '');
  const [description, setDescription] = useState(modelData?.description || '');
  const [provider, setProvider] = useState<LLMProvider>(modelData?.provider || 'anthropic');
  const [modelId, setModelId] = useState(modelData?.model || '');
  const [temperature, setTemperature] = useState<number>(
    typeof modelData?.temperature === 'number' ? modelData.temperature : 0.7,
  );
  const [maxTokens, setMaxTokens] = useState<string>(
    modelData?.maxTokens != null ? String(modelData.maxTokens) : '',
  );
  const [topP, setTopP] = useState<string>(
    modelData?.topP != null ? String(modelData.topP) : '',
  );
  const [timeout, setTimeout] = useState<string>(
    modelData?.timeout != null ? String(modelData.timeout) : '',
  );
  const [envRows, setEnvRows] = useState<EditableEnvRow[]>([]);
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});
  const [showBaseUrlOverride, setShowBaseUrlOverride] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Add unconfigured env state
  const [envToAdd, setEnvToAdd] = useState('');

  // Playground state
  const [testEnv, setTestEnv] = useState('');
  const [testSystem, setTestSystem] = useState('');
  const [testPrompt, setTestPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateResult, setGenerateResult] = useState<{
    text: string;
    latencyMs: number;
    usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
    costUsd?: number;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!modelData) return;
    setName(modelData.name || '');
    setDescription(modelData.description || '');
    setProvider(modelData.provider || 'anthropic');
    setModelId(modelData.model || '');
    setTemperature(typeof modelData.temperature === 'number' ? modelData.temperature : 0.7);
    setMaxTokens(modelData.maxTokens != null ? String(modelData.maxTokens) : '');
    setTopP(modelData.topP != null ? String(modelData.topP) : '');
    setTimeout(modelData.timeout != null ? String(modelData.timeout) : '');

    const rawEnvs: any[] = Array.isArray(modelData.envs) ? modelData.envs : [];
    const mapped: EditableEnvRow[] = rawEnvs.map((e) => ({
      slug: e.slug,
      apiKey: '',
      hasExistingKey: Boolean(e.apiKey),
      baseUrl: e.baseUrl || '',
      dailyBudgetUsd: e.dailyBudgetUsd != null ? String(e.dailyBudgetUsd) : '',
      active: e.active ?? true,
    }));
    setEnvRows(mapped);
    if (!testEnv && mapped.length > 0) {
      setTestEnv(mapped[0].slug);
    }
  }, [modelData]);

  const unconfiguredEnvs = useMemo(() => {
    const existingSlugs = new Set(envRows.map((r) => r.slug));
    return productEnvs.filter((e) => !existingSlugs.has(e.slug));
  }, [productEnvs, envRows]);

  const handleAddEnvRow = () => {
    if (!envToAdd) return;
    setEnvRows((prev) => [
      ...prev,
      {
        slug: envToAdd,
        apiKey: '',
        hasExistingKey: false,
        baseUrl: '',
        dailyBudgetUsd: '',
        active: true,
      },
    ]);
    setEnvToAdd('');
  };

  const handleEnvChange = (
    slug: string,
    field: keyof EditableEnvRow,
    value: string | boolean,
  ) => {
    setEnvRows((prev) =>
      prev.map((row) => (row.slug === slug ? { ...row, [field]: value } : row)),
    );
  };

  const handleSave = async () => {
    if (!sdkProxy || !productTag || !modelTag) {
      toast.error('SDK session is not ready');
      return;
    }
    if (!name.trim() || !modelId.trim()) {
      toast.error('Name and Model ID are required');
      return;
    }

    // Check newly added envs have required credentials
    for (const row of envRows) {
      if (!row.hasExistingKey) {
        if (provider === 'custom' && !row.baseUrl.trim()) {
          toast.error(`Environment "${row.slug}" requires a Base URL`);
          return;
        }
        if (provider !== 'custom' && !row.apiKey.trim()) {
          toast.error(`Environment "${row.slug}" requires an API key`);
          return;
        }
      }
    }

    setIsSaving(true);
    try {
      const envsPayload = envRows.map((row) => {
        const entry: {
          slug: string;
          apiKey?: string;
          baseUrl?: string;
          active: boolean;
          dailyBudgetUsd?: number;
        } = {
          slug: row.slug,
          active: row.active,
        };
        if (row.apiKey.trim()) {
          entry.apiKey = row.apiKey.trim();
        }
        if (row.baseUrl.trim()) {
          entry.baseUrl = row.baseUrl.trim();
        }
        if (row.dailyBudgetUsd.trim()) {
          const parsed = Number(row.dailyBudgetUsd);
          if (!Number.isNaN(parsed) && parsed >= 0) {
            entry.dailyBudgetUsd = parsed;
          }
        }
        return entry;
      });

      await sdkProxy.models.update({
        product: productTag,
        tag: modelTag,
        name: name.trim(),
        description: description.trim() || undefined,
        provider,
        model: modelId.trim(),
        temperature,
        ...(maxTokens.trim() ? { maxTokens: Number(maxTokens) } : {}),
        ...(topP.trim() ? { topP: Number(topP) } : {}),
        ...(timeout.trim() ? { timeout: Number(timeout) } : {}),
        envs: envsPayload,
      });

      await queryClient.invalidateQueries({ queryKey: ['model', productTag, modelTag] });
      await queryClient.invalidateQueries({ queryKey: ['product'] });
      await queryClient.invalidateQueries({ queryKey: ['products'] });

      const targetTabId = tabId || activeTabId;
      if (targetTabId) {
        updateTab(targetTabId, { title: name.trim() });
      }

      toast.success('Model updated');
    } catch (error: any) {
      toast.error(
        extractSdkProxyErrorMessage(error) || error?.message || 'Failed to update model',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!sdkProxy || !productTag || !modelTag) return;
    setIsDeleting(true);
    try {
      await sdkProxy.models.delete({ product: productTag, tag: modelTag });
      await queryClient.invalidateQueries({ queryKey: ['product'] });
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success(`Model "${name || modelTag}" deleted`);
      setShowDeleteDialog(false);
      const targetTabId = tabId || activeTabId;
      if (targetTabId) closeTab(targetTabId);
    } catch (error: any) {
      toast.error(
        extractSdkProxyErrorMessage(error) || error?.message || 'Failed to delete model',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleGenerate = async () => {
    if (!sdkProxy || !productTag || !modelTag || !testEnv || !testPrompt.trim()) {
      toast.error('Select an environment and enter a prompt');
      return;
    }
    setIsGenerating(true);
    setGenerateResult(null);
    const started = performance.now();
    try {
      const res = await sdkProxy.models.generate({
        product: productTag,
        env: testEnv,
        model: modelTag,
        prompt: testPrompt.trim(),
        ...(testSystem.trim() ? { system: testSystem.trim() } : {}),
      });
      const latencyMs = Math.round(performance.now() - started);
      const text =
        typeof res === 'string'
          ? res
          : res?.text ?? res?.content ?? res?.output ?? JSON.stringify(res, null, 2);
      setGenerateResult({
        text: String(text),
        latencyMs,
        usage: res?.usage,
        costUsd: typeof res?.costUsd === 'number' ? res.costUsd : undefined,
      });
    } catch (error: any) {
      const latencyMs = Math.round(performance.now() - started);
      const msg =
        extractSdkProxyErrorMessage(error) || error?.message || 'Generation failed';
      setGenerateResult({ text: '', latencyMs, error: msg });
      toast.error(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const selectedProviderMeta = LLM_PROVIDERS.find((p) => p.value === provider);
  const presetModels = selectedProviderMeta?.models || [];
  const inferredBaseUrl = selectedProviderMeta?.defaultBaseUrl;

  return (
    <div className="h-full overflow-auto bg-grey-100">
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-rose-500/10 flex items-center justify-center">
              <Brain className="h-6 w-6 text-rose-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold text-grey">{name || modelTag}</h1>
                <span className="text-xs font-mono text-grey-600 bg-grey-200 px-2 py-0.5 rounded">
                  {modelTag}
                </span>
              </div>
              <p className="text-xs text-grey-600 mt-0.5">
                {provider} / <span className="font-mono">{modelId}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-white border border-grey-300 rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setActiveView('config')}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5',
                  activeView === 'config'
                    ? 'bg-grey text-white'
                    : 'text-grey-600 hover:text-grey',
                )}
              >
                <Settings2 className="h-3.5 w-3.5" />
                Configuration
              </button>
              <button
                type="button"
                onClick={() => setActiveView('playground')}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5',
                  activeView === 'playground'
                    ? 'bg-grey text-white'
                    : 'text-grey-600 hover:text-grey',
                )}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Test Prompt
              </button>
            </div>

            {activeView === 'config' && (
              <>
                <Button onClick={handleSave} disabled={isSaving} size="sm">
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-1.5" />
                  )}
                  Save
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-red border-red/30 hover:bg-red/5"
                  onClick={() => setShowDeleteDialog(true)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </>
            )}
          </div>
        </div>

        {isLoading && !modelData ? (
          <div className="flex items-center justify-center py-16 text-grey-600 text-sm">
            <Loader2 className="h-5 w-5 mr-2 animate-spin" />
            Loading model configuration...
          </div>
        ) : activeView === 'config' ? (
          <>
            {/* Basic & Provider Settings */}
            <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-4">
              <h2 className="text-base font-semibold text-grey">Model Settings</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>Name</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5"
                  />
                </div>
                <div>
                  <Label>Tag</Label>
                  <Input
                    value={modelTag}
                    disabled
                    className="mt-1.5 font-mono text-sm bg-grey-100"
                  />
                </div>
              </div>

              <div>
                <Label>Description</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  className="mt-1.5"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>Provider</Label>
                  <Select
                    value={provider}
                    onValueChange={(v) => setProvider(v as LLMProvider)}
                  >
                    <SelectTrigger className="mt-1.5">
                      <SelectValue />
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
                  <Label>Model ID</Label>
                  <Input
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    list="model-presets-list"
                    className="mt-1.5 font-mono text-sm"
                  />
                  <datalist id="model-presets-list">
                    {presetModels.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <Label>Temperature</Label>
                  <span className="text-xs font-mono text-grey-600">
                    {temperature.toFixed(2)}
                  </span>
                </div>
                <Slider
                  value={[temperature]}
                  min={0}
                  max={2}
                  step={0.05}
                  onValueChange={([v]) => setTemperature(v)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div>
                  <Label className="text-xs">Max Tokens</Label>
                  <Input
                    type="number"
                    value={maxTokens}
                    onChange={(e) => setMaxTokens(e.target.value)}
                    placeholder="Default"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Top P</Label>
                  <Input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={topP}
                    onChange={(e) => setTopP(e.target.value)}
                    placeholder="Default"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Timeout (ms)</Label>
                  <Input
                    type="number"
                    value={timeout}
                    onChange={(e) => setTimeout(e.target.value)}
                    placeholder="Default"
                    className="mt-1"
                  />
                </div>
              </div>
            </div>

            {/* Environments */}
            <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-grey">Environments</h2>
                  <p className="text-xs text-grey-600 mt-0.5">
                    Leave API key blank on an existing environment to keep its stored key unchanged.
                    {inferredBaseUrl && (
                      <>
                        {' '}Endpoint: <code className="font-mono text-grey">{inferredBaseUrl}</code>{' '}
                        <button
                          type="button"
                          onClick={() => setShowBaseUrlOverride((v) => !v)}
                          className="text-blue-600 hover:underline font-medium"
                        >
                          ({showBaseUrlOverride ? 'hide Base URL override' : 'override Base URL'})
                        </button>
                      </>
                    )}
                  </p>
                </div>

                {unconfiguredEnvs.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Select value={envToAdd} onValueChange={setEnvToAdd}>
                      <SelectTrigger className="w-44 h-8 text-xs">
                        <SelectValue placeholder="Add environment..." />
                      </SelectTrigger>
                      <SelectContent>
                        {unconfiguredEnvs.map((e) => (
                          <SelectItem key={e.slug} value={e.slug}>
                            {e.env_name || e.name || e.slug} ({e.slug})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleAddEnvRow}
                      disabled={!envToAdd}
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      Add
                    </Button>
                  </div>
                )}
              </div>

              {envRows.length === 0 ? (
                <p className="text-sm text-grey-600">
                  No environments configured for this model yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {envRows.map((row) => {
                    const isVisible = Boolean(showKeys[row.slug]);
                    return (
                      <div
                        key={row.slug}
                        className="rounded-lg border border-grey-300 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-medium bg-grey-100 px-2 py-0.5 rounded text-grey">
                              {row.slug}
                            </span>
                            {row.hasExistingKey && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-green-700 bg-green-50 px-2 py-0.5 rounded">
                                <CheckCircle2 className="h-3 w-3" />
                                Key configured
                              </span>
                            )}
                          </div>
                          <label className="flex items-center gap-1.5 text-xs text-grey-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.active}
                              onChange={(e) =>
                                handleEnvChange(row.slug, 'active', e.target.checked)
                              }
                            />
                            Active
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <Label className="text-xs">
                              {row.hasExistingKey
                                ? 'Replace API Key (optional)'
                                : 'API Key'}
                            </Label>
                            <div className="relative mt-1">
                              <Input
                                type={isVisible ? 'text' : 'password'}
                                value={row.apiKey}
                                onChange={(e) =>
                                  handleEnvChange(row.slug, 'apiKey', e.target.value)
                                }
                                placeholder={
                                  row.hasExistingKey
                                    ? 'Leave blank to keep existing key'
                                    : 'Enter API key or $Secret{KEY_NAME}'
                                }
                                className="pr-10 font-mono text-xs"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setShowKeys((prev) => ({
                                    ...prev,
                                    [row.slug]: !prev[row.slug],
                                  }))
                                }
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-grey-500 hover:text-grey"
                              >
                                {isVisible ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          {(provider === 'custom' || showBaseUrlOverride || Boolean(row.baseUrl)) && (
                            <div>
                              <Label className="text-xs">
                                Base URL {provider === 'custom' ? <span className="text-red">*</span> : '(override)'}
                              </Label>
                              <Input
                                value={row.baseUrl}
                                onChange={(e) =>
                                  handleEnvChange(row.slug, 'baseUrl', e.target.value)
                                }
                                placeholder={inferredBaseUrl || 'https://...'}
                                className="mt-1 font-mono text-xs"
                              />
                            </div>
                          )}

                          <div>
                            <Label className="text-xs">Daily Budget (USD)</Label>
                            <Input
                              type="number"
                              min={0}
                              step={0.5}
                              value={row.dailyBudgetUsd}
                              onChange={(e) =>
                                handleEnvChange(
                                  row.slug,
                                  'dailyBudgetUsd',
                                  e.target.value,
                                )
                              }
                              placeholder="Unlimited"
                              className="mt-1 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Test Prompt Playground */
          <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-grey">Test Prompt</h2>
                <p className="text-xs text-grey-600 mt-0.5">
                  Execute a live call against <span className="font-mono">{modelTag}</span> via the Ductape proxy.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs text-grey-600">Environment</Label>
                <Select value={testEnv} onValueChange={setTestEnv}>
                  <SelectTrigger className="w-36 h-8 text-xs">
                    <SelectValue placeholder="Select env" />
                  </SelectTrigger>
                  <SelectContent>
                    {envRows.map((e) => (
                      <SelectItem key={e.slug} value={e.slug}>
                        {e.slug}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-xs">System Prompt (optional)</Label>
              <Textarea
                value={testSystem}
                onChange={(e) => setTestSystem(e.target.value)}
                placeholder="You are a helpful assistant..."
                rows={2}
                className="mt-1 text-sm"
              />
            </div>

            <div>
              <Label className="text-xs">Prompt</Label>
              <Textarea
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                placeholder="Enter a prompt to test this model..."
                rows={4}
                className="mt-1 text-sm"
              />
            </div>

            <div className="flex justify-end">
              <Button
                onClick={handleGenerate}
                disabled={isGenerating || !testEnv || !testPrompt.trim()}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 mr-2" />
                    Run Prompt
                  </>
                )}
              </Button>
            </div>

            {generateResult && (
              <div className="rounded-lg border border-grey-300 bg-grey-50 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-grey-600">
                  <span className="font-medium text-grey">
                    {generateResult.error ? 'Error' : 'Response'}
                  </span>
                  <div className="flex items-center gap-3 font-mono">
                    <span>{generateResult.latencyMs}ms</span>
                    {generateResult.usage?.totalTokens != null && (
                      <span>{generateResult.usage.totalTokens} tokens</span>
                    )}
                    {generateResult.costUsd != null && (
                      <span>${generateResult.costUsd.toFixed(5)}</span>
                    )}
                  </div>
                </div>
                {generateResult.error ? (
                  <p className="text-sm text-red whitespace-pre-wrap">
                    {generateResult.error}
                  </p>
                ) : (
                  <pre className="text-sm text-grey whitespace-pre-wrap font-sans leading-relaxed">
                    {generateResult.text}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Model</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete <span className="font-mono font-medium">{modelTag}</span>?
              Agents referencing this model will need to be updated.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Delete Model'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
