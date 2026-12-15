import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { updateProjectSettings } from '../services/standupService';
import { toast } from 'react-hot-toast';
import MainLayout from '../components/MainLayout';
import { Badge, Button, Card, Input, Textarea } from '../components/ui/Primitives';

export default function EditProject() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ name: '', description: '', goal: '' });
  const [isMoodAnonymous, setIsMoodAnonymous] = useState(false);
  const [dailyReminderTime, setDailyReminderTime] = useState('09:00');
  const [dailyReminderEnabled, setDailyReminderEnabled] = useState(true);
  const [savingToggle, setSavingToggle] = useState(false);
  const [savingReminder, setSavingReminder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitLoading, setSubmitLoading] = useState(false);

  useEffect(() => {
    const fetchProject = async () => {
      try {
        const res = await api.get(`/project/${id}`);
        setFormData({ 
          name: res.data.name || '', 
          description: res.data.description || '', 
          goal: res.data.goal || '' 
        });
        setIsMoodAnonymous(Boolean(res.data.isMoodAnonymous));
        setDailyReminderTime(res.data.dailyReminderTime || '');
        setDailyReminderEnabled(res.data.dailyReminderEnabled !== false);
      } catch (err) {
        toast.error(err.response?.data?.error || 'Không thể tải thông tin dự án.');
      } finally {
        setLoading(false);
      }
    };
    fetchProject();
  }, [id]);

  const handleChange = (e) => setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));

  const handleToggleMoodAnonymous = async () => {
    const nextValue = !isMoodAnonymous;
    setIsMoodAnonymous(nextValue);
    setSavingToggle(true);
    try {
      await updateProjectSettings(id, { isMoodAnonymous: nextValue });
      toast.success(
        nextValue
          ? 'Đã bật chế độ Ẩn danh cảm xúc (Anonymous Mood).'
          : 'Đã tắt chế độ Ẩn danh cảm xúc.'
      );
    } catch (err) {
      setIsMoodAnonymous(!nextValue);
      toast.error(err.response?.data?.error || 'Bạn không có quyền thay đổi cấu hình này.');
    } finally {
      setSavingToggle(false);
    }
  };

  const handleSaveReminderSettings = async (nextTime = dailyReminderTime, nextEnabled = dailyReminderEnabled) => {
    setSavingReminder(true);
    try {
      await updateProjectSettings(id, {
        dailyReminderTime: nextTime ? nextTime : null,
        dailyReminderEnabled: Boolean(nextEnabled)
      });
      toast.success(
        nextEnabled && nextTime
          ? `Đã lưu giờ nhắc Daily: ${nextTime} (±15 phút trong Sprint Active)`
          : 'Đã cập nhật cấu hình nhắc nhẹ Daily.'
      );
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể lưu cấu hình giờ nhắc Daily.');
    } finally {
      setSavingReminder(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitLoading(true);
    try {
      await api.patch(`/project/${id}`, {
        ...formData,
        isMoodAnonymous,
        dailyReminderTime: dailyReminderTime ? dailyReminderTime : null,
        dailyReminderEnabled
      });
      toast.success('Cập nhật dự án thành công!');
      setTimeout(() => navigate(`/dashboard`), 1000);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể lưu. Vui lòng thử lại.');
    } finally {
      setSubmitLoading(false);
    }
  };

  if (loading) return (
    <MainLayout activePage="Settings" projectId={id}>
      <div className="py-24 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    </MainLayout>
  );

  return (
    <MainLayout activePage="Settings" projectId={id}>
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Top Breadcrumb */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-outline-variant/60 dark:border-[#2d3748]">
          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              icon="arrow_back"
              onClick={() => navigate(`/projects/${id}/backlog`)}
            >
              Quay lại dự án
            </Button>
            <span className="text-xs text-on-surface-variant">/</span>
            <span className="text-xs font-medium text-on-surface-variant">Cài đặt dự án</span>
          </div>
        </div>

        <Card padding="p-0 overflow-hidden">
          <div className="p-5 md:p-6 border-b border-outline-variant/60 dark:border-[#2d3748] bg-surface-container-low/50 dark:bg-[#1e2532]/60">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center text-primary shrink-0">
                <span className="material-symbols-outlined text-xl">edit_note</span>
              </div>
              <div className="min-w-0">
                <h1 className="text-xl md:text-2xl font-bold text-on-surface tracking-tight font-['Manrope']">
                  Cài đặt dự án
                </h1>
                <p className="text-xs md:text-sm text-on-surface-variant">
                  Cập nhật thông tin và cấu hình làm việc cho đội ngũ.
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 md:p-6">
            <form onSubmit={handleSubmit} className="space-y-5">
              <Input
                label="Tên dự án *"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="Ví dụ: Hệ thống quản lý kho"
                required
                disabled={submitLoading}
              />

              <Textarea
                label="Mục tiêu dự án (Goal)"
                name="goal"
                value={formData.goal}
                onChange={handleChange}
                placeholder="Mục tiêu lớn nhất dự án muốn đạt được là gì?"
                className="min-h-[100px]"
                disabled={submitLoading}
              />

              <Textarea
                label="Mô tả chi tiết"
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder="Thêm các thông tin bổ sung về dự án..."
                className="min-h-[120px]"
                disabled={submitLoading}
              />

              {/* Cấu hình Ẩn danh cảm xúc (Anonymous Mood - DoD) */}
              <div className="p-4 rounded-xl bg-surface-container-low/60 dark:bg-[#1e2532] border border-outline-variant/60 dark:border-[#2d3748] flex items-start sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    isMoodAnonymous ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300' : 'bg-primary/10 text-primary'
                  }`}>
                    <span className="material-symbols-outlined text-lg">
                      {isMoodAnonymous ? 'visibility_off' : 'mood'}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-on-surface">
                        Ẩn danh cảm xúc (Anonymous Mood)
                      </h3>
                      <Badge variant={isMoodAnonymous ? 'primary' : 'neutral'}>
                        {isMoodAnonymous ? 'Đang bật' : 'Đang tắt'}
                      </Badge>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                      Khi bật, biểu đồ Mood tuần chỉ hiển thị tổng số lượng cảm xúc mỗi ngày mà không hiển thị tên thành viên.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isMoodAnonymous}
                  disabled={savingToggle || submitLoading}
                  onClick={handleToggleMoodAnonymous}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-60 ${
                    isMoodAnonymous ? 'bg-violet-600' : 'bg-surface-container-highest dark:bg-[#2d3748]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      isMoodAnonymous ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* US47: Cấu hình giờ nhắc nhẹ Daily Stand-up */}
              <div className="p-4 rounded-xl bg-surface-container-low/60 dark:bg-[#1e2532] border border-outline-variant/60 dark:border-[#2d3748] space-y-3.5">
                <div className="flex items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      dailyReminderEnabled && dailyReminderTime ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300' : 'bg-surface-container-highest dark:bg-[#161b24] text-on-surface-variant'
                    }`}>
                      <span className="material-symbols-outlined text-lg">notifications_active</span>
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-on-surface">
                          Nhắc nhẹ Daily Stand-up (Trong giờ Sprint)
                        </h3>
                        <Badge variant={dailyReminderEnabled && dailyReminderTime ? 'primary' : 'neutral'}>
                          {dailyReminderEnabled && dailyReminderTime ? `Bật • ${dailyReminderTime}` : 'Đang tắt'}
                        </Badge>
                      </div>
                      <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                        Chỉ gửi tối đa 1 thông báo in-app mỗi ngày trong khung <strong>±15 phút</strong> quanh giờ Daily khi có Sprint đang Active.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={dailyReminderEnabled}
                    disabled={savingReminder || submitLoading}
                    onClick={() => {
                      const next = !dailyReminderEnabled;
                      setDailyReminderEnabled(next);
                      handleSaveReminderSettings(dailyReminderTime, next);
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-60 ${
                      dailyReminderEnabled ? 'bg-primary' : 'bg-surface-container-highest dark:bg-[#2d3748]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        dailyReminderEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {dailyReminderEnabled && (
                  <div className="pt-3 border-t border-outline-variant/50 dark:border-[#2d3748] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="text-xs font-semibold text-on-surface-variant">Giờ Daily:</label>
                      <input
                        type="time"
                        value={dailyReminderTime}
                        onChange={(e) => setDailyReminderTime(e.target.value)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-container-lowest dark:bg-[#161b24] border border-outline-variant/60 dark:border-[#2d3748] text-xs font-mono font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
                      />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {['08:30', '09:00', '09:30', '10:00', '14:00'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDailyReminderTime(preset)}
                            className={`min-h-[30px] px-2 py-1 rounded-md text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                              dailyReminderTime === preset
                                ? 'bg-primary text-on-primary border-primary'
                                : 'bg-surface-container-lowest dark:bg-[#161b24] text-on-surface-variant border-outline-variant/60 dark:border-[#2d3748] hover:border-primary/40'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={savingReminder || !dailyReminderTime}
                      loading={savingReminder}
                      onClick={() => handleSaveReminderSettings(dailyReminderTime, dailyReminderEnabled)}
                    >
                      {savingReminder ? 'Đang lưu...' : 'Lưu giờ Daily'}
                    </Button>
                  </div>
                )}
              </div>

              <div className="pt-3 flex flex-col sm:flex-row items-center gap-3">
                <Button
                  type="submit"
                  size="lg"
                  icon="save"
                  loading={submitLoading}
                  className="w-full sm:w-auto"
                >
                  {submitLoading ? 'Đang lưu...' : 'Lưu thay đổi'}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => navigate(-1)}
                  className="w-full sm:w-auto"
                >
                  Hủy bỏ
                </Button>
              </div>
            </form>
          </div>
        </Card>

        {/* Info Box */}
        <div className="bg-primary/5 dark:bg-[#161b24] rounded-xl p-4 border border-primary/20 dark:border-[#2d3748] flex items-start gap-3">
          <span className="material-symbols-outlined text-primary text-[18px] mt-0.5">info</span>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Mọi thay đổi về tên dự án sẽ ảnh hưởng đến tất cả thành viên trong nhóm. Hãy chắc chắn rằng bạn đã thảo luận với team trước khi thực hiện các thay đổi lớn.
          </p>
        </div>
      </div>
    </MainLayout>
  );
}
