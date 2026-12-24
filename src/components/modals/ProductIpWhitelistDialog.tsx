import { useCallback, useEffect, useState } from 'react';
import { Loader2, Lock, Plus, Shield, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useAuth } from '@/store/useAuth';
import productServices, { type ProductIpWhitelistData } from '@/services/productServices';

interface ProductIpWhitelistDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: string;
  productName: string;
  productTag: string;
  envs?: Array<{ slug: string; env_name?: string; name?: string }>;
  onUpdated?: () => void;
}

export default function ProductIpWhitelistDialog({
  open,
  onOpenChange,
  productId,
  productName,
  productTag,
  envs = [],
  onUpdated,
}: ProductIpWhitelistDialogProps) {
  const { user, currentWorkspaceId } = useAuth();
  const [loading, setLoading] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [data, setData] = useState<ProductIpWhitelistData | null>(null);
  const [ipInput, setIpInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [selectedEnvs, setSelectedEnvs] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!productId || !currentWorkspaceId || !user?._id || !user?.public_key) return;
    setLoading(true);
    try {
      const res = await productServices.fetchProductIpWhitelist({
        product_id: productId,
        workspace_id: currentWorkspaceId,
        user_id: user._id,
        public_key: user.public_key,
      });
      setData(res);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to load IP whitelist');
    } finally {
      setLoading(false);
    }
  }, [productId, currentWorkspaceId, user?._id, user?.public_key]);

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [open, load]);

  const handleToggleEnabled = async () => {
    if (!data || !currentWorkspaceId || !user?._id || !user?.public_key) return;
    const nextEnabled = !data.enabled;
    setToggling(true);
    try {
      const updated = await productServices.updateProductIpWhitelist({
        product_id: productId,
        workspace_id: currentWorkspaceId,
        user_id: user._id,
        public_key: user.public_key,
        enabled: nextEnabled,
      });
      setData(updated);
      toast.success(
        nextEnabled
          ? 'IP whitelist enforcement enabled for this product'
          : 'IP whitelist enforcement disabled for this product',
      );
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to update IP whitelist');
    } finally {
      setToggling(false);
    }
  };

  const handleAddEntry = async () => {
    const ip = ipInput.trim();
    if (!ip) {
      toast.error('Enter an IP address or CIDR range');
      return;
    }
    if (!currentWorkspaceId || !user?._id || !user?.public_key) return;
    setAdding(true);
    try {
      const updated = await productServices.addProductIpWhitelistEntry({
        product_id: productId,
        workspace_id: currentWorkspaceId,
        user_id: user._id,
        public_key: user.public_key,
        ip,
        label: labelInput.trim() || undefined,
        envs: selectedEnvs.length > 0 ? selectedEnvs : undefined,
      });
      setData(updated);
      setIpInput('');
      setLabelInput('');
      setSelectedEnvs([]);
      toast.success(`Added ${ip} to IP whitelist`);
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to add IP address');
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteEntry = async (entryId: string, ipLabel: string) => {
    if (!currentWorkspaceId || !user?._id || !user?.public_key) return;
    setDeletingId(entryId);
    try {
      const updated = await productServices.deleteProductIpWhitelistEntry({
        product_id: productId,
        entry_id: entryId,
        workspace_id: currentWorkspaceId,
        user_id: user._id,
        public_key: user.public_key,
      });
      setData(updated);
      toast.success(`Removed ${ipLabel}`);
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to remove IP address');
    } finally {
      setDeletingId(null);
    }
  };

  const toggleEnvSlug = (slug: string) => {
    setSelectedEnvs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-primary" />
            IP Whitelist — {productName}
          </DialogTitle>
          <DialogDescription>
            Restrict <code className="font-mono text-xs">{productTag}</code> SDK access (using{' '}
            <code className="font-mono text-xs">access_key</code>) to approved IPv4, IPv6, or CIDR
            ranges. Ductape Proxy is always allowed and cannot be removed.
          </DialogDescription>
        </DialogHeader>

        {loading && !data ? (
          <div className="flex items-center justify-center py-10 text-sm text-grey-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading IP whitelist...
          </div>
        ) : (
          <div className="space-y-4 overflow-y-auto pr-1">
            {/* Enforcement toggle */}
            <div className="flex items-center justify-between gap-4 rounded-lg border border-grey-400 bg-grey-100/50 p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-grey">Enforce IP whitelist</p>
                <p className="text-xs text-grey-600">
                  {data?.enabled
                    ? 'Active: unknown IPs using this product access key are rejected with 403.'
                    : 'Disabled: requests from any IP with a valid access key are allowed.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={data?.enabled ? 'default' : 'outline'}
                disabled={toggling || !data}
                onClick={handleToggleEnabled}
                className="shrink-0"
              >
                {toggling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : data?.enabled ? (
                  'Enabled'
                ) : (
                  'Disabled'
                )}
              </Button>
            </div>

            {/* Allowed entries list */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wide text-grey-600">
                Whitelisted addresses
              </Label>

              <div className="divide-y divide-grey-300 rounded-lg border border-grey-400 bg-white">
                {/* Built-in Ductape Proxy entry (locked & unremovable) */}
                {(data?.builtin ?? [
                  {
                    id: 'ductape-proxy',
                    ip: 'Ductape Proxy (Managed)',
                    label: 'Ductape Proxy',
                    description: 'Whitelisted by default and cannot be removed.',
                    locked: true,
                  },
                ]).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 bg-grey-100/40"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Lock className="h-3.5 w-3.5 text-grey-600 shrink-0" />
                        <span className="text-sm font-medium text-grey">{entry.label}</span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                          Always allowed
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-grey-600">{entry.description}</p>
                    </div>
                    <span className="text-[11px] text-grey-500 shrink-0">Default</span>
                  </div>
                ))}

                {/* User-configured entries */}
                {(data?.entries ?? []).length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-grey-600">
                    No custom IP addresses added yet.
                  </p>
                ) : (
                  (data?.entries ?? []).map((entry) => {
                    const entryId = String(entry._id || entry.ip);
                    return (
                      <div
                        key={entryId}
                        className="flex items-center justify-between gap-3 px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <code className="font-mono text-xs font-medium text-grey">
                              {entry.ip}
                            </code>
                            {entry.label ? (
                              <span className="text-xs text-grey-600 truncate">{entry.label}</span>
                            ) : null}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {entry.envs && entry.envs.length > 0 ? (
                              entry.envs.map((slug) => (
                                <span
                                  key={slug}
                                  className="rounded bg-grey-100 px-1.5 py-0.5 font-mono text-[10px] text-grey-600"
                                >
                                  {slug}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11px] text-grey-500">All environments</span>
                            )}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-grey-600 hover:text-red"
                          disabled={deletingId === entryId}
                          onClick={() => handleDeleteEntry(entryId, entry.ip)}
                          aria-label={`Remove ${entry.ip}`}
                        >
                          {deletingId === entryId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Add IP form */}
            <div className="space-y-3 rounded-lg border border-grey-400 p-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-grey">Add IP address or CIDR</Label>
                {data?.caller_ip ? (
                  <button
                    type="button"
                    onClick={() => setIpInput(data.caller_ip || '')}
                    className="text-xs text-primary hover:underline font-mono"
                  >
                    Use my IP ({data.caller_ip})
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  placeholder="e.g. 203.0.113.10 or 10.0.0.0/8"
                  value={ipInput}
                  onChange={(e) => setIpInput(e.target.value)}
                  className="font-mono text-xs"
                />
                <Input
                  placeholder="Label (optional, e.g. Hetzner API)"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  className="text-xs"
                />
              </div>

              {envs.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-[11px] text-grey-600">
                    Environments (leave unselected for all environments):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {envs.map((env) => {
                      const active = selectedEnvs.includes(env.slug);
                      return (
                        <button
                          key={env.slug}
                          type="button"
                          onClick={() => toggleEnvSlug(env.slug)}
                          className={cn(
                            'rounded-full border px-2.5 py-0.5 font-mono text-xs transition-colors',
                            active
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-grey-400 bg-white text-grey-600 hover:border-primary',
                          )}
                        >
                          {env.slug}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddEntry}
                  disabled={adding || !ipInput.trim()}
                  className="gap-1.5"
                >
                  {adding ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Add IP
                </Button>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
