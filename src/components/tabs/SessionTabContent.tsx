import { useEffect, useState } from 'react';
import { KeyRound, Clock, Tag, FileJson, Code, Activity, Server, ArrowRight, Users } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { MarkdownViewer } from '@/components/ui/markdown-editor';
import CodeSidebar from '@/components/CodeSidebar';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { useAuth } from '@/store/useAuth';
import { cn } from '@/lib/utils';
import sessionUsersService from '@/services/sessionUsersService';
import payloadGenerationService from '@/services/payloadGenerationService';
import { useSDKProxy } from '@/services/sdkProxy';
import AssetMetadataEditor from '@/components/assets/AssetMetadataEditor';

interface SessionTabContentProps {
  session: any;
}

// Component to fetch and display session metrics for a specific environment
function SessionEnvMetrics({ productTag, sessionTag, env }: { productTag: string; sessionTag: string; env: string }) {
  const { user, currentWorkspaceId } = useAuth();

  const { data: dashboardData, isLoading } = useQuery({
    queryKey: ['session-env-metrics', productTag, sessionTag, env],
    queryFn: () => {
      if (!currentWorkspaceId || !user?._id || !user?.public_key) {
        throw new Error('Missing auth parameters');
      }
      return sessionUsersService.fetchSessionDashboard(
        currentWorkspaceId,
        user._id,
        user.public_key,
        {
          product_tag: productTag,
          session_tag: sessionTag,
          env,
        }
      );
    },
    enabled: !!productTag && !!sessionTag && !!env && !!currentWorkspaceId && !!user?._id && !!user?.public_key,
  });

  if (isLoading) {
    return (
      <div className="grid grid-cols-3 gap-4 mt-4 p-4 bg-grey-50 rounded-lg border border-grey-400">
        <div>
          <p className="text-xs text-grey-600 mb-1">Active Users</p>
          <p className="text-lg font-semibold text-grey-600">...</p>
        </div>
        <div>
          <p className="text-xs text-grey-600 mb-1">Inactive Users</p>
          <p className="text-lg font-semibold text-grey-600">...</p>
        </div>
        <div>
          <p className="text-xs text-grey-600 mb-1">Expired Users</p>
          <p className="text-lg font-semibold text-grey-600">...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-4 mt-4 p-4 bg-grey-50 rounded-lg border border-grey-400">
      <div>
        <p className="text-xs text-grey-600 mb-1">Active Users</p>
        <p className="text-lg font-semibold text-green">{dashboardData?.activeUsers || 0}</p>
      </div>
      <div>
        <p className="text-xs text-grey-600 mb-1">Inactive Users</p>
        <p className="text-lg font-semibold text-orange-500">{dashboardData?.inactiveUsers || 0}</p>
      </div>
      <div>
        <p className="text-xs text-grey-600 mb-1">Expired Users</p>
        <p className="text-lg font-semibold text-red">{dashboardData?.expiredUsers || 0}</p>
      </div>
    </div>
  );
}

export default function SessionTabContent({ session }: SessionTabContentProps) {
  const [showCodeSidebar, setShowCodeSidebar] = useState(false);
  const [generatedPayloadsByEnv, setGeneratedPayloadsByEnv] = useState<
    Record<string, Record<string, Record<string, unknown>>>
  >({});
  const { openTab } = useWorkbenchStore();
  const { user, currentWorkspaceId } = useAuth();
  const queryClient = useQueryClient();
  const sdkProxy = useSDKProxy(
    session?.productTag && user?._id
      ? {
          workspace_id: currentWorkspaceId || '',
          user_id: user._id || '',
          token: user.auth_token || '',
          public_key: user.public_key || '',
        }
      : null,
  );

  // Show error if session data is incomplete and can't be fetched
  if (!session?.name && !session?.tag) {
    return (
      <div className="h-full flex items-center justify-center bg-grey-100">
        <div className="text-center">
          <KeyRound className="h-12 w-12 text-grey-600 mx-auto mb-3" />
          <p className="text-grey-600 mb-2">Incomplete session data</p>
          <p className="text-grey-600 text-sm mb-4">
            This tab was restored from an older session with incomplete data.
          </p>
          <p className="text-grey-600 text-sm">
            Please close this tab and reopen the session from your product to reload it.
          </p>
        </div>
      </div>
    );
  }

  // Early return if session is not provided
  if (!session) {
    return (
      <div className="h-full flex items-center justify-center bg-grey-100 p-6">
        <div className="text-center text-grey-600 max-w-md">
          <p className="text-lg mb-2">Session data not available</p>
          <p className="text-sm">Unable to load session information</p>
        </div>
      </div>
    );
  }

  // Extract product info for header
  const product = session.productName && session.productTag ? {
    name: session.productName,
    tag: session.productTag,
    logo: session.productLogo,
  } : null;

  const formatDuration = (value: number, period: string) => {
    return `${value} ${period}`;
  };

  const formatSchema = (schema: any) => {
    if (typeof schema === 'string') {
      try {
        return JSON.stringify(JSON.parse(schema), null, 2);
      } catch {
        return schema;
      }
    }
    return JSON.stringify(schema, null, 2);
  };

  const handleViewActivity = () => {
    openTab({
      id: `session-activity-${session._id}-${Date.now()}`,
      type: 'session-activity' as any,
      title: `${session.name} - Activity`,
      itemId: session._id,
      data: {
        session,
        sessionTag: session.tag,
        productTag: session.productTag,
        productName: session.productName,
      },
    });
  };

  const handleViewSessionEnv = (env: any) => {
    openTab({
      id: `session-explorer-${session.tag}-${env.slug}`,
      type: 'session-activity',
      title: `${session.name} (${env.slug})`,
      itemId: `${session.tag}-${env.slug}`,
      data: {
        session: {
          ...session,
          env: env,
        },
        sessionTag: session.tag,
        productTag: session.productTag,
        productName: session.productName,
      },
    });
  };

  const getEnvBadgeStyle = (env: string) => {
    switch (env) {
      case 'production':
        return 'bg-green/10 text-green border-green/20';
      case 'staging':
        return 'bg-orange-500/10 text-orange-500 border-orange-500/20';
      case 'development':
        return 'bg-blue/10 text-blue border-blue/20';
      default:
        return 'bg-grey-400/10 text-grey border-grey-400/20';
    }
  };

  useEffect(() => {
    const loadPayloadTemplates = async () => {
      if (!showCodeSidebar) return;
      if (!session?.productTag || !session?.tag) return;
      if (!currentWorkspaceId || !user?._id || !user?.public_key) return;

      const envs = (session.productEnvironments || []).map((e: any) => e.slug);
      if (!envs.length) return;

      const methods = ['start', 'verify', 'refresh'];
      const nextState: Record<string, Record<string, Record<string, unknown>>> = {};

      await Promise.all(
        envs.map(async (envSlug: string) => {
          nextState[envSlug] = {};
          await Promise.all(
            methods.map(async (method) => {
              try {
                const result = await payloadGenerationService.generateExecutablePayload({
                  workspace_id: currentWorkspaceId,
                  user_id: user._id,
                  public_key: user.public_key,
                  product_tag: session.productTag,
                  env_slug: envSlug,
                  operation_family: 'session',
                  method,
                  targets: {
                    session_tag: session.tag,
                  },
                  schema_mode: 'best_effort',
                });
                nextState[envSlug][method] = result.payload || {};
              } catch {
                nextState[envSlug][method] = {};
              }
            }),
          );
        }),
      );

      setGeneratedPayloadsByEnv(nextState);
    };

    loadPayloadTemplates();
  }, [showCodeSidebar, session?.productTag, session?.tag, session?.productEnvironments, currentWorkspaceId, user?._id, user?.public_key]);

  const buildDynamicSessionCode = (
    language: string,
    sdkMethod: string,
    payloadTemplate: Record<string, unknown> | undefined,
  ): string | null => {
    if (!payloadTemplate || !Object.keys(payloadTemplate).length) return null;
    const inputPayload = (payloadTemplate.input as Record<string, unknown>) || {};
    const inputJson = JSON.stringify(inputPayload, null, 2);

    if (language === 'typescript' || language === 'javascript') {
      return `const result = await ductape.sessions.${sdkMethod}(${inputJson});

console.log('Result:', result);`;
    }

    if (language === 'python') {
      return `result = ductape.sessions.${sdkMethod}(${inputJson.replace(/"([^"]+)":/g, "'$1':")})
print('Result:', result)`;
    }

    return null;
  };

  // Generate SDK code examples for session management
  const generateCodeSections = (language: string, env: string = 'production') => {
    if (!session) return [];

    const productTag = session.productTag || 'your_product_tag';
    const sessionTag = session.tag;
    const selector = session.selector || 'user_id';

    // Parse schema to get sample data structure
    let schemaSample = {};
    try {
      const schema = typeof session.schema === 'string' ? JSON.parse(session.schema) : session.schema;
      if (schema && typeof schema === 'object') {
        schemaSample = schema;
      }
    } catch (e) {
      // Use default if schema parsing fails
      schemaSample = { [selector]: 'user_123' };
    }

    const sections: Array<{ title: string; code: string }> = [];
    const dynamicTemplates = generatedPayloadsByEnv[env] || {};

    if (language === 'typescript') {
      sections.push({
        title: 'Initialize SDK',
        code: `import { Ductape } from '@ductape/sdk';

const ductape = new Ductape({
  workspace_id: 'your_workspace_id',
  user_id: 'your_user_id',
  token: 'your_auth_token',
  public_key: 'your_public_key'
});

// Initialize product
await ductape.product.init('${productTag}');`,
      });

      sections.push({
        title: 'Create Session',
        code: buildDynamicSessionCode(language, 'start', dynamicTemplates.start) || `// Create a new session for a user
const sessionData = ${JSON.stringify(schemaSample, null, 2)};

const result = await ductape.sessions.create({
  product: '${productTag}',
  env: '${env}',
  tag: '${sessionTag}',
  data: sessionData
});

console.log('Session created:', result);
// Returns: { token, refreshToken, ...sessionData }`,
      });

      sections.push({
        title: 'Validate Session',
        code: buildDynamicSessionCode(language, 'verify', dynamicTemplates.verify) || `// Validate and decrypt session data using token
const sessionData = await ductape.sessions.get({
  product: '${productTag}',
  env: '${env}',
  tag: '${sessionTag}',
  token: 'session_token_here'
});

console.log('Session data:', sessionData);`,
      });

      sections.push({
        title: 'Refresh Session',
        code: buildDynamicSessionCode(language, 'refresh', dynamicTemplates.refresh) || `// Refresh an expired session using refresh token
const refreshedSession = await ductape.sessions.refresh({
  product: '${productTag}',
  env: '${env}',
  tag: '${sessionTag}',
  refreshToken: 'refresh_token_here'
});

console.log('Session refreshed:', refreshedSession);
// Returns: { token: string, refreshToken: string }`,
      });
    } else if (language === 'javascript') {
      sections.push({
        title: 'Initialize SDK',
        code: `const { Ductape } = require('@ductape/sdk');

const ductape = new Ductape({
  workspace_id: 'your_workspace_id',
  user_id: 'your_user_id',
  token: 'your_auth_token',
  public_key: 'your_public_key'
});

// Initialize product
await ductape.product.init('${productTag}');`,
      });

      sections.push({
        title: 'Create Session',
        code: `// Create a new session for a user
const sessionData = ${JSON.stringify(schemaSample, null, 2)};

const result = await ductape.sessions.create({
  product: '${productTag}',
  env: '${env}',
  tag: '${sessionTag}',
  data: sessionData
});

console.log('Session created:', result);
// Returns: { token, refreshToken, ...sessionData }`,
      });

      sections.push({
        title: 'Validate Session',
        code: `// Validate and decrypt session data using token
const sessionData = await ductape.sessions.get({
  product: '${productTag}',
  env: '${env}',
  tag: '${sessionTag}',
  token: 'session_token_here'
});

console.log('Session data:', sessionData);`,
      });

      sections.push({
        title: 'Refresh Session',
        code: `// Refresh an expired session using refresh token
const refreshedSession = await ductape.sessions.refresh({
  product: '${productTag}',
  env: '${env}',
  tag: '${sessionTag}',
  refreshToken: 'refresh_token_here'
});

console.log('Session refreshed:', refreshedSession);
// Returns: { token, refreshToken }`,
      });
    } else if (language === 'python') {
      sections.push({
        title: 'Initialize SDK',
        code: `from ductape import Ductape

ductape = Ductape(
    workspace_id='your_workspace_id',
    user_id='your_user_id',
    token='your_auth_token',
    public_key='your_public_key'
)

# Initialize product
ductape.product.init('${productTag}')`,
      });

      sections.push({
        title: 'Create Session',
        code: `# Create a new session for a user
session_data = ${JSON.stringify(schemaSample, null, 2).replace(/"([^"]+)":/g, "'$1':")}

result = ductape.sessions.create({
    'product': '${productTag}',
    'env': '${env}',
    'tag': '${sessionTag}',
    'data': session_data
})

print('Session created:', result)
# Returns: { 'token': '...', 'refreshToken': '...', ...sessionData }`,
      });

      sections.push({
        title: 'Validate Session',
        code: `# Validate and decrypt session data using token
session_data = ductape.sessions.get({
    'product': '${productTag}',
    'env': '${env}',
    'tag': '${sessionTag}',
    'token': 'session_token_here'
})

print('Session data:', session_data)`,
      });

      sections.push({
        title: 'Refresh Session',
        code: `# Refresh an expired session using refresh token
refreshed_session = ductape.sessions.refresh({
    'product': '${productTag}',
    'env': '${env}',
    'tag': '${sessionTag}',
    'refreshToken': 'refresh_token_here'
})

print('Session refreshed:', refreshed_session)
# Returns: { 'token': '...', 'refreshToken': '...' }`,
      });
    }

    return sections;
  };

  return (
    <div className="h-full overflow-auto bg-grey-100 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Product Context Header */}
        {product && (
          <div className="bg-white rounded-xl border border-grey-400 p-4 shadow-sm sm:p-5">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-lg bg-primary flex items-center justify-center text-white text-xl font-semibold flex-shrink-0">
                {product.logo ? (
                  <img
                    src={product.logo}
                    alt={product.name}
                    className="w-full h-full rounded-lg object-cover"
                  />
                ) : (
                  product.name?.split(' ').map((word: string) => word[0]).join('').toUpperCase().slice(0, 2)
                )}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <h2 className="text-xl font-bold text-grey">Session for {product.name}</h2>
                  <span className="px-2 py-1 bg-primary/20 text-primary text-xs font-medium rounded">
                    {product.tag}
                  </span>
                </div>
                <p className="text-sm text-grey-600">
                  This session is connected to your product for user authentication
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
              <KeyRound className="h-6 w-6 text-blue-500" />
            </div>
            <div className="flex-1">
              <h1 className="text-2xl font-bold text-grey mb-2">{session?.name}</h1>
              <div className="flex items-center gap-3 mb-3">
                <span className="text-sm text-grey-600">Tag: <span className="font-mono">{session?.tag}</span></span>
                {session?.expiry !== undefined && session?.period && (
                  <span className="px-2 py-1 rounded text-xs font-medium bg-blue-500/10 text-blue-600 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDuration(session?.expiry, session?.period)}
                  </span>
                )}
                {session?.selector && (
                  <span className="px-2 py-1 rounded text-xs font-medium bg-grey-100 text-grey-600">
                    Selector: {session?.selector}
                  </span>
                )}
              </div>
              {session?.description && (
                <p className="text-sm text-grey-600">{session?.description}</p>
              )}
            </div>
          </div>
          {sdkProxy && session?.productTag && session?.tag && (
            <div className="mt-4 pt-4 border-t border-grey-200">
              <AssetMetadataEditor
                title="Edit Session"
                triggerLabel="Edit session"
                fields={[
                  { key: 'name', label: 'Name', type: 'text', required: true },
                  { key: 'selector', label: 'User Identifier Selector', type: 'text', placeholder: 'e.g., user.id' },
                  { key: 'expiry', label: 'Expiry', type: 'number', required: true },
                  {
                    key: 'period',
                    label: 'Period',
                    type: 'select',
                    options: [
                      { value: 'seconds', label: 'Seconds' },
                      { value: 'minutes', label: 'Minutes' },
                      { value: 'hours', label: 'Hours' },
                      { value: 'days', label: 'Days' },
                    ],
                  },
                  { key: 'description', label: 'Description', type: 'textarea' },
                ]}
                initialValues={{
                  name: session.name,
                  selector: session.selector,
                  expiry: session.expiry,
                  period: session.period || 'hours',
                  description: session.description,
                }}
                onSave={async (values) => {
                  await sdkProxy.sessions.update(session.productTag, session.tag, values);
                  await queryClient.invalidateQueries({ queryKey: ['product'] });
                  await queryClient.invalidateQueries({ queryKey: ['products'] });
                }}
              />
            </div>
          )}
        </div>

        {/* Session Environments */}
        {session?.envs && session.envs.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-grey">Environment Sessions</h2>
            {session.envs.map((env: any, index: number) => (
              <div key={index} className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Server className="h-5 w-5 text-primary" />
                    <h3 className="text-base font-semibold text-grey">{env.slug}</h3>
                  </div>
                  <Button
                    onClick={() => handleViewSessionEnv(env)}
                    className="gap-2"
                    size="sm"
                  >
                    <Users className="h-4 w-4" />
                    View Sessions
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>

                {env.description && (
                  <p className="text-sm text-grey-600 mb-3">{env.description}</p>
                )}

                {/* Session Metrics */}
                <SessionEnvMetrics
                  productTag={session.productTag}
                  sessionTag={session.tag}
                  env={env.slug}
                />
              </div>
            ))}
          </div>
        )}

        {/* Session Configuration */}
        <div className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-grey">Session Configuration</h2>
            <div className="flex gap-2">
              <Button
                onClick={() => setShowCodeSidebar(true)}
                variant="outline"
                size="sm"
                className="gap-2"
              >
                <Code className="h-4 w-4" />
                <span>View Code</span>
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            {/* Session Name */}
            <div>
              <Label className="text-sm font-semibold text-grey">Session Name</Label>
              <Input
                value={session?.name || ''}
                readOnly
                className="mt-2"
              />
            </div>

            {/* Session Tag */}
            <div>
              <Label className="text-sm font-semibold text-grey">Tag</Label>
              <Input
                value={session?.tag || ''}
                readOnly
                className="mt-2 font-mono"
              />
            </div>

            {/* Expiry and Period */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-semibold text-grey">Expiry Duration</Label>
                <Input
                  value={session?.expiry || 0}
                  readOnly
                  className="mt-2"
                />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Time Period</Label>
                <Input
                  value={session?.period || ''}
                  readOnly
                  className="mt-2"
                />
              </div>
            </div>
            <p className="text-xs text-grey-600">
              Session will expire after {formatDuration(session?.expiry || 0, session?.period || 'MINUTES')}
            </p>

            {/* Selector */}
            <div>
              <Label className="text-sm font-semibold text-grey">Selector</Label>
              <Input
                value={session?.selector || ''}
                readOnly
                className="mt-2"
              />
              <p className="text-xs text-grey-600 mt-1">
                Field used to uniquely identify the session
              </p>
            </div>

            {/* Schema */}
            <div>
              <Label className="text-sm font-semibold text-grey flex items-center gap-2">
                <FileJson className="h-4 w-4" />
                Schema (JSON)
              </Label>
              <textarea
                value={formatSchema(session?.schema || {})}
                readOnly
                className="mt-2 w-full min-h-[200px] px-3 py-2 text-sm text-grey rounded-md border border-grey-400 bg-white resize-none font-mono"
              />
              <p className="text-xs text-grey-600 mt-1">
                JSON schema defining the session data structure
              </p>
            </div>

            {/* Description */}
            {session?.description && (
              <div>
                <Label className="text-sm font-semibold text-grey">Description</Label>
                <div className="mt-2 p-3 rounded-md border border-grey-400 bg-white">
                  <MarkdownViewer content={session?.description} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Session Behavior Info */}
        <div className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-grey mb-4">How Sessions Work</h2>
          <div className="space-y-3 text-sm text-grey-600">
            <div className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                1
              </span>
              <div>
                <p className="font-semibold text-grey">Session Creation</p>
                <p className="text-xs">A session is created when a user authenticates, storing session data according to your schema</p>
              </div>
            </div>
            <div className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                2
              </span>
              <div>
                <p className="font-semibold text-grey">Session Validation</p>
                <p className="text-xs">The selector field is used to uniquely identify and validate active sessions</p>
              </div>
            </div>
            <div className="flex gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                3
              </span>
              <div>
                <p className="font-semibold text-grey">Session Expiry</p>
                <p className="text-xs">Sessions automatically expire after {formatDuration(session?.expiry || 0, session?.period || 'MINUTES')}, requiring re-authentication</p>
              </div>
            </div>
          </div>
        </div>

        {/* Security Benefits */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-grey-400 p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <KeyRound className="h-5 w-5 text-blue-500" />
              <h3 className="text-sm font-semibold text-grey">Secure Authentication</h3>
            </div>
            <p className="text-xs text-grey-600">
              Sessions provide secure token-based authentication for your users
            </p>
          </div>

          <div className="bg-white rounded-xl border border-grey-400 p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="h-5 w-5 text-orange-500" />
              <h3 className="text-sm font-semibold text-grey">Automatic Expiry</h3>
            </div>
            <p className="text-xs text-grey-600">
              Sessions automatically expire after the configured duration for security
            </p>
          </div>

          <div className="bg-white rounded-xl border border-grey-400 p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <FileJson className="h-5 w-5 text-green" />
              <h3 className="text-sm font-semibold text-grey">Flexible Schema</h3>
            </div>
            <p className="text-xs text-grey-600">
              Define custom session data structures based on your application needs
            </p>
          </div>
        </div>

        {/* Info Box */}
        <div className="bg-blue-500/5 border border-blue-500/20 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-grey mb-2">ℹ️ About Sessions</h3>
          <p className="text-xs text-grey-600">
            Sessions manage user authentication state with configurable expiry periods. The selector field uniquely identifies sessions, while the schema defines what data is stored in each session?. Shorter expiry periods provide better security but may require more frequent re-authentication.
          </p>
        </div>
      </div>

      {/* Code Sidebar */}
      {showCodeSidebar && (
        <CodeSidebar
          title={session.name}
          subtitle={`Manage user sessions using the ${session.tag} session`}
          tag={session.tag}
          onClose={() => setShowCodeSidebar(false)}
          generateCodeSections={generateCodeSections}
          environments={session.productEnvironments || []}
        />
      )}
    </div>
  );
}

