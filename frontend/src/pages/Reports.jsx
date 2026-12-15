import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import MainLayout from '../components/MainLayout';
import BurndownChart from '../components/analytics/BurndownChart';
import VelocityChart from '../components/analytics/VelocityChart';
import WeeklyMoodChart from '../components/WeeklyMoodChart';
import api from '../services/api';
import { toast } from 'react-hot-toast';

export default function Reports() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [sprints, setSprints] = useState([]);
  const [selectedSprintId, setSelectedSprintId] = useState('');
  const [burndownData, setBurndownData] = useState(null);
  const [velocityReport, setVelocityReport] = useState({ unit: 'Story Points', averageVelocity: 0, totalCompletedSprints: 0, sprints: [] });
  // 'burndown' | 'velocity' | 'summary' | 'mood'
  const [activeTab, setActiveTab] = useState('burndown');
  const [userRole, setUserRole] = useState(null);
  const [isAuthorized, setIsAuthorized] = useState(true);
  const [isBurndownLoading, setIsBurndownLoading] = useState(false);
  const [isVelocityLoading, setIsVelocityLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    // Check role
    api.get(`/project/${projectId}/role`)
      .then(res => {
        const role = res.data.role;
        setUserRole(role);
        if (role !== 'PO' && role !== 'SM') {
          setIsAuthorized(false);
          setIsBurndownLoading(false);
          setIsVelocityLoading(false);
        }
      })
      .catch(err => {
        console.error("Error fetching role:", err);
        setIsAuthorized(false);
      });

    // Load sprints
    api.get(`/project/${projectId}/sprints`).then(res => {
      setSprints(res.data);
      const active = res.data.find(s => s.status === 'ACTIVE');
      if (active) setSelectedSprintId(active.id);
      else if (res.data.length > 0) setSelectedSprintId(res.data[0].id);
      else setIsBurndownLoading(false);
    }).catch(err => {
      console.error(err);
      setError("Không thể tải danh sách Sprint");
    });
  }, [projectId]);

  useEffect(() => {
    if (!isAuthorized) return;
    setIsVelocityLoading(true);
    api.get(`/projects/${projectId}/reports/velocity`).then(res => {
      setVelocityReport(res.data || { unit: 'Story Points', averageVelocity: 0, totalCompletedSprints: 0, sprints: [] });
      setIsVelocityLoading(false);
    }).catch(err => {
      console.error(err);
      setIsVelocityLoading(false);
    });
  }, [projectId, isAuthorized]);

  useEffect(() => {
    if (selectedSprintId) {
      setIsBurndownLoading(true);
      api.get(`/analytics/${projectId}/sprint/${selectedSprintId}/burndown`)
        .then(res => {
          setBurndownData(res.data);
          setIsBurndownLoading(false);
          setError(null);
        })
        .catch(err => {
          console.error(err);
          setBurndownData(null);
          setIsBurndownLoading(false);
          setError("Không thể tải dữ liệu Burndown");
        });
    } else {
      setIsBurndownLoading(false);
    }
  }, [projectId, selectedSprintId]);

  const downloadReport = async (format) => {
    if (!selectedSprintId) return;
    try {
      const response = await api.get(
        `/analytics/${projectId}/sprint/${selectedSprintId}/report?format=${format}`,
        { responseType: 'blob' }
      );
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Sprint_Report.${format === 'excel' ? 'xlsx' : 'pdf'}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error("Export failed", error);
      toast.error("Lỗi khi xuất báo cáo");
    }
  };

  const isLoading = activeTab === 'burndown' ? isBurndownLoading : isVelocityLoading;

  return (
    <MainLayout activePage="Reports" projectId={projectId}>
      <div className="max-w-6xl mx-auto py-2 md:py-4">
        {/* ── HEADER ── */}
        <header className="mb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-on-surface tracking-tight mb-1 font-['Manrope']">
              Báo cáo &amp; Phân tích
            </h1>
            <p className="text-sm text-on-surface-variant">Theo dõi hiệu suất và tiến độ của Sprint</p>
          </div>

          {/* Tab switcher (2x2 grid gọn trên Mobile, inline flex trên Desktop) */}
          <div className="grid grid-cols-2 sm:inline-flex bg-surface-container-low dark:bg-[#161b24] p-1 rounded-xl border border-outline-variant/60 dark:border-[#2d3748] gap-1 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('burndown')}
              className={`min-h-[38px] px-3 sm:px-4 py-1.5 rounded-lg font-semibold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'burndown'
                  ? 'bg-primary text-on-primary shadow-2xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Burndown
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('velocity')}
              className={`min-h-[38px] px-3 sm:px-4 py-1.5 rounded-lg font-semibold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'velocity'
                  ? 'bg-primary text-on-primary shadow-2xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Velocity
            </button>
            <button
              type="button"
              id="tab-summary"
              onClick={() => setActiveTab('summary')}
              className={`min-h-[38px] px-3 sm:px-4 py-1.5 rounded-lg font-semibold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'summary'
                  ? 'bg-primary text-on-primary shadow-2xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Tổng kết
            </button>
            <button
              type="button"
              id="tab-mood"
              onClick={() => setActiveTab('mood')}
              className={`min-h-[38px] px-3 sm:px-4 py-1.5 rounded-lg font-semibold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'mood'
                  ? 'bg-primary text-on-primary shadow-2xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Mood tuần
            </button>
          </div>
        </header>

        {/* ── BODY ── */}
        {!isAuthorized ? (
          /* Không có quyền */
          <div className="flex flex-col items-center justify-center py-14 px-4">
            <div className="bg-surface-container-lowest p-8 md:p-10 rounded-xl border border-outline-variant/20 shadow-xs text-center max-w-xl relative overflow-hidden">
              <div className="relative z-10">
                <div className="w-16 h-16 bg-error/10 text-error rounded-xl flex items-center justify-center mx-auto mb-6">
                  <span className="material-symbols-outlined text-4xl leading-none">lock_person</span>
                </div>
                <h2 className="text-2xl md:text-3xl font-bold text-on-surface mb-4 font-['Manrope'] tracking-tight">
                  Quyền truy cập hạn chế
                </h2>
                <p className="text-on-surface-variant font-medium text-sm md:text-base leading-relaxed mb-8">
                  Rất tiếc! Bạn đang đăng nhập với tư cách là{' '}
                  <span className="text-primary font-bold px-2 py-0.5 bg-primary/10 rounded-md border border-primary/15">Member</span>.{' '}
                  Dữ liệu phân tích chuyên sâu và báo cáo Sprint chỉ dành riêng cho{' '}
                  <span className="text-on-surface font-bold">Product Owner</span> và{' '}
                  <span className="text-on-surface font-bold">Scrum Master</span>.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    onClick={() => window.history.back()}
                    className="min-h-[44px] w-full sm:w-auto px-6 py-2.5 bg-primary text-on-primary rounded-lg font-semibold text-sm hover:bg-primary/95 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-lg">arrow_back</span>
                    Quay lại trang trước
                  </button>
                  <button
                    onClick={() => window.location.href = '/dashboard'}
                    className="min-h-[44px] w-full sm:w-auto px-6 py-2.5 bg-surface-container-high text-on-surface-variant rounded-lg font-semibold text-sm hover:bg-surface-container-highest transition-colors cursor-pointer"
                  >
                    Về Dashboard
                  </button>
                </div>
              </div>
              <div className="mt-8 pt-6 border-t border-outline-variant/15">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant/60">
                  Mini Scrum Permissions
                </p>
              </div>
            </div>
          </div>

        ) : activeTab === 'mood' ? (
          /* ── TAB: MOOD TUẦN ── */
          <div className="space-y-6 px-4 md:px-0">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/20 shadow-xs">
              <div>
                <h3 className="text-sm font-bold text-on-surface">Chọn Sprint cần xem Mood tuần</h3>
                <p className="text-xs text-on-surface-variant/75">Theo dõi cảm xúc của team qua từng ngày trong tuần</p>
              </div>
              <select
                value={selectedSprintId}
                onChange={e => setSelectedSprintId(e.target.value)}
                className="min-h-[44px] px-3 py-2 bg-surface-container-low border border-outline-variant/25 rounded-lg font-semibold text-sm focus:ring-2 focus:ring-primary/20 outline-none"
              >
                {sprints.length > 0 ? (
                  sprints.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.status})</option>
                  ))
                ) : (
                  <option value="">Chưa có Sprint</option>
                )}
              </select>
            </div>

            <WeeklyMoodChart
              projectId={projectId}
              sprintId={selectedSprintId}
              sprintName={sprints.find(s => s.id === selectedSprintId)?.name || ''}
              userRole={userRole || 'SM'}
            />
          </div>

        ) : activeTab === 'summary' ? (
          /* ── TAB: TỔNG KẾT SPRINT ── */
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 px-4 md:px-0">
            {/* Sprint selector */}
            <div className="lg:col-span-1">
              <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/20 shadow-xs">
                <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-3">
                  Chọn Sprint
                </label>
                <select
                  id="summary-sprint-select"
                  value={selectedSprintId}
                  onChange={e => setSelectedSprintId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-surface-container-low border border-outline-variant/25 rounded-lg font-semibold text-sm focus:ring-2 focus:ring-primary/20 outline-none appearance-none"
                >
                  {sprints.length > 0 ? (
                    sprints.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.status})</option>
                    ))
                  ) : (
                    <option value="">Chưa có Sprint</option>
                  )}
                </select>
                <button
                  id="btn-go-to-summary"
                  disabled={!selectedSprintId}
                  onClick={() => navigate(`/projects/${projectId}/sprints/${selectedSprintId}/summary`)}
                  className="mt-4 w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-on-primary rounded-lg font-semibold text-sm hover:bg-primary/95 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base leading-none">open_in_new</span>
                  Xem tổng kết Sprint
                </button>
              </div>
            </div>

            {/* Preview panel */}
            <div className="lg:col-span-3">
              <div className="bg-surface-container-lowest p-6 md:p-10 rounded-xl border border-outline-variant/20 shadow-xs min-h-[360px] flex flex-col items-center justify-center gap-5 text-center">
                <div className="w-16 h-16 rounded-xl bg-primary/10 flex items-center justify-center">
                  <span className="material-symbols-outlined text-3xl text-primary">emoji_events</span>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-on-surface font-['Manrope'] mb-1.5">
                    Tổng kết &amp; Đánh giá Đóng Góp
                  </h3>
                  <p className="text-on-surface-variant text-sm max-w-sm mx-auto">
                    Chọn Sprint bên trái và nhấn &ldquo;Xem tổng kết&rdquo; để xem bảng đóng góp cá nhân,
                    biểu đồ phân bổ và chỉ số đặc trưng theo vai trò.
                  </p>
                </div>
                {selectedSprintId && (
                  <button
                    onClick={() => navigate(`/projects/${projectId}/sprints/${selectedSprintId}/summary`)}
                    className="min-h-[44px] flex items-center gap-2 px-5 py-2.5 bg-primary text-on-primary rounded-lg font-semibold text-sm hover:bg-primary/95 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-lg leading-none">auto_awesome</span>
                    Đi tới trang Tổng kết
                  </button>
                )}
              </div>
            </div>
          </div>

        ) : activeTab === 'velocity' ? (
          /* ── TAB: BÁO CÁO VELOCITY (AC1, DoD) ── */
          <div className="px-4 md:px-0">
            {isVelocityLoading ? (
              <div className="flex flex-col items-center gap-4 py-20 opacity-40">
                <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                <span className="font-bold text-sm tracking-tight">Đang tải dữ liệu Velocity...</span>
              </div>
            ) : (
              <VelocityChart report={velocityReport} />
            )}
          </div>

        ) : (
          /* ── TAB: BURNDOWN ── */
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 px-4 md:px-0">
            {/* Controls */}
            <div className="lg:col-span-1 space-y-6">
              {activeTab === 'burndown' && (
                <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/20 shadow-xs">
                  <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-3">Chọn Sprint</label>
                  <select
                    value={selectedSprintId}
                    onChange={(e) => setSelectedSprintId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-surface-container-low border border-outline-variant/25 rounded-lg font-semibold text-sm focus:ring-2 focus:ring-primary/20 outline-none appearance-none"
                  >
                    {sprints.length > 0 ? (
                      sprints.map(s => (
                        <option key={s.id} value={s.id}>{s.name} ({s.status})</option>
                      ))
                    ) : (
                      <option value="">Chưa có Sprint</option>
                    )}
                  </select>
                </div>
              )}

              <div className="bg-primary/5 p-5 rounded-xl border border-primary/15">
                <h3 className="font-bold text-primary mb-2">Xuất báo cáo Sprint</h3>
                <p className="text-xs text-on-surface-variant mb-4 leading-relaxed">
                  Tải xuống báo cáo chi tiết bao gồm danh sách User Stories, điểm số và trạng thái hoàn thành.
                </p>
                <div className="space-y-2.5">
                  <button
                    onClick={() => downloadReport('pdf')}
                    disabled={!selectedSprintId}
                    className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 bg-surface-container-lowest text-on-surface rounded-lg font-semibold text-sm hover:border-primary/30 transition-colors border border-outline-variant/20 group disabled:opacity-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-red-500">picture_as_pdf</span>
                      Báo cáo PDF
                    </span>
                    <span className="material-symbols-outlined text-sm opacity-0 group-hover:opacity-100 transition-opacity">download</span>
                  </button>
                  <button
                    onClick={() => downloadReport('excel')}
                    disabled={!selectedSprintId}
                    className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 bg-surface-container-lowest text-on-surface rounded-lg font-semibold text-sm hover:border-primary/30 transition-colors border border-outline-variant/20 group disabled:opacity-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-green-600">table_chart</span>
                      Báo cáo Excel
                    </span>
                    <span className="material-symbols-outlined text-sm opacity-0 group-hover:opacity-100 transition-opacity">download</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Chart Display */}
            <div className="lg:col-span-3">
              <div className="bg-surface-container-lowest p-6 md:p-8 rounded-xl border border-outline-variant/20 shadow-xs min-h-[500px] flex flex-col relative overflow-hidden">

                <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
                  <div>
                    <h2 className="text-2xl font-black text-on-surface font-['Manrope'] mb-1">
                      {activeTab === 'burndown' ? 'Tiến độ hoàn thành (Burndown Chart)' : 'Tốc độ thực hiện (Velocity Chart)'}
                    </h2>
                    <p className="text-sm font-medium text-on-surface-variant opacity-70">
                      {activeTab === 'burndown'
                        ? 'Theo dõi số giờ còn lại qua từng ngày của Sprint'
                        : 'So sánh lượng điểm mục tiêu và thực tế qua các Sprint'}
                    </p>
                  </div>

                  {activeTab === 'burndown' && burndownData && (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="px-3.5 py-1.5 rounded-xl bg-primary/10 text-primary text-xs font-black">
                        Tổng công việc: {burndownData.total ?? 0} giờ
                      </span>
                      {burndownData.points?.length > 0 && (
                        <div className="flex gap-4">
                          <div className="flex items-center gap-2">
                            <div className="w-2.5 h-2.5 rounded-full bg-primary" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Thực tế</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Lý tưởng</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {activeTab === 'burndown' && burndownData?.tasksWithoutEstimate > 0 && (
                  <div className="mb-6 px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold flex items-center gap-2.5 relative z-10">
                    <span className="material-symbols-outlined text-amber-600 text-xl">warning</span>
                    <span>{burndownData.tasksWithoutEstimate} Task chưa có ước lượng giờ</span>
                  </div>
                )}

                <div className="flex-1 flex flex-col justify-center relative z-10">
                  {error ? (
                    <div className="text-center py-20 px-10">
                      <span className="material-symbols-outlined text-5xl text-error mb-4">error</span>
                      <p className="text-on-surface-variant font-bold">{error}</p>
                      <button onClick={() => window.location.reload()} className="mt-4 text-primary text-sm font-black uppercase underline">Thử lại</button>
                    </div>
                  ) : isLoading ? (
                    <div className="flex flex-col items-center gap-4 py-20 opacity-40">
                      <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                      <span className="font-bold text-sm tracking-tight">Đang xử lý dữ liệu...</span>
                    </div>
                  ) : (
                    <BurndownChart
                      data={burndownData?.points || []}
                      message={burndownData?.message || ''}
                    />
                  )}
                </div>

                <div className="mt-8 pt-8 border-t border-outline-variant/5 text-center relative z-10">
                  <p className="text-[11px] font-bold text-on-surface-variant opacity-40 uppercase tracking-widest">
                    Scrum Analytics Engine • Build 2.0
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
