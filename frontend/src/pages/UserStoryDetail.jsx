import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import MainLayout from "../components/MainLayout";
import StoryContent from "../components/StoryContent";
import StoryMetaSidebar from "../components/StoryMetaSidebar";
import PokerInviteModal from "../components/PokerInviteModal";
import { Button } from "../components/ui/Primitives";
import { getUserStory, updateUserStory, createPokerRoom, getStoryPokerRoom } from "../services/api";
import { toast } from "react-hot-toast";

export default function UserStoryDetail() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [story, setStory] = useState(null);

  // States cho Planning Poker (US-033)
  const [activePokerRoom, setActivePokerRoom] = useState(null);
  const [isCreatingPoker, setIsCreatingPoker] = useState(false);
  const [isPokerModalOpen, setIsPokerModalOpen] = useState(false);

  useEffect(() => {
    if (id) {
      getUserStory(id)
        .then(res => setStory(res.data))
        .catch(() => navigate('/dashboard'));

      // Kiểm tra xem User Story này đã có phòng Poker nào đang mở không
      getStoryPokerRoom(id)
        .then(res => {
          if (res.data?.activeRoom) {
            setActivePokerRoom(res.data.activeRoom);
          }
        })
        .catch(() => {});
    }
  }, [id, navigate]);

  const handleClose = () => navigate(-1);

  const handleStatusChange = async (newStatus) => {
    try {
      const res = await updateUserStory(id, { status: newStatus });
      setStory(res.data.story || res.data);
    } catch (err) {
      console.error("Lỗi cập nhật trạng thái:", err);
      toast.error(err.response?.data?.error || "Không thể cập nhật trạng thái");
    }
  };

  // Xử lý khi nhấn nút "Mở Poker" (US-033: AC1)
  const handleOpenPoker = async () => {
    if (activePokerRoom) {
      // Nếu phòng đã active, mở modal mời hoặc vào thẳng phòng
      setIsPokerModalOpen(true);
      return;
    }

    setIsCreatingPoker(true);
    try {
      const res = await createPokerRoom(id);
      const room = res.data.room;
      setActivePokerRoom(room);
      setIsPokerModalOpen(true);
      toast.success('Đã mở phòng Planning Poker cho User Story này!');
    } catch (err) {
      console.error("Lỗi mở phòng Poker:", err);
      toast.error(err.response?.data?.error || "Không thể mở phòng Poker. Bạn cần là Scrum Master hoặc PO.");
    } finally {
      setIsCreatingPoker(false);
    }
  };

  if (!story) return null;

  return (
    <MainLayout activePage="Backlog" projectId={story.projectId}>
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Top Breadcrumb Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/60 dark:border-[#2d3748]">
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
            <Button
              variant="secondary"
              size="sm"
              icon="arrow_back"
              onClick={handleClose}
            >
              Quay lại
            </Button>
            <span className="text-xs text-on-surface-variant">/</span>
            <span className="text-xs font-medium text-on-surface-variant truncate">
              {story.project?.name || "Dự án"}
            </span>
            <span className="text-xs text-on-surface-variant">/</span>
            <span className="text-xs font-mono font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-md">
              US-{story.id?.slice(-5)?.toUpperCase() || "STORY"}
            </span>
          </div>
        </header>

        {/* Integrated 2-Column Linear/Jira Story Layout */}
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs overflow-hidden flex flex-col lg:flex-row">
          <StoryContent story={story} />
          <StoryMetaSidebar
            status={story.status}
            assignee={story.assignee?.fullName || "Chưa gán"}
            storyPoints={story.storyPoints}
            priority={story.priority}
            created={story.createdAt ? new Date(story.createdAt).toLocaleDateString('vi-VN') : "Mới tạo"}
            updated={story.updatedAt ? new Date(story.updatedAt).toLocaleDateString('vi-VN') : "Mới nhất"}
            sprintProgress={story.status === 'DONE' ? 100 : story.status === 'IN_PROGRESS' ? 50 : 0}
            onStatusChange={handleStatusChange}
            onOpenPoker={handleOpenPoker}
            isCreatingPoker={isCreatingPoker}
            activePokerRoom={activePokerRoom}
          />
        </div>
      </div>

      {/* Modal Mời & Sao chép mã/link phòng Poker (AC1) */}
      <PokerInviteModal
        isOpen={isPokerModalOpen}
        onClose={() => setIsPokerModalOpen(false)}
        room={activePokerRoom}
        storyTitle={story.title}
      />
    </MainLayout>
  );
}
