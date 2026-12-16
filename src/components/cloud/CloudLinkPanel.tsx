import { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Cloud, Loader2, Link2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import type { SDKProxyService } from '@/services/sdkProxy';
import AwsProvisionNetworkingSection from '@/components/cloud/AwsProvisionNetworkingSection';
import CloudRegionSelect from '@/components/cloud/CloudRegionSelect';
import { resolveAwsProvisionNetworkingUi } from '@/components/cloud/awsProvisionNetworking';
import { isCloudConnectionActive } from '@/components/cloud/cloudConnection.constants';
import { getCloudRegionOptions, type CloudRegionProvider } from '@/utils/cloudRegions';
import {
  mergeBrokerEnvFromDraft,
  mergeDatabaseEnvFromDraft,
  mergeGraphEnvFromDraft,
  mergeStorageEnvFromDraft,
  mergeVectorEnvFromDraft,
  extractCloudDraftEnv,
  storageResourceShellDraft,
} from '@/utils/cloudDraftMerge';
import { useAuth } from '@/store/useAuth';
import { cloudConnectionsQueryKey } from '@/utils/cloudConnectionQueryKeys';

export type CloudComponentKind = 'storage' | 'messageBrokers' | 'databases' | 'graphs' | 'vectors';

interface CloudLinkPanelProps {
  sdkProxy: SDKProxyService;
  productTag: string;
  componentTag: string;
  componentType: CloudComponentKind;
  envSlug: string;
  storageProvider?: 'aws' | 'azure' | 'gcp' | 'cloudinary';
  /** Narrows cloud connections for `componentType: 'databases'` — mongodb_atlas only supports 'mongodb'. */
  databaseEngine?: 'postgresql' | 'mongodb' | 'mysql' | 'redis';
  /** Narrows cloud connections for `componentType: 'graphs'` — neo4j only supports neo4j_aura, neptune only supports aws. */
  graphType?: string;
  onDraftApplied: (draftEnv: Record<string, unknown>) => void;
}

const SERVICE_BY_KIND: Record<
  CloudComponentKind,
  {
    aws: string[];
    gcp: string[];
    azure: string[];
    mongodb_atlas?: string[];
    neo4j_aura?: string[];
    cloudinary?: string[];
  }
> = {
  storage: { aws: ['s3'], gcp: ['gcs'], azure: ['blob'], cloudinary: ['cloudinary'] },
  messageBrokers: { aws: ['sqs'], gcp: ['pubsub'], azure: ['servicebus'] },
  databases: {
    aws: ['rds'],
    gcp: ['cloudsql'],
    azure: ['postgresql', 'mysql'],
    mongodb_atlas: ['atlas-cluster'],
  },
  graphs: {
    aws: ['neptune'],
    gcp: ['spanner-graph'],
    azure: ['cosmos-gremlin'],
    neo4j_aura: ['aura-instance'],
  },
  vectors: { aws: ['opensearch'], gcp: ['vertex-vector-search'], azure: ['azure-search'] },
};

/** Common GCS bucket locations (multi-region and regional). */
const GCS_BUCKET_LOCATIONS: { value: string; label: string }[] = [
  { value: 'US', label: 'US — multi-region (United States)' },
  { value: 'EU', label: 'EU — multi-region (Europe)' },
  { value: 'ASIA', label: 'ASIA — multi-region (Asia)' },
  { value: 'us-central1', label: 'us-central1 — Iowa' },
  { value: 'us-east1', label: 'us-east1 — South Carolina' },
  { value: 'us-east4', label: 'us-east4 — Northern Virginia' },
  { value: 'us-west1', label: 'us-west1 — Oregon' },
  { value: 'us-west4', label: 'us-west4 — Las Vegas' },
  { value: 'northamerica-northeast1', label: 'northamerica-northeast1 — Montréal' },
  { value: 'southamerica-east1', label: 'southamerica-east1 — São Paulo' },
  { value: 'europe-west1', label: 'europe-west1 — Belgium' },
  { value: 'europe-west4', label: 'europe-west4 — Netherlands' },
  { value: 'europe-west9', label: 'europe-west9 — Paris' },
  { value: 'asia-east1', label: 'asia-east1 — Taiwan' },
  { value: 'asia-northeast1', label: 'asia-northeast1 — Tokyo' },
  { value: 'asia-southeast1', label: 'asia-southeast1 — Singapore' },
  { value: 'australia-southeast1', label: 'australia-southeast1 — Sydney' },
];

/**
 * Maps a graph database type to the cloud provider that natively hosts it.
 * Types not listed here have no dedicated cloud offering and won't show any connections.
 */
const GRAPH_PROVIDER_BY_TYPE: Record<string, string> = {
  neo4j: 'neo4j_aura',
  neptune: 'aws',
};

/** Services that support create-new via provision API */
const PROVISIONABLE_SERVICES = new Set([
  'elasticache', 'memorystore', 'azure-redis',
  's3',
  'sqs',
  'gcs',
  'cloudinary',
  'pubsub',
  'blob',
  'servicebus',
  'postgresql',
  'mysql',
  'cosmos-gremlin',
  'azure-search',
  'rds',
  'cloudsql',
  'neptune',
  'spanner-graph',
  'opensearch',
  'vertex-vector-search',
]);

/** DT-039 trace: shows presence/shape of a possibly-sensitive value, never the plaintext. */
function redact(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  const str = String(value);
  if (!str) return 'empty-string';
  const isSecretRef = str.startsWith('$Secret{') && str.endsWith('}');
  return `len=${str.length}${isSecretRef ? ' isSecretRef=true' : ''} preview="${str.slice(0, 4)}..."`;
}

function mergeDraftForComponent(
  componentType: CloudComponentKind,
  draftEnv: Record<string, unknown>,
): Record<string, unknown> {
  if (componentType === 'storage') return mergeStorageEnvFromDraft({}, draftEnv);
  if (componentType === 'databases') return mergeDatabaseEnvFromDraft({}, draftEnv);
  if (componentType === 'graphs') return mergeGraphEnvFromDraft({}, draftEnv);
  if (componentType === 'vectors') return mergeVectorEnvFromDraft({}, draftEnv);
  if (componentType === 'messageBrokers') {
    const cfg = (draftEnv as { config?: Record<string, unknown> }).config || draftEnv;
    return mergeBrokerEnvFromDraft({}, { config: cfg });
  }
  return draftEnv;
}

/** AWS/GCP region codes and Azure location names are mutually invalid — never default one to the other. */
function regionProviderFor(provider?: string): CloudRegionProvider {
  if (provider === 'gcp') return 'gcp';
  if (provider === 'azure') return 'azure';
  return 'aws';
}

function servicesForProvider(
  kind: CloudComponentKind,
  provider: string,
  storageProvider?: string,
  databaseEngine?: string,
): string[] {
  if (kind === 'databases' && databaseEngine === 'redis') {
    const service = ({ aws: 'elasticache', gcp: 'memorystore', azure: 'azure-redis' } as Record<string, string>)[provider];
    return service ? [service] : [];
  }
  const map = SERVICE_BY_KIND[kind];
  if (kind === 'storage' && storageProvider) {
    if (storageProvider === 'aws') return map.aws;
    if (storageProvider === 'gcp') return map.gcp;
    if (storageProvider === 'azure') return map.azure;
    if (storageProvider === 'cloudinary') return map.cloudinary ?? [];
    return [];
  }
  // Azure has separate service values per database engine (postgresql vs mysql),
  // unlike AWS RDS/GCP Cloud SQL which use one engine-agnostic service value.
  if (kind === 'databases' && provider === 'azure' && databaseEngine) {
    return map.azure.filter((s) => (databaseEngine === 'mysql' ? s === 'mysql' : s === 'postgresql'));
  }
  if (provider === 'aws') return map.aws;
  if (provider === 'gcp') return map.gcp;
  if (provider === 'azure') return map.azure;
  if (provider === 'mongodb_atlas') return map.mongodb_atlas ?? [];
  if (provider === 'neo4j_aura') return map.neo4j_aura ?? [];
  if (provider === 'cloudinary') return map.cloudinary ?? [];
  return [];
}

export default function CloudLinkPanel({
  sdkProxy,
  productTag,
  componentTag,
  componentType,
  envSlug,
  storageProvider,
  databaseEngine,
  graphType,
  onDraftApplied,
}: CloudLinkPanelProps) {
  const { currentWorkspaceId } = useAuth();
  const [connectionId, setConnectionId] = useState('');
  const [service, setService] = useState('');
  const [resourceId, setResourceId] = useState('');
  const [region, setRegion] = useState('us-east-1');
  const [gcsLocation, setGcsLocation] = useState('US');
  const [provisionName, setProvisionName] = useState('');
  const [provisionDbName, setProvisionDbName] = useState('');
  const [selectedSecurityGroups, setSelectedSecurityGroups] = useState<string[]>([]);
  const [existingDbPassword, setExistingDbPassword] = useState('');
  const [existingGraphPassword, setExistingGraphPassword] = useState('');
  const [existingGraphUsername, setExistingGraphUsername] = useState('');
  const [mongoDbName, setMongoDbName] = useState('');
  const [graphDatabase, setGraphDatabase] = useState('');
  const [redis, setRedis] = useState<Record<string, unknown>>({});

  const awsVpcService = service === 'rds' || service === 'neptune';
  const awsVpcResourceType = service === 'neptune' ? 'neptune' : 'rds';

  const { data: connections = [], isLoading: loadingConnections } = useQuery({
    queryKey: cloudConnectionsQueryKey(currentWorkspaceId),
    queryFn: async () => {
      const res = await sdkProxy.cloud.connections.list();
      return Array.isArray(res) ? res : (res as any)?.data || [];
    },
    enabled: Boolean(currentWorkspaceId),
    staleTime: 0,
  });

  const matchingConnections = useMemo(
    () =>
      connections.filter((c: any) => {
        if (!isCloudConnectionActive(c.status)) return false;
        if (storageProvider && c.provider !== storageProvider) return false;
        if (componentType === 'databases' && databaseEngine) {
          const isMongo = c.provider === 'mongodb_atlas';
          if (databaseEngine === 'mongodb' && !isMongo) return false;
          if (databaseEngine !== 'mongodb' && isMongo) return false;
        }
        if (componentType === 'graphs' && graphType) {
          const expectedProvider = GRAPH_PROVIDER_BY_TYPE[graphType];
          if (!expectedProvider || c.provider !== expectedProvider) return false;
        }
        const services = servicesForProvider(componentType, c.provider, storageProvider, databaseEngine);
        if (services.length === 0) return false;
        return true;
      }),
    [connections, storageProvider, componentType, databaseEngine, graphType],
  );

  const selectedConnection = matchingConnections.find((c: any) => c.id === connectionId);
  const regionProvider = regionProviderFor(selectedConnection?.provider);
  const awsNetworkingUi = useMemo(
    () =>
      awsVpcService && selectedConnection
        ? resolveAwsProvisionNetworkingUi(selectedConnection.metadata, awsVpcResourceType)
        : null,
    [awsVpcService, selectedConnection, awsVpcResourceType],
  );

  const autoSecurityGroupsDraft = (customerTags: string[] = selectedSecurityGroups) => ({
    ...(customerTags.length
      ? { securityGroups: customerTags, securityGroupsAuto: false }
      : awsNetworkingUi?.autoGroups.length
        ? { securityGroupsAuto: true }
        : { securityGroupsAuto: false }),
  });
  const availableServices = selectedConnection
    ? servicesForProvider(componentType, selectedConnection.provider, storageProvider, databaseEngine)
    : [];

  useEffect(() => {
    setConnectionId('');
    setService('');
    setResourceId('');
  }, [currentWorkspaceId]);

  useEffect(() => {
    if (connectionId && !matchingConnections.some((c: any) => c.id === connectionId)) {
      setConnectionId('');
      setService('');
      setResourceId('');
    }
  }, [connectionId, matchingConnections]);

  useEffect(() => {
    if (availableServices.length === 0) {
      setService('');
      return;
    }
    setService((prev) => (availableServices.includes(prev) ? prev : availableServices[0]));
  }, [connectionId, storageProvider, componentType, selectedConnection?.provider, databaseEngine]);

  useEffect(() => {
    setSelectedSecurityGroups([]);
    setExistingDbPassword('');
    setMongoDbName('');
  }, [connectionId, service]);

  // AWS/GCP region codes ('us-east-1') are invalid Azure locations ('eastus') and vice versa —
  // reset to a sane default for the newly selected connection's provider rather than leaving
  // a stale value from another provider in place.
  useEffect(() => {
    if (!selectedConnection) return;
    setRegion(getCloudRegionOptions(regionProviderFor(selectedConnection.provider))[0]?.value || 'us-east-1');
  }, [selectedConnection?.provider]);

  const { data: resources = [], isFetching: loadingResources, refetch: refetchResources } = useQuery({
    queryKey: ['cloud-resources', connectionId, service, region],
    queryFn: async () => {
      if (!connectionId || !service) return [];
      const res = await sdkProxy.cloud.resources.list({
        cloud: selectedConnection.tag,
        service,
        region: service === 'gcs' || service === 'blob' || service === 'cloudinary' ? undefined : region || undefined,
      });
      return (res as any)?.resources || [];
    },
    enabled: Boolean(connectionId && service),
  });

  // For AWS RDS / GCP Cloud SQL, a single service value ('rds'/'cloudsql') covers both
  // Postgres and MySQL instances — filter by the database's chosen engine so e.g. a MySQL
  // database doesn't show Postgres (or Neptune/DocumentDB, already excluded server-side) instances.
  const engineFilteredResources = useMemo(() => {
    if (componentType !== 'databases' || !databaseEngine) return resources;
    if (service !== 'rds' && service !== 'cloudsql') return resources;
    return resources.filter((r: { metadata?: { engine?: string } }) => {
      const engine = (r.metadata?.engine || '').toLowerCase();
      if (!engine) return true;
      return databaseEngine === 'mysql'
        ? engine.includes('mysql') || engine.includes('mariadb')
        : engine.includes('postgres');
    });
  }, [resources, componentType, service, databaseEngine]);

  useEffect(() => {
    if (resourceId && !engineFilteredResources.some((r: { id?: string }) => r.id === resourceId)) {
      setResourceId('');
    }
  }, [resourceId, engineFilteredResources]);

  const selectedResourceHasStoredCredentials = useMemo(() => {
    if (!resourceId) return false;
    const match = engineFilteredResources.find((r: { id?: string }) => r.id === resourceId);
    if (service === 'memorystore' || service === 'azure-redis') return true;
    return Boolean((match as { metadata?: { hasStoredCredentials?: boolean } })?.metadata?.hasStoredCredentials);
  }, [engineFilteredResources, resourceId, service]);

  const needsExistingDbPassword =
    componentType === 'databases' &&
    Boolean(resourceId) &&
    (service === 'elasticache' || service === 'rds' || service === 'cloudsql' || service === 'postgresql' || service === 'mysql') &&
    !selectedResourceHasStoredCredentials;

  // Aura shows the auto-generated database password only once, at instance creation, in the Aura
  // console — it is never retrievable via the Aura API afterward, so linking an existing instance
  // always needs it supplied manually here (unless it was already linked through Ductape before,
  // same as the RDS/CloudSQL/self-hosted case above).
  const needsExistingGraphPassword =
    componentType === 'graphs' &&
    Boolean(resourceId) &&
    service === 'aura-instance' &&
    !selectedResourceHasStoredCredentials;

  const applyStorageDraft = (draftEnv: Record<string, unknown>) => {
    const merged = mergeDraftForComponent(componentType, draftEnv);
    if (componentType === 'graphs') {
      console.log('[DT-039-TRACE] CloudLinkPanel.applyStorageDraft (post mergeDraftForComponent):', {
        inputMasterPassword: redact(draftEnv.masterPassword),
        mergedMasterPassword: redact(merged.masterPassword),
      });
    }
    onDraftApplied(
      componentType === 'storage' ? { ...merged, linkedFromCloud: true } : merged,
    );
  };

  const notifyStorageCloudSelection = (overrides?: {
    bucketName?: string;
    containerName?: string;
    region?: string;
    location?: string;
  }) => {
    if (componentType !== 'storage' || !selectedConnection || !storageProvider) return;
    const bucket =
      overrides?.bucketName ||
      overrides?.containerName ||
      resourceId ||
      provisionName ||
      '';
    const normalizedFolder =
      storageProvider === 'cloudinary' ? (bucket === '/' ? '' : bucket) : undefined;
    applyStorageDraft({
      cloud: selectedConnection.tag,
      type: storageProvider,
      linkedFromCloud: true,
      bucketName: storageProvider === 'azure' || storageProvider === 'cloudinary' ? undefined : bucket,
      containerName: storageProvider === 'azure' ? bucket : undefined,
      ...(storageProvider === 'cloudinary' ? { folder: normalizedFolder } : {}),
      region: overrides?.region ?? region,
      location: overrides?.location ?? gcsLocation,
    });
  };

  const notifyDatabaseCloudSelection = (overrides?: {
    instance?: string;
    region?: string;
    securityGroups?: string[];
    masterPassword?: string;
    importExisting?: boolean;
    credentialsStored?: boolean;
    dbName?: string;
  }) => {
    if (componentType !== 'databases' || !selectedConnection) return;
    const instance = overrides?.instance ?? (resourceId || provisionName || '');
    const tags = overrides?.securityGroups ?? selectedSecurityGroups;
    const linkingExisting = overrides?.importExisting ?? Boolean(resourceId);
    const credentialsStored =
      overrides?.credentialsStored ??
      (service === 'atlas-cluster' ? true : linkingExisting ? selectedResourceHasStoredCredentials : false);
    const password = overrides?.masterPassword ?? existingDbPassword;
    const dbName = overrides?.dbName ?? (service === 'atlas-cluster' ? mongoDbName : undefined);
    applyStorageDraft({
      cloud: selectedConnection.tag,
      linkedFromCloud: true,
      instance,
      region: overrides?.region ?? region,
      ...(databaseEngine === 'redis' ? { redis, username: existingGraphUsername } : {}),
      importExisting: linkingExisting,
      credentialsStored: linkingExisting && credentialsStored,
      ...autoSecurityGroupsDraft(tags),
      ...(linkingExisting && password && !credentialsStored ? { masterPassword: password } : {}),
      ...(dbName ? { dbName } : {}),
    });
  };

  useEffect(() => {
    if (databaseEngine === 'redis' && selectedConnection) notifyDatabaseCloudSelection();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redis, existingGraphUsername]);

  // Re-sync once `selectedResourceHasStoredCredentials` actually reflects the selected
  // resource. `notifyDatabaseCloudSelection` is also called synchronously right after
  // `setResourceId`, which reads this memo from the *previous* render (stale) — without
  // this effect, a freshly-selected instance with stored credentials would incorrectly
  // persist `credentialsStored: false` into the parent form even though the UI already
  // shows the "no password needed" message.
  useEffect(() => {
    if (componentType !== 'databases' || !resourceId) return;
    notifyDatabaseCloudSelection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [componentType, resourceId, selectedResourceHasStoredCredentials]);

  const notifyGraphCloudSelection = (overrides?: {
    instance?: string;
    region?: string;
    securityGroups?: string[];
    masterPassword?: string;
    username?: string;
    importExisting?: boolean;
    credentialsStored?: boolean;
    database?: string;
  }) => {
    if (componentType !== 'graphs' || !selectedConnection) return;
    const instance = overrides?.instance ?? (resourceId || provisionName || '');
    const tags = overrides?.securityGroups ?? selectedSecurityGroups;
    const linkingExisting = overrides?.importExisting ?? Boolean(resourceId);
    // Aura never reports stored credentials the way Atlas does (Atlas can mint/rotate a database
    // user via its Admin API; Aura's one-time password can't be retrieved after instance creation)
    // — so unlike databases' atlas-cluster case, aura-instance always falls through to the same
    // selectedResourceHasStoredCredentials check as every other manually-credentialed provider.
    const credentialsStored =
      overrides?.credentialsStored ?? (linkingExisting ? selectedResourceHasStoredCredentials : false);
    const db = overrides?.database ?? graphDatabase;
    const password = overrides?.masterPassword ?? existingGraphPassword;
    // No longer assumed to always be "neo4j" — live-tested and confirmed at least one real Aura
    // instance uses a different database username instead. Left blank, the backend still defaults
    // to "neo4j"; this only overrides that default when the user tells us otherwise.
    const username = overrides?.username ?? existingGraphUsername;
    const draft = {
      cloud: selectedConnection.tag,
      linkedFromCloud: true,
      instance,
      region: overrides?.region ?? region,
      importExisting: linkingExisting,
      credentialsStored: linkingExisting && credentialsStored,
      ...(db ? { database: db } : {}),
      ...(linkingExisting && password && !credentialsStored ? { masterPassword: password } : {}),
      ...(linkingExisting && username && !credentialsStored ? { username } : {}),
      ...autoSecurityGroupsDraft(tags),
    };
    console.log('[DT-039-TRACE] CloudLinkPanel.notifyGraphCloudSelection draft:', {
      linkingExisting,
      credentialsStored,
      passwordSource: overrides?.masterPassword !== undefined ? 'override' : 'existingGraphPassword state',
      masterPassword: redact(draft.masterPassword),
      username: draft.username,
    });
    applyStorageDraft(draft);
  };

  useEffect(() => {
    if (componentType !== 'graphs' || !resourceId) return;
    notifyGraphCloudSelection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [componentType, resourceId, selectedResourceHasStoredCredentials]);

  const notifyBrokerCloudSelection = (overrides?: { queueName?: string; region?: string }) => {
    if (componentType !== 'messageBrokers' || !selectedConnection) return;
    const queueName = overrides?.queueName || resourceId || provisionName || '';
    applyStorageDraft({
      cloud: selectedConnection.tag,
      linkedFromCloud: true,
      config: {
        cloud: selectedConnection.tag,
        queueName,
        region: overrides?.region ?? region,
      },
    });
  };

  const deferProvisionComponentTypes = new Set<CloudComponentKind>([
    'storage',
    'databases',
    'messageBrokers',
    'graphs',
  ]);

  const importMutation = useMutation({
    mutationFn: async (selectedResourceId?: string) => {
      const id = selectedResourceId || resourceId;
      if (!selectedConnection || !service || !id) {
        throw new Error('Select connection, service, and resource');
      }
      return sdkProxy.cloud.resources.import({
        cloud: selectedConnection.tag,
        service,
        resource: id,
        type: componentType,
        product: productTag,
        component: componentTag,
        env: envSlug,
      });
    },
    onSuccess: (result: any, selectedResourceId?: string) => {
      const id = selectedResourceId || resourceId;
      const resource = engineFilteredResources.find((r: { id: string }) => r.id === id);
      const draftEnv =
        extractCloudDraftEnv(result, envSlug) ??
        (componentType === 'storage' && storageProvider
          ? storageResourceShellDraft(storageProvider, resource, id, envSlug)
          : undefined);

      if (!draftEnv) {
        toast.error('Import succeeded but no environment draft returned');
        return;
      }
      applyStorageDraft(draftEnv);
      toast.success('Cloud resource linked — credentials stored as workspace secrets');
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to import resource'),
  });

  const provisionMutation = useMutation({
    mutationFn: async () => {
      if (!selectedConnection || !service) throw new Error('Select connection and service');
      const provisionInput: Record<string, unknown> = {
        cloud: selectedConnection.tag,
        service,
        template: 'default',
        type: componentType,
        product: productTag,
        component: componentTag,
        env: envSlug,
      };
      if (['s3', 'sqs', 'rds', 'neptune', 'opensearch', 'postgresql', 'mysql'].includes(service)) {
        provisionInput.region = region;
      }
      if (service === 'gcs') {
        provisionInput.location = gcsLocation;
      }
      if (service === 's3' || service === 'gcs') {
        provisionInput.bucketName = provisionName || undefined;
      }
      if (service === 'sqs') {
        provisionInput.queueName = provisionName || undefined;
      }
      if (service === 'pubsub') {
        provisionInput.topicName = provisionName || undefined;
        provisionInput.queueName = provisionName || undefined;
      }
      if (service === 'blob') {
        provisionInput.containerName = provisionName || undefined;
      }
      if (service === 'cloudinary') {
        provisionInput.folder = provisionName || undefined;
      }
      if (service === 'rds') {
        provisionInput.instance = provisionName || undefined;
        provisionInput.engine = databaseEngine === 'mysql' ? 'mysql' : 'postgres';
        provisionInput.dbName = provisionDbName.trim() || 'ductape';
      }
      if (service === 'neptune') {
        provisionInput.clusterIdentifier = provisionName || undefined;
      }
      if (service === 'cloudsql') {
        provisionInput.instance = provisionName || undefined;
        provisionInput.engine = databaseEngine === 'mysql' ? 'mysql' : 'postgres';
        provisionInput.dbName = provisionDbName.trim() || 'ductape';
        provisionInput.region = region;
      }
      if (awsVpcService) {
        if (awsNetworkingUi?.needsNetworkingSetup) {
          throw new Error(
            `Configure Private access on cloud connection "${selectedConnection.tag}" before provisioning AWS ${service} — use IP allowlist, VPC connector, or register your security groups.`,
          );
        }
        if (awsNetworkingUi?.requiresCustomerSelection && !selectedSecurityGroups.length) {
          throw new Error(
            `Select at least one registered security group for AWS ${service}, or configure IP allowlist / VPC connector on the cloud connection.`,
          );
        }
        if (selectedSecurityGroups.length) {
          provisionInput.securityGroups = selectedSecurityGroups;
        }
        provisionInput.publiclyAccessible = true;
      }
      if (service === 'spanner-graph') {
        provisionInput.instance = provisionName || undefined;
        provisionInput.region = region;
      }
      if (service === 'opensearch') {
        provisionInput.domainName = provisionName || undefined;
      }
      if (service === 'vertex-vector-search') {
        provisionInput.indexName = provisionName || undefined;
        provisionInput.region = region;
      }
      return sdkProxy.cloud.resources.provision(provisionInput);
    },
    onSuccess: (result: any) => {
      const draftEnv = extractCloudDraftEnv(result, envSlug);
      if (draftEnv) {
        applyStorageDraft(draftEnv);
      }
      toast.success('Resource provisioned and linked');
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to provision resource'),
  });

  const canProvision = Boolean(service && PROVISIONABLE_SERVICES.has(service));
  const provisionSlow = service === 'rds' || service === 'cloudsql' || service === 'neptune' || service === 'opensearch' || service === 'spanner-graph' || service === 'vertex-vector-search';


  if (connectionId && availableServices.length === 0) {
    return (
      <p className="text-sm text-amber-700">
        This cloud connection does not support {componentType} resources. Choose another
        connection or enter credentials manually below.
      </p>
    );
  }

  return (
    <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-4">
      <div className="flex items-center gap-2 text-sm font-medium text-grey">
        <Cloud className="h-4 w-4 text-primary" />
        Link from cloud account
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <Label>Cloud connection</Label>
          <Select value={connectionId} onValueChange={(value) => {
            setConnectionId(value);
            const conn = matchingConnections.find((c: { id: string }) => c.id === value);
            if (!conn) return;
            // Compute the default region inline (rather than reading `region` state) so the
            // very first draft for a newly selected connection already matches its provider —
            // the provider-change effect that resets `region` hasn't run yet on this render.
            const defaultRegion = getCloudRegionOptions(regionProviderFor(conn.provider))[0]?.value || region;
            setRegion(defaultRegion);
            if (componentType === 'storage') {
              applyStorageDraft({
                cloud: conn.tag,
                type: storageProvider,
                linkedFromCloud: true,
                region: defaultRegion,
                location: gcsLocation,
              });
            } else if (componentType === 'databases') {
              const connUi = resolveAwsProvisionNetworkingUi(conn.metadata, 'rds');
              applyStorageDraft({
                cloud: conn.tag,
                linkedFromCloud: true,
                region: defaultRegion,
                instance: resourceId || provisionName || '',
                ...(connUi.autoGroups.length ? { securityGroupsAuto: true } : { securityGroupsAuto: false }),
              });
            } else if (componentType === 'messageBrokers') {
              applyStorageDraft({
                cloud: conn.tag,
                linkedFromCloud: true,
                config: {
                  cloud: conn.tag,
                  queueName: resourceId || provisionName || '',
                  region: defaultRegion,
                },
              });
            } else if (componentType === 'graphs' || componentType === 'vectors') {
              const graphUi =
                conn.provider === 'aws'
                  ? resolveAwsProvisionNetworkingUi(conn.metadata, 'neptune')
                  : null;
              applyStorageDraft({
                cloud: conn.tag,
                linkedFromCloud: true,
                region: defaultRegion,
                ...(graphUi?.autoGroups.length ? { securityGroupsAuto: true } : { securityGroupsAuto: false }),
              });
            }
          }}>
            <SelectTrigger className="mt-1.5 bg-white">
              <SelectValue placeholder={loadingConnections ? 'Loading…' : 'Select connection'} />
            </SelectTrigger>
            <SelectContent>
              {matchingConnections.length === 0 ? (
                <SelectItem value="__none__" disabled>
                  {storageProvider
                    ? `No ${storageProvider.toUpperCase()} connections — add one in Settings → Cloud`
                    : 'No active cloud connections'}
                </SelectItem>
              ) : (
                matchingConnections.map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.display_name || c.tag}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>

        {availableServices.length > 0 && (
          <div>
            <Label>Service</Label>
            <Select
              value={service}
              onValueChange={(v) => {
                setService(v);
                setResourceId('');
              }}
            >
              <SelectTrigger className="mt-1.5 bg-white">
                <SelectValue placeholder="Select service" />
              </SelectTrigger>
              <SelectContent>
                {availableServices.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {service && ['elasticache', 'memorystore', 'azure-redis', 's3', 'sqs', 'rds', 'cloudsql', 'neptune', 'opensearch', 'spanner-graph', 'vertex-vector-search', 'postgresql', 'mysql'].includes(service) && (
        <div>
          <Label>{service === 'cloudsql' ? 'Region (GCP)' : regionProvider === 'azure' ? 'Location (Azure)' : 'Region'}</Label>
          <CloudRegionSelect
            provider={regionProvider}
            className="mt-1.5 bg-white"
            value={region}
            onChange={(value) => {
              setRegion(value);
              if (componentType === 'storage') {
                notifyStorageCloudSelection({ region: value });
              } else if (componentType === 'databases') {
                notifyDatabaseCloudSelection({ region: value });
              } else if (componentType === 'messageBrokers') {
                notifyBrokerCloudSelection({ region: value });
              } else if (componentType === 'graphs') {
                if (resourceId || provisionName) notifyGraphCloudSelection({ region: value });
              }
            }}
          />
        </div>
      )}

      {awsVpcService && selectedConnection && awsNetworkingUi && (
        <AwsProvisionNetworkingSection
          ui={awsNetworkingUi}
          resourceType={awsVpcResourceType}
          selectedTags={selectedSecurityGroups}
          connectionTag={selectedConnection.tag}
          onSelectedTagsChange={(tags) => {
            setSelectedSecurityGroups(tags);
            if (componentType === 'databases') {
              notifyDatabaseCloudSelection({ securityGroups: tags });
            } else if (componentType === 'graphs') {
              if (resourceId || provisionName) notifyGraphCloudSelection({ securityGroups: tags });
            }
          }}
        />
      )}

      {service === 'gcs' && (
        <div>
          <Label>Bucket location</Label>
          <Select value={gcsLocation} onValueChange={(value) => {
            setGcsLocation(value);
            if (componentType === 'storage') {
              notifyStorageCloudSelection({ location: value });
            }
          }}>
            <SelectTrigger className="mt-1.5 bg-white">
              <SelectValue placeholder="Select location" />
            </SelectTrigger>
            <SelectContent>
              {GCS_BUCKET_LOCATIONS.map((loc) => (
                <SelectItem key={loc.value} value={loc.value}>
                  {loc.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {service && (
        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[200px]">
            <Label>Resource</Label>
            <Select
              value={resourceId}
              onValueChange={(value) => {
                setResourceId(value);
                if (!value) {
                  if (componentType === 'databases') {
                    setExistingDbPassword('');
                    notifyDatabaseCloudSelection({ importExisting: false, masterPassword: '' });
                  } else if (componentType === 'graphs') {
                    notifyGraphCloudSelection({ importExisting: false });
                  }
                  return;
                }
                if (componentType === 'storage' && storageProvider) {
                  notifyStorageCloudSelection({
                    bucketName: storageProvider !== 'azure' ? value : undefined,
                    containerName: storageProvider === 'azure' ? value : undefined,
                  });
                  return;
                }
                if (componentType === 'databases') {
                  setProvisionName('');
                  notifyDatabaseCloudSelection({ instance: value, importExisting: true });
                  return;
                }
                if (componentType === 'messageBrokers') {
                  notifyBrokerCloudSelection({ queueName: value });
                  return;
                }
                if (componentType === 'graphs') {
                  setProvisionName('');
                  notifyGraphCloudSelection({ instance: value, importExisting: true });
                  return;
                }
                importMutation.mutate(value);
              }}
            >
              <SelectTrigger className="mt-1.5 bg-white">
                <SelectValue
                  placeholder={
                    loadingResources ? 'Loading resources…' : 'Select existing resource'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {engineFilteredResources.map((r: any) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name || r.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!loadingResources && engineFilteredResources.length === 0 && selectedConnection?.provider === 'neo4j_aura' && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                No Aura instances found. Create one at{' '}
                <a href="https://console.neo4j.io" target="_blank" rel="noopener noreferrer" className="underline">
                  console.neo4j.io
                </a>
                , then refresh.
              </p>
            )}
            {!loadingResources && engineFilteredResources.length === 0 && selectedConnection?.provider === 'mongodb_atlas' && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                No Atlas clusters found. Create one at{' '}
                <a href="https://cloud.mongodb.com" target="_blank" rel="noopener noreferrer" className="underline">
                  cloud.mongodb.com
                </a>
                , then refresh.
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetchResources()}
            disabled={loadingResources}
          >
            Refresh
          </Button>
          {componentType !== 'storage' &&
            componentType !== 'databases' &&
            componentType !== 'messageBrokers' &&
            componentType !== 'graphs' && (
          <Button
            type="button"
            size="sm"
            className="gap-1"
            disabled={!resourceId || importMutation.isPending}
            onClick={() => importMutation.mutate(undefined)}
          >
            {importMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Link2 className="h-4 w-4" />
            )}
            Import
          </Button>
          )}
        </div>
      )}

      {databaseEngine === 'redis' && service === 'elasticache' && resourceId && (
        <div><Label>Redis ACL username (optional)</Label><Input value={existingGraphUsername} onChange={e => setExistingGraphUsername(e.target.value)} placeholder="default" /></div>
      )}
      {needsExistingDbPassword ? (
        <div className="space-y-1.5">
          <Label htmlFor={`existing-db-password-${envSlug}`}>{databaseEngine === 'redis' ? 'Redis AUTH token / password' : 'Master password'}</Label>
          <Input
            id={`existing-db-password-${envSlug}`}
            type="password"
            className="mt-0 bg-white"
            value={existingDbPassword}
            onChange={(e) => {
              setExistingDbPassword(e.target.value);
              notifyDatabaseCloudSelection({
                masterPassword: e.target.value,
                importExisting: true,
                credentialsStored: false,
              });
            }}
            placeholder={databaseEngine === 'redis' ? 'Redis AUTH token or ACL password' : 'Database master password'}
            autoComplete="new-password"
          />
          <p className="text-xs text-grey-600 leading-relaxed">
            This instance was not provisioned through Ductape. Enter the master password you set
            when the database was created — it is stored as a workspace secret on save.
          </p>
        </div>
      ) : selectedResourceHasStoredCredentials && componentType === 'databases' && resourceId ? (
        <p className="text-xs text-emerald-700 leading-relaxed rounded-md border border-emerald-500/25 bg-emerald-500/5 p-3">
          {service === 'memorystore' || service === 'azure-redis'
            ? 'Ductape retrieves the Redis credential through your cloud connection and stores it as a workspace secret.'
            : 'Credentials for this instance are already in workspace secrets — no password needed.'}
        </p>
      ) : null}

      {needsExistingGraphPassword ? (
        <div className="space-y-1.5">
          <Label htmlFor={`existing-graph-username-${envSlug}`}>Database username</Label>
          <Input
            id={`existing-graph-username-${envSlug}`}
            className="mt-0 bg-white"
            value={existingGraphUsername}
            onChange={(e) => {
              setExistingGraphUsername(e.target.value);
              notifyGraphCloudSelection({
                username: e.target.value,
                importExisting: true,
                credentialsStored: false,
              });
            }}
            placeholder="neo4j (leave blank for the default)"
            autoComplete="off"
          />
          <p className="text-xs text-grey-600 leading-relaxed">
            Most Aura instances use "neo4j" — leave this blank to use that default. Only set it
            if you know this instance uses a different database username, or if a previous attempt
            with the default failed to authenticate.
          </p>
          <Label htmlFor={`existing-graph-password-${envSlug}`}>Database password</Label>
          <Input
            id={`existing-graph-password-${envSlug}`}
            type="password"
            className="mt-0 bg-white"
            value={existingGraphPassword}
            onChange={(e) => {
              setExistingGraphPassword(e.target.value);
              notifyGraphCloudSelection({
                masterPassword: e.target.value,
                importExisting: true,
                credentialsStored: false,
              });
            }}
            placeholder="Aura instance password"
            autoComplete="new-password"
          />
          <p className="text-xs text-grey-600 leading-relaxed">
            Aura shows this password only once, when the instance was created, and it can't be
            retrieved again afterward — enter it here to link this instance. Stored as a workspace
            secret on save.
          </p>
        </div>
      ) : selectedResourceHasStoredCredentials && componentType === 'graphs' && resourceId ? (
        <p className="text-xs text-emerald-700 leading-relaxed rounded-md border border-emerald-500/25 bg-emerald-500/5 p-3">
          {service === 'memorystore' || service === 'azure-redis'
            ? 'Ductape retrieves the Redis credential through your cloud connection and stores it as a workspace secret.'
            : 'Credentials for this instance are already in workspace secrets — no password needed.'}
        </p>
      ) : null}

      {service === 'atlas-cluster' && (
        <div className="space-y-1.5">
          <Label htmlFor={`atlas-db-name-${envSlug}`}>Database name</Label>
          <Input
            id={`atlas-db-name-${envSlug}`}
            className="mt-0 bg-white"
            value={mongoDbName}
            onChange={(e) => {
              setMongoDbName(e.target.value);
              notifyDatabaseCloudSelection({ dbName: e.target.value });
            }}
            placeholder="e.g. mydb (leave empty to connect without selecting a database)"
          />
        </div>
      )}

      {service === 'aura-instance' && (
        <div className="space-y-1.5">
          <Label htmlFor={`neo4j-db-name-${envSlug}`}>Database name</Label>
          <Input
            id={`neo4j-db-name-${envSlug}`}
            className="mt-0 bg-white"
            value={graphDatabase}
            onChange={(e) => {
              setGraphDatabase(e.target.value);
              notifyGraphCloudSelection({ database: e.target.value });
            }}
            placeholder="e.g. neo4j (leave empty for default)"
          />
        </div>
      )}

      {canProvision && (
        <div className="flex flex-col gap-2 pt-2 border-t border-grey-300">
          <div className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[200px]">
              <Label>Create new (optional name)</Label>
              <Input
                className="mt-1.5 bg-white"
                value={provisionName}
                onChange={(e) => {
                  setProvisionName(e.target.value);
                  if (componentType === 'storage' && storageProvider) {
                    notifyStorageCloudSelection({
                      bucketName: storageProvider !== 'azure' ? e.target.value : undefined,
                      containerName: storageProvider === 'azure' ? e.target.value : undefined,
                    });
                  } else if (componentType === 'databases') {
                    setResourceId('');
                    setExistingDbPassword('');
                    notifyDatabaseCloudSelection({
                      instance: e.target.value,
                      importExisting: false,
                      masterPassword: '',
                    });
                  } else if (componentType === 'messageBrokers') {
                    notifyBrokerCloudSelection({ queueName: e.target.value });
                  } else if (componentType === 'graphs') {
                    setResourceId('');
                    notifyGraphCloudSelection({ instance: e.target.value, importExisting: false });
                  }
                }}
                placeholder={
                  service === 'rds'
                    ? 'db instance id (same name across envs = one RDS)'
                      : service === 'cloudsql'
                      ? 'cloud sql instance id (optional)'
                      : service === 'pubsub'
                        ? 'topic name (optional)'
                      : service === 'spanner-graph'
                        ? 'spanner instance id (optional)'
                      : service === 'vertex-vector-search'
                        ? 'index endpoint name (optional)'
                      : service === 'neptune'
                      ? 'cluster id (optional)'
                      : service === 'opensearch'
                        ? 'domain name (optional)'
                        : 'auto-generated if empty'
                }
              />
            </div>
            {databaseEngine === 'redis' && (
              <div className="w-full space-y-3">
                <p className="text-xs text-grey-600">Creates a paid managed Redis instance on your cloud account. Your application needs private network access; Azure also requires a private endpoint after creation.</p>
                <details className="text-xs text-grey-600"><summary>Cloud setup and permissions</summary>
                  <p className="mt-2">{service === 'memorystore'
                    ? 'Enable the Memorystore Redis API. Allow redis.instances.list, redis.instances.create and redis.instances.getAuthString. Prepare Private Service Access on the selected VPC. Use the returned CA certificate when connecting over TLS.'
                    : service === 'elasticache'
                    ? 'Allow elasticache:DescribeReplicationGroups and elasticache:CreateReplicationGroup. Supply an existing cache subnet group and security groups that allow your application to connect on port 6379.'
                    : 'Allow Microsoft.Cache/redisEnterprise read/write, databases read/write and databases/listKeys/action. After creation, configure a private endpoint and DNS for application connectivity.'}</p>
                </details>
                {(service === 'memorystore' ? [
                  ['authorizedNetwork', 'VPC network resource path'], ['memorySizeGb', 'Memory (GB, default 1)'],
                ] : service === 'elasticache' ? [
                  ['cacheSubnetGroupName', 'Cache subnet group'], ['securityGroupIds', 'Security group IDs (comma separated)'], ['nodeType', 'Node type (e.g. cache.t4g.micro)'],
                ] : [['resourceGroup', 'Resource group'], ['sku', 'Managed Redis SKU (e.g. Balanced_B0)']]).map(([key, label]) => (
                  <div key={key}><Label>{label}</Label><Input className="mt-1.5" value={Array.isArray(redis[key]) ? (redis[key] as string[]).join(',') : String(redis[key] ?? '')}
                    onChange={e => setRedis(previous => ({ ...previous, [key]: key === 'securityGroupIds' ? e.target.value.split(',').map(v => v.trim()).filter(Boolean) : key === 'memorySizeGb' ? Number(e.target.value) : e.target.value }))} /></div>
                ))}
              </div>
            )}
            {(service === 'rds' || service === 'cloudsql') && (
              <div className="flex-1 min-w-[160px]">
                <Label>Database name</Label>
                <Input
                  className="mt-1.5 bg-white"
                  value={provisionDbName}
                  onChange={(e) => setProvisionDbName(e.target.value)}
                  placeholder="e.g. myapp (default: ductape)"
                />
              </div>
            )}
            {deferProvisionComponentTypes.has(componentType) ? (
              <p className="text-xs text-grey-600 self-center">
                New resources are created when you save the component
              </p>
            ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="gap-1"
              disabled={provisionMutation.isPending}
              onClick={() => provisionMutation.mutate()}
            >
              {provisionMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Provision
            </Button>
            )}
          </div>
          {provisionSlow && (
            <p className="text-xs text-amber-700">
              Provisioning may take 10–20 minutes. Keep this tab open until it completes.
            </p>
          )}
        </div>
      )}
    </div>
  );
}