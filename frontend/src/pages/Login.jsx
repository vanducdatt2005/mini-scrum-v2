import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthSplitLayout from "../components/AuthSplitLayout";
import { Button, Input } from "../components/ui";
import { loginUser } from "../services/api"; // 🌟 Bước 1: Import hàm chuẩn từ api.js

function Login() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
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
    <AuthSplitLayout
      mode="login"
      title="Đăng nhập"
      subtitle="Chào mừng bạn quay lại quản lý Sprint cùng đội ngũ!"
    >
      {message && (
        <div className="bg-error/10 border border-error/25 rounded-lg p-3.5 mb-5 flex items-center gap-2.5 text-error text-sm font-medium">
          <span className="material-symbols-outlined text-lg shrink-0">error</span>
          <span>{message}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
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
              onClick={() => setShowPassword((prev) => !prev)}
              className="p-1.5 text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            >
              <span className="material-symbols-outlined text-lg">
                {showPassword ? "visibility_off" : "visibility"}
              </span>
            </button>
          }
        />

        <div className="flex items-center justify-between pt-0.5">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-on-surface-variant cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded border-outline-variant/60 text-primary focus:ring-primary/30 cursor-pointer"
            />
            <span>Ghi nhớ đăng nhập</span>
          </label>
          <span className="text-xs font-semibold text-on-surface-variant/75">
            Mini Scrum SSO
          </span>
        </div>

        <Button
          type="submit"
          size="lg"
          loading={loading}
          className="w-full mt-2"
        >
          <span>{loading ? "Đang đăng nhập..." : "Đăng nhập"}</span>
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

export default Login;