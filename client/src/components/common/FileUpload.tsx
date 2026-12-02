import React, { useRef, useState } from 'react';
import { Upload, Loader2, Download, Trash2, FileText } from 'lucide-react';
import { api } from '../../api/apiClient';
import { useToast } from './ui/Toast';

export type DocumentCategory =
  | 'Company KYC'
  | 'Promoter KYC'
  | 'DPR'
  | 'Financial Model'
  | 'Other Document';

export interface UploadedDocMeta {
  _id?: string;
  id?: string;
  fileId?: string;
  filename?: string;
  originalName?: string;
  mimeType?: string;
  size?: number;
  category?: string;
}

interface FileUploadProps {
  leadId: string;
  category?: DocumentCategory;
  label?: string;
  accept?: string;
  maxSizeMb?: number;
  disabled?: boolean;
  compact?: boolean;
  onUploaded?: (doc: UploadedDocMeta) => void;
}

export const openAuthenticatedDocument = async (
  documentId: string,
  filename = 'document',
  forceDownload = false
) => {
  const blob = await api.documents.downloadBlob(documentId, forceDownload);
  const blobUrl = URL.createObjectURL(blob);

  if (forceDownload) {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } else {
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  }

  setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
};

export const FileUpload: React.FC<FileUploadProps> = ({
  leadId,
  category = 'Other Document',
  label = 'Upload File',
  accept = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp',
  maxSizeMb = 10,
  disabled = false,
  compact = false,
  onUploaded,
}) => {
  const { toast: showToast } = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileSelected = async (file?: File | null) => {
    if (!file || !leadId) return;

    if (file.size > maxSizeMb * 1024 * 1024) {
      showToast(`File exceeds ${maxSizeMb} MB limit.`, { type: 'error' });
      return;
    }

    setUploading(true);
    try {
      const uploaded = await api.documents.upload(leadId, category, file);
      showToast(`${file.name} uploaded.`, { type: 'success' });
      onUploaded?.(uploaded);
    } catch (err: any) {
      showToast(err?.message || 'File upload failed.', { type: 'error' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <label
      className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 font-medium transition-colors ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'
      } ${disabled || uploading ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}
    >
      {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
      <span>{uploading ? 'Uploading...' : label}</span>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled || uploading}
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />
    </label>
  );
};

interface DocumentActionRowProps {
  documentId: string;
  filename: string;
  onDeleted?: (documentId: string) => void;
  readOnly?: boolean;
}

export const DocumentActionRow: React.FC<DocumentActionRowProps> = ({
  documentId,
  filename,
  onDeleted,
  readOnly = false,
}) => {
  const { toast: showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const handleOpen = async (forceDownload: boolean) => {
    try {
      await openAuthenticatedDocument(documentId, filename, forceDownload);
    } catch (err: any) {
      showToast(err?.message || 'Unable to download document.', { type: 'error' });
    }
  };

  const handleDelete = async () => {
    if (readOnly || busy) return;
    setBusy(true);
    try {
      await api.documents.delete(documentId);
      showToast(`${filename} deleted.`, { type: 'success' });
      onDeleted?.(documentId);
    } catch (err: any) {
      showToast(err?.message || 'Unable to delete document.', { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-white border border-slate-200 text-slate-700 text-xs">
      <button
        type="button"
        onClick={() => handleOpen(false)}
        title="Preview"
        className="inline-flex items-center gap-1 hover:text-slate-950 cursor-pointer"
      >
        <FileText className="w-3 h-3 text-slate-400" />
        <span className="truncate max-w-45">{filename}</span>
      </button>
      <button
        type="button"
        onClick={() => handleOpen(true)}
        title="Download"
        className="text-slate-400 hover:text-slate-700 cursor-pointer"
      >
        <Download className="w-3 h-3" />
      </button>
      {!readOnly && (
        <button
          type="button"
          disabled={busy}
          onClick={handleDelete}
          title="Delete"
          className="text-slate-400 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      )}
    </span>
  );
};

export default FileUpload;
