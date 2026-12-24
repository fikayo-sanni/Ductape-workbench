/* eslint-disable @typescript-eslint/no-explicit-any */
import apiClient from "@/config/axiosinstance";
import { IProduct } from "@/types/product";
import type { StrategyFields } from "@/utils/healthcheckStrategy";

export interface ProductsResponse {
  data: IProduct[];
}

export interface ProductResponse {
  data: IProduct;
}

export interface AppsResponse {
  data: any[];
}

export interface ProductIpWhitelistEntry {
  _id?: string;
  ip: string;
  label?: string;
  envs?: string[];
  added_at?: string;
}

export interface ProductIpWhitelistBuiltinEntry {
  id: string;
  ip: string;
  label: string;
  description: string;
  locked: boolean;
}

export interface ProductIpWhitelistData {
  enabled: boolean;
  entries: ProductIpWhitelistEntry[];
  updated_at?: string | null;
  builtin: ProductIpWhitelistBuiltinEntry[];
  caller_ip?: string;
}

const fetchProducts = async (data: {
  workspace_id: string;
  user_id: string;
  public_key: string;
  status: string;
}): Promise<ProductsResponse> => {
  const { workspace_id, user_id, status, public_key } = data;
  const response = await apiClient.get<ProductsResponse>(
    `/integrations/v1/workspace/${workspace_id}/${status}`,
    { params: { public_key, user_id } }
  );
  return response.data;
};

/**
 * Saves how a healthcheck decides when to probe. The component update merges into the stored check, so
 * only the strategy fields are sent.
 */
const updateHealthcheckStrategy = async (data: {
  product_id: string;
  tag: string;
  fields: StrategyFields;
  workspace_id: string;
  user_id: string;
  public_key: string;
}): Promise<void> => {
  const { product_id, tag, fields, workspace_id, user_id, public_key } = data;
  await apiClient.put(`/integrations/v1/${product_id}`, {
    component: 'healthcheck',
    action: 'update',
    tag,
    ...fields,
    workspace_id,
    user_id,
    public_key,
  });
};

/**
 * Sets (or with '' clears) a product's logo. The value is the public URL of an uploaded image.
 */
const updateProductLogo = async (data: {
  product_id: string;
  logo: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
}): Promise<void> => {
  const { product_id, logo, workspace_id, user_id, public_key } = data;
  await apiClient.put(`/integrations/v1/${product_id}`, {
    action: 'update',
    logo,
    workspace_id,
    user_id,
    public_key,
  });
};

/**
 * Updates a product's editable top-level metadata (name, description, url). Tag is immutable.
 */
