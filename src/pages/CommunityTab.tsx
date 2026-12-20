import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  Users2,
  Heart,
  MessageSquare,
  Flag,
  Send,
  Plus,
  X
} from 'lucide-react';
import { CommunityPost } from '../types/index.ts';
import { api } from '../services/api.ts';
import { dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { triggerHaptic } from '../utils/telegram.ts';
import { AdultVerificationModal } from '../components/AdultVerificationModal.tsx';

export const CommunityTab: React.FC = () => {
  const { user } = useAuth();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [activeCategory] = useState<string>('all');
  const [isAdultSection, setIsAdultSection] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAdultModal, setShowAdultModal] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<'celebration' | 'reflection' | 'question' | 'encouragement'>('celebration');
  const [activeReplyPostId, setActiveReplyPostId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reportSuccessMessage, setReportSuccessMessage] = useState<string | null>(null);

  const getAuthorAlias = () => {
    if (user?.preferences?.anonymousInCommunity) {
      return `هاوڕێی ڕیسێت #${(user?.id || '').slice(-4)}`;
    }
    return user?.firstName || 'ئەندامی ڕیسێت';
  };

  const fetchPosts = async () => {
    try {
      if (isSupabaseConfigured()) {
        const list = await dbService.fetchCommunityPosts(Boolean(user?.isAdultVerified));
        setPosts(list);
      } else {
        const res = await api.getCommunity();
        setPosts(res.posts);
      }
    } catch (err) {
      console.error('Failed to load community posts:', err);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, [user?.id, user?.isAdultVerified]);

  const handleLike = async (postId: string) => {
    triggerHaptic('light');
    if (isSupabaseConfigured()) {
      setPosts(prev => prev.map(p => {
        if (p.id !== postId) return p;
        const nextLiked = !p.hasLiked;
        return {
          ...p,
          hasLiked: nextLiked,
          likesCount: Math.max(0, p.likesCount + (nextLiked ? 1 : -1))
        };
      }));
      return;
    }
    try {
      const res = await api.likePost(postId);
      setPosts(prev => prev.map(p => p.id === postId ? res.post : p));
    } catch (err: any) {
      console.error(err.message);
    }
  };

  const handleReplySubmit = async (postId: string) => {
    if (!replyText.trim()) return;
    triggerHaptic('medium');
    try {
      if (isSupabaseConfigured() && user?.id) {
        const reply = await dbService.createCommunityComment(
          postId,
          user.id,
          getAuthorAlias(),
          replyText.trim()
        );
        setPosts(prev => prev.map(p => p.id === postId ? { ...p, replies: [...(p.replies || []), reply] } : p));
      } else {
        const res = await api.replyPost(postId, replyText.trim());
        setPosts(prev => prev.map(p => p.id === postId ? res.post : p));
      }
      setReplyText('');
      setActiveReplyPostId(null);
      triggerHaptic('success');
    } catch (err: any) {
      console.error(err.message);
    }
  };

  const handleReport = async (postId: string) => {
    triggerHaptic('warning');
    try {
      if (isSupabaseConfigured() && user?.id) {
        const res = await dbService.reportCommunityPost(postId, user.id, 'پێشێلکردنی ڕێساکانی کۆمەڵگا');
        setReportSuccessMessage(res.message);
      } else {
        const res = await api.reportPost(postId, 'پێشێلکردنی ڕێساکانی کۆمەڵگا');
        setReportSuccessMessage(res.message);
      }
      setTimeout(() => setReportSuccessMessage(null), 3500);
      triggerHaptic('success');
    } catch (err: any) {
      console.error(err.message);
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;

    if (isAdultSection && !user?.isAdultVerified) {
      setShowAdultModal(true);
      return;
    }

    setIsSubmitting(true);
    triggerHaptic('medium');

    try {
      if (isSupabaseConfigured() && user?.id) {
        const post = await dbService.createPost(
          user.id,
          getAuthorAlias(),
          newContent.trim(),
          newCategory,
          isAdultSection,
          user.streakDays || 0
        );
        setPosts(prev => [post, ...prev]);
      } else {
        const res = await api.createPost(newContent.trim(), newCategory, isAdultSection);
        setPosts(prev => [res.post, ...prev]);
      }
      setNewContent('');
      setShowCreateModal(false);
      triggerHaptic('success');
    } catch (err: any) {
      console.error(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredPosts = posts.filter(post => {
    if (isAdultSection) return post.isAdultSection;
    if (post.isAdultSection) return false;
    if (activeCategory === 'all') return true;
    return post.category === activeCategory;
  });

  return (
    <div className="space-y-5 text-right pb-4">
      <div className="pt-2 px-1 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[22px] font-bold text-[#F2F4F7]">کۆمەڵگا</h1>
          <p className="text-xs text-[#8B93A1]">بەشداری پارێزراو و هاندانی یەکتر</p>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            setShowCreateModal(true);
          }}
          className="flex items-center gap-1.5 px-4 h-10 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-xl transition-colors active:scale-[0.98] cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>پۆستی نوێ</span>
        </button>
      </div>

      {reportSuccessMessage && (
        <div className="p-3 bg-emerald-500/10 text-emerald-300 rounded-xl text-xs text-center">
          {reportSuccessMessage}
        </div>
      )}

      <div className="space-y-3">
        {filteredPosts.length === 0 ? (
          <div className="text-center py-12 bg-[#131720] rounded-2xl p-6 space-y-2">
            <Users2 className="w-7 h-7 text-[#6B7280] mx-auto" />
            <p className="text-sm text-[#8B93A1]">هێشتا هیچ پۆستێک نییە.</p>
          </div>
        ) : (
          filteredPosts.map(post => (
            <article key={post.id} className="bg-[#131720] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#0B0E13] flex items-center justify-center font-bold text-sm text-[#25B889] shrink-0">
                    {post.authorAlias[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm">
                      <span className="font-semibold text-[#F2F4F7] truncate">{post.authorAlias}</span>
                      {post.isStaff && (
                        <span className="text-xs font-medium text-[#25B889] shrink-0">· ستاف</span>
                      )}
                    </div>
                    <span className="text-xs text-[#7B8494] block">
                      ڕۆژی <span className="font-num">{post.streakDayAtPost}</span> · {post.createdAt}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleReport(post.id)}
                  className="text-[#6B7280] hover:text-rose-400 w-9 h-9 flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0"
                  title="ڕاپۆرتکردن"
                >
                  <Flag className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[14.5px] text-[#E5E7EB] leading-relaxed">
                {post.contentKu}
              </p>

              <div className="flex items-center gap-5 pt-2 border-t border-white/[0.06] text-xs">
                <button
                  type="button"
                  onClick={() => handleLike(post.id)}
                  className={`flex items-center gap-1.5 h-9 transition-colors cursor-pointer ${
                    post.hasLiked ? 'text-rose-400 font-semibold' : 'text-[#8B93A1] hover:text-white'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${post.hasLiked ? 'fill-rose-400' : ''}`} />
                  <span className="font-num">{post.likesCount}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setActiveReplyPostId(activeReplyPostId === post.id ? null : post.id);
                  }}
                  className="flex items-center gap-1.5 h-9 text-[#8B93A1] hover:text-white transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span className="font-num">{post.replies?.length || 0} وەڵام</span>
                </button>
              </div>

              {activeReplyPostId === post.id && (
                <div className="pt-3 border-t border-white/[0.06] space-y-3">
                  {post.replies && post.replies.length > 0 && (
                    <div className="divide-y divide-white/[0.05]">
                      {post.replies.map(rep => (
                        <div key={rep.id} className="py-2.5 text-sm space-y-0.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#F2F4F7]">{rep.authorAlias}</span>
                            <span className="text-[#6B7280] font-num">{rep.createdAt}</span>
                          </div>
                          <p className="text-[#9CA3AF] text-[13px] leading-relaxed">{rep.contentKu}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={e => setReplyText(e.target.value)}
                      placeholder="وەڵامێک بنووسە..."
                      className="flex-1 px-3.5 h-11 bg-[#0B0E13] rounded-xl text-sm text-white placeholder-[#6B7280] outline-none focus:ring-1 focus:ring-[#25B889]"
                    />
                    <button
                      type="button"
                      onClick={() => handleReplySubmit(post.id)}
                      className="w-11 h-11 bg-[#25B889] text-[#06130E] rounded-xl hover:bg-[#1FA479] transition-colors cursor-pointer flex items-center justify-center shrink-0"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm pb-safe">
          <div className="bg-[#131720] rounded-t-3xl sm:rounded-3xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="sm:hidden w-10 h-1 bg-white/15 rounded-full mx-auto my-2.5" />
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
              <h3 className="font-bold text-[#F2F4F7] text-base">پۆستی نوێ</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-[#8B93A1] hover:text-white w-9 h-9 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePost} className="p-5 space-y-4 text-right">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#9CA3AF]">جۆر</label>
                <select
                  value={newCategory}
                  onChange={e => setNewCategory(e.target.value as any)}
                  className="w-full px-3.5 h-12 bg-[#0B0E13] rounded-xl text-sm text-white outline-none focus:ring-1 focus:ring-[#25B889]"
                >
                  <option value="celebration">سەرکەوتن</option>
                  <option value="reflection">تێڕامان</option>
                  <option value="encouragement">هاندان</option>
                  <option value="question">پرسیار</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#9CA3AF]">پەیامەکەت</label>
                <textarea
                  value={newContent}
                  onChange={e => setNewContent(e.target.value)}
                  placeholder="ئەزموون یان هەستی ئەمڕۆت بنووسە..."
                  rows={4}
                  className="w-full p-3.5 bg-[#0B0E13] rounded-xl text-sm text-white placeholder-[#6B7280] outline-none focus:ring-1 focus:ring-[#25B889] resize-none"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-sm rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? 'بڵاودەکرێتەوە...' : 'بڵاوکردنەوە'}
              </button>
            </form>
          </div>
        </div>
      )}

      <AdultVerificationModal
        isOpen={showAdultModal}
        onClose={() => setShowAdultModal(false)}
        onVerified={() => setIsAdultSection(true)}
      />
    </div>
  );
};
