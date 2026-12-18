import { Database, Server, Link, Copy, Check, Eye, EyeOff, Table as TableIcon, GitBranch, Zap, Loader2, CheckCircle, ArrowRight, Plus, Pencil } from 'lucide-react';
import { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { connectDuctapeWorkspace } from '@/helpers/ductape';
import { useDatabaseProxy } from '@/services/databaseProxy';
import { useSDKProxy } from '@/services/sdkProxy';
import AssetMetadataEditor from '@/components/assets/AssetMetadataEditor';
import { useAuth } from '@/store/useAuth';
import { useWorkbenchStore } from '@/stores/workbench-store';
import AssetEnvEditorForm from '@/components/assets/AssetEnvEditorForm';
import { normalizeProductEnvs, getUnconfiguredEnvs } from '@/utils/assetEnvironments';

interface DatabaseTabContentProps {
  database: any;
}

export default function DatabaseTabContent({ database }: DatabaseTabContentProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showConnections, setShowConnections] = useState<Record<number, boolean>>({});
  const [isAddingEnv, setIsAddingEnv] = useState(false);
  const [editingEnvSlug, setEditingEnvSlug] = useState<string | null>(null);
  const { user, currentWorkspaceId } = useAuth();
  const { openTab } = useWorkbenchStore();
  const queryClient = useQueryClient();

  const proxyConfig = useMemo(() => {
    if (!currentWorkspaceId || !user?._id || !user?.auth_token || !user?.public_key) {
      return null;
    }
    return {
      workspace_id: currentWorkspaceId,
      user_id: user._id,
      token: user.auth_token,
      public_key: user.public_key,
    };
  }, [currentWorkspaceId, user?._id, user?.auth_token, user?.public_key]);

  const databaseProxy = useDatabaseProxy(proxyConfig);
  const sdkProxy = useSDKProxy(proxyConfig);

  // Initialize SDK using memoized value
  const ductape = useMemo(() => {
    if (!currentWorkspaceId || !user?._id || !user?.auth_token || !user?.public_key) {
      return null;
    }
    return connectDuctapeWorkspace({
      workspace_id: currentWorkspaceId,
      user_id: user._id,
      token: user.auth_token,
      public_key: user.public_key,
    });
  }, [currentWorkspaceId, user?._id, user?.auth_token, user?.public_key]);

  // Fetch database details from SDK
  const { data: databaseData, isLoading } = useQuery({
    queryKey: ['database', database?.tag],
    queryFn: async () => {
      if (!ductape || !database?.tag || !database?.productTag) {
        return database;
      }

      const result = await ductape.databases.fetch(database.productTag, database.tag);
      return result;
    },
    enabled: !!ductape && !!database?.tag && !!database?.productTag,
  });

  // Fetch all product environments so unconfigured envs can be added later
  const { data: productEnvsRaw } = useQuery({
    queryKey: ['product-envs', database?.productTag],
    queryFn: async () => {
      if (!sdkProxy || !database?.productTag) return [];
      return sdkProxy.product.environments.list(database.productTag);
    },
    enabled: !!sdkProxy && !!database?.productTag,
  });

  const displayData = databaseData || database;
  const productEnvs = useMemo(
    () => normalizeProductEnvs(productEnvsRaw ?? database?.productEnvs),
    [productEnvsRaw, database?.productEnvs],
  );
  const unconfiguredEnvs = useMemo(
    () => getUnconfiguredEnvs(productEnvs, displayData?.envs),
    [productEnvs, displayData?.envs],
  );

  const { mutateAsync: saveEnv, isPending: isSavingEnv } = useMutation({
    mutationFn: async (envPayload: Record<string, any>) => {
      if (!databaseProxy || !database?.productTag || !displayData?.tag) {
        throw new Error('Database proxy not initialized');
      }
      await databaseProxy.databases.update(database.productTag, displayData.tag, {
        envs: [envPayload],
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['database', database?.tag] });
      queryClient.invalidateQueries({ queryKey: ['databases'] });
      setIsAddingEnv(false);
      setEditingEnvSlug(null);
      toast.success('Database environment saved');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to update database environment');
    },
  });

  // Extract product info for header
  const product = database?.productName && database?.productTag ? {
    name: database.productName,
    tag: database.productTag,
    logo: database.productLogo,
  } : null;

  // Show loader only when actually loading
  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-grey-100">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
          <p className="text-sm text-grey-600">Loading database details...</p>
        </div>
      </div>
    );
  }

  // Show error if database data is incomplete and can't be fetched
  if (!database?.name && !database?.tag) {
    return (
      <div className="h-full flex items-center justify-center bg-grey-100">
        <div className="text-center">
          <Database className="h-12 w-12 text-grey-600 mx-auto mb-3" />
          <p className="text-grey-600 mb-2">Incomplete database data</p>
          <p className="text-grey-600 text-sm mb-4">
            This tab was restored from an older session with incomplete data.
          </p>
          <p className="text-grey-600 text-sm">
            Please close this tab and reopen the database from your product to reload it.
          </p>
        </div>
      </div>
    );
  }

  if (!displayData) {
    return (
      <div className="h-full flex items-center justify-center bg-grey-100">
        <div className="text-center">
          <Database className="h-12 w-12 text-grey-600 mx-auto mb-3" />
          <p className="text-grey-600">Database not found</p>
        </div>
      </div>
    );
  }

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success('Copied to clipboard');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const toggleShowConnection = (index: number) => {
    setShowConnections(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const handleViewDatabase = (env: any) => {
    openTab({
      id: `db-explorer-${displayData.tag}-${env.slug}`,
      type: 'database',
      title: `${displayData.name} (${env.slug})`,
      itemId: `${displayData.tag}-${env.slug}`,
      data: {
        database: {
          name: displayData.name,
          tag: displayData.tag,
          type: displayData.type,
          env: env,
          productTag: database?.productTag,
          productName: database?.productName,
          productPublicKey: database?.productPublicKey,
        },
        isExplorer: true,
      },
    });
  };

  const getDatabaseTypeColor = (type: string) => {
    switch (type?.toLowerCase()) {
      case 'postgresql':
      case 'postgres':
        return 'bg-blue/10 text-blue';
      case 'mongodb':
      case 'mongo':
        return 'bg-green/10 text-green';
      case 'mysql':
        return 'bg-orange-500/10 text-orange-500';
      case 'redis':
        return 'bg-red/10 text-red';
      default:
        return 'bg-grey-400 text-grey';
    }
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
                  <h2 className="text-xl font-bold text-grey">Database for {product.name}</h2>
                  <span className="px-2 py-1 bg-primary/20 text-primary text-xs font-medium rounded">
                    {product.tag}
                  </span>
                </div>
                <p className="text-sm text-grey-600">
                  This database is connected to your product and configured for its environments
                </p>
              </div>
              <div className="flex items-center gap-2 text-sm text-grey-600">
                <CheckCircle className="h-4 w-4 text-green" />
                <span>Auto-connect enabled</span>
              </div>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-lg bg-blue/10 flex items-center justify-center flex-shrink-0">
              <Database className="h-6 w-6 text-blue-600" />
            </div>
            <div className="flex-1">
              <h1 className="text-2xl font-bold text-grey mb-2">{displayData.name}</h1>
              <div className="flex items-center gap-3 mb-3">
                <span className="text-sm text-grey-600">Tag: <span className="font-mono">{displayData.tag}</span></span>
                {displayData.type && (
                  <span className={cn('px-3 py-1 rounded text-xs font-medium uppercase', getDatabaseTypeColor(displayData.type))}>
                    {displayData.type}
                  </span>
                )}
              </div>
              {displayData.description && (
                <p className="text-sm text-grey-600">{displayData.description}</p>
              )}
            </div>
          </div>
          {databaseProxy && database?.productTag && displayData?.tag && (
            <div className="mt-4 pt-4 border-t border-grey-200">
              <AssetMetadataEditor
                title="Edit Database Details"
                triggerLabel="Edit details"
                fields={[
                  { key: 'name', label: 'Name', type: 'text', required: true },
                  { key: 'description', label: 'Description', type: 'textarea' },
                ]}
                initialValues={{
                  name: displayData.name,
                  description: displayData.description,
                }}
                onSave={async (values) => {
                  await databaseProxy.databases.update(database.productTag, displayData.tag, values);
                  await queryClient.invalidateQueries({ queryKey: ['database', database.productTag, displayData.tag] });
                  await queryClient.invalidateQueries({ queryKey: ['product'] });
                  await queryClient.invalidateQueries({ queryKey: ['products'] });
                }}
              />
            </div>
          )}
        </div>

        {/* Database Environments */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-grey">Environment Connections</h2>
              {productEnvs.length > 0 && (
                <p className="text-xs text-grey-600 mt-0.5">
                  {displayData.envs?.length || 0} of {productEnvs.length} product environments configured
                </p>
              )}
            </div>
            {unconfiguredEnvs.length > 0 && !isAddingEnv && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  setEditingEnvSlug(null);
                  setIsAddingEnv(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add Environment
              </Button>
            )}
          </div>

          {isAddingEnv && unconfiguredEnvs.length > 0 && (
            <AssetEnvEditorForm
              kind="database"
              mode="add"
              envOptions={unconfiguredEnvs}
              isSaving={isSavingEnv}
              onCancel={() => setIsAddingEnv(false)}
              onSubmit={saveEnv}
            />
          )}

          {displayData.envs && displayData.envs.length > 0 && displayData.envs.map((env: any, index: number) => (
            editingEnvSlug === env.slug ? (
              <AssetEnvEditorForm
                key={env.slug || index}
                kind="database"
                mode="edit"
                envOptions={productEnvs}
                initialEnv={env}
                isSaving={isSavingEnv}
                onCancel={() => setEditingEnvSlug(null)}
                onSubmit={saveEnv}
              />
            ) : (
              <div key={env.slug || index} className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Server className="h-5 w-5 text-primary" />
                    <h3 className="text-base font-semibold text-grey">{env.slug}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => {
                        setIsAddingEnv(false);
                        setEditingEnvSlug(env.slug);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      onClick={() => handleViewDatabase(env)}
                      className="gap-2"
                      size="sm"
                    >
                      <TableIcon className="h-4 w-4" />
                      View Database
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {env.description && (
                  <p className="text-sm text-grey-600 mb-3">{env.description}</p>
                )}

                {/* Connection URL */}
                {env.connection_url && (
                  <div>
                    <Label className="text-sm font-semibold text-grey mb-2 flex items-center gap-2">
                      <Link className="h-4 w-4" />
                      Connection URL
                    </Label>
                    <div className="flex items-center gap-2 mt-1">
                      <div className="relative flex-1">
                        <Input
                          type={showConnections[index] ? 'text' : 'password'}
                          value={env.connection_url}
                          readOnly
                          className="font-mono text-sm pr-10"
                        />
                        <button
                          onClick={() => toggleShowConnection(index)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-grey-600 hover:text-grey"
                        >
                          {showConnections[index] ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => copyToClipboard(env.connection_url, `conn-${index}`)}
                      >
                        {copiedKey === `conn-${index}` ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Parse connection string info */}
                {env.connection_url && (
                  <div className="mt-4 p-3 rounded-lg bg-grey-50 border border-grey-400">
                    <p className="text-xs text-grey-600">
                      <span className="font-semibold">Note:</span> This connection string contains sensitive credentials. Keep it secure and never commit it to version control.
                    </p>
                  </div>
                )}
              </div>
            )
          ))}
        </div>

        {/* Database Tables */}
        {displayData.tables && displayData.tables.length > 0 && (
          <div className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <TableIcon className="h-5 w-5 text-blue" />
              <h2 className="text-lg font-semibold text-grey">Tables</h2>
            </div>
            <div className="space-y-2">
              {displayData.tables.map((table: any, index: number) => (
                <div
                  key={index}
                  className="p-3 rounded-lg border border-grey-400 hover:border-blue hover:bg-blue/5 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <TableIcon className="h-4 w-4 text-blue" />
                      <p className="text-sm font-medium text-grey">{table.name || table.tag}</p>
                    </div>
                  </div>
                  {table.description && (
                    <p className="text-xs text-grey-600 mt-2">{table.description}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Database Actions */}
        {displayData.actions && displayData.actions.length > 0 && (
          <div className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <Zap className="h-5 w-5 text-yellow" />
              <h2 className="text-lg font-semibold text-grey">Actions</h2>
            </div>
            <div className="space-y-2">
              {displayData.actions.map((action: any, index: number) => (
                <div
                  key={index}
                  className="p-3 rounded-lg border border-grey-400 hover:border-primary hover:bg-primary/5 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-grey">{action.name || action.tag}</p>
                      {action.tableName && (
                        <p className="text-xs text-grey-600">Table: {action.tableName}</p>
                      )}
                    </div>
                    {action.type && (
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary uppercase">
                        {action.type}
                      </span>
                    )}
                  </div>
                  {action.description && (
                    <p className="text-xs text-grey-600 mt-2">{action.description}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Database Migrations */}
        {displayData.migrations && displayData.migrations.length > 0 && (
          <div className="bg-white rounded-xl border border-grey-400 p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <GitBranch className="h-5 w-5 text-green" />
              <h2 className="text-lg font-semibold text-grey">Migrations</h2>
            </div>
            <div className="space-y-2">
              {displayData.migrations.map((migration: any, index: number) => (
                <div
                  key={index}
                  className="p-3 rounded-lg border border-grey-400 hover:border-green hover:bg-green/5 transition-colors"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <GitBranch className="h-4 w-4 text-green" />
                      <p className="text-sm font-medium text-grey">{migration.name}</p>
                    </div>
                    <span className="text-xs font-mono text-grey-600">{migration.tag}</span>
                  </div>
                  {migration.description && (
                    <p className="text-xs text-grey-600 mb-2">{migration.description}</p>
                  )}
                  {migration.value && (
                    <div className="mt-2 space-y-1">
                      {migration.value.up && migration.value.up.length > 0 && (
                        <div className="text-xs">
                          <span className="font-medium text-green">↑ Up:</span>
                          <span className="text-grey-600 ml-1">{migration.value.up.length} statement(s)</span>
                        </div>
                      )}
                      {migration.value.down && migration.value.down.length > 0 && (
                        <div className="text-xs">
                          <span className="font-medium text-red">↓ Down:</span>
                          <span className="text-grey-600 ml-1">{migration.value.down.length} statement(s)</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Empty State */}
        {(!displayData.envs || displayData.envs.length === 0) && (
          <div className="bg-white rounded-xl border border-grey-400 p-12 shadow-sm text-center">
            <Database className="h-12 w-12 text-grey-600 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-grey mb-2">No Environments Configured</h3>
            <p className="text-sm text-grey-600">
              This database doesn't have any environment connections configured yet.
            </p>
          </div>
        )}

        {/* Info Box */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-blue-900 mb-2">ℹ️ About Databases</h3>
          <p className="text-xs text-blue-800">
            Database components provide connection management for various database types (PostgreSQL, MongoDB, MySQL, etc.). Each environment maintains its own connection string for isolation.
          </p>
        </div>
      </div>
    </div>
  );
}
