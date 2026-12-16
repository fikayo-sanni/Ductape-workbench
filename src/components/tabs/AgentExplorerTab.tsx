import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Play,
  Search,
  RefreshCw,
  Loader2,
  Clock,
  CheckCircle,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Bot,
  Timer,
  Pause,
  Calendar,
  LayoutGrid,
  AlertCircle,
  Zap,
  LayoutDashboard,
  Settings2,
  Save,
  Trash2,
  StopCircle,
  Send,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { ActivityTimelinePanel } from '@/components/activity/ActivityTimelinePanel';
import toast from 'react-hot-toast';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { useAuth } from '@/store/useAuth';
import { useSDKProxy } from '@/services/sdkProxy';
import productServices from '@/services/productServices';
import { extractSdkProxyErrorMessage } from '@/utils/sdkProxyError';
import { LLM_PROVIDERS, type LLMProvider } from './NewModelTabContent';

interface AgentExplorerTabProps {
  tabId?: string;
  product?: {
    _id?: string;
    tag?: string;
    name?: string;
    envs?: Array<{ slug: string; env_name?: string; name?: string }>;
  };
  agent?: {
    _id?: string;
    name?: string;
    tag?: string;
    description?: string;
    model?: any;
    systemPrompt?: string;
    tools?: any[];
    termination?: any;
    envs?: Array<{ slug: string; active?: boolean }>;
    productId?: string;
    productTag?: string;
    productName?: string;
    env?: {
      slug?: string;
    };
  };
}

type RunStatus = 'completed' | 'failed' | 'running' | 'pending' | 'cancelled' | 'timeout';

interface ToolCall {
  id: string;
  name: string;
  input: any;
  output?: any;
  status: 'completed' | 'failed' | 'running';
  duration: number | null;
  timestamp: string;
}

interface AgentMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp: string;
  toolCalls?: ToolCall[];
  reasoning?: string;
  metadata?: {
    model?: string;
    tokens?: { input: number; output: number };
  };
}

interface AgentRun {
  id: string;
  runNumber: number;
  status: RunStatus;
  startedAt: string;
  completedAt: string | null;
  duration: number | null;
  input: string;
  output: string | null;
  error?: string;
  messages: AgentMessage[];
  toolCalls: number;
  tokens: { input: number; output: number; total: number };
  cost: number;
  triggeredBy: 'manual' | 'schedule' | 'webhook' | 'event' | 'api';
  triggeredByUser?: string;
  version: string;
  model: string;
  tags?: string[];
}

type SidebarView = 'overview' | 'runs' | 'timeline' | 'config';

const normalizeStatus = (raw?: string): RunStatus => {
  const s = String(raw || '').toLowerCase();
  if (s === 'completed' || s === 'success') return 'completed';
  if (s === 'failed' || s === 'error') return 'failed';
  if (s === 'running' || s === 'processing' || s === 'waiting_approval' || s === 'paused') return 'running';
  if (s === 'cancelled' || s === 'canceled') return 'cancelled';
  if (s === 'timeout') return 'timeout';
  return 'pending';
};

const formatDuration = (ms: number | null) => {
  if (ms == null || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
};

const formatRelativeTime = (dateStr: string) => {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = Date.now() - date.getTime();
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const getStatusBadge = (status: RunStatus) => {
  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
          <CheckCircle className="h-3 w-3" />
          Completed
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
          <XCircle className="h-3 w-3" />
          Failed
        </span>
      );
    case 'running':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
          <Loader2 className="h-3 w-3 animate-spin" />
          Running
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-grey-200 text-grey-700">
          <Pause className="h-3 w-3" />
          Cancelled
        </span>
      );
    case 'timeout':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
          <Timer className="h-3 w-3" />
          Timeout
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-grey-100 text-grey-600">
          <Clock className="h-3 w-3" />
          Pending
        </span>
      );
  }
};

