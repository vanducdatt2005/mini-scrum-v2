import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import ThemeToggle from '../components/ThemeToggle';
import { BrandLogo, Button, Card, Input } from '../components/ui';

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
    { label: 'Ký tự đặc biệt (@, $, !, ...)', test: (p) => /[@$!%*?&]/.test(p) },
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
    <div className="min-h-screen bg-background flex items-center justify-center p-4 relative overflow-x-clip transition-colors duration-300">
      {/* Theme Toggle - Top Right */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-50">
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-md z-10" padding="p-5 sm:p-8">
        {/* Logo */}
        <div className="flex mb-7 justify-center">
          <BrandLogo variant="full" size="lg" />
        </div>

        <h1 className="text-2xl font-bold text-on-surface tracking-tight text-center mb-1.5 font-['Manrope']">Tạo tài khoản</h1>
        <p className="text-sm text-on-surface-variant text-center mb-7">Bắt đầu quản lý dự án cùng đội ngũ của bạn.</p>

        {error && (
          <div className="bg-error/10 border border-error/25 rounded-lg p-3.5 mb-6 flex items-center gap-2.5 text-error text-sm font-medium">
            <span className="material-symbols-outlined text-lg">error</span>
            {error}
          </div>
        )}

        {success && (
          <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-3.5 mb-6 flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400 text-sm font-medium">
            <span className="material-symbols-outlined text-lg">check_circle</span>
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Họ và tên"
            type="text"
            name="fullName"
            placeholder="Nguyễn Văn A"
            value={form.fullName}
            onChange={handleChange}
            required
          />
          <Input
            label="Email"
            type="email"
            name="email"
            placeholder="name@company.com"
            value={form.email}
            onChange={handleChange}
            required
          />
          <div>
            <Input
              label="Mật khẩu"
              type={showPassword ? "text" : "password"}
              name="password"
              placeholder="••••••••"
              value={form.password}
              onChange={handleChange}
              required
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="p-1.5 text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              }
            />
            
            {/* Password Requirements UI */}
            <div className="mt-3 p-3.5 bg-surface-container-low dark:bg-[#1e2532] rounded-lg border border-outline-variant/50 dark:border-[#2d3748] space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">Yêu cầu mật khẩu</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5">
                {passwordRequirements.map((req, index) => {
                  const isMet = req.test(form.password);
                  return (
                    <div key={index} className="flex items-center gap-2">
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center transition-colors ${isMet ? 'bg-primary' : 'bg-outline-variant/30'}`}>
                        <span className={`material-symbols-outlined text-[10px] font-bold ${isMet ? 'text-on-primary' : 'text-transparent'}`}>check</span>
                      </div>
                      <span className={`text-xs font-medium transition-colors ${isMet ? 'text-on-surface' : 'text-on-surface-variant'}`}>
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
            placeholder="••••••••"
            value={form.confirmPassword}
            onChange={handleChange}
            required
            rightElement={
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="p-1.5 text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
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
            {loading ? "Đang xử lý..." : "Đăng ký ngay"}
          </Button>
        </form>

        <div className="relative my-8">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-outline-variant/40 dark:border-[#2d3748]"></div>
          </div>
          <div className="relative flex justify-center text-xs uppercase font-semibold tracking-wider text-on-surface-variant">
            <span className="bg-surface-container-lowest px-3">Hoặc</span>
          </div>
        </div>

        <p className="text-center text-sm text-on-surface-variant font-medium">
          Đã có tài khoản?{" "}
          <Link to="/login" className="text-primary font-semibold hover:underline underline-offset-4">Đăng nhập</Link>
        </p>
      </Card>
    </div>
  );
}
