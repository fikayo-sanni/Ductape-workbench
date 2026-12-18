import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useAuth } from '@/store/useAuth';
import { fetchProductObservability } from '@/services/logsServices';

export type AssetCategoryKey =
  | 'apps'
  | 'databases'
  | 'storage'
  | 'sessions'
  | 'messageBrokers'
  | 'caches'
  | 'notifications'
  | 'jobs'
  | 'features'
  | 'intelligence'
  | 'resilience'
  | 'functions'
  | 'rateLimits';

const CATEGORY_COMPONENT_FILTER: Record<AssetCategoryKey, string> = {
  apps: 'app,action',
  databases: 'database,vector,graph',
  storage: 'storage',
  sessions: 'session',
  messageBrokers: 'message_broker',
  caches: 'cache',
  notifications: 'notification',
  jobs: 'job',
  features: 'feature',
  intelligence: 'agent,model',
  resilience: 'healthcheck,fallback,quota',
  functions: 'functions',
  rateLimits: 'rate_limit',
};

type WindowKey = '24h' | '7d' | '30d';

const WINDOWS: Array<{ id: WindowKey; label: string; days: number }> = [
  { id: '24h', label: '24h', days: 1 },
  { id: '7d', label: '7d', days: 7 },
  { id: '30d', label: '30d', days: 30 },
];

export interface AttentionRow {
  id: string;
  label: string;
  tag?: string;
  severity: 'bad' | 'warn';
  detail: string;
  metric: string;
}

interface CategoryPerformanceBannerProps {
  category: AssetCategoryKey;
  categoryLabel: string;
  productTag?: string;
  productEnvs?: Array<{ slug: string; env_name?: string; name?: string }>;
  resources?: Array<any>;
  onSelectTag?: (tag: string) => void;
  className?: string;
}

