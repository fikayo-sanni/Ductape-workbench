import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import toast from 'react-hot-toast';

interface EditEntityDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityLabel: 'Product' | 'App';
  tag: string;
  initialName: string;
  initialDescription?: string;
  initialUrl?: string;
  onSave: (values: { name: string; description: string; url: string }) => Promise<void>;
}

export default function EditEntityDetailsDialog({
  open,
  onOpenChange,
  entityLabel,
  tag,
  initialName,
  initialDescription = '',
  initialUrl = '',
  onSave,
}: EditEntityDetailsDialogProps) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [url, setUrl] = useState(initialUrl);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(initialName || '');
      setDescription(initialDescription || '');
      setUrl(initialUrl || '');
    }
  }, [open, initialName, initialDescription, initialUrl]);

  const handleSave = async () => {
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    if (trimmedName.length < 2) {
      toast.error(`${entityLabel} name must be at least 2 characters`);
      return;
    }
    if (trimmedUrl) {
      try {
        const parsed = new URL(trimmedUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          toast.error('URL must start with http:// or https://');
          return;
        }
      } catch {
        toast.error('Please enter a valid URL (e.g. https://example.com)');
        return;
      }
    }

    setIsSaving(true);
    try {
      await onSave({
        name: trimmedName,
        description: description.trim(),
        url: trimmedUrl,
      });
      toast.success(`${entityLabel} details updated`);
      onOpenChange(false);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        `Failed to update ${entityLabel.toLowerCase()}`;
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit {entityLabel}</DialogTitle>
          <DialogDescription>
            Update the {entityLabel.toLowerCase()} name, description, or URL. Tags are immutable.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label htmlFor="edit-entity-tag" className="text-xs">
              Tag (immutable)
            </Label>
            <Input
              id="edit-entity-tag"
              value={tag}
              disabled
              className="mt-1 font-mono text-xs bg-grey-100 text-grey-600"
            />
          </div>

          <div>
            <Label htmlFor="edit-entity-name" className="text-xs">
              Name <span className="text-red">*</span>
            </Label>
            <Input
              id="edit-entity-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`${entityLabel} name`}
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="edit-entity-url" className="text-xs">
              URL (optional)
            </Label>
            <Input
              id="edit-entity-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="mt-1 font-mono text-xs"
            />
          </div>

          <div>
            <Label htmlFor="edit-entity-description" className="text-xs">
              Description
            </Label>
            <Textarea
              id="edit-entity-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`Describe this ${entityLabel.toLowerCase()}...`}
              rows={3}
              className="mt-1 text-sm"
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-1.5" />
                Save changes
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
