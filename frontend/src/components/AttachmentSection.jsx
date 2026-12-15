import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getAttachments, uploadAttachment, deleteAttachment, resolveFileUrl } from '../services/api';
import { toast } from 'react-hot-toast';
import ImageLightbox from './ui/ImageLightbox';

const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

const ALLOWED_EXTENSIONS = [
  '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.mp4', '.webm', '.mov',
  '.mp3', '.wav', '.ogg', '.m4a',
  '.pdf'
];

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/gif', 'image/webp',
  'video/mp4', 'video/webm', 'video/quicktime',
  'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/mp4', 'audio/x-m4a',
  'application/pdf'
]);

const ACCEPT_ATTR = [
  ...ALLOWED_EXTENSIONS,
  'image/jpeg,image/png,image/gif,image/webp',
  'video/mp4,video/webm,video/quicktime',
  'audio/mpeg,audio/wav,audio/ogg,audio/mp4',
  'application/pdf'
].join(',');

function getExtension(fileName) {
  const idx = String(fileName || '').lastIndexOf('.');
  return idx >= 0 ? String(fileName).slice(idx).toLowerCase() : '';
}

function getMediaKind(file) {
  if (file?.mediaKind) return file.mediaKind;
  const mime = String(file?.fileType || '').toLowerCase();
  const ext = getExtension(file?.fileName);

  if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['.mp4', '.webm', '.mov'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['.mp3', '.wav', '.ogg', '.m4a'].includes(ext)) {
    return 'audio';
  }
  if (mime === 'application/pdf' || ext === '.pdf') {
    return 'pdf';
  }
  return 'other';
}

function validateClientFile(file) {
  const ext = getExtension(file?.name);
  const mime = String(file?.type || '').toLowerCase().split(';')[0].trim();

  if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
    return `Tệp "${file?.name || 'không rõ'}" sai định dạng cho phép. Chỉ hỗ trợ ảnh (JPG, PNG, GIF, WEBP), video (MP4, WEBM, MOV), audio (MP3, WAV, OGG, M4A) hoặc PDF.`;
  }

  if (mime && mime !== 'application/octet-stream' && !ALLOWED_MIME_TYPES.has(mime)) {
    return `Tệp "${file.name}" (${mime}) không nằm trong định dạng media được phép.`;
  }

  if (file.size <= 0) {
    return `Tệp "${file.name}" đang bị rỗng (0 bytes).`;
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return `Tệp "${file.name}" (${mb} MB) vượt quá dung lượng tối đa ${MAX_FILE_SIZE_MB} MB.`;
  }

  return null;
}

