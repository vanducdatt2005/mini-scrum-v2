import React, { useState } from 'react';
import Modal from './Modal';
import { Button, Input } from './Primitives';

/**
 * PromptDialog - Hộp thoại nhập 1 giá trị thay thế window.prompt
 */
export default function PromptDialog(props) {
  if (!props.isOpen) return null;
  return <PromptDialogContent key={`${props.title}-${props.defaultValue || ''}`} {...props} />;
}

function PromptDialogContent({
  title = 'Nhập thông tin',
  label = '',
  placeholder = '',
  defaultValue = '',
  confirmText = 'Xác nhận',
  cancelText = 'Hủy',
  loading = false,
  onConfirm,
  onCancel,
}) {
  const [value, setValue] = useState(defaultValue);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!value.trim()) return;
    onConfirm?.(value.trim());
  };

  return (
    <Modal
      isOpen
      onClose={onCancel}
      preventClose={loading}
      title={title}
      icon="edit"
      zIndexClass="z-[300]"
      footer={
        <>
          <Button variant="secondary" size="md" disabled={loading} onClick={onCancel}>
            {cancelText}
          </Button>
          <Button
            type="submit"
            form="prompt-dialog-form"
            size="md"
            loading={loading}
            disabled={loading || !value.trim()}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      <form id="prompt-dialog-form" onSubmit={handleSubmit}>
        <Input
          label={label}
          type="text"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          disabled={loading}
        />
      </form>
    </Modal>
  );
}
