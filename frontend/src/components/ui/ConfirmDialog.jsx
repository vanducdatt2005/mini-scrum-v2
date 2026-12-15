import React from 'react';
import Modal from './Modal';
import { Button } from './Primitives';

/**
 * ConfirmDialog - Hộp thoại xác nhận chuẩn thay thế window.confirm
 */
export default function ConfirmDialog({
  isOpen,
  title = 'Xác nhận thao tác',
  message = 'Bạn có chắc chắn muốn thực hiện hành động này?',
  confirmText = 'Xác nhận',
  cancelText = 'Hủy',
  variant = 'danger', // 'danger' | 'primary'
  loading = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      preventClose={loading}
      title={title}
      icon={variant === 'danger' ? 'warning' : 'help'}
      iconTone={variant === 'danger' ? 'danger' : 'primary'}
      zIndexClass="z-[300]"
      footer={
        <>
          <Button variant="secondary" size="md" disabled={loading} onClick={onCancel}>
            {cancelText}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            size="md"
            loading={loading}
            onClick={onConfirm}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-sm text-on-surface-variant leading-relaxed break-words">{message}</p>
    </Modal>
  );
}