function formatLatency(ms?: number | null): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatDayLabel(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function CategoryPerformanceBanner({
  category,
  categoryLabel,
  productTag,
  productEnvs = [],
  resources = [],
  onSelectTag,
  className,
}: CategoryPerformanceBannerProps) {
  const { user, currentWorkspaceId } = useAuth();
  const [windowKey, setWindowKey] = useState<WindowKey>('7d');
  const [envFilter, setEnvFilter] = useState<string>('all');

  const componentFilter = CATEGORY_COMPONENT_FILTER[category];

  const { startDate, endDate } = useMemo(() => {
    const win = WINDOWS.find((w) => w.id === windowKey) ?? WINDOWS[1];
    const end = new Date();
    const start = new Date(end.getTime() - win.days * 24 * 60 * 60 * 1000);
    return {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    };
  }, [windowKey]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      'category-performance',
      currentWorkspaceId,
      productTag,
      category,
      envFilter,
      windowKey,
    ],
    queryFn: () =>
      fetchProductObservability(
        currentWorkspaceId || '',
        user?._id || '',
        user?.public_key || '',
        productTag || '',
        {
          component: componentFilter,
          env: envFilter === 'all' ? undefined : envFilter,
          start_date: startDate,
          end_date: endDate,
          limit: 100,
        },
      ),
    enabled: Boolean(currentWorkspaceId && user?._id && productTag),
    staleTime: 60_000,
  });

  const summary = data?.summary || {};
  const totalCalls = Number(summary.total ?? 0);
  const totalFailures = Number(summary.failures ?? 0);
  const errorRate =
    typeof summary.errorRatePercent === 'number'
      ? summary.errorRatePercent
      : totalCalls > 0
        ? Math.round((totalFailures / totalCalls) * 1000) / 10
        : 0;
  const p95LatencyMs =
    typeof summary.p95LatencyMs === 'number' ? summary.p95LatencyMs : null;

  const chartData = useMemo(() => {
    const raw: any[] = Array.isArray(data?.timeline) ? data.timeline : [];
    return raw.map((point) => ({
      label: formatDayLabel(String(point.date || '')),
      successful: Number(point.successful ?? 0),
      failures: Number(point.failures ?? 0),
    }));
  }, [data?.timeline]);

  const attentionRows = useMemo<AttentionRow[]>(() => {
    const rows: AttentionRow[] = [];
    const seen = new Set<string>();

    // 1. Telemetry-derived alerts from operations (failing or slow)
    const operations: any[] = Array.isArray(data?.operations) ? data.operations : [];
    for (const op of operations) {
      const name = String(op.operation || op.parent_tag || op.type || 'Unknown');
      const calls = Number(op.calls ?? 0);
      const failures = Number(op.failures ?? 0);
      const rate =
        typeof op.errorRatePercent === 'number'
          ? op.errorRatePercent
          : calls > 0
            ? (failures / calls) * 100
            : 0;
      const avgMs = Number(op.averageLatencyMs ?? 0);

      if (failures > 0) {
        const key = `fail:${name}`;
        if (!seen.has(key)) {
          seen.add(key);
          rows.push({
            id: key,
            label: name,
            tag: name.split(':')[0],
            severity: rate >= 10 || failures >= 5 ? 'bad' : 'warn',
            detail: `${failures} failure${failures === 1 ? '' : 's'} of ${calls} call${calls === 1 ? '' : 's'}`,
            metric: `${rate.toFixed(1)}% err`,
          });
        }
      } else if (avgMs >= 1500 && calls >= 2) {
        const key = `slow:${name}`;
        if (!seen.has(key)) {
          seen.add(key);
          rows.push({
            id: key,
            label: name,
            tag: name.split(':')[0],
            severity: avgMs >= 4000 ? 'bad' : 'warn',
            detail: `High average latency across ${calls} calls`,
            metric: formatLatency(avgMs),
          });
        }
      }
    }

    // 2. Resource-level health/configuration alerts (e.g. down healthchecks, failed provisioning)
    for (const item of resources) {
      const tag = String(item?.tag || item?.app_tag || '');
      const label = String(item?.name || item?.app_name || tag || 'Resource');
      if (!tag) continue;

      if (
        item?.status === 'down' ||
        item?.status === 'unhealthy' ||
        item?.provisionStatus === 'failed'
      ) {
        const key = `status:${tag}`;
        if (!seen.has(key)) {
          seen.add(key);
          rows.push({
            id: key,
            label,
            tag,
            severity: 'bad',
            detail:
              item.provisionStatus === 'failed'
                ? 'Provisioning failed'
                : `Reported ${item.status}`,
            metric: item.provisionStatus === 'failed' ? 'failed' : String(item.status),
          });
        }
      } else if (
        Array.isArray(item?.envs) &&
        productEnvs.length > 0 &&
        item.envs.length === 0 &&
        ['databases', 'storage', 'messageBrokers', 'notifications', 'intelligence'].includes(
          category,
        )
      ) {
        const key = `noenv:${tag}`;
        if (!seen.has(key)) {
          seen.add(key);
          rows.push({
            id: key,
            label,
            tag,
            severity: 'warn',
            detail: 'No environments configured yet',
            metric: '0 envs',
          });
        }
      }
    }

    return rows
      .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'bad' ? -1 : 1))
      .slice(0, 6);
  }, [data?.operations, resources, productEnvs.length, category]);

  if (!productTag) return null;

  return (
    <section
      aria-label={`${categoryLabel} performance summary`}
      className={cn(
        'rounded-xl border border-grey-400 bg-white dark:bg-background p-4 shadow-sm space-y-3',
        className,
      )}
    >
      {/* Top strip: KPIs + window & env controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-grey">
              {categoryLabel} performance
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1 text-grey-600">
              <span className="font-semibold tabular-nums text-grey">
                {totalCalls.toLocaleString()}
              </span>{' '}
              calls
            </span>
            <span className="text-grey-300">|</span>
            <span
              className={cn(
                'inline-flex items-center gap-1',
                errorRate > 5 ? 'text-red font-medium' : 'text-grey-600',
              )}
            >
              <span className="font-semibold tabular-nums">
                {errorRate.toFixed(1)}%
              </span>{' '}
              error rate
            </span>
            <span className="text-grey-300">|</span>
            <span className="inline-flex items-center gap-1 text-grey-600">
              <Clock className="h-3 w-3" />
              p95{' '}
              <span className="font-semibold tabular-nums text-grey">
                {formatLatency(p95LatencyMs)}
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {productEnvs.length > 0 && (
            <Select value={envFilter} onValueChange={setEnvFilter}>
              <SelectTrigger className="h-7 w-28 text-xs">
                <SelectValue placeholder="All envs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All envs</SelectItem>
                {productEnvs.map((env) => (
                  <SelectItem key={env.slug} value={env.slug}>
                    {env.env_name || env.name || env.slug}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <div className="flex items-center rounded-md border border-grey-400 bg-grey-100 p-0.5">
            {WINDOWS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setWindowKey(w.id)}
                className={cn(
                  'px-2 py-0.5 text-[11px] font-medium rounded transition-colors',
                  windowKey === w.id
                    ? 'bg-white text-grey shadow-sm'
                    : 'text-grey-600 hover:text-grey',
                )}
              >
                {w.label}
              </button>
            ))}
          </div>

          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => refetch()}
            disabled={isFetching}
            title="Refresh metrics"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {/* 2-column body: Performance chart + Needs attention */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Chart */}
        <div className="lg:col-span-7 rounded-lg border border-grey-400 bg-white p-3">
          {isLoading ? (
            <div className="h-40 flex items-center justify-center text-xs text-grey-600">
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Loading {categoryLabel.toLowerCase()} metrics...
            </div>
          ) : chartData.length === 0 || totalCalls === 0 ? (
            <div className="h-40 flex flex-col items-center justify-center text-center text-xs text-grey-600">
              <Activity className="h-5 w-5 text-grey-400 mb-1.5" />
              <p className="font-medium text-grey">No traffic in the last {windowKey}</p>
              <p className="text-[11px] text-grey-500 mt-0.5">
                Activity for {categoryLabel.toLowerCase()} will appear here as requests run.
              </p>
            </div>
          ) : (
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 6, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#6b7280' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6b7280' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 8,
                      border: '1px solid #e5e7eb',
                      backgroundColor: '#ffffff',
                    }}
                  />
                  <Bar
                    dataKey="successful"
                    name="Successful"
                    stackId="a"
                    fill="#22c55e"
                    radius={[0, 0, 2, 2]}
                  />
                  <Bar
                    dataKey="failures"
                    name="Failures"
                    stackId="a"
                    fill="#ef4444"
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Right: Needs Attention */}
        <div className="lg:col-span-5 rounded-lg border border-grey-400 bg-white p-3 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-grey flex items-center gap-1.5">
              <AlertTriangle
                className={cn(
                  'h-3.5 w-3.5',
                  isLoading
                    ? 'text-grey-600'
                    : attentionRows.length > 0
                      ? 'text-orange'
                      : 'text-green',
                )}
              />
              Needs attention
            </span>
            {!isLoading && attentionRows.length > 0 && (
              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-orange/15 text-orange">
                {attentionRows.length}
              </span>
            )}
          </div>

          {isLoading ? (
            <div className="flex-1 flex items-center justify-center py-6 text-xs text-grey-600">
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Checking {categoryLabel.toLowerCase()}...
            </div>
          ) : attentionRows.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 text-xs text-grey-600">
              <CheckCircle2 className="h-5 w-5 text-green mb-1.5" />
              <p className="font-medium text-grey">All {categoryLabel.toLowerCase()} look healthy</p>
              <p className="text-[11px] text-grey-500 mt-0.5">
                No elevated errors or slow outliers detected.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5 overflow-y-auto max-h-36 pr-0.5">
              {attentionRows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => row.tag && onSelectTag?.(row.tag)}
                    className={cn(
                      'w-full text-left rounded-md border px-2.5 py-1.5 transition-colors flex items-center justify-between gap-2',
                      row.severity === 'bad'
                        ? 'border-red/30 bg-red/5 hover:bg-red/10'
                        : 'border-orange/30 bg-orange/5 hover:bg-orange/10',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-grey truncate">
                        {row.label}
                      </p>
                      <p className="text-[11px] text-grey-600 truncate">
                        {row.detail}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 text-[11px] font-mono font-medium px-1.5 py-0.5 rounded',
                        row.severity === 'bad'
                          ? 'bg-red/10 text-red'
                          : 'bg-orange/10 text-orange',
                      )}
                    >
                      {row.metric}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

export default CategoryPerformanceBanner;
