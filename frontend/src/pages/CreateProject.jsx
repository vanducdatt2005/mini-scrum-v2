import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { toast } from "react-hot-toast";
import ThemeToggle from "../components/ThemeToggle";
import { BrandLogo, Button, Card, Input, Textarea } from "../components/ui";

export default function CreateProject() {
  const [form, setForm] = useState({ name: "", description: "", goal: "" });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post("/project", form);
      toast.success("Tạo dự án thành công!");
      setTimeout(() => navigate("/dashboard"), 1500);
    } catch (err) {
      toast.error(err.response?.data?.error || "Không thể tạo dự án. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background font-['Inter'] text-on-surface">
      <nav className="bg-surface-container-lowest h-14 flex items-center justify-between px-4 md:px-6 border-b border-outline-variant/60 dark:border-[#2d3748] sticky top-0 z-40">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo variant="full" size="sm" />
          <span className="text-xs text-on-surface-variant hidden sm:inline">/ Khởi tạo dự án</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button
            variant="secondary"
            size="sm"
            icon="arrow_back"
            onClick={() => navigate("/dashboard")}
          >
            Dashboard
          </Button>
        </div>
      </nav>

      <main className="max-w-3xl mx-auto py-6 md:py-10 px-4 md:px-6">
        <Card padding="p-0 overflow-hidden">
          <div className="p-5 md:p-6 border-b border-outline-variant/60 dark:border-[#2d3748] bg-surface-container-low/50 dark:bg-[#1e2532]/60">
            <div className="flex items-center gap-3.5">
              <BrandLogo variant="icon" size="md" />
              <div className="min-w-0">
                <h1 className="text-xl md:text-2xl font-bold text-on-surface tracking-tight font-['Manrope']">
                  Tạo dự án mới
                </h1>
                <p className="text-xs md:text-sm text-on-surface-variant">
                  Thiết lập không gian làm việc Scrum chuẩn cho đội ngũ của bạn.
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 md:p-6">
            <form onSubmit={handleSubmit} className="space-y-5">
              <Input
                label="Tên dự án *"
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="Ví dụ: Hệ thống quản lý bán hàng"
                required
                disabled={loading}
              />

              <Textarea
                label="Mục tiêu (Goal)"
                name="goal"
                value={form.goal}
                onChange={handleChange}
                placeholder="Mục tiêu lớn nhất dự án muốn đạt được..."
                className="min-h-[100px]"
                disabled={loading}
              />

              <Textarea
                label="Mô tả dự án"
                name="description"
                value={form.description}
                onChange={handleChange}
                placeholder="Mô tả ngắn gọn về dự án..."
                className="min-h-[120px]"
                disabled={loading}
              />

              <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                <Button
                  type="submit"
                  size="lg"
                  icon="add_circle"
                  isLoading={loading}
                  className="w-full sm:w-auto"
                >
                  {loading ? "Đang tạo..." : "Tạo dự án"}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => navigate("/dashboard")}
                  className="w-full sm:w-auto"
                >
                  Hủy
                </Button>
              </div>
            </form>
          </div>
        </Card>
      </main>
    </div>
  );
}
