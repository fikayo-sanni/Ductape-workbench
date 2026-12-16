import { useState, useMemo, useEffect } from 'react';
import {
  Bot,
  Save,
  Loader2,
  Info,
  Check,
  ArrowLeft,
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
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { useAuth } from '@/store/useAuth';
import productServices from '@/services/productServices';
import { LLM_PROVIDERS, type LLMProvider } from './NewModelTabContent';

interface NewAgentTabContentProps {
  tabId?: string;
  data?: {
    productId?: string;
    productTag?: string;
    productName?: string;
    productEnvs?: Array<{ slug: string; env_name?: string; name?: string; active?: boolean }>;
    productModels?: Array<any>;
  };
  onCancel?: () => void;
  onSuccess?: () => void;
}

const CUSTOM_CONFIG_OPTION = '__inline__';

export default function NewAgentTabContent({ tabId, data, onCancel, onSuccess }: NewAgentTabContentProps) {
  const { updateTab, activeTabId } = useWorkbenchStore();
  const { user, currentWorkspaceId } = useAuth();
  const queryClient = useQueryClient();

  const productId = data?.productId || '';
  const productTag = data?.productTag || '';
  const productName = data?.productName || '';

  // Fetch live product so models and envs are always up to date
  const { data: productRes } = useQuery({
    queryKey: ['product', productId],
    queryFn: () =>
      productServices.fetchProduct({
        product_id: productId,
        workspace_id: currentWorkspaceId || '',
        user_id: user?._id || '',
        public_key: user?.public_key || '',
      }),
    enabled: Boolean(productId && user?._id && currentWorkspaceId),
  });

  const product = productRes?.data;
  const productEnvs = useMemo(
    () => (product?.envs || data?.productEnvs || []) as Array<{ slug: string; env_name?: string; name?: string; active?: boolean }>,
    [product?.envs, data?.productEnvs],
  );
  const productModels = useMemo(
    () => (((product as any)?.models || data?.productModels || []) as Array<any>).filter((m) => !m?.deleted),
    [product, data?.productModels],
  );

  // Basic info
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [tagTouched, setTagTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');

  // Model selection (either a saved product model or inline provider/model)
  const [selectedModelTag, setSelectedModelTag] = useState<string>(CUSTOM_CONFIG_OPTION);
  const [provider, setProvider] = useState<LLMProvider>('anthropic');
  const [modelId, setModelId] = useState('claude-sonnet-5-5');
  const [temperature, setTemperature] = useState<number>(0.7);
  const [maxTokens, setMaxTokens] = useState<string>('');
  const [apiKeyRef, setApiKeyRef] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>('');

  // Termination limits
  const [maxIterations, setMaxIterations] = useState<string>('10');
  const [terminationMaxTokens, setTerminationMaxTokens] = useState<string>('');
  const [timeoutMs, setTimeoutMs] = useState<string>('60000');
  const [allowManualStop, setAllowManualStop] = useState<boolean>(true);

  // Environments
  const [envActiveMap, setEnvActiveMap] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (productEnvs.length > 0 && Object.keys(envActiveMap).length === 0) {
      const initial: Record<string, boolean> = {};
      for (const env of productEnvs) {
        initial[env.slug] = true;
      }
      setEnvActiveMap(initial);
    }
  }, [productEnvs, envActiveMap]);

  // If product has saved models and user hasn't picked one yet, default to first saved model
  useEffect(() => {
    if (productModels.length > 0 && selectedModelTag === CUSTOM_CONFIG_OPTION && !name) {
      const first = productModels[0];
      setSelectedModelTag(first.tag);
      setProvider((first.provider || 'anthropic') as LLMProvider);
      setModelId(first.model || '');
      if (typeof first.temperature === 'number') setTemperature(first.temperature);
      if (first.maxTokens != null) setMaxTokens(String(first.maxTokens));
    }
  }, [productModels, selectedModelTag, name]);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!tagTouched) {
      const generated = value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      setTag(generated);
    }
  };

  const handleSelectSavedModel = (value: string) => {
    setSelectedModelTag(value);
    if (value === CUSTOM_CONFIG_OPTION) return;
    const found = productModels.find((m) => m.tag === value);
    if (found) {
      setProvider((found.provider || 'anthropic') as LLMProvider);
      setModelId(found.model || '');
      if (typeof found.temperature === 'number') setTemperature(found.temperature);
      setMaxTokens(found.maxTokens != null ? String(found.maxTokens) : '');
    }
  };

  const handleProviderChange = (newProvider: LLMProvider) => {
    setProvider(newProvider);
    const presets = LLM_PROVIDERS.find((p) => p.value === newProvider)?.models || [];
    if (presets.length > 0) {
      setModelId(presets[0]);
    } else {
      setModelId('');
    }
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Name is required';
    if (!tag.trim()) next.tag = 'Tag is required';
    else if (!/^\S+$/.test(tag)) next.tag = 'Tag cannot contain spaces';
    if (!modelId.trim()) next.model = 'Model ID is required';
    if (!systemPrompt.trim()) next.systemPrompt = 'System prompt is required';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) {
      toast.error('Please fix the validation errors');
      return;
    }
    if (!productId || !user?._id || !currentWorkspaceId) {
      toast.error('Missing product or workspace context');
      return;
    }

    setIsSaving(true);
    try {
      const envs = productEnvs.map((env) => ({
        slug: env.slug,
        active: envActiveMap[env.slug] ?? true,
      }));

      const agentPayload = {
        tag: tag.trim(),
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        model: {
          provider,
          model: modelId.trim(),
          temperature,
          ...(maxTokens.trim() ? { maxTokens: Number(maxTokens) } : {}),
          ...(apiKeyRef.trim() ? { apiKeyRef: apiKeyRef.trim() } : {}),
          ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
        },
        systemPrompt: systemPrompt.trim(),
        tools: [],
        termination: {
          ...(maxIterations.trim() ? { maxIterations: Number(maxIterations) } : {}),
          ...(terminationMaxTokens.trim() ? { maxTokens: Number(terminationMaxTokens) } : {}),
          ...(timeoutMs.trim() ? { timeout: Number(timeoutMs) } : {}),
          allowManualStop,
        },
        ...(envs.length > 0 ? { envs } : {}),
      };

      await productServices.createProductAgent({
        product_id: productId,
        workspace_id: currentWorkspaceId,
        user_id: user._id,
        public_key: user.public_key || '',
        agent: agentPayload,
      });

      await queryClient.invalidateQueries({ queryKey: ['product'] });
      await queryClient.invalidateQueries({ queryKey: ['products'] });

      toast.success(`Agent "${agentPayload.name}" created`);

      if (onSuccess) {
        onSuccess();
        return;
      }

      const firstEnvSlug = envs.find((e) => e.active)?.slug || productEnvs[0]?.slug || '';
      const targetTabId = tabId || activeTabId;
      if (targetTabId) {
        updateTab(targetTabId, {
          title: agentPayload.name,
          type: 'agent',
          isDirty: false,
          data: {
            isExplorer: true,
            isNew: false,
            componentType: 'agent',
            product: {
              _id: productId,
              tag: productTag,
              name: productName,
              envs: productEnvs,
            },
            agent: {
              ...agentPayload,
              productId,
              productTag,
              productName,
              env: firstEnvSlug ? { slug: firstEnvSlug } : undefined,
            },
          },
        });
      }
    } catch (error: any) {
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        'Failed to create agent';
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const presetModels =
    LLM_PROVIDERS.find((p) => p.value === provider)?.models || [];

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
            <div className="w-11 h-11 rounded-lg bg-violet-500/10 flex items-center justify-center">
              <Bot className="h-6 w-6 text-violet-600" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-grey">New AI Agent</h1>
              <p className="text-sm text-grey-600">
                Create an autonomous AI agent for {productName || productTag || 'your product'}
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
                Create Agent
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
              <Label htmlFor="agent-name">
                Name <span className="text-red">*</span>
              </Label>
              <Input
                id="agent-name"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g., Customer Support Agent"
                className={cn('mt-1.5', errors.name && 'border-red')}
              />
              {errors.name && <p className="text-xs text-red mt-1">{errors.name}</p>}
            </div>

            <div>
              <Label htmlFor="agent-tag" className="flex items-center gap-1">
                Tag <span className="text-red">*</span>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Info className="h-3.5 w-3.5 text-grey-500 cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p className="text-xs">Unique identifier used when invoking this agent</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </Label>
              <Input
                id="agent-tag"
                value={tag}
                onChange={(e) => {
                  setTagTouched(true);
                  setTag(e.target.value);
                }}
                placeholder="e.g., customer-support"
                className={cn('mt-1.5 font-mono text-sm', errors.tag && 'border-red')}
              />
              {errors.tag && <p className="text-xs text-red mt-1">{errors.tag}</p>}
            </div>
          </div>

          <div>
            <Label htmlFor="agent-desc">Description</Label>
            <Textarea
              id="agent-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this agent handle?"
              rows={2}
              className="mt-1.5"
            />
          </div>
        </div>

        {/* Model Configuration */}
        <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-grey">Model Configuration</h2>

          {productModels.length > 0 && (
            <div>
              <Label>Preset from Product Models</Label>
              <Select
                value={selectedModelTag}
                onValueChange={handleSelectSavedModel}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Choose a configured model or enter inline" />
                </SelectTrigger>
                <SelectContent>
                  {productModels.map((m) => (
                    <SelectItem key={m.tag} value={m.tag}>
                      {m.name} ({m.provider} / {m.model})
                    </SelectItem>
                  ))}
                  <SelectItem value={CUSTOM_CONFIG_OPTION}>
                    Configure provider & model manually
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>
                Provider <span className="text-red">*</span>
              </Label>
              <Select
                value={provider}
                onValueChange={(v) => {
                  setSelectedModelTag(CUSTOM_CONFIG_OPTION);
                  handleProviderChange(v as LLMProvider);
                }}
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
              <Label>
                Model ID <span className="text-red">*</span>
              </Label>
              <Input
                value={modelId}
                onChange={(e) => {
                  setSelectedModelTag(CUSTOM_CONFIG_OPTION);
                  setModelId(e.target.value);
                }}
                list="new-agent-model-presets"
                placeholder="e.g., claude-sonnet-5-5"
                className={cn('mt-1.5 font-mono text-sm', errors.model && 'border-red')}
              />
              <datalist id="new-agent-model-presets">
                {presetModels.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              {errors.model && <p className="text-xs text-red mt-1">{errors.model}</p>}
            </div>
          </div>

          <div className="pt-1">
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label className="text-xs">Max Tokens (optional)</Label>
              <Input
                type="number"
                min={1}
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value)}
                placeholder="e.g., 4096"
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">API Key Ref (optional)</Label>
              <Input
                value={apiKeyRef}
                onChange={(e) => setApiKeyRef(e.target.value)}
                placeholder="$Secret{ANTHROPIC_API_KEY}"
                className="mt-1 font-mono text-xs"
              />
            </div>
            <div>
              <Label className="text-xs">Base URL (optional)</Label>
              <Input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 font-mono text-xs"
              />
            </div>
          </div>
        </div>

        {/* System Prompt */}
        <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-3">
          <div>
            <Label htmlFor="agent-prompt" className="text-base font-semibold text-grey">
              System Prompt <span className="text-red">*</span>
            </Label>
            <p className="text-xs text-grey-600 mt-0.5">
              Define the agent's role, behavior, constraints, and output expectations.
            </p>
          </div>
          <Textarea
            id="agent-prompt"
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder="You are a helpful support agent. Answer user questions clearly and concisely..."
            rows={6}
            className={cn('font-mono text-xs', errors.systemPrompt && 'border-red')}
          />
          {errors.systemPrompt && (
            <p className="text-xs text-red">{errors.systemPrompt}</p>
          )}
        </div>

        {/* Termination & Limits */}
        <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-grey">Execution Limits</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label className="text-xs">Max Iterations</Label>
              <Input
                type="number"
                min={1}
                value={maxIterations}
                onChange={(e) => setMaxIterations(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Max Total Tokens (optional)</Label>
              <Input
                type="number"
                min={1}
                value={terminationMaxTokens}
                onChange={(e) => setTerminationMaxTokens(e.target.value)}
                placeholder="Unlimited"
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Timeout (ms)</Label>
              <Input
                type="number"
                min={1000}
                step={1000}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-grey-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allowManualStop}
              onChange={(e) => setAllowManualStop(e.target.checked)}
            />
            Allow manual cancellation while running
          </label>
        </div>

        {/* Environments */}
        {productEnvs.length > 0 && (
          <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-3">
            <div>
              <h2 className="text-base font-semibold text-grey">Environments</h2>
              <p className="text-xs text-grey-600 mt-0.5">
                Choose which environments this agent is active in.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {productEnvs.map((env) => {
                const isActive = envActiveMap[env.slug] ?? true;
                return (
                  <button
                    key={env.slug}
                    type="button"
                    onClick={() =>
                      setEnvActiveMap((prev) => ({
                        ...prev,
                        [env.slug]: !isActive,
                      }))
                    }
                    className={cn(
                      'inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors',
                      isActive
                        ? 'border-grey bg-grey text-white'
                        : 'border-grey-300 bg-white text-grey-600 hover:bg-grey-50',
                    )}
                  >
                    {isActive && <Check className="h-3 w-3" />}
                    <span>{env.env_name || env.name || env.slug}</span>
                    <span className="font-mono opacity-75">({env.slug})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Save */}
        <div className="flex justify-end pb-6">
          <Button onClick={handleSave} disabled={isSaving} size="lg">
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Creating Agent...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                Create Agent
              </>
            )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
