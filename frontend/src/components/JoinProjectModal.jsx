import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { joinProjectByCode } from '../services/api';
import { Button, Modal } from './ui';

export default function JoinProjectModal({ isOpen, onClose, onSuccess }) {
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!inviteCode.trim()) {
      setError('Vui lòng nhập mã mời');
      return;
    }

    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const res = await joinProjectByCode(inviteCode.trim());
      setSuccess(res.data.message || 'Tham gia dự án thành công!');
      setTimeout(() => {
        onClose();
        if (onSuccess) {
          onSuccess(res.data);
        } else if (res.data.projectId) {
          navigate(`/projects/${res.data.projectId}/backlog`);
        }
      }, 900);
    } catch (err) {
      setError(err.response?.data?.error || 'Không thể tham gia dự án. Vui lòng kiểm tra lại mã.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      preventClose={loading}
      title="Tham gia dự án"
      subtitle="Nhập mã mời được cung cấp bởi Product Owner"
      icon="key"
      zIndexClass="z-50"
      footer={
        <>
          <Button
            variant="secondary"
            size="lg"
            disabled={loading}
            onClick={onClose}
            className="flex-1"
          >
            Hủy
          </Button>
          <Button
            type="submit"
            form="join-project-form"
            size="lg"
            icon="login"
            loading={loading}
            disabled={loading || !inviteCode.trim()}
            className="flex-1"
          >
            {loading ? 'Đang kiểm tra...' : 'Tham gia'}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-4 p-3 bg-error/10 border border-error/25 text-error rounded-lg text-xs font-medium flex items-center gap-2">
          <span className="material-symbols-outlined text-base shrink-0">error</span>
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-medium flex items-center gap-2">
          <span className="material-symbols-outlined text-base shrink-0">check_circle</span>
          <span>{success}</span>
        </div>
      )}

      <form id="join-project-form" onSubmit={handleSubmit}>
        <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-2">
          Mã mời dự án (Invite Code)
        </label>
        <input
          type="text"
          autoFocus
          placeholder="VD: 5Z7RDK"
          maxLength={10}
          value={inviteCode}
          onChange={(e) => {
            setInviteCode(e.target.value.toUpperCase().replace(/\s/g, ''));
            if (error) setError(null);
          }}
          className="w-full min-h-[52px] text-center text-xl font-mono font-bold tracking-widest uppercase px-4 py-3 bg-surface-container-low/70 dark:bg-[#1e2532] text-on-surface border border-outline-variant/60 dark:border-[#2d3748] rounded-md focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 transition-colors placeholder:text-on-surface-variant/50 placeholder:font-normal placeholder:tracking-normal placeholder:text-sm"
        />
        <p className="mt-2 text-xs text-on-surface-variant text-center">
          Mã mời gồm 6 ký tự chữ và số do người quản trị dự án chia sẻ
        </p>
      </form>
    </Modal>
  );
}

