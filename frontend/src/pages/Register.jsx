import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import AuthSplitLayout from '../components/AuthSplitLayout';
import { Button, Input } from '../components/ui';

export default function Register() {
  const [form, setForm] = useState({ email: '', password: '', confirmPassword: '', fullName: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const navigate = useNavigate();

  const passwordRequirements = [
    { label: 'Ít nhất 8 ký tự', test: (p) => p.length >= 8 },
    { label: 'Chữ hoa (A-Z)', test: (p) => /[A-Z]/.test(p) },
    { label: 'Chữ thường (a-z)', test: (p) => /[a-z]/.test(p) },
    { label: 'Số (0-9)', test: (p) => /\d/.test(p) },
    { label: 'Ký tự đặc biệt (@$!...)', test: (p) => /[@$!%*?&]/.test(p) },
  ];

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); 
    setSuccess(''); 
    setLoading(true);
    if (form.password !== form.confirmPassword) {
      setError('Mật khẩu nhập lại không khớp!');
      setLoading(false);
      return;
    }

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(form.password)) {
      setError('Mật khẩu không đạt yêu cầu bảo mật!');
      setLoading(false);
      return;
    }

    try {
      const baseUrl = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000/api`;
      const res = await axios.post(`${baseUrl}/register`, form);
      setSuccess('Đăng ký thành công! Đang chuyển hướng...');
      localStorage.setItem('userId', res.data.userId);
      setTimeout(() => navigate('/dashboard'), 1500);
    } catch (err) {
      setError(err.response?.data?.error || 'Lỗi kết nối server. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout
      mode="register"
      title="Tạo tài khoản"
      subtitle="Bắt đầu quản lý dự án và Sprint cùng đội ngũ của bạn."
    >
      {error && (
        <div className="bg-error/10 border border-error/25 rounded-lg p-3.5 mb-5 flex items-center gap-2.5 text-error text-sm font-medium">
          <span className="material-symbols-outlined text-lg shrink-0">error</span>
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-3.5 mb-5 flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400 text-sm font-medium">
          <span className="material-symbols-outlined text-lg shrink-0">check_circle</span>
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          label="Họ và tên"
          type="text"
          name="fullName"
          icon="person"
          placeholder="Nguyễn Văn A"
          value={form.fullName}
          onChange={handleChange}
          required
        />
        <Input
          label="Email"
          type="email"
          name="email"
          icon="mail"
          placeholder="nhapemail@gmail.com"
          value={form.email}
          onChange={handleChange}
          required
        />
        <div>
          <Input
            label="Mật khẩu"
            type={showPassword ? "text" : "password"}
            name="password"
            icon="lock"
            placeholder="Nhập mật khẩu"
            value={form.password}
            onChange={handleChange}
            required
            rightElement={
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="p-1.5 text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              >
                <span className="material-symbols-outlined text-lg">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            }
          />
          
          {/* Password Requirements UI */}
          <div className="mt-2 p-2.5 bg-surface-container-low dark:bg-[#1e2532] rounded-lg border border-outline-variant/50 dark:border-[#2d3748] space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">Yêu cầu mật khẩu</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2.5 gap-y-1">
              {passwordRequirements.map((req, index) => {
                const isMet = req.test(form.password);
                return (
                  <div key={index} className="flex items-center gap-1.5 min-w-0">
                    <div className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 transition-colors ${isMet ? 'bg-primary' : 'bg-outline-variant/30'}`}>
                      <span className={`material-symbols-outlined text-[9px] font-bold ${isMet ? 'text-on-primary' : 'text-transparent'}`}>check</span>
                    </div>
                    <span className={`text-[11px] font-medium truncate transition-colors ${isMet ? 'text-on-surface' : 'text-on-surface-variant'}`}>
                      {req.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <Input
          label="Nhập lại mật khẩu"
          type={showConfirmPassword ? "text" : "password"}
          name="confirmPassword"
          icon="lock"
          placeholder="Nhập lại mật khẩu"
          value={form.confirmPassword}
          onChange={handleChange}
          required
          rightElement={
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="p-1.5 text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
              aria-label={showConfirmPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            >
              <span className="material-symbols-outlined text-lg">
                {showConfirmPassword ? 'visibility_off' : 'visibility'}
              </span>
            </button>
          }
        />

        <Button
          type="submit"
          size="lg"
          loading={loading}
          className="w-full mt-2"
        >
          <span>{loading ? "Đang xử lý..." : "Đăng ký ngay"}</span>
          {!loading && (
            <span className="material-symbols-outlined text-[18px] leading-none">
              arrow_forward
            </span>
          )}
        </Button>
      </form>
    </AuthSplitLayout>
  );
}