function mapSdkResultToRun(
  raw: any,
  index: number,
  fallbackModel: string,
  fallbackInput: string,
  userEmail?: string,
): AgentRun {
  const id = raw?.execution_id || raw?.id || `exec_${Date.now()}_${index}`;
  const startedAt = raw?.startedAt
    ? new Date(raw.startedAt).toISOString()
    : new Date().toISOString();
  const completedAt = raw?.completedAt
    ? new Date(raw.completedAt).toISOString()
    : null;
  const duration =
    typeof raw?.duration === 'number'
      ? raw.duration
      : completedAt
        ? Math.max(0, new Date(completedAt).getTime() - new Date(startedAt).getTime())
        : null;

  const usage = raw?.usage || {};
  const inputTokens = Number(usage.promptTokens ?? usage.inputTokens ?? usage.input ?? 0);
  const outputTokens = Number(usage.completionTokens ?? usage.outputTokens ?? usage.output ?? 0);
  const totalTokens = Number(usage.totalTokens ?? usage.total ?? inputTokens + outputTokens);

  const rawMessages: any[] = Array.isArray(raw?.messages) ? raw.messages : [];
  const messages: AgentMessage[] = rawMessages.map((m, mIdx) => ({
    id: m.id || `${id}_msg_${mIdx}`,
    role: m.role || 'assistant',
    content:
      typeof m.content === 'string'
        ? m.content
        : m.content != null
          ? JSON.stringify(m.content, null, 2)
          : '',
    timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : startedAt,
    toolCalls: Array.isArray(m.toolCalls) ? m.toolCalls : undefined,
    reasoning: m.reasoning,
    metadata: m.metadata,
  }));

  const outputText =
    raw?.output == null
      ? null
      : typeof raw.output === 'string'
        ? raw.output
        : JSON.stringify(raw.output, null, 2);

  return {
    id,
    runNumber: index + 1,
    status: normalizeStatus(raw?.status),
    startedAt,
    completedAt,
    duration,
    input: raw?.input || fallbackInput || '—',
    output: outputText,
    error: raw?.error ? String(raw.error) : undefined,
    messages,
    toolCalls: Array.isArray(raw?.toolCalls)
      ? raw.toolCalls.length
      : Number(raw?.iterations ?? 0),
    tokens: {
      input: inputTokens,
      output: outputTokens,
      total: totalTokens,
    },
    cost: Number(raw?.costUsd ?? usage?.costUsd ?? 0),
    triggeredBy: 'manual',
    triggeredByUser: userEmail,
    version: 'live',
    model: fallbackModel || '—',
  };
}

