import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Save, X, Eye, EyeOff, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { ProductEnvOption, getEnvDisplayName } from '@/utils/assetEnvironments';

export type EditableAssetKind = 'database' | 'graph' | 'vector' | 'storage' | 'messageBroker';

export interface AssetEnvEditorFormProps {
  kind: EditableAssetKind;
  mode: 'add' | 'edit';
  /** Available product envs (for 'add' mode, pass unconfigured envs). */
  envOptions: ProductEnvOption[];
  /** Existing env object when mode === 'edit'. */
  initialEnv?: Record<string, any>;
  isSaving: boolean;
  onCancel: () => void;
  /** Called with a single environment object ready for the asset update call. */
  onSubmit: (envPayload: Record<string, any>) => Promise<void>;
}

export default function AssetEnvEditorForm({
  kind,
  mode,
  envOptions,
  initialEnv,
  isSaving,
  onCancel,
  onSubmit,
}: AssetEnvEditorFormProps) {
  const [slug, setSlug] = useState<string>(
    mode === 'edit' ? (initialEnv?.slug || '') : (envOptions[0]?.slug || ''),
  );
  const [showSecret, setShowSecret] = useState(false);

  // Database & Graph fields
  const [connectionUrl, setConnectionUrl] = useState<string>(initialEnv?.connection_url || '');
  const [description, setDescription] = useState<string>(initialEnv?.description || '');
  const [username, setUsername] = useState<string>(initialEnv?.username || '');
  const [password, setPassword] = useState<string>(initialEnv?.password || '');
  const [databaseName, setDatabaseName] = useState<string>(initialEnv?.database || '');
  const [region, setRegion] = useState<string>(initialEnv?.region || '');

  // Vector fields
  const [endpoint, setEndpoint] = useState<string>(initialEnv?.endpoint || '');
  const [apiKey, setApiKey] = useState<string>(initialEnv?.apiKey || '');
  const [indexName, setIndexName] = useState<string>(initialEnv?.index || '');
  const [namespace, setNamespace] = useState<string>(initialEnv?.namespace || '');

  // Storage fields
  const existingConfig = (initialEnv?.config && typeof initialEnv.config === 'object') ? initialEnv.config : {};
  const [storageProvider, setStorageProvider] = useState<string>(
    (initialEnv?.type || 'aws').toLowerCase(),
  );
  const [bucketName, setBucketName] = useState<string>(existingConfig.bucketName || existingConfig.bucket || '');
  const [awsRegion, setAwsRegion] = useState<string>(existingConfig.region || 'us-east-1');
  const [accessKeyId, setAccessKeyId] = useState<string>(existingConfig.accessKeyId || '');
  const [secretAccessKey, setSecretAccessKey] = useState<string>(existingConfig.secretAccessKey || '');
  const [containerName, setContainerName] = useState<string>(existingConfig.containerName || '');
  const [azureConnectionString, setAzureConnectionString] = useState<string>(existingConfig.connectionString || '');
  const [gcpServiceAccountJson, setGcpServiceAccountJson] = useState<string>(
    existingConfig.config ? JSON.stringify(existingConfig.config, null, 2) : '',
  );
  const [cloudinaryCloudName, setCloudinaryCloudName] = useState<string>(existingConfig.cloudName || '');
  const [cloudinaryApiKey, setCloudinaryApiKey] = useState<string>(existingConfig.apiKey || '');
  const [cloudinaryApiSecret, setCloudinaryApiSecret] = useState<string>(existingConfig.apiSecret || '');
  const [cloudinaryFolder, setCloudinaryFolder] = useState<string>(existingConfig.folder || '');

  // Message broker fields
  const [brokerType, setBrokerType] = useState<string>(
    (initialEnv?.type || 'rabbitmq').toLowerCase(),
  );
  const [rabbitmqUrl, setRabbitmqUrl] = useState<string>(existingConfig.url || '');
  const [redisHost, setRedisHost] = useState<string>(existingConfig.host || '');
  const [redisPort, setRedisPort] = useState<string>(existingConfig.port ? String(existingConfig.port) : '6379');
  const [redisPassword, setRedisPassword] = useState<string>(existingConfig.password || '');
  const [sqsQueueUrl, setSqsQueueUrl] = useState<string>(existingConfig.queueUrl || '');
  const [kafkaBrokers, setKafkaBrokers] = useState<string>(
    Array.isArray(existingConfig.brokers) ? existingConfig.brokers.join(', ') : (existingConfig.brokers || ''),
  );
  const [kafkaClientId, setKafkaClientId] = useState<string>(existingConfig.clientId || '');
  const [kafkaGroupId, setKafkaGroupId] = useState<string>(existingConfig.groupId || '');
  // Kept from the existing config so editing an authenticated Kafka environment does not drop its SSL/SASL.
  const [kafkaSsl, setKafkaSsl] = useState<boolean>(existingConfig.ssl === true);
  const [kafkaSaslMechanism, setKafkaSaslMechanism] = useState<string>(existingConfig.sasl?.mechanism || 'none');
  const [kafkaSaslUsername, setKafkaSaslUsername] = useState<string>(existingConfig.sasl?.username || '');
  const [kafkaSaslPassword, setKafkaSaslPassword] = useState<string>(existingConfig.sasl?.password || '');
  const [gcpProjectId, setGcpProjectId] = useState<string>(existingConfig.projectId || '');
  const [natsServers, setNatsServers] = useState<string>(
    Array.isArray(existingConfig.servers) ? existingConfig.servers.join(', ') : (existingConfig.servers || ''),
  );
  const [natsToken, setNatsToken] = useState<string>(existingConfig.token || '');

  const handleGcpFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = String(ev.target?.result || '');
        const parsed = JSON.parse(text);
        setGcpServiceAccountJson(JSON.stringify(parsed, null, 2));
        if (parsed.project_id && !gcpProjectId) {
          setGcpProjectId(parsed.project_id);
        }
        toast.success('Service account JSON loaded');
      } catch {
        toast.error('Invalid JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!slug.trim()) {
      toast.error('Please select an environment');
      return;
    }

    if (kind === 'database') {
      if (!connectionUrl.trim()) {
        toast.error('Connection URL is required');
        return;
      }
      await onSubmit({
        slug,
        connection_url: connectionUrl.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
      });
      return;
    }

    if (kind === 'graph') {
      if (!connectionUrl.trim()) {
        toast.error('Connection URL is required');
        return;
      }
      await onSubmit({
        slug,
        connection_url: connectionUrl.trim(),
        ...(username.trim() ? { username: username.trim() } : {}),
        ...(password.trim() ? { password: password.trim() } : {}),
        ...(databaseName.trim() ? { database: databaseName.trim() } : {}),
        ...(region.trim() ? { region: region.trim() } : {}),
      });
      return;
    }

    if (kind === 'vector') {
      if (!endpoint.trim() && !apiKey.trim()) {
        toast.error('Endpoint URL or API key is required');
        return;
      }
      await onSubmit({
        slug,
        ...(endpoint.trim() ? { endpoint: endpoint.trim() } : {}),
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        ...(indexName.trim() ? { index: indexName.trim() } : {}),
        ...(namespace.trim() ? { namespace: namespace.trim() } : {}),
      });
      return;
    }

    if (kind === 'storage') {
      let config: Record<string, any> = {};
      if (storageProvider === 'aws') {
        if (!bucketName.trim()) {
          toast.error('Bucket name is required');
          return;
        }
        config = {
          bucketName: bucketName.trim(),
          region: awsRegion.trim() || 'us-east-1',
          ...(accessKeyId.trim() ? { accessKeyId: accessKeyId.trim() } : {}),
          ...(secretAccessKey.trim() ? { secretAccessKey: secretAccessKey.trim() } : {}),
        };
      } else if (storageProvider === 'azure') {
        if (!containerName.trim()) {
          toast.error('Container name is required');
          return;
        }
        config = {
          containerName: containerName.trim(),
          ...(azureConnectionString.trim() ? { connectionString: azureConnectionString.trim() } : {}),
        };
      } else if (storageProvider === 'gcp') {
        if (!bucketName.trim()) {
          toast.error('Bucket name is required');
          return;
        }
        let parsedCreds: Record<string, any> | undefined;
        if (gcpServiceAccountJson.trim()) {
          try {
            parsedCreds = JSON.parse(gcpServiceAccountJson);
          } catch {
            toast.error('GCP service account JSON is invalid');
            return;
          }
        }
        config = {
          bucketName: bucketName.trim(),
          ...(parsedCreds ? { config: parsedCreds } : {}),
        };
      } else if (storageProvider === 'cloudinary') {
        if (!cloudinaryCloudName.trim()) {
          toast.error('Cloudinary Cloud Name is required');
          return;
        }
        if (!cloudinaryApiKey.trim() || !cloudinaryApiSecret.trim()) {
          toast.error('Cloudinary API Key and API Secret are required');
          return;
        }
        config = {
          cloudName: cloudinaryCloudName.trim(),
          apiKey: cloudinaryApiKey.trim(),
          apiSecret: cloudinaryApiSecret.trim(),
          ...(cloudinaryFolder.trim() ? { folder: cloudinaryFolder.trim() } : {}),
        };
      }

      await onSubmit({
        slug,
        type: storageProvider,
        config,
      });
      return;
    }

    if (kind === 'messageBroker') {
      let config: Record<string, any> = {};
      if (brokerType === 'rabbitmq') {
        if (!rabbitmqUrl.trim()) {
          toast.error('RabbitMQ URL is required');
          return;
        }
        config = { url: rabbitmqUrl.trim() };
      } else if (brokerType === 'redis') {
        if (!redisHost.trim()) {
          toast.error('Redis host is required');
          return;
        }
        config = {
          host: redisHost.trim(),
          port: parseInt(redisPort, 10) || 6379,
          ...(redisPassword.trim() ? { password: redisPassword.trim() } : {}),
        };
      } else if (brokerType === 'aws_sqs') {
        if (!awsRegion.trim()) {
          toast.error('AWS region is required');
          return;
        }
        config = {
          region: awsRegion.trim(),
          ...(sqsQueueUrl.trim() ? { queueUrl: sqsQueueUrl.trim() } : {}),
          ...(accessKeyId.trim() ? { accessKeyId: accessKeyId.trim() } : {}),
          ...(secretAccessKey.trim() ? { secretAccessKey: secretAccessKey.trim() } : {}),
        };
      } else if (brokerType === 'kafka') {
        const brokers = kafkaBrokers.split(',').map((b) => b.trim()).filter(Boolean);
        if (brokers.length === 0) {
          toast.error('At least one Kafka broker address is required');
          return;
        }
        const sasl = kafkaSaslMechanism !== 'none';
        if (sasl && (!kafkaSaslUsername.trim() || !kafkaSaslPassword)) {
          toast.error('SASL username and password are required');
          return;
        }
        config = {
          brokers,
          ...(kafkaClientId.trim() ? { clientId: kafkaClientId.trim() } : {}),
          ...(kafkaGroupId.trim() ? { groupId: kafkaGroupId.trim() } : {}),
          ...(kafkaSsl ? { ssl: true } : {}),
          ...(sasl ? { sasl: { mechanism: kafkaSaslMechanism, username: kafkaSaslUsername.trim(), password: kafkaSaslPassword } } : {}),
        };
      } else if (brokerType === 'google_pubsub') {
        if (!gcpProjectId.trim()) {
          toast.error('GCP project ID is required');
          return;
        }
        let parsedCreds: Record<string, any> | undefined;
        if (gcpServiceAccountJson.trim()) {
          try {
            parsedCreds = JSON.parse(gcpServiceAccountJson);
          } catch {
            toast.error('GCP service account JSON is invalid');
            return;
          }
        }
        config = {
          projectId: gcpProjectId.trim(),
          ...(parsedCreds ? { credentials: parsedCreds } : {}),
        };
      } else if (brokerType === 'nats') {
        const servers = natsServers.split(',').map((s) => s.trim()).filter(Boolean);
        if (servers.length === 0) {
          toast.error('At least one NATS server is required');
          return;
        }
        config = {
          servers,
          ...(natsToken.trim() ? { token: natsToken.trim() } : {}),
        };
      }

      await onSubmit({
        slug,
        type: brokerType,
        config,
      });
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-lg border border-primary/40 p-6 shadow-sm space-y-4"
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-grey">
            {mode === 'add' ? 'Configure Environment' : `Edit Environment: ${slug}`}
          </h3>
          <p className="text-xs text-grey-600 mt-0.5">
            {mode === 'add'
              ? 'Existing environments will remain untouched.'
              : 'Only this environment will be updated; all other environments remain untouched.'}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isSaving}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {mode === 'add' && (
        <div>
          <Label className="text-sm font-semibold text-grey">Environment</Label>
          <Select value={slug} onValueChange={setSlug}>
            <SelectTrigger className="mt-1">
              <SelectValue placeholder="Select an environment" />
            </SelectTrigger>
            <SelectContent>
              {envOptions.map((env) => (
                <SelectItem key={env.slug} value={env.slug}>
                  {getEnvDisplayName(env)} ({env.slug})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {kind === 'database' && (
        <div className="space-y-3">
          <div>
            <Label className="text-sm font-semibold text-grey">Connection URL</Label>
            <div className="relative mt-1">
              <Input
                type={showSecret ? 'text' : 'password'}
                value={connectionUrl}
                onChange={(e) => setConnectionUrl(e.target.value)}
                placeholder="postgresql://user:password@host:5432/dbname"
                className="font-mono text-sm pr-10"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-grey-600 hover:text-grey"
              >
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <Label className="text-sm font-semibold text-grey">Description (optional)</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes for this environment"
              className="mt-1 text-sm"
            />
          </div>
        </div>
      )}

      {kind === 'graph' && (
        <div className="space-y-3">
          <div>
            <Label className="text-sm font-semibold text-grey">Connection URL</Label>
            <Input
              value={connectionUrl}
              onChange={(e) => setConnectionUrl(e.target.value)}
              placeholder="bolt://localhost:7687"
              className="mt-1 font-mono text-sm"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <Label className="text-sm font-semibold text-grey">Username (optional)</Label>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="neo4j"
                className="mt-1 font-mono text-sm"
              />
            </div>
            <div>
              <Label className="text-sm font-semibold text-grey">Password (optional)</Label>
              <div className="relative mt-1">
                <Input
                  type={showSecret ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="font-mono text-sm pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-grey-600 hover:text-grey"
                >
                  {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <Label className="text-sm font-semibold text-grey">Database (optional)</Label>
              <Input
                value={databaseName}
                onChange={(e) => setDatabaseName(e.target.value)}
                placeholder="neo4j"
                className="mt-1 font-mono text-sm"
              />
            </div>
            <div>
              <Label className="text-sm font-semibold text-grey">Region (optional)</Label>
              <Input
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="us-east-1"
                className="mt-1 font-mono text-sm"
              />
            </div>
          </div>
        </div>
      )}

      {kind === 'vector' && (
        <div className="space-y-3">
          <div>
            <Label className="text-sm font-semibold text-grey">Endpoint URL</Label>
            <Input
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://your-index.svc.pinecone.io"
              className="mt-1 font-mono text-sm"
            />
          </div>
          <div>
            <Label className="text-sm font-semibold text-grey">API Key</Label>
            <div className="relative mt-1">
              <Input
                type={showSecret ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="API key or $Secret{key}"
                className="font-mono text-sm pr-10"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-grey-600 hover:text-grey"
              >
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <Label className="text-sm font-semibold text-grey">Index (optional)</Label>
              <Input
                value={indexName}
                onChange={(e) => setIndexName(e.target.value)}
                placeholder="my-index"
                className="mt-1 font-mono text-sm"
              />
            </div>
            <div>
              <Label className="text-sm font-semibold text-grey">Namespace (optional)</Label>
              <Input
                value={namespace}
                onChange={(e) => setNamespace(e.target.value)}
                placeholder="default"
                className="mt-1 font-mono text-sm"
              />
            </div>
          </div>
        </div>
      )}

      {kind === 'storage' && (
        <div className="space-y-3">
          <div>
            <Label className="text-sm font-semibold text-grey">Storage Provider</Label>
            <Select value={storageProvider} onValueChange={setStorageProvider}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="aws">AWS S3</SelectItem>
                <SelectItem value="azure">Azure Blob Storage</SelectItem>
                <SelectItem value="gcp">Google Cloud Storage</SelectItem>
                <SelectItem value="cloudinary">Cloudinary</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {storageProvider === 'aws' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-semibold text-grey">Bucket Name</Label>
                <Input value={bucketName} onChange={(e) => setBucketName(e.target.value)} placeholder="my-bucket" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Region</Label>
                <Input value={awsRegion} onChange={(e) => setAwsRegion(e.target.value)} placeholder="us-east-1" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Access Key ID</Label>
                <Input value={accessKeyId} onChange={(e) => setAccessKeyId(e.target.value)} placeholder="AKIA..." className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Secret Access Key</Label>
                <Input type={showSecret ? 'text' : 'password'} value={secretAccessKey} onChange={(e) => setSecretAccessKey(e.target.value)} placeholder="Secret key" className="mt-1 font-mono text-sm" />
              </div>
            </div>
          )}

          {storageProvider === 'azure' && (
            <div className="space-y-3">
              <div>
                <Label className="text-sm font-semibold text-grey">Container Name</Label>
                <Input value={containerName} onChange={(e) => setContainerName(e.target.value)} placeholder="my-container" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Connection String</Label>
                <Input type={showSecret ? 'text' : 'password'} value={azureConnectionString} onChange={(e) => setAzureConnectionString(e.target.value)} placeholder="DefaultEndpointsProtocol=https;..." className="mt-1 font-mono text-sm" />
              </div>
            </div>
          )}

          {storageProvider === 'gcp' && (
            <div className="space-y-3">
              <div>
                <Label className="text-sm font-semibold text-grey">Bucket Name</Label>
                <Input value={bucketName} onChange={(e) => setBucketName(e.target.value)} placeholder="my-gcs-bucket" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold text-grey">Service Account JSON</Label>
                  <label className="inline-flex items-center gap-1 text-xs text-primary cursor-pointer hover:underline">
                    <Upload className="h-3.5 w-3.5" />
                    Upload JSON
                    <input type="file" accept=".json" className="hidden" onChange={handleGcpFileUpload} />
                  </label>
                </div>
                <textarea
                  value={gcpServiceAccountJson}
                  onChange={(e) => setGcpServiceAccountJson(e.target.value)}
                  placeholder='{"type": "service_account", ...}'
                  rows={4}
                  className="mt-1 w-full rounded-md border border-grey-400 p-2 font-mono text-xs"
                />
              </div>
            </div>
          )}

          {storageProvider === 'cloudinary' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-semibold text-grey">Cloud Name</Label>
                <Input value={cloudinaryCloudName} onChange={(e) => setCloudinaryCloudName(e.target.value)} placeholder="your-cloud-name" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Folder (optional)</Label>
                <Input value={cloudinaryFolder} onChange={(e) => setCloudinaryFolder(e.target.value)} placeholder="e.g., ductape/uploads" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">API Key</Label>
                <Input value={cloudinaryApiKey} onChange={(e) => setCloudinaryApiKey(e.target.value)} placeholder="123456789012345" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">API Secret</Label>
                <Input type={showSecret ? 'text' : 'password'} value={cloudinaryApiSecret} onChange={(e) => setCloudinaryApiSecret(e.target.value)} placeholder="API secret" className="mt-1 font-mono text-sm" />
              </div>
            </div>
          )}
        </div>
      )}

      {kind === 'messageBroker' && (
        <div className="space-y-3">
          <div>
            <Label className="text-sm font-semibold text-grey">Broker Type</Label>
            <Select value={brokerType} onValueChange={setBrokerType}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rabbitmq">RabbitMQ</SelectItem>
                <SelectItem value="redis">Redis Pub/Sub</SelectItem>
                <SelectItem value="aws_sqs">AWS SQS</SelectItem>
                <SelectItem value="kafka">Apache Kafka</SelectItem>
                <SelectItem value="google_pubsub">Google Pub/Sub</SelectItem>
                <SelectItem value="nats">NATS</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {brokerType === 'rabbitmq' && (
            <div>
              <Label className="text-sm font-semibold text-grey">RabbitMQ URL</Label>
              <Input type={showSecret ? 'text' : 'password'} value={rabbitmqUrl} onChange={(e) => setRabbitmqUrl(e.target.value)} placeholder="amqp://user:pass@host:5672" className="mt-1 font-mono text-sm" />
            </div>
          )}

          {brokerType === 'redis' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <Label className="text-sm font-semibold text-grey">Host</Label>
                <Input value={redisHost} onChange={(e) => setRedisHost(e.target.value)} placeholder="localhost" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Port</Label>
                <Input value={redisPort} onChange={(e) => setRedisPort(e.target.value)} placeholder="6379" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Password (optional)</Label>
                <Input type={showSecret ? 'text' : 'password'} value={redisPassword} onChange={(e) => setRedisPassword(e.target.value)} placeholder="Password" className="mt-1 font-mono text-sm" />
              </div>
            </div>
          )}

          {brokerType === 'aws_sqs' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-semibold text-grey">AWS Region</Label>
                <Input value={awsRegion} onChange={(e) => setAwsRegion(e.target.value)} placeholder="us-east-1" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Queue URL (optional)</Label>
                <Input value={sqsQueueUrl} onChange={(e) => setSqsQueueUrl(e.target.value)} placeholder="https://sqs..." className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Access Key ID</Label>
                <Input value={accessKeyId} onChange={(e) => setAccessKeyId(e.target.value)} placeholder="AKIA..." className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Secret Access Key</Label>
                <Input type={showSecret ? 'text' : 'password'} value={secretAccessKey} onChange={(e) => setSecretAccessKey(e.target.value)} placeholder="Secret key" className="mt-1 font-mono text-sm" />
              </div>
            </div>
          )}

          {brokerType === 'kafka' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <Label className="text-sm font-semibold text-grey">Brokers (comma-separated)</Label>
                <Input value={kafkaBrokers} onChange={(e) => setKafkaBrokers(e.target.value)} placeholder="localhost:9092" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Client ID (optional)</Label>
                <Input value={kafkaClientId} onChange={(e) => setKafkaClientId(e.target.value)} placeholder="my-app" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Group ID (optional)</Label>
                <Input value={kafkaGroupId} onChange={(e) => setKafkaGroupId(e.target.value)} placeholder="my-group" className="mt-1 font-mono text-sm" />
              </div>
              <div className="md:col-span-2 flex items-center gap-2">
                <input
                  id="kafka-ssl"
                  type="checkbox"
                  checked={kafkaSsl}
                  onChange={(e) => setKafkaSsl(e.target.checked)}
                  className="h-4 w-4 rounded border-border"
                />
                <Label htmlFor="kafka-ssl" className="text-sm font-semibold text-grey">Use SSL/TLS</Label>
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">SASL authentication</Label>
                <Select value={kafkaSaslMechanism} onValueChange={setKafkaSaslMechanism}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="plain">PLAIN</SelectItem>
                    <SelectItem value="scram-sha-256">SCRAM-SHA-256</SelectItem>
                    <SelectItem value="scram-sha-512">SCRAM-SHA-512</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {kafkaSaslMechanism !== 'none' && (
                <>
                  <div>
                    <Label className="text-sm font-semibold text-grey">SASL username</Label>
                    <Input value={kafkaSaslUsername} onChange={(e) => setKafkaSaslUsername(e.target.value)} placeholder="kafka-user" className="mt-1 font-mono text-sm" />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-sm font-semibold text-grey">SASL password</Label>
                    <div className="relative mt-1">
                      <Input
                        type={showSecret ? 'text' : 'password'}
                        value={kafkaSaslPassword}
                        onChange={(e) => setKafkaSaslPassword(e.target.value)}
                        placeholder="Password or $Secret{KAFKA_PASSWORD}"
                        className="pr-10 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-grey-600 hover:text-grey"
                        aria-label={showSecret ? 'Hide password' : 'Show password'}
                      >
                        {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {kafkaSaslMechanism === 'plain' && !kafkaSsl && (
                      <p className="mt-1 text-xs text-orange">PLAIN without SSL sends the password unencrypted. Turn on SSL unless the brokers are on a private network.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {brokerType === 'google_pubsub' && (
            <div className="space-y-3">
              <div>
                <Label className="text-sm font-semibold text-grey">GCP Project ID</Label>
                <Input value={gcpProjectId} onChange={(e) => setGcpProjectId(e.target.value)} placeholder="my-gcp-project" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold text-grey">Service Account JSON (optional)</Label>
                  <label className="inline-flex items-center gap-1 text-xs text-primary cursor-pointer hover:underline">
                    <Upload className="h-3.5 w-3.5" />
                    Upload JSON
                    <input type="file" accept=".json" className="hidden" onChange={handleGcpFileUpload} />
                  </label>
                </div>
                <textarea
                  value={gcpServiceAccountJson}
                  onChange={(e) => setGcpServiceAccountJson(e.target.value)}
                  placeholder='{"type": "service_account", ...}'
                  rows={4}
                  className="mt-1 w-full rounded-md border border-grey-400 p-2 font-mono text-xs"
                />
              </div>
            </div>
          )}

          {brokerType === 'nats' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-semibold text-grey">Servers (comma-separated)</Label>
                <Input value={natsServers} onChange={(e) => setNatsServers(e.target.value)} placeholder="nats://localhost:4222" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Token (optional)</Label>
                <Input type={showSecret ? 'text' : 'password'} value={natsToken} onChange={(e) => setNatsToken(e.target.value)} placeholder="Token" className="mt-1 font-mono text-sm" />
              </div>
            </div>
          )}

          {storageProvider === 'cloudinary' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-semibold text-grey">Cloud Name</Label>
                <Input value={cloudinaryCloudName} onChange={(e) => setCloudinaryCloudName(e.target.value)} placeholder="your-cloud-name" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">Folder (optional)</Label>
                <Input value={cloudinaryFolder} onChange={(e) => setCloudinaryFolder(e.target.value)} placeholder="e.g., ductape/uploads" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">API Key</Label>
                <Input value={cloudinaryApiKey} onChange={(e) => setCloudinaryApiKey(e.target.value)} placeholder="123456789012345" className="mt-1 font-mono text-sm" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-grey">API Secret</Label>
                <Input type={showSecret ? 'text' : 'password'} value={cloudinaryApiSecret} onChange={(e) => setCloudinaryApiSecret(e.target.value)} placeholder="API secret" className="mt-1 font-mono text-sm" />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-grey-300">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={isSaving} className="gap-1.5">
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {mode === 'add' ? 'Add Environment' : 'Save Changes'}
        </Button>
      </div>
    </form>
  );
}
