import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Modal } from './ui';

export default function JoinPokerModal({ isOpen, onClose }) {
  const [roomCode, setRoomCode] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleJoin = (e) => {
    e.preventDefault();
    let raw = roomCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!raw) {
      setError('Vui lòng nhập mã phòng');
      return;
    }
    // Nếu người dùng dán cả URL
    if (raw.includes('/POKER/')) {
      raw = raw.split('/POKER/').pop();
    }
    // Nếu người dùng chỉ gõ 5 ký tự sau (quên PKR-)
    if (!raw.startsWith('PKR-') && !raw.startsWith('PKR')) {
      raw = `PKR-${raw}`;
    } else if (raw.startsWith('PKR') && !raw.startsWith('PKR-')) {
      raw = `PKR-${raw.slice(3)}`;
    }

    setError('');
    onClose();
    navigate(`/poker/${raw}`);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Tham gia phòng Planning Poker"
      icon="style"
      zIndexClass="z-50"
      footer={
        <>
          <Button variant="secondary" size="md" onClick={onClose} className="flex-1">
            Hủy
          </Button>
          <Button type="submit" form="join-poker-form" size="md" icon="login" className="flex-1">
            Vào phòng
          </Button>
        </>
      }
    >
      <form id="join-poker-form" onSubmit={handleJoin}>
        <Input
          label="Mã phòng Poker (ví dụ: PKR-A1B2C)"
          type="text"
          value={roomCode}
          onChange={(e) => {
            setRoomCode(e.target.value);
            if (error) setError('');
          }}
          placeholder="PKR-XXXXX"
          error={error}
          className="font-mono text-center tracking-wider uppercase"
          autoFocus
        />
      </form>
    </Modal>
  );
}

