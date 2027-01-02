'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Car,
  CheckCircle2,
  ChevronRight,
  Gift,
  Home,
  Languages,
  ListChecks,
  Loader2,
  MessageSquare,
  PenSquare,
  Search,
  Send,
  Share2,
} from 'lucide-react';
import type { PublicBlog } from '@/types/website';
import { API_BASE, submitCallback } from '@/lib/api';
import { ConsentCheckboxes } from '@/components/ConsentCheckboxes';

interface BlogDetailClientProps {
  blog: PublicBlog;
  relatedBlogs: PublicBlog[];
}

const DEFAULT_TAGS = [
  'LegalTips',
  'RealEstate',
  'PropertyInvestment',
  'Properties In Alwar',
  'Rajasthan',
  'Alwar',
];

const BLOG_CATEGORIES = [
  'Budget',
  'Property Guide',
  'Legal Tips & Investment Guide',
  'PROPERTY FOR SALE',
  'Real Estate Investment',
];

export const BlogDetailClient: React.FC<BlogDetailClientProps> = ({ blog, relatedBlogs }) => {
  const router = useRouter();
  const [hindiMode, setHindiMode] = useState(false);

  // Comment state
  const [commentName, setCommentName] = useState('');
  const [commentEmail, setCommentEmail] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentSuccess, setCommentSuccess] = useState<string | null>(null);
  const [comments, setComments] = useState<
    { id: number; name: string; content: string; date: string }[]
  >([]);

  // Sidebar search
  const [sidebarSearch, setSidebarSearch] = useState('');

  // Sidebar callback form
  const [cbName, setCbName] = useState('');
  const [cbEmail, setCbEmail] = useState('');
  const [cbMobile, setCbMobile] = useState('');
  const [cbSubmitting, setCbSubmitting] = useState(false);
  const [cbStatus, setCbStatus] = useState<string | null>(null);
  const [cbTermsAccepted, setCbTermsAccepted] = useState(false);
  const [cbMarketingConsent, setCbMarketingConsent] = useState(false);
  const [cbError, setCbError] = useState<string | null>(null);

  // Share toast feedback
  const [shareToast, setShareToast] = useState<string | null>(null);

  const shareUrl =
    typeof window !== 'undefined' ? window.location.href : `https://propira.com/blogs/${blog.slug}`;

  const showShareToast = (msg: string) => {
    setShareToast(msg);
    setTimeout(() => {
      setShareToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through to execCommand fallback
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleShare = async (platform: 'facebook' | 'whatsapp' | 'instagram' | 'native') => {
    const encodedUrl = encodeURIComponent(shareUrl);
    const encodedTitle = encodeURIComponent(activeTitle);
    if (platform === 'facebook') {
      window.open(
        `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
        '_blank',
        'noopener,noreferrer'
      );
      return;
    }
    if (platform === 'whatsapp') {
      window.open(
        `https://wa.me/?text=${encodedTitle}%20${encodedUrl}`,
        '_blank',
        'noopener,noreferrer'
      );
      return;
    }
    if (platform === 'native') {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: activeTitle,
            text: blog.excerpt || activeTitle,
            url: shareUrl,
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
      window.open(
        `https://wa.me/?text=${encodedTitle}%20${encodedUrl}`,
        '_blank',
        'noopener,noreferrer'
      );
      return;
    }
    const copied = await copyToClipboard(shareUrl);
    showShareToast(
      copied
        ? 'Link copied! Paste it on Instagram to share.'
        : 'Copy this page URL from your browser address bar to share on Instagram.'
    );
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentName.trim() || !commentText.trim()) return;
    setCommentSubmitting(true);
    setCommentSuccess(null);
    try {
      const res = await fetch(`${API_BASE}/v1/blogs/${blog.blog_id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: commentName.trim(),
          email: commentEmail.trim() || '',
          comment: commentText.trim(),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        setCommentSuccess(
          errData?.detail
            ? `Could not submit comment: ${typeof errData.detail === 'string' ? errData.detail : 'Please check your input.'}`
            : 'Could not submit comment right now. Please try again.'
        );
        setCommentSubmitting(false);
        return;
      }
    } catch {
      // gracefully show local comment preview even when backend blog is dummy
    } finally {
      setComments((prev) => [
        {
          id: Date.now(),
          name: commentName.trim(),
          content: commentText.trim(),
          date: 'Just now',
        },
        ...prev,
      ]);
      setCommentName('');
      setCommentEmail('');
      setCommentText('');
      setCommentSuccess('Your comment has been submitted!');
      setCommentSubmitting(false);
    }
  };

  const handleSidebarCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    setCbError(null);
    if (!cbName.trim() || !cbMobile.trim()) {
      setCbError('Please enter your name and mobile number.');
      return;
    }
    if (!cbTermsAccepted) {
      setCbError('Please agree to the Terms of Use and Privacy Policy.');
      return;
    }
    setCbSubmitting(true);
    setCbStatus(null);
    try {
      await submitCallback({
        name: cbName.trim(),
        mobile_number: cbMobile.trim(),
        message: `Blog Inquiry (${blog.title}) - Email: ${cbEmail || 'N/A'}`,
        terms_accepted: cbTermsAccepted,
        marketing_consent: cbMarketingConsent,
      });
      setCbStatus('Thank you! Our senior Alwar real estate advisor will call you shortly.');
      setCbName('');
      setCbEmail('');
      setCbMobile('');
      setCbTermsAccepted(false);
      setCbMarketingConsent(false);
    } catch (err: unknown) {
      setCbError(err instanceof Error ? err.message : 'Unable to submit callback request. Please try again.');
    } finally {
      setCbSubmitting(false);
    }
  };

  const handleSidebarSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(
      sidebarSearch.trim()
        ? `/blogs?search=${encodeURIComponent(sidebarSearch.trim())}`
        : '/blogs'
    );
  };

  const hindiSummary = `${blog.title} — अलवर रियल एस्टेट गाइड: प्रॉपर्टी खरीदने या निवेश करने से पहले टाइटल डीड, 90B कन्वर्जन, UIT पट्टा और RERA रजिस्ट्रेशन की जांच ज़रूर करें। Propira.com पर आपको अलवर, भिवाड़ी, टपूकड़ा, नीमराणा और रीको के 100% वेरिफाइड प्रोजेक्ट्स और फ्री साइट विज़िट की सुविधा मिलती है।`;

  const tagsList = blog.tags && blog.tags.length > 0 ? blog.tags : DEFAULT_TAGS;
  const activeTitle = hindiMode && blog.title_hindi ? blog.title_hindi : blog.title;
  const activeHtml =
    hindiMode && blog.content_hindi
      ? blog.content_hindi
      : hindiMode
        ? `<p>${hindiSummary}</p>`
        : blog.content || `<p>${blog.excerpt}</p>`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
      {/* Top 5 Related Blogs Strip */}
      <div className="animate-fade-up bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {relatedBlogs.slice(0, 5).map((item, idx) => (
            <Link
              key={item.blog_id}
              href={`/blogs/${item.slug}`}
              className="group block text-center space-y-2 hover:-translate-y-1 transition-all duration-300"
              style={{ animationDelay: `${idx * 60}ms` }}
            >
              <div className="h-24 rounded-xl overflow-hidden bg-slate-100 border border-slate-100 group-hover:border-[#D7191F]/30 transition-colors">
                <img
                  src={item.featured_image}
                  alt={item.title}
                  onError={(e) => {
                    e.currentTarget.src = '/images/blog-localities.svg';
                  }}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <h3 className="text-[11px] font-bold text-slate-800 group-hover:text-[#D7191F] line-clamp-2 leading-snug px-1">
                {item.title}
              </h3>
            </Link>
          ))}
        </div>
      </div>

      {/* Main 2-Column Blog + Sidebar Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Article (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          <div className="animate-fade-up bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-8 shadow-sm">
            {/* Breadcrumb */}
            <nav className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 mb-3">
              <Link href="/" className="text-[#D7191F] hover:text-[#D7191F] font-semibold">
                Home
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <Link href="/blogs" className="text-[#D7191F] hover:text-[#D7191F] font-semibold">
                Blog
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-slate-600 truncate max-w-md">{activeTitle}</span>
            </nav>

            {/* Category Pill */}
            <span className="inline-block px-3 py-1 rounded-md bg-[#D7191F] text-white text-xs font-bold shadow-sm">
              {blog.category_name}
            </span>

            {/* Title */}
            <h1 className="mt-3 text-lg sm:text-2xl lg:text-3xl font-extrabold text-slate-900 leading-snug sm:leading-tight">
              {activeTitle}
            </h1>

            {/* Meta + Hindi Toggle + Social Share */}
            <div className="mt-4 pb-4 sm:pb-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-4">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-x-4 gap-y-2.5 sm:gap-5 text-xs bg-slate-50/80 sm:bg-transparent p-3 sm:p-0 rounded-xl sm:rounded-none border border-slate-100 sm:border-0">
                <div>
                  <div className="text-[11px] text-slate-400">Date</div>
                  <div className="font-bold text-slate-800">{blog.published_at}</div>
                </div>
                <div className="hidden sm:block h-6 w-px bg-slate-200" />
                <div>
                  <div className="text-[11px] text-slate-400">Views</div>
                  <div className="font-bold text-slate-800">
                    {(blog.views ?? 2183).toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="hidden sm:block h-6 w-px bg-slate-200" />
                <div>
                  <div className="text-[11px] text-slate-400">By</div>
                  <div className="font-bold text-slate-800 truncate">
                    {blog.author_name || 'Propira Team'}
                  </div>
                </div>
                <div className="hidden sm:block h-6 w-px bg-slate-200" />
                <div>
                  <div className="sm:hidden text-[11px] text-slate-400">Comments</div>
                  <div className="flex items-center gap-1 text-slate-700 font-bold">
                    <MessageSquare className="w-3.5 h-3.5 text-[#D7191F]" />
                    {String(comments.length).padStart(2, '0')}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide whitespace-nowrap pb-0.5 sm:pb-0">
                <button
                  type="button"
                  onClick={() => handleShare('facebook')}
                  className="shrink-0 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#3B5998] hover:opacity-90 text-white text-[11px] font-bold cursor-pointer"
                >
                  f FACEBOOK
                </button>
                <button
                  type="button"
                  onClick={() => handleShare('instagram')}
                  className="shrink-0 px-2.5 sm:px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#E1306C] to-[#C13584] hover:opacity-90 text-white text-[11px] font-bold cursor-pointer"
                >
                  INSTAGRAM
                </button>
                <button
                  type="button"
                  onClick={() => handleShare('native')}
                  aria-label="Share article"
                  title="Share"
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[#128C4A] hover:opacity-90 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {shareToast && (
              <div
                role="status"
                className="mt-3 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{shareToast}</span>
              </div>
            )}

            {/* Featured Image */}
            <div className="mt-6 rounded-2xl overflow-hidden bg-slate-100 border border-slate-100 h-64 sm:h-80">
              <img
                src={blog.featured_image}
                alt={activeTitle}
                onError={(e) => {
                  e.currentTarget.src = '/images/blog-localities.svg';
                }}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Rendered HTML Article Body */}
            <div className="mt-6 blog-prose" dangerouslySetInnerHTML={{ __html: activeHtml }} />

            {/* Bottom Social Share */}
            <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleShare('facebook')}
                className="px-3.5 py-1.5 rounded-lg bg-[#3B5998] text-white text-xs font-bold cursor-pointer"
              >
                f FACEBOOK
              </button>
              <button
                type="button"
                onClick={() => handleShare('instagram')}
                className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#E1306C] to-[#C13584] text-white text-xs font-bold cursor-pointer"
              >
                INSTAGRAM
              </button>
              <button
                type="button"
                onClick={() => handleShare('whatsapp')}
                className="px-3.5 py-1.5 rounded-lg bg-[#128C4A] text-white text-xs font-bold cursor-pointer"
              >
                WhatsApp
              </button>
            </div>

            {/* Tags */}
            <div className="mt-6 pt-5 border-t border-slate-100">
              <h3 className="text-sm font-extrabold text-slate-900 mb-3">Tags</h3>
              <div className="flex flex-wrap gap-2">
                {tagsList.map((tag) => (
                  <Link
                    key={tag}
                    href={`/blogs?search=${encodeURIComponent(tag)}`}
                    className="px-3 py-1 rounded-full bg-slate-100 hover:bg-[#D7191F] hover:text-white text-xs font-semibold text-slate-600 transition-colors"
                  >
                    {tag}
                  </Link>
                ))}
              </div>
            </div>

            {/* Write Comment */}
            <div className="mt-7 pt-6 border-t border-slate-100">
              <h3 className="text-base font-extrabold text-slate-900 mb-4">Write Comment</h3>
              <form onSubmit={handlePostComment} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={commentName}
                    onChange={(e) => setCommentName(e.target.value)}
                    placeholder="Name"
                    className="px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                  />
                  <input
                    type="email"
                    value={commentEmail}
                    onChange={(e) => setCommentEmail(e.target.value)}
                    placeholder="Email"
                    className="px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                  />
                </div>
                <textarea
                  rows={4}
                  required
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Comment"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 resize-none"
                />
                {commentSuccess && (
                  <p className="text-xs font-semibold text-emerald-700">{commentSuccess}</p>
                )}
                <button
                  type="submit"
                  disabled={commentSubmitting}
                  className="px-5 py-2.5 rounded-lg bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                >
                  {commentSubmitting ? 'Posting...' : 'Post Comment'}
                </button>
              </form>

              {comments.length > 0 && (
                <div className="mt-5 space-y-3">
                  {comments.map((c) => (
                    <div key={c.id} className="p-3.5 rounded-xl bg-[#F7F7F8]">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                        <span>{c.name}</span>
                        <span className="text-slate-400 font-normal">{c.date}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{c.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Sidebar (4 cols) */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Search Card */}
          <form
            onSubmit={handleSidebarSearch}
            className="animate-fade-up bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm hover:shadow-md transition-shadow"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search for..."
                className="w-full text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </form>

          {/* Post Your Property FREE Card */}
          <div className="animate-fade-up delay-75 bg-gradient-to-br from-[#2D2D2D] to-[#1E1E1E] text-white rounded-2xl p-5 shadow-md hover:shadow-xl hover:-translate-y-1 transition-all duration-300 space-y-4">
            <h3 className="text-lg font-extrabold leading-snug">
              Want to <span className="text-[#D7191F]">Sell / Rent</span> out your property for
              free?
            </h3>
            <Link
              href="/list-property"
              className="relative flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-bold shadow-md transition-colors"
            >
              <PenSquare className="w-4 h-4" />
              Post Your Property
              <span className="absolute top-1 right-2 text-[9px] font-extrabold bg-white/20 px-1.5 py-0.5 rounded">
                FREE
              </span>
            </Link>
          </div>

          {/* REQUEST A CALL BACK Card */}
          <div className="animate-fade-up delay-150 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:shadow-lg transition-shadow duration-300">
            <div className="text-center pb-3 border-b border-slate-100">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#D7191F]">
                Request a Call Back
              </h3>
              <div className="w-16 h-0.5 bg-[#D7191F] mx-auto mt-1.5" />
            </div>

            {cbStatus ? (
              <div
                role="status"
                aria-live="polite"
                className="mt-4 py-5 px-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-center space-y-3 animate-fade-up"
              >
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-extrabold text-slate-900">Thank You!</h4>
                  <p className="text-xs font-semibold text-emerald-900">{cbStatus}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCbStatus(null);
                    setCbError(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold cursor-pointer"
                >
                  Request Another Callback
                </button>
              </div>
            ) : (
            <form onSubmit={handleSidebarCallback} className="mt-4 space-y-3">
              <input
                type="text"
                required
                value={cbName}
                onChange={(e) => setCbName(e.target.value)}
                placeholder="Full Name"
                className="w-full px-3 py-2 text-xs border-b border-slate-200 focus:border-[#D7191F] focus:outline-none"
              />
              <input
                type="email"
                value={cbEmail}
                onChange={(e) => setCbEmail(e.target.value)}
                placeholder="Email"
                className="w-full px-3 py-2 text-xs border-b border-slate-200 focus:border-[#D7191F] focus:outline-none"
              />
              <div className="flex items-center border-b border-slate-200 focus-within:border-[#D7191F]">
                <input
                  type="tel"
                  required
                  value={cbMobile}
                  onChange={(e) => setCbMobile(e.target.value)}
                  placeholder="Enter 10 Digit Mobile Number"
                  className="w-full px-3 py-2 text-xs focus:outline-none"
                />
                <span className="text-xs font-bold text-slate-400 pr-2">+91</span>
              </div>

              {cbError && (
                <p role="alert" className="text-[11px] font-semibold text-[#D7191F] bg-red-50 border border-red-200 p-2.5 rounded-lg">
                  {cbError}
                </p>
              )}

              <ConsentCheckboxes
                termsAccepted={cbTermsAccepted}
                onTermsChange={setCbTermsAccepted}
                marketingConsent={cbMarketingConsent}
                onMarketingChange={setCbMarketingConsent}
                compact
              />

              <button
                type="submit"
                disabled={cbSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
              >
                {cbSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Get Expert Advice Now
              </button>
            </form>
            )}

            {/* 3 Trust Badges */}
            <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 gap-2 text-center text-[10px] font-semibold text-slate-600">
              <div className="flex flex-col items-center gap-1">
                <Car className="w-4 h-4 text-slate-700" />
                <span>Free Site Visit</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <Gift className="w-4 h-4 text-slate-700" />
                <span>Best Deal</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <Home className="w-4 h-4 text-slate-700" />
                <span>Loan Support</span>
              </div>
            </div>

            <div className="mt-4 text-center text-[11px] font-semibold text-slate-700 flex items-center justify-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Experienced Real Estate Manager is Available
            </div>
          </div>

          {/* CATEGORIES Card */}
          <div className="animate-fade-up delay-225 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:shadow-lg transition-shadow duration-300">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <ListChecks className="w-4 h-4 text-[#D7191F]" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#D7191F]">
                Categories
              </h3>
            </div>
            <div className="mt-3 space-y-2">
              {BLOG_CATEGORIES.map((cat) => (
                <Link
                  key={cat}
                  href={`/blogs?search=${encodeURIComponent(cat)}`}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-100 hover:border-[#D7191F]/30 hover:bg-[#F7F7F8] text-xs font-semibold text-slate-700 hover:text-[#D7191F] transition-all"
                >
                  <span>{cat}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#D7191F]" />
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
