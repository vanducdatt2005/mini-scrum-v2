import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import PromptDialog from '../components/ui/PromptDialog';

const DialogContext = createContext(null);

export function DialogProvider({ children }) {
  const [confirmState, setConfirmState] = useState(null);
  const [promptState, setPromptState] = useState(null);
  const confirmResolverRef = useRef(null);
  const promptResolverRef = useRef(null);

  const confirm = useCallback((options) => {
    const opts = typeof options === 'string' ? { message: options } : (options || {});
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState({
        title: opts.title || 'Xác nhận thao tác',
        message: opts.message || 'Bạn có chắc chắn muốn thực hiện hành động này?',
        confirmText: opts.confirmText || 'Xác nhận',
        cancelText: opts.cancelText || 'Hủy',
        variant: opts.variant || 'danger',
      });
    });
  }, []);

  const prompt = useCallback((options) => {
    const opts = typeof options === 'string' ? { title: options } : (options || {});
    return new Promise((resolve) => {
      promptResolverRef.current = resolve;
      setPromptState({
        title: opts.title || 'Nhập thông tin',
        label: opts.label || '',
        placeholder: opts.placeholder || '',
        defaultValue: opts.defaultValue || '',
        confirmText: opts.confirmText || 'Xác nhận',
        cancelText: opts.cancelText || 'Hủy',
      });
    });
  }, []);

  const handleConfirmClose = (result) => {
    const resolve = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    resolve?.(result);
  };

  const handlePromptClose = (result) => {
    const resolve = promptResolverRef.current;
    promptResolverRef.current = null;
    setPromptState(null);
    resolve?.(result);
  };

  return (
    <DialogContext.Provider value={{ confirm, prompt }}>
      {children}
      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmText={confirmState?.confirmText}
        cancelText={confirmState?.cancelText}
        variant={confirmState?.variant}
        onConfirm={() => handleConfirmClose(true)}
        onCancel={() => handleConfirmClose(false)}
      />
      <PromptDialog
        isOpen={Boolean(promptState)}
        title={promptState?.title}
        label={promptState?.label}
        placeholder={promptState?.placeholder}
        defaultValue={promptState?.defaultValue}
        confirmText={promptState?.confirmText}
        cancelText={promptState?.cancelText}
        onConfirm={(val) => handlePromptClose(val)}
        onCancel={() => handlePromptClose(null)}
      />
    </DialogContext.Provider>
  );
}

/* eslint-disable react-refresh/only-export-components */
export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    return {
      confirm: async () => false,
      prompt: async () => null,
    };
  }
  return ctx;
}