export default function AgentExplorerTab({
  tabId,
  product: propProduct,
  agent: initialAgent,
}: AgentExplorerTabProps) {
  const { openTab, closeTab, updateTab, activeTabId } = useWorkbenchStore();
  const { user, currentWorkspaceId } = useAuth();
  const queryClient = useQueryClient();

  const productId = propProduct?._id || initialAgent?.productId || '';
  const productTag = propProduct?.tag || initialAgent?.productTag || '';
  const agentTag = initialAgent?.tag || '';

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

  // Fetch live product so agent config, envs, and models stay fresh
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

  const liveProduct = productRes?.data;
  const liveAgent = useMemo(() => {
    const fromProduct = ((liveProduct as any)?.agents || []).find(
      (a: any) => a.tag === agentTag && !a.deleted,
    );
    return fromProduct || initialAgent || {};
  }, [liveProduct, agentTag, initialAgent]);

  const productEnvs = useMemo(() => {
    const envs =
      liveProduct?.envs ||
      propProduct?.envs ||
      liveAgent?.envs ||
      [];
    return envs as Array<{ slug: string; env_name?: string; name?: string }>;
  }, [liveProduct?.envs, propProduct?.envs, liveAgent?.envs]);

  const productModels = useMemo(
    () => (((liveProduct as any)?.models || []) as Array<any>).filter((m) => !m?.deleted),
    [liveProduct],
  );

  const [selectedEnv, setSelectedEnv] = useState<string>(
    initialAgent?.env?.slug || productEnvs[0]?.slug || '',
  );

  useEffect(() => {
    if (!selectedEnv && productEnvs.length > 0) {
      setSelectedEnv(productEnvs[0].slug);
    }
  }, [selectedEnv, productEnvs]);

  const agentName = liveAgent?.name || agentTag || 'Agent';
  const agentModelLabel =
    typeof liveAgent?.model === 'string'
      ? liveAgent.model
      : liveAgent?.model?.model || '—';

  const [activeView, setActiveView] = useState<SidebarView>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Local session runs (populated immediately when user executes or dispatches from Workbench)
  const [sessionRuns, setSessionRuns] = useState<AgentRun[]>([]);

  // Fetch active runs from SDK proxy
  const {
    data: remoteListRes,
    isLoading: isLoadingRuns,
    isFetching: isRefreshingRuns,
    refetch: refetchRuns,
  } = useQuery({
    queryKey: ['agent-runs', productTag, selectedEnv, agentTag],
    queryFn: async () => {
      if (!sdkProxy || !productTag || !agentTag) return { executions: [], total: 0 };
      return sdkProxy.agents.list({
        product: productTag,
        env: selectedEnv || undefined,
        agent: agentTag,
        limit: 50,
      });
    },
    enabled: Boolean(sdkProxy && productTag && agentTag),
  });

  // Merge remote executions with session runs (deduplicated by execution id)
  const runs = useMemo(() => {
    const byId = new Map<string, AgentRun>();
    for (const r of sessionRuns) {
      byId.set(r.id, r);
    }
    const remoteExecs: any[] = Array.isArray(remoteListRes?.executions)
      ? remoteListRes.executions
      : [];
    remoteExecs.forEach((exec, idx) => {
      const mapped = mapSdkResultToRun(
        exec,
        idx,
        agentModelLabel,
        exec.input || '—',
        user?.email,
      );
      const existing = byId.get(mapped.id);
      if (existing) {
        byId.set(mapped.id, {
          ...existing,
          status: mapped.status,
          completedAt: mapped.completedAt ?? existing.completedAt,
          duration: mapped.duration ?? existing.duration,
          tokens: mapped.tokens.total > 0 ? mapped.tokens : existing.tokens,
        });
      } else {
        byId.set(mapped.id, mapped);
      }
    });
    return Array.from(byId.values())
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
      .map((r, idx, arr) => ({ ...r, runNumber: arr.length - idx }));
  }, [sessionRuns, remoteListRes, agentModelLabel, user?.email]);

  // Run dialog state
  const [showRunDialog, setShowRunDialog] = useState(false);
  const [runInput, setRunInput] = useState('');
  const [runContextJson, setRunContextJson] = useState('');
  const [runMode, setRunMode] = useState<'sync' | 'dispatch'>('sync');
  const [isExecuting, setIsExecuting] = useState(false);

  // Configuration edit state
  const [editName, setEditName] = useState(liveAgent?.name || '');
  const [editDescription, setEditDescription] = useState(liveAgent?.description || '');
  const [editProvider, setEditProvider] = useState<LLMProvider>(
    (liveAgent?.model?.provider || 'anthropic') as LLMProvider,
  );
  const [editModelId, setEditModelId] = useState(
    typeof liveAgent?.model === 'string'
      ? liveAgent.model
      : liveAgent?.model?.model || '',
  );
  const [editTemperature, setEditTemperature] = useState<number>(
    typeof liveAgent?.model?.temperature === 'number' ? liveAgent.model.temperature : 0.7,
  );
  const [editMaxTokens, setEditMaxTokens] = useState<string>(
    liveAgent?.model?.maxTokens != null ? String(liveAgent.model.maxTokens) : '',
  );
  const [editApiKeyRef, setEditApiKeyRef] = useState<string>(
    liveAgent?.model?.apiKeyRef || '',
  );
  const [editBaseUrl, setEditBaseUrl] = useState<string>(
    liveAgent?.model?.baseUrl || '',
  );
  const [editSystemPrompt, setEditSystemPrompt] = useState<string>(
    liveAgent?.systemPrompt || '',
  );
  const [editMaxIterations, setEditMaxIterations] = useState<string>(
    liveAgent?.termination?.maxIterations != null
      ? String(liveAgent.termination.maxIterations)
      : '10',
  );
  const [editTimeoutMs, setEditTimeoutMs] = useState<string>(
    liveAgent?.termination?.timeout != null
      ? String(liveAgent.termination.timeout)
      : '60000',
  );
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!liveAgent) return;
    setEditName(liveAgent.name || '');
    setEditDescription(liveAgent.description || '');
    setEditProvider((liveAgent.model?.provider || 'anthropic') as LLMProvider);
    setEditModelId(
      typeof liveAgent.model === 'string'
        ? liveAgent.model
        : liveAgent.model?.model || '',
    );
    setEditTemperature(
      typeof liveAgent.model?.temperature === 'number' ? liveAgent.model.temperature : 0.7,
    );
    setEditMaxTokens(
      liveAgent.model?.maxTokens != null ? String(liveAgent.model.maxTokens) : '',
    );
    setEditApiKeyRef(liveAgent.model?.apiKeyRef || '');
    setEditBaseUrl(liveAgent.model?.baseUrl || '');
    setEditSystemPrompt(liveAgent.systemPrompt || '');
    setEditMaxIterations(
      liveAgent.termination?.maxIterations != null
        ? String(liveAgent.termination.maxIterations)
        : '10',
    );
    setEditTimeoutMs(
      liveAgent.termination?.timeout != null
        ? String(liveAgent.termination.timeout)
        : '60000',
    );
  }, [liveAgent]);

  const metrics = useMemo(() => {
    const total = runs.length;
    const completed = runs.filter((r) => r.status === 'completed').length;
    const failed = runs.filter((r) => r.status === 'failed').length;
    const running = runs.filter((r) => r.status === 'running').length;
    const successRate = total > 0 ? Math.round((completed / total) * 100) : null;
    const durations = runs.map((r) => r.duration).filter((d): d is number => d != null && d > 0);
    const avgDuration =
      durations.length > 0
        ? Math.round(durations.reduce((sum, d) => sum + d, 0) / durations.length)
        : null;
    const totalTokens = runs.reduce((sum, r) => sum + (r.tokens?.total || 0), 0);
    return { total, completed, failed, running, successRate, avgDuration, totalTokens };
  }, [runs]);

  const filteredRuns = useMemo(() => {
    return runs.filter((run) => {
      if (statusFilter !== 'all' && run.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          run.id.toLowerCase().includes(q) ||
          run.input.toLowerCase().includes(q) ||
          (run.output || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [runs, statusFilter, searchQuery]);

  const openRunDetail = useCallback(
    (run: AgentRun) => {
      openTab({
        id: `agent-run-${run.id}`,
        type: 'agent-run',
        title: `${agentName} #${run.runNumber}`,
        data: {
          run,
          agentName,
          agentTag,
        },
      });
    },
    [openTab, agentName, agentTag],
  );

  const handleRunAgent = async () => {
    if (!sdkProxy || !productTag || !agentTag) {
      toast.error('SDK session is not ready');
      return;
    }
    if (!selectedEnv) {
      toast.error('Select an environment first');
      return;
    }
    if (!runInput.trim()) {
      toast.error('Enter an input prompt for the agent');
      return;
    }

    let parsedContext: Record<string, any> | undefined;
    if (runContextJson.trim()) {
      try {
        parsedContext = JSON.parse(runContextJson);
      } catch {
        toast.error('Context must be valid JSON');
        return;
      }
    }

    setIsExecuting(true);
    const started = performance.now();
    try {
      if (runMode === 'sync') {
        const result = await sdkProxy.agents.run({
          product: productTag,
          env: selectedEnv,
          tag: agentTag,
          input: runInput.trim(),
          ...(parsedContext ? { context: parsedContext } : {}),
        });
        const elapsed = Math.round(performance.now() - started);
        const mapped = mapSdkResultToRun(
          {
            ...result,
            duration: result?.duration ?? elapsed,
            completedAt: result?.completedAt ?? new Date().toISOString(),
          },
          sessionRuns.length,
          agentModelLabel,
          runInput.trim(),
          user?.email,
        );
        setSessionRuns((prev) => [mapped, ...prev]);
        setShowRunDialog(false);
        setRunInput('');
        setRunContextJson('');
        toast.success(
          mapped.status === 'failed'
            ? `Agent run finished with error`
            : `Agent run completed in ${formatDuration(mapped.duration)}`,
        );
        openRunDetail(mapped);
      } else {
        const dispatched = await sdkProxy.agents.dispatch({
          product: productTag,
          env: selectedEnv,
          tag: agentTag,
          input: runInput.trim(),
          ...(parsedContext ? { context: parsedContext } : {}),
        });
        const mapped = mapSdkResultToRun(
          {
            execution_id: dispatched?.execution_id || dispatched?.job_id,
            status: 'running',
            startedAt: new Date().toISOString(),
          },
          sessionRuns.length,
          agentModelLabel,
          runInput.trim(),
          user?.email,
        );
        setSessionRuns((prev) => [mapped, ...prev]);
        setShowRunDialog(false);
        setRunInput('');
        setRunContextJson('');
        toast.success(`Agent dispatched (${mapped.id})`);
        refetchRuns();
      }
    } catch (error: any) {
      const msg =
        extractSdkProxyErrorMessage(error) ||
        error?.message ||
        'Agent execution failed';
      toast.error(msg);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleSignalRun = async (
    executionId: string,
    signal: 'cancel' | 'pause' | 'resume',
  ) => {
    if (!sdkProxy || !productTag || !selectedEnv) return;
    try {
      await sdkProxy.agents.signal({
        product: productTag,
        env: selectedEnv,
        execution_id: executionId,
        signal,
      });
      toast.success(`Sent "${signal}" signal to ${executionId}`);
      refetchRuns();
    } catch (error: any) {
      toast.error(
        extractSdkProxyErrorMessage(error) || error?.message || `Failed to send ${signal} signal`,
      );
    }
  };

  const handleSaveConfig = async () => {
    if (!productId || !user?._id || !currentWorkspaceId || !agentTag) {
      toast.error('Missing product context to update this agent');
      return;
    }
    if (!editName.trim() || !editModelId.trim() || !editSystemPrompt.trim()) {
      toast.error('Name, Model ID, and System Prompt are required');
      return;
    }

    setIsSavingConfig(true);
    try {
      await productServices.updateProductAgent({
        product_id: productId,
        workspace_id: currentWorkspaceId,
        user_id: user._id,
        public_key: user.public_key || '',
        agent: {
          tag: agentTag,
          name: editName.trim(),
          description: editDescription.trim() || undefined,
          model: {
            provider: editProvider,
            model: editModelId.trim(),
            temperature: editTemperature,
            ...(editMaxTokens.trim() ? { maxTokens: Number(editMaxTokens) } : {}),
            ...(editApiKeyRef.trim() ? { apiKeyRef: editApiKeyRef.trim() } : {}),
            ...(editBaseUrl.trim() ? { baseUrl: editBaseUrl.trim() } : {}),
          },
          systemPrompt: editSystemPrompt.trim(),
          termination: {
            ...(editMaxIterations.trim() ? { maxIterations: Number(editMaxIterations) } : {}),
            ...(editTimeoutMs.trim() ? { timeout: Number(editTimeoutMs) } : {}),
            allowManualStop: liveAgent?.termination?.allowManualStop ?? true,
          },
        },
      });

      await queryClient.invalidateQueries({ queryKey: ['product'] });
      await queryClient.invalidateQueries({ queryKey: ['products'] });

      const targetTabId = tabId || activeTabId;
      if (targetTabId) {
        updateTab(targetTabId, { title: editName.trim() });
      }
      toast.success('Agent configuration updated');
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message || error?.message || 'Failed to update agent',
      );
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleDeleteAgent = async () => {
    if (!productId || !user?._id || !currentWorkspaceId || !agentTag) return;
    setIsDeleting(true);
    try {
      await productServices.deleteProductAgent({
        product_id: productId,
        workspace_id: currentWorkspaceId,
        user_id: user._id,
        public_key: user.public_key || '',
        tag: agentTag,
      });
      await queryClient.invalidateQueries({ queryKey: ['product'] });
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success(`Agent "${agentName}" deleted`);
      setShowDeleteDialog(false);
      const targetTabId = tabId || activeTabId;
      if (targetTabId) closeTab(targetTabId);
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message || error?.message || 'Failed to delete agent',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const navItems: Array<{ id: SidebarView; label: string; icon: any; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'runs', label: 'All Runs', icon: LayoutGrid, count: runs.length },
    { id: 'timeline', label: 'Timeline', icon: Calendar },
    { id: 'config', label: 'Configuration', icon: Settings2 },
  ];

  const presetModels =
    LLM_PROVIDERS.find((p) => p.value === editProvider)?.models || [];

  return (
    <div className="h-full flex bg-grey-100 overflow-hidden">
      {/* Left Sidebar */}
      <aside className="w-56 shrink-0 border-r border-grey-300 bg-white flex flex-col">
        <div className="p-4 border-b border-grey-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-violet-500/10 flex items-center justify-center shrink-0">
              <Bot className="h-4 w-4 text-violet-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-grey truncate">{agentName}</h2>
              <p className="text-[11px] font-mono text-grey-500 truncate">{agentTag}</p>
            </div>
          </div>

          {productEnvs.length > 0 && (
            <div className="mt-3">
              <Label className="text-[11px] text-grey-500">Environment</Label>
              <Select value={selectedEnv} onValueChange={setSelectedEnv}>
                <SelectTrigger className="mt-1 h-8 text-xs">
                  <SelectValue placeholder="Select env" />
                </SelectTrigger>
                <SelectContent>
                  {productEnvs.map((env) => (
                    <SelectItem key={env.slug} value={env.slug}>
                      {env.env_name || env.name || env.slug} ({env.slug})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <nav className="p-2 flex-1 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium transition-colors',
                  activeView === item.id
                    ? 'bg-grey-200/80 text-grey'
                    : 'text-grey-600 hover:bg-grey-100 hover:text-grey',
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </span>
                {item.count !== undefined && (
                  <span className="text-[11px] font-mono text-grey-500">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-grey-200 space-y-2">
          <Button
            className="w-full"
            size="sm"
            onClick={() => setShowRunDialog(true)}
            disabled={!selectedEnv}
          >
            <Play className="h-3.5 w-3.5 mr-1.5" />
            Run Agent
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-auto p-6">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-semibold text-grey">
                {activeView === 'overview' && 'Agent Overview'}
                {activeView === 'runs' && 'Agent Runs'}
                {activeView === 'timeline' && 'Activity Timeline'}
                {activeView === 'config' && 'Agent Configuration'}
              </h1>
              <p className="text-xs text-grey-600">
                Model: <span className="font-mono">{agentModelLabel}</span>
                {selectedEnv ? (
                  <>
                    {' '}· Environment: <span className="font-mono">{selectedEnv}</span>
                  </>
                ) : null}
              </p>
            </div>

            {activeView !== 'config' && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => refetchRuns()}
                  disabled={isRefreshingRuns}
                >
                  <RefreshCw
                    className={cn('h-3.5 w-3.5 mr-1.5', isRefreshingRuns && 'animate-spin')}
                  />
                  Refresh
                </Button>
                <Button
                  size="sm"
                  onClick={() => setShowRunDialog(true)}
                  disabled={!selectedEnv}
                >
                  <Play className="h-3.5 w-3.5 mr-1.5" />
                  Run Agent
                </Button>
              </div>
            )}
          </div>

          {/* OVERVIEW */}
          {activeView === 'overview' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-lg border border-grey-300 p-4">
                  <div className="flex items-center justify-between text-xs text-grey-600">
                    <span>Total Runs</span>
                    <Zap className="h-3.5 w-3.5 text-grey-400" />
                  </div>
                  <p className="text-2xl font-semibold text-grey mt-2">{metrics.total}</p>
                  <p className="text-[11px] text-grey-500 mt-1">
                    {metrics.running} active · {metrics.failed} failed
                  </p>
                </div>

                <div className="bg-white rounded-lg border border-grey-300 p-4">
                  <div className="flex items-center justify-between text-xs text-grey-600">
                    <span>Success Rate</span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-grey-400" />
                  </div>
                  <p className="text-2xl font-semibold text-grey mt-2">
                    {metrics.successRate != null ? `${metrics.successRate}%` : '—'}
                  </p>
                  <p className="text-[11px] text-grey-500 mt-1">
                    {metrics.completed} completed
                  </p>
                </div>

                <div className="bg-white rounded-lg border border-grey-300 p-4">
                  <div className="flex items-center justify-between text-xs text-grey-600">
                    <span>Avg Duration</span>
                    <Timer className="h-3.5 w-3.5 text-grey-400" />
                  </div>
                  <p className="text-2xl font-semibold text-grey mt-2">
                    {formatDuration(metrics.avgDuration)}
                  </p>
                  <p className="text-[11px] text-grey-500 mt-1">Across completed runs</p>
                </div>

                <div className="bg-white rounded-lg border border-grey-300 p-4">
                  <div className="flex items-center justify-between text-xs text-grey-600">
                    <span>Total Tokens</span>
                    <Bot className="h-3.5 w-3.5 text-grey-400" />
                  </div>
                  <p className="text-2xl font-semibold text-grey mt-2">
                    {metrics.totalTokens > 0 ? metrics.totalTokens.toLocaleString() : '—'}
                  </p>
                  <p className="text-[11px] text-grey-500 mt-1">Prompt + completion</p>
                </div>
              </div>

              {/* Recent Runs */}
              <div className="bg-white rounded-lg border border-grey-300 overflow-hidden">
                <div className="px-4 py-3 border-b border-grey-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-grey">Recent Runs</h3>
                  {runs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveView('runs')}
                      className="text-xs text-blue-600 hover:underline"
                    >
                      View all
                    </button>
                  )}
                </div>

                {isLoadingRuns && runs.length === 0 ? (
                  <div className="p-8 flex items-center justify-center text-xs text-grey-600">
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Loading runs...
                  </div>
                ) : runs.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Bot className="h-8 w-8 text-grey-400 mx-auto" />
                    <div>
                      <p className="text-sm font-medium text-grey">No runs recorded yet</p>
                      <p className="text-xs text-grey-600 mt-1">
                        Run this agent now to inspect its real response, messages, and token usage.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => setShowRunDialog(true)}
                      disabled={!selectedEnv}
                    >
                      <Play className="h-3.5 w-3.5 mr-1.5" />
                      Run Agent
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y divide-grey-200">
                    {runs.slice(0, 8).map((run) => (
                      <div
                        key={run.id}
                        onClick={() => openRunDetail(run)}
                        className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-grey-50 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-medium text-grey">
                              #{run.runNumber}
                            </span>
                            {getStatusBadge(run.status)}
                            <span className="text-xs text-grey-500">
                              {formatRelativeTime(run.startedAt)}
                            </span>
                          </div>
                          <p className="text-xs text-grey-700 truncate mt-1">{run.input}</p>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-grey-600 shrink-0">
                          <span className="font-mono">{formatDuration(run.duration)}</span>
                          {run.tokens.total > 0 && (
                            <span className="font-mono">{run.tokens.total} tok</span>
                          )}
                          <ChevronRight className="h-4 w-4 text-grey-400" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ALL RUNS */}
          {activeView === 'runs' && (
            <div className="bg-white rounded-lg border border-grey-300 overflow-hidden">
              <div className="p-3 border-b border-grey-200 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="h-3.5 w-3.5 text-grey-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by execution ID, input, or output..."
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-36 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="running">Running</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {filteredRuns.length === 0 ? (
                <div className="p-10 text-center text-xs text-grey-600">
                  No matching agent runs found.
                </div>
              ) : (
                <div className="divide-y divide-grey-200">
                  {filteredRuns.map((run) => (
                    <div
                      key={run.id}
                      onClick={() => openRunDetail(run)}
                      className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-grey-50 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-medium text-grey">
                            #{run.runNumber}
                          </span>
                          {getStatusBadge(run.status)}
                          <span className="text-[11px] font-mono text-grey-500 truncate">
                            {run.id}
                          </span>
                        </div>
                        <p className="text-xs text-grey-700 truncate mt-1">{run.input}</p>
                        {run.error && (
                          <p className="text-xs text-red truncate mt-0.5 flex items-center gap-1">
                            <AlertCircle className="h-3 w-3 shrink-0" />
                            {run.error}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {run.status === 'running' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSignalRun(run.id, 'cancel');
                            }}
                          >
                            <StopCircle className="h-3 w-3 mr-1" />
                            Cancel
                          </Button>
                        )}
                        <span className="text-xs font-mono text-grey-600">
                          {formatDuration(run.duration)}
                        </span>
                        <span className="text-xs text-grey-500">
                          {formatRelativeTime(run.startedAt)}
                        </span>
                        <ChevronRight className="h-4 w-4 text-grey-400" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TIMELINE */}
          {activeView === 'timeline' && (
            <ActivityTimelinePanel
              title="Agent activity timeline"
              kind="feature"
              productTag={productTag}
              componentTag={agentTag}
              countLabel="runs"
              enabled={Boolean(productTag && agentTag)}
            />
          )}

          {/* CONFIGURATION */}
          {activeView === 'config' && (
            <div className="space-y-4">
              <div className="bg-white rounded-lg border border-grey-300 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-grey">General & Model</h2>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={handleSaveConfig}
                      disabled={isSavingConfig || !productId}
                    >
                      {isSavingConfig ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      Save Changes
                    </Button>
                    {productId && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-red border-red/30 hover:bg-red/5"
                        onClick={() => setShowDeleteDialog(true)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs">Name</Label>
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Tag</Label>
                    <Input value={agentTag} disabled className="mt-1 font-mono bg-grey-100" />
                  </div>
                </div>

                <div>
                  <Label className="text-xs">Description</Label>
                  <Textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    rows={2}
                    className="mt-1"
                  />
                </div>

                {productModels.length > 0 && (
                  <div>
                    <Label className="text-xs">Load from Product Model</Label>
                    <Select
                      onValueChange={(tag) => {
                        const found = productModels.find((m) => m.tag === tag);
                        if (found) {
                          setEditProvider((found.provider || 'anthropic') as LLMProvider);
                          setEditModelId(found.model || '');
                          if (typeof found.temperature === 'number') {
                            setEditTemperature(found.temperature);
                          }
                          setEditMaxTokens(
                            found.maxTokens != null ? String(found.maxTokens) : '',
                          );
                        }
                      }}
                    >
                      <SelectTrigger className="mt-1">
                        <SelectValue placeholder="Apply a saved product model..." />
                      </SelectTrigger>
                      <SelectContent>
                        {productModels.map((m) => (
                          <SelectItem key={m.tag} value={m.tag}>
                            {m.name} ({m.provider} / {m.model})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs">Provider</Label>
                    <Select
                      value={editProvider}
                      onValueChange={(v) => setEditProvider(v as LLMProvider)}
                    >
                      <SelectTrigger className="mt-1">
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
                    <Label className="text-xs">Model ID</Label>
                    <Input
                      value={editModelId}
                      onChange={(e) => setEditModelId(e.target.value)}
                      list="edit-agent-model-presets"
                      className="mt-1 font-mono text-xs"
                    />
                    <datalist id="edit-agent-model-presets">
                      {presetModels.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <Label className="text-xs">Temperature</Label>
                    <span className="text-xs font-mono text-grey-600">
                      {editTemperature.toFixed(2)}
                    </span>
                  </div>
                  <Slider
                    value={[editTemperature]}
                    min={0}
                    max={2}
                    step={0.05}
                    onValueChange={([v]) => setEditTemperature(v)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <Label className="text-xs">Max Tokens</Label>
                    <Input
                      type="number"
                      value={editMaxTokens}
                      onChange={(e) => setEditMaxTokens(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">API Key Ref</Label>
                    <Input
                      value={editApiKeyRef}
                      onChange={(e) => setEditApiKeyRef(e.target.value)}
                      placeholder="$Secret{...}"
                      className="mt-1 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Base URL</Label>
                    <Input
                      value={editBaseUrl}
                      onChange={(e) => setEditBaseUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-1 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs">System Prompt</Label>
                  <Textarea
                    value={editSystemPrompt}
                    onChange={(e) => setEditSystemPrompt(e.target.value)}
                    rows={6}
                    className="mt-1 font-mono text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs">Max Iterations</Label>
                    <Input
                      type="number"
                      min={1}
                      value={editMaxIterations}
                      onChange={(e) => setEditMaxIterations(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Timeout (ms)</Label>
                    <Input
                      type="number"
                      min={1000}
                      step={1000}
                      value={editTimeoutMs}
                      onChange={(e) => setEditTimeoutMs(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Run Agent Dialog */}
      <Dialog open={showRunDialog} onOpenChange={setShowRunDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Run {agentName}</DialogTitle>
            <DialogDescription>
              Execute <span className="font-mono">{agentTag}</span> in{' '}
              <span className="font-mono">{selectedEnv || 'selected env'}</span>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs">Execution Mode</Label>
              <div className="grid grid-cols-2 gap-2 mt-1.5">
                <button
                  type="button"
                  onClick={() => setRunMode('sync')}
                  className={cn(
                    'px-3 py-2 rounded-md border text-xs font-medium text-left transition-colors',
                    runMode === 'sync'
                      ? 'border-grey bg-grey text-white'
                      : 'border-grey-300 bg-white text-grey-700 hover:bg-grey-50',
                  )}
                >
                  <div>Run Now (Sync)</div>
                  <div className="text-[11px] opacity-75">Wait for full response</div>
                </button>
                <button
                  type="button"
                  onClick={() => setRunMode('dispatch')}
                  className={cn(
                    'px-3 py-2 rounded-md border text-xs font-medium text-left transition-colors',
                    runMode === 'dispatch'
                      ? 'border-grey bg-grey text-white'
                      : 'border-grey-300 bg-white text-grey-700 hover:bg-grey-50',
                  )}
                >
                  <div>Dispatch Async</div>
                  <div className="text-[11px] opacity-75">Queue as background job</div>
                </button>
              </div>
            </div>

            <div>
              <Label htmlFor="agent-run-input" className="text-xs">
                Prompt / Input <span className="text-red">*</span>
              </Label>
              <Textarea
                id="agent-run-input"
                value={runInput}
                onChange={(e) => setRunInput(e.target.value)}
                placeholder="Ask the agent to perform a task..."
                rows={4}
                className="mt-1.5 text-sm"
              />
            </div>

            <div>
              <Label htmlFor="agent-run-context" className="text-xs">
                Context JSON (optional)
              </Label>
              <Textarea
                id="agent-run-context"
                value={runContextJson}
                onChange={(e) => setRunContextJson(e.target.value)}
                placeholder='{"userId": "123"}'
                rows={2}
                className="mt-1.5 font-mono text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRunDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleRunAgent}
              disabled={isExecuting || !runInput.trim()}
            >
              {isExecuting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {runMode === 'sync' ? 'Running...' : 'Dispatching...'}
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  {runMode === 'sync' ? 'Run Agent' : 'Dispatch'}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Agent</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete <span className="font-mono font-medium">{agentTag}</span>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteAgent}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Delete Agent'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
