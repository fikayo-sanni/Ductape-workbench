import { useState, useEffect } from 'react';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import CloudRegionSelect from '@/components/cloud/CloudRegionSelect';
import { HardDrive, Save, ChevronRight, Loader2, CheckCircle, Upload, Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '@/store/useAuth';
import productServicesReal from '@/services/productServicesReal';
import productServices from '@/services/productServices';
import { useSDKProxy } from '@/services/sdkProxy';
import { StorageProviders } from '@ductape/sdk/dist/types';

interface NewStorageTabContentProps {
  tabId: string;
  data?: any;
}

interface EnvConfig {
  slug: string;
  env_name: string;
  type: string;
  // AWS
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  // Azure
  containerName: string;
  connectionString: string;
  // GCP
  gcpBucketName: string;
  gcpConfigType: string;
  gcpProjectId: string;
  gcpPrivateKeyId: string;
  gcpPrivateKey: string;
  gcpClientEmail: string;
  gcpClientId: string;
  gcpAuthUri: string;
  gcpTokenUri: string;
  gcpAuthProviderX509CertUrl: string;
  gcpClientX509CertUrl: string;
  gcpUniverseDomain: string;
  // Cloudinary
  cloudinaryCloudName?: string;
  cloudinaryApiKey?: string;
  cloudinaryApiSecret?: string;
  cloudinaryFolder?: string;
}

export default function NewStorageTabContent({ tabId, data }: NewStorageTabContentProps) {
  const { closeTab, openTab, tabs, updateTab, setActiveTab } = useWorkbenchStore();
  const { user, currentWorkspaceId } = useAuth();
  const queryClient = useQueryClient();

  // Extract product context from data
  const product = data?.productId ? {
    _id: data.productId,
    name: data.productName,
    tag: data.productTag,
    logo: data.productLogo,
    envs: data.productEnvs || [],
    workspace_id: data.workspaceId || currentWorkspaceId
  } : null;

  // Create calls go through the workspace-level proxy; the product builder that
  // useDuctape returns has no caches/databases/jobs/... modules.
  const sdkProxy = useSDKProxy(
    product?.workspace_id || currentWorkspaceId
      ? {
          workspace_id: product?.workspace_id || currentWorkspaceId || '',
          user_id: user?._id || '',
          token: user?.auth_token || '',
          public_key: user?.public_key || '',
        }
      : null
  );

  const [formData, setFormData] = useState({
    name: '',
    tag: '',
  });

  const [envConfigs, setEnvConfigs] = useState<EnvConfig[]>([]);
  const [showEnvs, setShowEnvs] = useState(false);
  const [showSecretKeys, setShowSecretKeys] = useState<Record<string, boolean>>({});

  // Fetch product data if productId is provided but productEnvs is not
  const { data: productsData, isLoading: loadingProducts } = useQuery({
    queryKey: ['products', currentWorkspaceId, data?.productId],
    queryFn: () =>
      productServicesReal.fetchProducts({
        workspace_id: currentWorkspaceId || '',
        user_id: user?._id || '',
        public_key: user?.public_key || '',
        status: 'all',
      }),
    enabled: !!data?.productId && !data?.productEnvs,
  });

  // Find the specific product from the fetched data (if not already extracted from context)
  const fetchedProduct = productsData?.data?.find((p: any) => p._id === data?.productId);
  const productEnvs = data?.productEnvs || fetchedProduct?.envs || product?.envs || [];

  // Initialize env configs from product environments
  useEffect(() => {
    if (productEnvs && productEnvs.length > 0 && envConfigs.length === 0) {
      setEnvConfigs(
        productEnvs.map((env: any) => ({
          slug: env.slug,
          env_name: env.env_name,
          type: '',
          bucketName: '',
          accessKeyId: '',
          secretAccessKey: '',
          region: 'us-east-1',
          containerName: '',
          connectionString: '',
          gcpBucketName: '',
          gcpConfigType: '',
          gcpProjectId: '',
          gcpPrivateKeyId: '',
          gcpPrivateKey: '',
          gcpClientEmail: '',
          gcpClientId: '',
          gcpAuthUri: '',
          gcpTokenUri: '',
          gcpAuthProviderX509CertUrl: '',
          gcpClientX509CertUrl: '',
          gcpUniverseDomain: '',
          cloudinaryCloudName: '',
          cloudinaryApiKey: '',
          cloudinaryApiSecret: '',
          cloudinaryFolder: '',
        }))
      );
    }
  }, [productEnvs]);

  // Build provider-specific config
  const buildConfigForProvider = (env: EnvConfig, type: string) => {
    switch (type.toLowerCase()) {
      case 'aws':
        return {
          bucketName: env.bucketName,
          accessKeyId: env.accessKeyId,
          secretAccessKey: env.secretAccessKey,
          region: env.region,
        };
      case 'azure':
        return {
          containerName: env.containerName,
          connectionString: env.connectionString,
        };
      case 'gcp':
        return {
          bucketName: env.gcpBucketName,
          config: {
            type: env.gcpConfigType,
            project_id: env.gcpProjectId,
            private_key_id: env.gcpPrivateKeyId,
            private_key: env.gcpPrivateKey,
            client_email: env.gcpClientEmail,
            client_id: env.gcpClientId,
            auth_uri: env.gcpAuthUri,
            token_uri: env.gcpTokenUri,
            auth_provider_x509_cert_url: env.gcpAuthProviderX509CertUrl,
            client_x509_cert_url: env.gcpClientX509CertUrl,
            universe_domain: env.gcpUniverseDomain,
          },
        };
      case 'cloudinary':
        return {
          cloudName: env.cloudinaryCloudName || '',
          apiKey: env.cloudinaryApiKey || '',
          apiSecret: env.cloudinaryApiSecret || '',
          ...(env.cloudinaryFolder ? { folder: env.cloudinaryFolder } : {}),
        };
      default:
        return {};
    }
  };

  // Create storage mutation
  const { mutateAsync: createStorage, isPending: isCreating } = useMutation({
    mutationFn: async (values: { name: string; tag: string; envs: Array<{ slug: string; type: string; config: any }> }) => {
      if (!sdkProxy) throw new Error('SDK proxy not initialized');
      if (!product?.tag) throw new Error('Product tag not found');

      const storage = await sdkProxy.storage.create({
        product: product.tag,
        name: values.name,
        tag: values.tag,
        envs: values.envs.map(env => ({
          slug: env.slug,
          type: env.type.toLowerCase() as StorageProviders,
          config: env.config,
        })),
      });
      return storage;
    },
    onSuccess: async () => {
      if (!product?._id || !user?._id || !user?.public_key || !currentWorkspaceId) {
        toast.error('Missing product or user information');
        return;
      }
      
      // Invalidate queries
      queryClient.invalidateQueries({ queryKey: ['storages'] });
      queryClient.invalidateQueries({ queryKey: ['products', currentWorkspaceId] });
      
      // Close the storage creation tab
      closeTab(tabId);
      
      // Fetch updated product data
      try {
        const productResponse = await productServices.fetchProduct({
          product_id: product._id,
          user_id: user._id,
          public_key: user.public_key,
          workspace_id: currentWorkspaceId,
        });

        if (productResponse?.data) {
          const updatedProduct = productResponse.data;
          
          // Find existing product tab
          const existingProductTab = tabs.find(
            (tab) => tab.type === 'product' && (tab.itemId === product._id || tab.data?._id === product._id)
          );

          if (existingProductTab) {
            // Update existing product tab with fresh data
            updateTab(existingProductTab.id, {
              data: updatedProduct,
            });
            // Switch to the product tab
            setActiveTab(existingProductTab.id);
          } else {
            // Open new product tab with fresh data
            openTab({
              id: `product-${product._id}-${Date.now()}`,
              type: 'product',
              title: updatedProduct.name || product.name || 'Product',
              itemId: product._id,
              data: updatedProduct,
            });
          }
        }
      } catch (error) {
        console.error('Failed to fetch updated product:', error);
        // Still try to open product tab even if fetch fails
        const existingProductTab = tabs.find(
          (tab) => tab.type === 'product' && (tab.itemId === product._id || tab.data?._id === product._id)
        );
        
        if (existingProductTab) {
          setActiveTab(existingProductTab.id);
        } else {
          // Fallback: open product tab with existing data
          openTab({
            id: `product-${product._id}-${Date.now()}`,
            type: 'product',
            title: product.name || 'Product',
            itemId: product._id,
            data: product,
          });
        }
      }
      
      toast.success('Storage created successfully');
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to create storage');
    },
  });

  const handleSave = async () => {
    if (!formData.name.trim()) {
      toast.error('Please enter a storage name');
      return;
    }

    if (!formData.tag.trim()) {
      toast.error('Please enter a storage tag');
      return;
    }

    // Validate at least one environment is configured
    const hasConfiguredEnv = envConfigs.some(env => env.type);
    if (!hasConfiguredEnv) {
      toast.error('Please configure at least one environment');
      return;
    }

    // Validate configured environments have required fields
    for (const env of envConfigs) {
      if (env.type) {
        if (env.type === 'AWS' && !env.bucketName) {
          toast.error(`Please enter bucket name for ${env.env_name}`);
          return;
        }
        if (env.type === 'Azure' && !env.containerName) {
          toast.error(`Please enter container name for ${env.env_name}`);
          return;
        }
        if (env.type === 'GCP' && !env.gcpBucketName) {
          toast.error(`Please enter bucket name for ${env.env_name}`);
          return;
        }
        if (env.type === 'Cloudinary' && (!env.cloudinaryCloudName?.trim() || !env.cloudinaryApiKey?.trim() || !env.cloudinaryApiSecret?.trim())) {
          toast.error(`Please enter Cloudinary Cloud Name, API Key, and API Secret for ${env.env_name}`);
          return;
        }
      }
    }

    if (!data?.productId || !product) {
      toast.error('No product selected');
      return;
    }

    try {
      await createStorage({
        name: formData.name,
        tag: formData.tag,
        envs: envConfigs
          .filter(env => env.type)
          .map(env => ({
            slug: env.slug,
            type: env.type,
            config: buildConfigForProvider(env, env.type),
          })),
      });
    } catch (error: any) {
      // Error already handled in mutation
    }
  };

  const handleCancel = () => {
    closeTab(tabId);
  };

  const handleNameChange = (value: string) => {
    setFormData({ ...formData, name: value });
    // Auto-generate tag from name
    const sanitizedTag = value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    setFormData(prev => ({ ...prev, name: value, tag: sanitizedTag }));
  };

  const handleContinue = () => {
    if (!formData.name.trim() || !formData.tag.trim()) {
      toast.error('Please fill in name and tag');
      return;
    }
    setShowEnvs(true);
  };

  const updateEnvConfig = (index: number, field: string, value: string) => {
    const updated = [...envConfigs];
    updated[index] = { ...updated[index], [field]: value };
    setEnvConfigs(updated);
  };

  // Show loading state while fetching product
  if (loadingProducts) {
    return (
      <div className="h-full flex items-center justify-center bg-grey-100">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
          <p className="text-sm text-grey-600">Loading product data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto bg-grey-100 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Product Context Header */}
        {product && (
          <div className="bg-gradient-to-r from-primary/5 to-primary/10 rounded-lg border border-primary/20 p-6">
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
                  <h2 className="text-xl font-bold text-grey">Creating storage for {product.name}</h2>
                  <span className="px-2 py-1 bg-primary/20 text-primary text-xs font-medium rounded">
                    {product.tag}
                  </span>
                </div>
                <p className="text-sm text-grey-600">
                  This storage will be automatically connected to your product and configured for its environments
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
        <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-lg bg-blue-500/10 flex items-center justify-center">
              <HardDrive className="h-6 w-6 text-blue-500" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-grey">Create New Storage</h1>
              <p className="text-sm text-grey-600">
                {product?.name ? `Adding to ${product.name}` : 'Configure cloud storage for file management'}
              </p>
            </div>
          </div>
        </div>

        {/* Form */}
        <div className="bg-white rounded-lg border border-grey-400 p-6 shadow-sm space-y-6">
          {/* Basic Info */}
          <div className="space-y-4">
            <div>
              <Label htmlFor="name" className="required">Storage Name</Label>
              <Input
                id="name"
                placeholder="e.g., Production Storage"
                value={formData.name}
                onChange={(e) => handleNameChange(e.target.value)}
                className="mt-2"
              />
              <p className="text-xs text-grey-600 mt-1">A friendly name for this storage configuration</p>
            </div>

            <div>
              <Label htmlFor="tag" className="required">Tag</Label>
              <div className="flex gap-2 mt-2">
                <Input
                  id="tag"
                  placeholder="e.g., my-product:prod-storage"
                  value={formData.tag}
                  onChange={(e) => setFormData({ ...formData, tag: e.target.value })}
                />
                <Button variant="outline" onClick={() => handleNameChange(formData.name)} size="sm">
                  Auto-generate
                </Button>
              </div>
              <p className="text-xs text-grey-600 mt-1">
                Format: product-name:storage-name (auto-generated from storage name)
              </p>
            </div>

            {!showEnvs && (
              <Button onClick={handleContinue} className="gap-2">
                Continue to Environment Configuration
                <ChevronRight className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Environment Configurations */}
          {showEnvs && (
            <div className="space-y-6 pt-6 border-t border-grey-400">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-grey">Environment Configuration</h3>
                <p className="text-sm text-grey-600">Configure storage for each environment</p>
              </div>

              {envConfigs.map((env, index) => (
                <div key={env.slug} className="p-4 rounded-lg space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-grey">{env.env_name}</h4>
                    <span className="text-xs text-grey-600">{env.slug}</span>
                  </div>

                  <div>
                    <Label htmlFor={`type-${index}`}>Storage Provider</Label>
                    <Select
                      value={env.type}
                      onValueChange={(value) => updateEnvConfig(index, 'type', value)}
                    >
                      <SelectTrigger id={`type-${index}`} className="mt-2 bg-white">
                        <SelectValue placeholder="Select storage provider" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AWS">AWS S3</SelectItem>
                        <SelectItem value="Azure">Azure Blob Storage</SelectItem>
                        <SelectItem value="GCP">Google Cloud Storage</SelectItem>
                        <SelectItem value="Cloudinary">Cloudinary</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Cloudinary Configuration */}
                  {env.type === 'Cloudinary' && (
                    <div className="space-y-4 pt-4 border-t border-grey-300">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`cloudinaryCloudName-${index}`} className="required">Cloud Name</Label>
                          <Input
                            id={`cloudinaryCloudName-${index}`}
                            placeholder="your-cloud-name"
                            value={env.cloudinaryCloudName || ''}
                            onChange={(e) => updateEnvConfig(index, 'cloudinaryCloudName', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`cloudinaryFolder-${index}`}>Folder (optional)</Label>
                          <Input
                            id={`cloudinaryFolder-${index}`}
                            placeholder="e.g., ductape/uploads"
                            value={env.cloudinaryFolder || ''}
                            onChange={(e) => updateEnvConfig(index, 'cloudinaryFolder', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`cloudinaryApiKey-${index}`} className="required">API Key</Label>
                          <Input
                            id={`cloudinaryApiKey-${index}`}
                            placeholder="123456789012345"
                            value={env.cloudinaryApiKey || ''}
                            onChange={(e) => updateEnvConfig(index, 'cloudinaryApiKey', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`cloudinaryApiSecret-${index}`} className="required">API Secret</Label>
                          <Input
                            id={`cloudinaryApiSecret-${index}`}
                            type={showSecretKeys[`${env.slug}-cloudinarySecret`] ? 'text' : 'password'}
                            placeholder="Your Cloudinary API secret"
                            value={env.cloudinaryApiSecret || ''}
                            onChange={(e) => updateEnvConfig(index, 'cloudinaryApiSecret', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* AWS Configuration */}
                  {env.type === 'AWS' && (
                    <div className="space-y-4 pt-4 border-t border-grey-300">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`bucketName-${index}`} className="required">Bucket Name</Label>
                          <Input
                            id={`bucketName-${index}`}
                            placeholder="my-bucket"
                            value={env.bucketName}
                            onChange={(e) => updateEnvConfig(index, 'bucketName', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`region-${index}`}>Region</Label>
                          <CloudRegionSelect
                            provider="aws"
                            id={`region-${index}`}
                            value={env.region}
                            onChange={(value) => updateEnvConfig(index, 'region', value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`accessKeyId-${index}`}>Access Key ID</Label>
                          <Input
                            id={`accessKeyId-${index}`}
                            placeholder="AKIAIOSFODNN7EXAMPLE"
                            value={env.accessKeyId}
                            onChange={(e) => updateEnvConfig(index, 'accessKeyId', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`secretAccessKey-${index}`}>Secret Access Key</Label>
                          <div className="relative mt-2">
                            <Input
                              id={`secretAccessKey-${index}`}
                              type={showSecretKeys[`${env.slug}-secretKey`] ? 'text' : 'password'}
                              placeholder="••••••••"
                              value={env.secretAccessKey}
                              onChange={(e) => updateEnvConfig(index, 'secretAccessKey', e.target.value)}
                              className="bg-white pr-10"
                            />
                            <button
                              type="button"
                              onClick={() => setShowSecretKeys(prev => ({ ...prev, [`${env.slug}-secretKey`]: !prev[`${env.slug}-secretKey`] }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-grey-600 hover:text-grey focus:outline-none"
                              aria-label={showSecretKeys[`${env.slug}-secretKey`] ? 'Hide secret key' : 'Show secret key'}
                            >
                              {showSecretKeys[`${env.slug}-secretKey`] ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Azure Configuration */}
                  {env.type === 'Azure' && (
                    <div className="space-y-4 pt-4 border-t border-grey-300">
                      <div>
                        <Label htmlFor={`containerName-${index}`} className="required">Container Name</Label>
                        <Input
                          id={`containerName-${index}`}
                          placeholder="my-container"
                          value={env.containerName}
                          onChange={(e) => updateEnvConfig(index, 'containerName', e.target.value)}
                          className="mt-2 bg-white"
                        />
                      </div>
                      <div>
                        <Label htmlFor={`connectionString-${index}`}>Connection String</Label>
                        <Input
                          id={`connectionString-${index}`}
                          type="password"
                          placeholder="DefaultEndpointsProtocol=https;..."
                          value={env.connectionString}
                          onChange={(e) => updateEnvConfig(index, 'connectionString', e.target.value)}
                          className="mt-2 bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* GCP Configuration */}
                  {env.type === 'GCP' && (
                    <div className="space-y-4 pt-4 border-t border-grey-300">
                      <div className="flex items-center justify-between">
                        <h5 className="text-sm font-medium text-grey">Service Account Credentials</h5>
                        <div className="relative">
                          <input
                            type="file"
                            accept=".json"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                const reader = new FileReader();
                                reader.onload = (event) => {
                                  try {
                                    const json = JSON.parse(event.target?.result as string);
                                    // Update all fields at once
                                    const updated = [...envConfigs];
                                    updated[index] = {
                                      ...updated[index],
                                      gcpConfigType: json.type || 'service_account',
                                      gcpProjectId: json.project_id || '',
                                      gcpPrivateKeyId: json.private_key_id || '',
                                      gcpPrivateKey: json.private_key || '',
                                      gcpClientEmail: json.client_email || '',
                                      gcpClientId: json.client_id || '',
                                      gcpAuthUri: json.auth_uri || 'https://accounts.google.com/o/oauth2/auth',
                                      gcpTokenUri: json.token_uri || 'https://oauth2.googleapis.com/token',
                                      gcpAuthProviderX509CertUrl: json.auth_provider_x509_cert_url || 'https://www.googleapis.com/oauth2/v1/certs',
                                      gcpClientX509CertUrl: json.client_x509_cert_url || '',
                                      gcpUniverseDomain: json.universe_domain || 'googleapis.com',
                                    };
                                    setEnvConfigs(updated);
                                    toast.success('Service account file loaded successfully');
                                  } catch (error) {
                                    toast.error('Failed to parse JSON file');
                                  }
                                };
                                reader.readAsText(file);
                              }
                            }}
                            className="hidden"
                            id={`gcp-service-account-${index}`}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => document.getElementById(`gcp-service-account-${index}`)?.click()}
                            className="gap-2"
                          >
                            <Upload className="h-4 w-4" />
                            Upload Service Account JSON
                          </Button>
                        </div>
                      </div>

                      {/* Info box explaining what the upload does */}
                      <div className="border border-grey-300 rounded-lg p-4 bg-grey-100/50">
                        <div className="flex items-start gap-3">
                          <div className="flex-shrink-0 w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center">
                            <span className="text-primary text-sm font-semibold">i</span>
                          </div>
                          <div className="flex-1">
                            <h5 className="text-sm font-medium text-grey mb-1">Upload Service Account File</h5>
                            <p className="text-sm text-grey-600 leading-relaxed">
                              Save time by uploading your Google Cloud service account JSON file. The upload will automatically populate
                              all credential fields below (project ID, private key, client email, etc.), eliminating the need to
                              manually copy and paste each value. You can still edit any field after uploading.
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`gcpBucketName-${index}`} className="required">Bucket Name</Label>
                          <Input
                            id={`gcpBucketName-${index}`}
                            placeholder="my-bucket"
                            value={env.gcpBucketName}
                            onChange={(e) => updateEnvConfig(index, 'gcpBucketName', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`gcpProjectId-${index}`}>Project ID</Label>
                          <Input
                            id={`gcpProjectId-${index}`}
                            placeholder="my-project-id"
                            value={env.gcpProjectId}
                            onChange={(e) => updateEnvConfig(index, 'gcpProjectId', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`gcpConfigType-${index}`}>Config Type</Label>
                          <Input
                            id={`gcpConfigType-${index}`}
                            placeholder="service_account"
                            value={env.gcpConfigType}
                            onChange={(e) => updateEnvConfig(index, 'gcpConfigType', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`gcpPrivateKeyId-${index}`}>Private Key ID</Label>
                          <Input
                            id={`gcpPrivateKeyId-${index}`}
                            placeholder="your-private-key-id"
                            value={env.gcpPrivateKeyId}
                            onChange={(e) => updateEnvConfig(index, 'gcpPrivateKeyId', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                      </div>

                      <div>
                        <Label htmlFor={`gcpPrivateKey-${index}`}>Private Key</Label>
                        <Textarea
                          id={`gcpPrivateKey-${index}`}
                          placeholder="-----BEGIN PRIVATE KEY-----&#10;..."
                          value={env.gcpPrivateKey}
                          onChange={(e) => updateEnvConfig(index, 'gcpPrivateKey', e.target.value)}
                          className="mt-2 bg-white min-h-20 font-mono text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`gcpClientEmail-${index}`}>Client Email</Label>
                          <Input
                            id={`gcpClientEmail-${index}`}
                            placeholder="service-account@project.iam.gserviceaccount.com"
                            value={env.gcpClientEmail}
                            onChange={(e) => updateEnvConfig(index, 'gcpClientEmail', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`gcpClientId-${index}`}>Client ID</Label>
                          <Input
                            id={`gcpClientId-${index}`}
                            placeholder="your-client-id"
                            value={env.gcpClientId}
                            onChange={(e) => updateEnvConfig(index, 'gcpClientId', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`gcpAuthUri-${index}`}>Auth URI</Label>
                          <Input
                            id={`gcpAuthUri-${index}`}
                            placeholder="https://accounts.google.com/o/oauth2/auth"
                            value={env.gcpAuthUri}
                            onChange={(e) => updateEnvConfig(index, 'gcpAuthUri', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`gcpTokenUri-${index}`}>Token URI</Label>
                          <Input
                            id={`gcpTokenUri-${index}`}
                            placeholder="https://oauth2.googleapis.com/token"
                            value={env.gcpTokenUri}
                            onChange={(e) => updateEnvConfig(index, 'gcpTokenUri', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                      </div>

                      <div>
                        <Label htmlFor={`gcpAuthProviderX509CertUrl-${index}`}>Auth Provider X509 Cert URL</Label>
                        <Input
                          id={`gcpAuthProviderX509CertUrl-${index}`}
                          placeholder="https://www.googleapis.com/oauth2/v1/certs"
                          value={env.gcpAuthProviderX509CertUrl}
                          onChange={(e) => updateEnvConfig(index, 'gcpAuthProviderX509CertUrl', e.target.value)}
                          className="mt-2 bg-white"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor={`gcpClientX509CertUrl-${index}`}>Client X509 Cert URL</Label>
                          <Input
                            id={`gcpClientX509CertUrl-${index}`}
                            placeholder="https://www.googleapis.com/robot/v1/metadata/x509/..."
                            value={env.gcpClientX509CertUrl}
                            onChange={(e) => updateEnvConfig(index, 'gcpClientX509CertUrl', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`gcpUniverseDomain-${index}`}>Universe Domain</Label>
                          <Input
                            id={`gcpUniverseDomain-${index}`}
                            placeholder="googleapis.com"
                            value={env.gcpUniverseDomain}
                            onChange={(e) => updateEnvConfig(index, 'gcpUniverseDomain', e.target.value)}
                            className="mt-2 bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Actions */}
          {showEnvs && (
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-grey-400">
              <Button variant="outline" onClick={handleCancel} disabled={isCreating}>
                Cancel
              </Button>
              <Button onClick={handleSave} className="gap-2" disabled={isCreating}>
                {isCreating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Create Storage
                  </>
                )}
              </Button>
            </div>
          )}
        </div>

        {/* Help Text */}
        {showEnvs && (
          <div className="bg-blue-500/5 border border-blue-500/20 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-grey mb-2">Configuration Tips</h3>
            <ul className="text-sm text-grey-600 space-y-1 list-disc list-inside">
              <li>You can configure different providers for different environments</li>
              <li>Store credentials securely using environment variables in production</li>
              <li>Enable versioning and lifecycle policies on your storage buckets</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
