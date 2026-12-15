import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import ThemeToggle from "../components/ThemeToggle";
import { BrandLogo, Button, Card, Input } from "../components/ui";
import { loginUser } from "../services/api"; // 🌟 Bước 1: Import hàm chuẩn từ api.js

function Login() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      // 🌟 Bước 2: Thay thế toàn bộ đoạn fetch cũ bằng hàm loginUser
      const res = await loginUser(form);
      const data = res.data; // Axios trả kết quả về trong object .data

      // Lưu trữ thông tin đăng nhập vào localStorage
      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      
      // Cập nhật Context trạng thái đăng nhập toàn hệ thống
      login(data.user);
      navigate("/dashboard");
    } catch (error) {
      // 🌟 Bước 3: Đọc lỗi trả về từ Backend thông qua Axios một cách an toàn
      const errorMsg = error.response?.data?.error || "Không thể kết nối server";
      setMessage(errorMsg);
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

        <h1 className="text-2xl font-bold text-on-surface tracking-tight text-center mb-1.5 font-['Manrope']">Đăng nhập</h1>
        <p className="text-sm text-on-surface-variant text-center mb-7">Tiếp tục quản lý Sprint cùng đội ngũ của bạn.</p>

        {message && (
          <div className="bg-error/10 border border-error/25 rounded-lg p-3.5 mb-6 flex items-center gap-2.5 text-error text-sm font-medium">
            <span className="material-symbols-outlined text-lg">error</span>
            {message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email"
            type="email"
            name="email"
            placeholder="name@company.com"
            value={form.email}
            onChange={handleChange}
            required
          />
          <Input
            label="Mật khẩu"
            type="password"
            name="password"
            placeholder="••••••••"
            value={form.password}
            onChange={handleChange}
            required
          />

          <Button
            type="submit"
            size="lg"
            loading={loading}
            className="w-full mt-2"
          >
            {loading ? "Đang đăng nhập..." : "Đăng nhập ngay"}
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
          Mới tham gia?{" "}
          <Link to="/register" className="text-primary font-semibold hover:underline underline-offset-4">Tạo tài khoản</Link>
        </p>
      </Card>
    </div>
  );
}

export default Login;