function formatFileSize(bytes) {
  const size = Number(bytes) || 0;
  if (size >= 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(0.1, size / 1024).toFixed(1)} KB`;
}

export default function AttachmentSection({ entityId, entityType = 'task' }) {
  const [attachments, setAttachments] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [previewItem, setPreviewItem] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef(null);
  const dragDepthRef = useRef(0);

  const emitAttachmentsChanged = useCallback((nextList) => {
    window.dispatchEvent(new CustomEvent('entity:attachments-changed', {
      detail: { entityType, entityId, attachments: nextList }
    }));
  }, [entityType, entityId]);

  const loadAttachments = useCallback(async () => {
    if (!entityId) return;
    setLoadingList(true);
    try {
      const res = await getAttachments(entityType, entityId);
      const list = Array.isArray(res.data) ? res.data : [];
      setAttachments(list);
      emitAttachmentsChanged(list);
    } catch (err) {
      console.error('Lỗi tải danh sách media đính kèm:', err);
    } finally {
      setLoadingList(false);
    }
  }, [entityId, entityType, emitAttachmentsChanged]);

  useEffect(() => {
    loadAttachments();
  }, [loadAttachments]);

  const processFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0 || !entityId) return;

    setErrorMessage('');
    const validFiles = [];
    const errors = [];

    for (const file of files) {
      const errMsg = validateClientFile(file);
      if (errMsg) {
        errors.push(errMsg);
      } else {
        validFiles.push(file);
      }
    }

    if (errors.length > 0) {
      const combined = errors.join(' ');
      setErrorMessage(combined);
      toast.error(errors[0]);
    }

    if (validFiles.length === 0) return;

    setUploading(true);
    let uploadedCount = 0;

    try {
      for (const file of validFiles) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append(entityType === 'task' ? 'taskId' : 'userStoryId', entityId);

        try {
          const res = await uploadAttachment(formData);
          if (res?.data) {
            setAttachments((prev) => {
              const next = [res.data, ...prev.filter((item) => item.id !== res.data.id)];
              emitAttachmentsChanged(next);
              return next;
            });
            uploadedCount += 1;
          }
        } catch (err) {
          const serverErr = err.response?.data?.error || `Không thể tải lên tệp "${file.name}".`;
          setErrorMessage((prev) => (prev ? `${prev} ${serverErr}` : serverErr));
          toast.error(serverErr);
        }
      }

      if (uploadedCount > 0) {
        toast.success(
          uploadedCount === 1
            ? 'Đã tải lên media đính kèm thành công!'
            : `Đã tải lên ${uploadedCount} tệp media thành công!`
        );
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (e) => {
    processFiles(e.target.files);
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (uploading) return;
    processFiles(e.dataTransfer?.files);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteAttachment(pendingDelete.id);
      setAttachments((prev) => {
        const next = prev.filter((item) => item.id !== pendingDelete.id);
        emitAttachmentsChanged(next);
        return next;
      });
      if (previewItem?.id === pendingDelete.id) {
        setPreviewItem(null);
      }
      toast.success(`Đã gỡ "${pendingDelete.fileName}" khỏi danh sách đính kèm`);
      setPendingDelete(null);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể xóa tệp đính kèm');
    } finally {
      setDeleting(false);
    }
  };

  const getFileIcon = (kind) => {
    if (kind === 'image') return 'image';
    if (kind === 'video') return 'movie';
    if (kind === 'audio') return 'audio_file';
    if (kind === 'pdf') return 'picture_as_pdf';
    return 'description';
  };

  return (
    <div className="border-t border-outline-variant/40 dark:border-[#2d3748] pt-4">
      {/* Hidden input dùng chung cho Dropzone & Mobile Tap */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={`image/*,${ACCEPT_ATTR}`}
        className="hidden"
        onChange={handleFileChange}
        disabled={uploading}
      />

      {/* Header gọn */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <h4 className="text-sm font-bold text-on-surface flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-primary">perm_media</span>
          <span>Media &amp; Tệp đính kèm ({attachments.length})</span>
        </h4>
        <span className="text-[11px] text-on-surface-variant hidden sm:inline">
          Ảnh, Video, Audio, PDF • Tối đa {MAX_FILE_SIZE_MB} MB
        </span>
      </div>

      {/* 1 Dropzone duy nhất gọn gàng (bỏ nút Chọn tệp trùng lặp) */}
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !uploading && fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`mb-3 rounded-lg border border-dashed px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 cursor-pointer transition-colors ${
          isDragging
            ? 'border-primary bg-primary/10'
            : 'border-outline-variant/70 dark:border-[#2d3748] bg-surface-container-low/50 dark:bg-[#1e2532] hover:border-primary/50'
        } ${uploading ? 'opacity-60 pointer-events-none' : ''}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${isDragging ? 'bg-primary text-on-primary' : 'bg-primary/10 text-primary'}`}>
            <span className={`material-symbols-outlined text-[18px] ${uploading ? 'animate-spin' : ''}`}>
              {uploading ? 'sync' : 'cloud_upload'}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-on-surface truncate">
              {uploading
                ? 'Đang tải tệp lên...'
                : isDragging
                ? 'Thả tệp vào đây để tải lên...'
                : 'Kéo thả hoặc nhấn để đính kèm ảnh, video, audio, PDF'}
            </p>
            <p className="text-[11px] text-on-surface-variant">
              Tối đa {MAX_FILE_SIZE_MB} MB/tệp • Xem trước trực tiếp
            </p>
          </div>
        </div>
        <span className="shrink-0 px-3 py-1.5 rounded-md bg-surface-container-lowest dark:bg-[#161b24] border border-outline-variant/60 dark:border-[#2d3748] text-xs font-semibold text-on-surface">
          Chọn tệp
        </span>
      </div>

      {/* Thông báo lỗi rõ ràng khi sai định dạng / quá dung lượng (AC2) */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 flex items-start justify-between gap-3 animate-in fade-in duration-200"
        >
          <div className="flex items-start gap-2.5 text-xs leading-relaxed">
            <span className="material-symbols-outlined text-red-600 text-lg shrink-0 mt-0.5">error</span>
            <div>
              <p className="font-black text-red-900">Tệp tải lên không hợp lệ</p>
              <p className="font-medium mt-0.5">{errorMessage}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage('')}
            className="p-1 text-red-600 hover:bg-red-100 rounded-lg shrink-0"
            title="Đóng thông báo lỗi"
          >
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </div>
      )}

      {/* Danh sách Media Preview (AC1 & AC3) */}
      {loadingList && attachments.length === 0 ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-on-surface-variant">
          <span className="w-4 h-4 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
          <span>Đang tải danh sách media...</span>
        </div>
      ) : attachments.length === 0 ? (
        <p className="text-xs text-on-surface-variant/60 italic text-center py-3">
          Chưa có hình ảnh hoặc tệp media nào được đính kèm
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {attachments.map((file) => {
            const kind = getMediaKind(file);
            const resolvedUrl = resolveFileUrl(file.fileUrl);
            const authToken = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
            const fullUrl =
              resolvedUrl && authToken && resolvedUrl.includes('/uploads/')
                ? `${resolvedUrl}${resolvedUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(authToken)}`
                : resolvedUrl;

            return (
              <div
                key={file.id}
                className="flex flex-col rounded-2xl bg-surface-container-low border border-outline-variant/20 hover:border-primary/40 transition-all overflow-hidden group shadow-sm"
              >
                {/* Khung xem trước trực tiếp */}
                <div className="relative bg-slate-950/5 border-b border-outline-variant/10">
                  {kind === 'image' && (
                    <button
                      type="button"
                      onClick={() => setPreviewItem({ ...file, kind, fullUrl })}
                      className="w-full h-44 block overflow-hidden relative group/img"
                      title="Nhấn để phóng to ảnh"
                    >
                      <img
                        src={fullUrl}
                        alt={file.fileName}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover/img:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[10px] font-bold flex items-center gap-1 opacity-0 group-hover/img:opacity-100 transition-opacity">
                        <span className="material-symbols-outlined text-xs">zoom_in</span>
                        Xem lớn
                      </span>
                    </button>
                  )}

                  {kind === 'video' && (
                    <div className="relative bg-black">
                      <video
                        src={fullUrl}
                        controls
                        preload="metadata"
                        className="w-full h-44 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => setPreviewItem({ ...file, kind, fullUrl })}
                        className="absolute top-2 right-2 px-2 py-1 rounded-lg bg-black/65 hover:bg-black/80 text-white text-[10px] font-bold flex items-center gap-1"
                        title="Mở lớn"
                      >
                        <span className="material-symbols-outlined text-xs">open_in_full</span>
                      </button>
                    </div>
                  )}

                  {kind === 'audio' && (
                    <div className="p-4 flex flex-col gap-2 bg-gradient-to-br from-indigo-500/10 to-primary/5">
                      <div className="flex items-center gap-2 text-xs font-bold text-primary">
                        <span className="material-symbols-outlined text-lg">graphic_eq</span>
                        <span>Bản ghi âm thanh</span>
                      </div>
                      <audio src={fullUrl} controls className="w-full h-9" />
                    </div>
                  )}

                  {kind === 'pdf' && (
                    <div className="p-4 flex items-center justify-between gap-3 bg-rose-500/5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-xl">picture_as_pdf</span>
                        </div>
                        <span className="text-xs font-bold text-rose-900">Tài liệu PDF</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewItem({ ...file, kind, fullUrl })}
                        className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-bold shadow-sm transition-colors"
                      >
                        Xem trực tiếp
                      </button>
                    </div>
                  )}

                  {kind === 'other' && (
                    <div className="p-4 flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-primary bg-primary/10 p-2 rounded-xl">
                        {getFileIcon(kind)}
                      </span>
                      <span className="text-xs font-semibold text-on-surface-variant">Tệp đính kèm</span>
                    </div>
                  )}
                </div>

                {/* Metadata & Actions */}
                <div className="p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <a
                      href={fullUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold text-on-surface truncate block hover:text-primary transition-colors"
                      title={file.fileName}
                    >
                      {file.fileName}
                    </a>
                    <div className="flex items-center gap-1.5 text-[10px] text-on-surface-variant/75 mt-0.5 truncate">
                      <span>{formatFileSize(file.fileSize)}</span>
                      {file.user?.fullName && (
                        <>
                          <span>•</span>
                          <span className="truncate">{file.user.fullName}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={fullUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg text-on-surface-variant hover:text-primary hover:bg-primary/10 transition-colors"
                      title="Mở tệp trong tab mới"
                    >
                      <span className="material-symbols-outlined text-base">open_in_new</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => setPendingDelete(file)}
                      className="p-1.5 rounded-lg text-on-surface-variant hover:text-red-600 hover:bg-red-50 transition-colors"
                      title="Xóa tệp đính kèm"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox xem ảnh toàn màn hình (Zoom + nút đóng >= 44px) */}
      <ImageLightbox
        isOpen={previewItem?.kind === 'image'}
        src={previewItem?.kind === 'image' ? previewItem.fullUrl : ''}
        alt={previewItem?.fileName}
        onClose={() => setPreviewItem(null)}
      />

      {/* Modal xem trước Video / PDF */}
      {previewItem && previewItem.kind !== 'image' && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-surface-container-lowest rounded-xl max-w-4xl w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-lg border border-outline-variant/25"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-outline-variant/15 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-primary text-lg">
                  {getFileIcon(previewItem.kind)}
                </span>
                <span className="text-sm font-bold text-on-surface truncate">
                  {previewItem.fileName}
                </span>
                <span className="text-xs text-on-surface-variant shrink-0">
                  ({formatFileSize(previewItem.fileSize)})
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewItem.fullUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[40px] inline-flex items-center px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors"
                >
                  Mở tab mới
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="w-11 h-11 rounded-lg hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center cursor-pointer"
                  title="Đóng xem trước"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>

            <div className="flex-1 bg-black/90 flex items-center justify-center p-4 overflow-auto min-h-[300px]">
              {previewItem.kind === 'video' && (
                <video
                  src={previewItem.fullUrl}
                  controls
                  autoPlay
                  className="max-w-full max-h-[75dvh] rounded-lg"
                />
              )}
              {previewItem.kind === 'pdf' && (
                <iframe
                  src={previewItem.fullUrl}
                  title={previewItem.fileName}
                  className="w-full h-[75dvh] rounded-lg bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal xác nhận xóa tệp đính kèm (AC3) */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => !deleting && setPendingDelete(null)}
        >
          <div
            className="bg-surface-container-lowest border border-outline-variant/25 rounded-xl w-full max-w-md p-5 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">delete_forever</span>
              </div>
              <div>
                <h3 className="text-base font-black text-on-surface">
                  Xác nhận xóa tệp đính kèm?
                </h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                  Tệp <strong className="text-on-surface">{pendingDelete.fileName}</strong> sẽ bị gỡ khỏi User Story và không thể khôi phục.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 rounded-xl border border-outline-variant/30 text-xs font-bold text-on-surface-variant hover:bg-surface-container-high transition-colors"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-sm transition-colors disabled:opacity-60 flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-sm">delete</span>
                <span>{deleting ? 'Đang xóa...' : 'Xác nhận xóa'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