const updateProductDetails = async (data: {
  product_id: string;
  name?: string;
  description?: string;
  url?: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
}): Promise<void> => {
  const { product_id, name, description, url, workspace_id, user_id, public_key } = data;
  await apiClient.put(`/integrations/v1/${product_id}`, {
    action: 'update',
    ...(name !== undefined ? { name } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(url !== undefined ? { url } : {}),
    workspace_id,
    user_id,
    public_key,
  });
};

const fetchProduct = async (data: {
  product_id: string;
  user_id: string;
  public_key: string;
  workspace_id: string;
}): Promise<ProductResponse> => {
  const { workspace_id, product_id, user_id, public_key } = data;
  const response = await apiClient.get<ProductResponse>(
    `/integrations/v1/${product_id}`,
    {
      params: { public_key, user_id, workspace_id },
    }
  );
  return response.data;
};

const createProduct = async (data: {
  workspace_id: string;
  user_id: string;
  public_key: string;
  payload: {
    name: string;
    description: string;
    tag: string;
    workspace_id: string;
    user_id: string;
    public_key: string;
  };
}): Promise<ProductResponse> => {
  const { payload } = data;
  const response = await apiClient.post<ProductResponse>(
    `/integrations/v1/create`,
    payload
  );
  return response.data;
};

const fetchProductApps = async (data: {
  workspace_id: string;
  user_id: string;
  public_key: string;
  product_id: string;
}): Promise<AppsResponse> => {
  const { workspace_id, user_id, product_id, public_key } = data;
  const response = await apiClient.get<AppsResponse>(
    `/integrations/v1/fetch-product-apps/${product_id}`,
    { params: { public_key, user_id, workspace_id } }
  );
  return response.data;
};

const deleteProduct = async (data: {
  workspace_id: string;
  user_id: string;
  public_key: string;
  product_id: string;
}): Promise<void> => {
  const { workspace_id, user_id, product_id, public_key } = data;
  await apiClient.delete(`/integrations/v1/${product_id}`, {
    params: { public_key, user_id, workspace_id },
  });
};

const createProductAgent = async (data: {
  product_id: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
  agent: {
    tag: string;
    name: string;
    description?: string;
    model: {
      provider: 'anthropic' | 'openai' | 'google' | 'cohere' | 'custom';
      model: string;
      temperature?: number;
      maxTokens?: number;
      topP?: number;
      apiKeyRef?: string;
      baseUrl?: string;
      timeout?: number;
    };
    systemPrompt: string;
    tools: Array<any>;
    termination?: {
      maxIterations?: number;
      maxTokens?: number;
      timeout?: number;
      allowManualStop?: boolean;
    };
    envs?: Array<{
      slug: string;
      active?: boolean;
    }>;
  };
}): Promise<void> => {
  const { product_id, workspace_id, user_id, public_key, agent } = data;
  await apiClient.put(`/integrations/v1/${product_id}`, {
    ...agent,
    component: 'agent',
    action: 'create',
    workspace_id,
    user_id,
    public_key,
  });
};

const updateProductAgent = async (data: {
  product_id: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
  agent: {
    tag: string;
    name?: string;
    description?: string;
    model?: {
      provider?: 'anthropic' | 'openai' | 'google' | 'cohere' | 'custom';
      model?: string;
      temperature?: number;
      maxTokens?: number;
      topP?: number;
      apiKeyRef?: string;
      baseUrl?: string;
      timeout?: number;
    };
    systemPrompt?: string;
    tools?: Array<any>;
    termination?: {
      maxIterations?: number;
      maxTokens?: number;
      timeout?: number;
      allowManualStop?: boolean;
    };
    envs?: Array<{
      slug: string;
      active?: boolean;
    }>;
  };
}): Promise<void> => {
  const { product_id, workspace_id, user_id, public_key, agent } = data;
  await apiClient.put(`/integrations/v1/${product_id}`, {
    ...agent,
    component: 'agent',
    action: 'update',
    workspace_id,
    user_id,
    public_key,
  });
};

const deleteProductAgent = async (data: {
  product_id: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
  tag: string;
}): Promise<void> => {
  const { product_id, workspace_id, user_id, public_key, tag } = data;
  await apiClient.put(`/integrations/v1/${product_id}`, {
    tag,
    component: 'agent',
    action: 'delete',
    workspace_id,
    user_id,
    public_key,
  });
};

const fetchProductIpWhitelist = async (data: {
  product_id: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
}): Promise<ProductIpWhitelistData> => {
  const { product_id, workspace_id, user_id, public_key } = data;
  const response = await apiClient.get<{ data: ProductIpWhitelistData }>(
    `/integrations/v1/${product_id}/ip-whitelist`,
    { params: { workspace_id, user_id, public_key } },
  );
  return response.data.data;
};

const updateProductIpWhitelist = async (data: {
  product_id: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
  enabled?: boolean;
  entries?: Array<{ ip: string; label?: string; envs?: string[] }>;
}): Promise<ProductIpWhitelistData> => {
  const { product_id, workspace_id, user_id, public_key, enabled, entries } = data;
  const response = await apiClient.put<{ data: ProductIpWhitelistData }>(
    `/integrations/v1/${product_id}/ip-whitelist`,
    {
      workspace_id,
      user_id,
      public_key,
      ...(enabled !== undefined ? { enabled } : {}),
      ...(entries !== undefined ? { entries } : {}),
    },
  );
  return response.data.data;
};

const addProductIpWhitelistEntry = async (data: {
  product_id: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
  ip: string;
  label?: string;
  envs?: string[];
}): Promise<ProductIpWhitelistData> => {
  const { product_id, workspace_id, user_id, public_key, ip, label, envs } = data;
  const response = await apiClient.post<{ data: ProductIpWhitelistData }>(
    `/integrations/v1/${product_id}/ip-whitelist/entries`,
    {
      workspace_id,
      user_id,
      public_key,
      ip,
      ...(label ? { label } : {}),
      ...(envs && envs.length > 0 ? { envs } : {}),
    },
  );
  return response.data.data;
};

const deleteProductIpWhitelistEntry = async (data: {
  product_id: string;
  entry_id: string;
  workspace_id: string;
  user_id: string;
  public_key: string;
}): Promise<ProductIpWhitelistData> => {
  const { product_id, entry_id, workspace_id, user_id, public_key } = data;
  const response = await apiClient.delete<{ data: ProductIpWhitelistData }>(
    `/integrations/v1/${product_id}/ip-whitelist/entries/${encodeURIComponent(entry_id)}`,
    { params: { workspace_id, user_id, public_key } },
  );
  return response.data.data;
};

const productServices = {
  updateProductLogo,
  updateProductDetails,
  updateHealthcheckStrategy,
  fetchProducts,
  fetchProduct,
  createProduct,
  fetchProductApps,
  deleteProduct,
  createProductAgent,
  updateProductAgent,
  deleteProductAgent,
  fetchProductIpWhitelist,
  updateProductIpWhitelist,
  addProductIpWhitelistEntry,
  deleteProductIpWhitelistEntry,
};

export default productServices;
