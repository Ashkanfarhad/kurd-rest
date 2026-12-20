import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { 
  Users2, 
  Heart, 
  MessageSquare, 
  Flag, 
  Send, 
  ShieldCheck, 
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
  const [activeCategory, setActiveCategory] = useState<string>('all');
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
    if (isAdultSection) {
      return post.isAdultSection;
    } else {
      if (post.isAdultSection) return false;
    }
    if (activeCategory === 'all') return true;
    return post.category === activeCategory;
  });

  return (
    <div className="space-y-3.5 text-right animate-in fade-in duration-200">
      {/* Top Header & New Post Action */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
        <div className="space-y-0.5">
          <h1 className="font-display text-lg font-bold text-[#F2F4F7] tracking-tight">کۆمەڵگای کورد ڕیسێت</h1>
          <p className="text-[11px] text-[#8B93A1]">ژینگەیەکی پارێزراو بۆ هاندان و هاوبەشکردنی سەرکەوتن</p>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            setShowCreateModal(true);
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-xl transition-transform active:scale-95 cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>پۆست</span>
        </button>
      </div>

      {/* Safety Notice Banner */}
      <div className="px-3 py-2 bg-[#151921]/70 border border-white/[0.07] rounded-xl flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-2 text-[#8B93A1]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#25B889] shrink-0" />
          <span>پەیامی تایبەت نییە؛ تەواوی بەشدارییەکان پارێزراو و چاودێریکراون.</span>
        </div>
      </div>

      {reportSuccessMessage && (
        <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 rounded-xl text-xs text-center animate-in fade-in">
          {reportSuccessMessage}
        </div>
      )}

      {/* Posts Feed */}
      <div className="space-y-2.5">
        {filteredPosts.length === 0 ? (
          <div className="text-center py-8 bg-[#151921] rounded-2xl border border-white/[0.07] p-5 space-y-1.5">
            <Users2 className="w-6 h-6 text-[#6B7280] mx-auto" />
            <p className="text-xs text-[#8B93A1]">هیچ پۆستێک نییە لەم بەشەدا.</p>
          </div>
        ) : (
          filteredPosts.map(post => (
            <div key={post.id} className="bg-[#151921] border border-white/[0.07] rounded-2xl p-3.5 space-y-2.5">
              {/* Post Author Bar */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#0E1115] border border-white/[0.08] flex items-center justify-center font-display font-bold text-xs text-[#25B889]">
                    {post.authorAlias[0]}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-[#F2F4F7] text-xs">{post.authorAlias}</span>
                      {post.isStaff && (
                        <span className="text-[10px] font-semibold text-[#25B889]">· ستاف</span>
                      )}
                      {post.authorTier === 'premium' && (
                        <span className="text-[10px] font-semibold text-amber-300">· پریمیۆم</span>
                      )}
                    </div>
                    <span className="text-[10.5px] text-[#6B7280] font-num">
                      ڕۆژی {post.streakDayAtPost}ی پاکی · {post.createdAt}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[10.5px] text-[#8B93A1] font-medium">
                    {post.categoryKu}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleReport(post.id)}
                    className="text-[#6B7280] hover:text-rose-400 p-1 rounded-lg transition-colors cursor-pointer"
                    title="ڕاپۆرتکردن بە سەرپەرشتیار"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Post Content */}
              <p className="text-[12.5px] text-[#E5E7EB] leading-relaxed font-normal">
                {post.contentKu}
              </p>

              {/* Actions: Likes & Replies */}
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-xs">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleLike(post.id)}
                    className={`flex items-center gap-1.5 transition-colors cursor-pointer ${
                      post.hasLiked ? 'text-rose-400 font-bold' : 'text-[#8B93A1] hover:text-white'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${post.hasLiked ? 'fill-rose-400' : ''}`} />
                    <span className="font-num">{post.likesCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setActiveReplyPostId(activeReplyPostId === post.id ? null : post.id);
                    }}
                    className="flex items-center gap-1.5 text-[#8B93A1] hover:text-white transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span className="font-num">{post.replies?.length || 0} وەڵام</span>
                  </button>
                </div>
              </div>

              {/* Replies Thread */}
              {activeReplyPostId === post.id && (
                <div className="pt-3 border-t border-white/[0.06] space-y-2.5 animate-in fade-in">
                  {post.replies && post.replies.length > 0 && (
                    <div className="bg-[#0E1115] border border-white/[0.06] rounded-xl divide-y divide-white/[0.05]">
                      {post.replies.map(rep => (
                        <div key={rep.id} className="p-2.5 text-xs space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-[#F2F4F7]">{rep.authorAlias}</span>
                            <span className="text-[#6B7280] font-num text-[10px]">{rep.createdAt}</span>
                          </div>
                          <p className="text-[#8B93A1] text-[11.5px]">{rep.contentKu}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Reply Input Box */}
                  <div className="flex items-center gap-2 pt-0.5">
                    <input
                      type="text"
                      value={replyText}
                      onChange={e => setReplyText(e.target.value)}
                      placeholder="وەڵامێک یان وتەیەکی هاندان بنووسە..."
                      className="flex-1 p-2.5 bg-[#0E1115] border border-white/[0.08] rounded-xl text-xs text-white placeholder-[#6B7280] outline-none focus:border-[#25B889]"
                    />
                    <button
                      type="button"
                      onClick={() => handleReplySubmit(post.id)}
                      className="p-2.5 bg-[#25B889] text-[#06130E] rounded-xl hover:bg-[#1FA479] transition-colors cursor-pointer font-bold"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Create New Post Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in pb-safe">
          <div className="bg-[#151921] border-t sm:border border-white/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col">
            <div className="sm:hidden w-10 h-1 bg-white/15 rounded-full mx-auto my-2.5" />
            <div className="flex items-center justify-between p-4 border-b border-white/[0.07] bg-[#0E1115]/70">
              <h3 className="font-display font-bold text-[#F2F4F7] text-sm">هاوبەشکردنی سەرکەوتن یان تێڕامان</h3>
              <button 
                type="button"
                onClick={() => setShowCreateModal(false)} 
                className="text-[#8B93A1] hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePost} className="p-5 space-y-4 text-right">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#D1D5DB]">جۆری پەیام</label>
                <select
                  value={newCategory}
                  onChange={e => setNewCategory(e.target.value as any)}
                  className="w-full p-2.5 bg-[#0E1115] border border-white/[0.08] rounded-xl text-xs text-white outline-none focus:border-[#25B889]"
                >
                  <option value="celebration">سەرکەوتنی گەورە</option>
                  <option value="reflection">تێڕامان و ئەزموون</option>
                  <option value="encouragement">هاندانی هاوڕێیان</option>
                  <option value="question">پرسیار و گفتوگۆ</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#D1D5DB]">ناوەڕۆکی پەیام</label>
                <textarea
                  value={newContent}
                  onChange={e => setNewContent(e.target.value)}
                  placeholder="ئەزموونی ئەمڕۆت بنووسە... چۆن بەسەر ئاستەنگەکاندا زاڵ بوویت؟"
                  rows={4}
                  className="w-full p-3 bg-[#0E1115] border border-white/[0.08] rounded-xl text-xs text-white placeholder-[#6B7280] outline-none focus:border-[#25B889] resize-none"
                  required
                />
              </div>

              <div className="p-3 bg-[#0E1115] border border-white/[0.07] rounded-xl text-[11px] text-[#8B93A1] font-num">
                ناسنامەی تۆ وەک «{user?.preferences?.anonymousInCommunity ? `هاوڕێی ڕیسێت #${user?.id.slice(-4)}` : user?.firstName}» پۆست دەکرێت.
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-xl transition-transform active:scale-[0.98] cursor-pointer"
              >
                {isSubmitting ? 'خەریکی بڵاوکردنەوە...' : 'بڵاوکردنەوە لە کۆمەڵگا'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Adult Modal */}
      <AdultVerificationModal
        isOpen={showAdultModal}
        onClose={() => setShowAdultModal(false)}
        onVerified={() => setIsAdultSection(true)}
      />
    </div>
  );
};
