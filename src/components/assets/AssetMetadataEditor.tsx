import { useState, useEffect } from 'react';
import { Loader2, Pencil, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import toast from 'react-hot-toast';
import { extractSdkProxyErrorMessage } from '@/utils/sdkProxyError';

export interface MetadataFieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'select';
  placeholder?: string;
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
  hint?: string;
}

interface AssetMetadataEditorProps {
  title?: string;
  fields: MetadataFieldDef[];
  initialValues: Record<string, any>;
  onSave: (values: Record<string, any>) => Promise<void>;
  triggerLabel?: string;
}

/**
 * Reusable inline metadata editor matching Ductape's create forms.
 * Keeps asset updates consistent across Cache, Session, Notification, Database, Graph, Vector, Storage, and Broker tabs.
 */
export function AssetMetadataEditor({
  title = 'Edit details',
  fields,
  initialValues,
  onSave,
  triggerLabel = 'Edit details',
}: AssetMetadataEditorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const f of fields) {
      const raw = initialValues[f.key];
      next[f.key] = raw === undefined || raw === null ? '' : String(raw);
    }
    setValues(next);
  }, [fields, initialValues, isEditing]);

  const handleSave = async () => {
    const payload: Record<string, any> = {};
    for (const f of fields) {
      const raw = (values[f.key] ?? '').trim();
      if (f.required && !raw) {
        toast.error(`${f.label} is required`);
        return;
      }
      if (raw === '') continue;
      if (f.type === 'number') {
        const parsed = Number(raw);
        if (Number.isNaN(parsed)) {
          toast.error(`${f.label} must be a valid number`);
          return;
        }
        payload[f.key] = parsed;
      } else {
        payload[f.key] = raw;
      }
    }

    setIsSaving(true);
    try {
      await onSave(payload);
      toast.success('Updated successfully');
      setIsEditing(false);
    } catch (err: any) {
      toast.error(
        extractSdkProxyErrorMessage(err) || err?.message || 'Failed to update asset',
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (!isEditing) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => setIsEditing(true)}
        className="gap-1.5"
      >
        <Pencil className="h-3.5 w-3.5" />
        {triggerLabel}
      </Button>
    );
  }

  return (
    <div className="rounded-lg border border-grey-400 bg-white p-4 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-grey">{title}</h3>
        <button
          type="button"
          onClick={() => setIsEditing(false)}
          className="rounded p-1 text-grey-600 hover:bg-grey-100"
          aria-label="Cancel edit"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {fields.map((f) => (
          <div
            key={f.key}
            className={f.type === 'textarea' ? 'sm:col-span-2' : undefined}
          >
            <Label className="text-xs">
              {f.label} {f.required ? <span className="text-red">*</span> : null}
            </Label>
            {f.type === 'textarea' ? (
              <Textarea
                value={values[f.key] ?? ''}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                }
                placeholder={f.placeholder}
                rows={2}
                className="mt-1 text-sm"
              />
            ) : f.type === 'select' ? (
              <Select
                value={values[f.key] ?? ''}
                onValueChange={(v) =>
                  setValues((prev) => ({ ...prev, [f.key]: v }))
                }
              >
                <SelectTrigger className="mt-1 h-9 text-sm">
                  <SelectValue placeholder={f.placeholder || 'Select...'} />
                </SelectTrigger>
                <SelectContent>
                  {(f.options ?? []).map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                type={f.type === 'number' ? 'number' : 'text'}
                value={values[f.key] ?? ''}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                }
                placeholder={f.placeholder}
                className="mt-1 h-9 text-sm"
              />
            )}
            {f.hint ? (
              <p className="text-[11px] text-grey-500 mt-1">{f.hint}</p>
            ) : null}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsEditing(false)}
          disabled={isSaving}
        >
          Cancel
        </Button>
        <Button size="sm" onClick={handleSave} disabled={isSaving}>
          {isSaving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="h-3.5 w-3.5 mr-1.5" />
              Save changes
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

export default AssetMetadataEditor;
