import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  ListVideo,
  MessageSquare,
  Play,
  Rocket,
  Search,
  Send,
  SkipBack,
  SkipForward,
  Trash2,
  Tv,
  Youtube,
} from 'lucide-react';
import { api, formatCompact, formatDate, formatDateTime, formatStatusLabel } from '../lib/api';
import { signInWithGoogleYouTube } from '../lib/youtubeAuth';
import { loadYouTubeIframeApi, type YTPlayerInstance } from '../lib/youtubePlayer';
import type { DiscoverComment, DiscoverItem, UserSession } from '../types';
import { ThumbnailImage } from './BrandMark';
import { GoogleYouTubeButton } from './GoogleYouTubeButton';

interface DiscoverFeedViewProps {
  user: UserSession;
  onUserUpdated: () => void;
  onNavigate: (tab: string) => void;
}

type FeedFilter = 'all' | 'videos' | 'channels';

function safeExternalUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function getSafeEmbedUrl(youtubeVideoId: string, autoplay = false): string | null {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(youtubeVideoId)) return null;
  return `https://www.youtube-nocookie.com/embed/${youtubeVideoId}?rel=0&playsinline=1${autoplay ? '&autoplay=1' : ''}`;
}

function isPlayableYouTubeVideo(item: DiscoverItem | null | undefined): item is DiscoverItem {
  return Boolean(item && !item.isChannelOnly && /^[a-zA-Z0-9_-]{11}$/.test(item.youtubeVideoId));
}

export const DiscoverFeedView: React.FC<DiscoverFeedViewProps> = ({ user, onUserUpdated, onNavigate }) => {
  const [items, setItems] = useState<DiscoverItem[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<number | null>(null);
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [autoPlayQueue, setAutoPlayQueue] = useState(true);
  const [apiLoadFailed, setApiLoadFailed] = useState(false);
  const [embedError, setEmbedError] = useState('');
  const [queueNotice, setQueueNotice] = useState('');

  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const loadedQueueRowIdRef = useRef<number | null>(null);
  const autoNudgeRowIdRef = useRef<number | null>(null);
  const shouldAutoplayNextRef = useRef(false);
  const errorSkipTimerRef = useRef<number | null>(null);

  const [comments, setComments] = useState<DiscoverComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [commentFeedback, setCommentFeedback] = useState('');
  const [connectingYt, setConnectingYt] = useState(false);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ items: DiscoverItem[] }>('/api/discover');
      const list = res.items || [];
      setItems(list);
      setSelectedVideoId((prev) => {
        if (prev && list.some((i) => i.videoId === prev)) return prev;
        return list[0]?.videoId ?? null;
      });
    } catch (err: any) {
      setError(err.message || 'Could not load the Creator Discovery Feed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'videos' && item.isChannelOnly) return false;
      if (filter === 'channels' && !item.isChannelOnly) return false;
      if (!q) return true;
      const haystack = `${item.title} ${item.channelName} ${item.creatorChannelTitle} ${item.creatorChannelHandle} ${item.creatorName}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [items, filter, searchQuery]);

  const activeItem = useMemo(() => {
    if (filteredItems.length === 0) return null;
    return filteredItems.find((i) => i.videoId === selectedVideoId) || filteredItems[0];
  }, [filteredItems, selectedVideoId]);

  const playableVideos = useMemo(
    () => filteredItems.filter((item) => isPlayableYouTubeVideo(item)),
    [filteredItems]
  );

  const activePlayableVideoId = useMemo(
    () => (isPlayableYouTubeVideo(activeItem) ? activeItem.youtubeVideoId : null),
    [activeItem]
  );

  const activePlayableIndex = useMemo(() => {
    if (!activeItem || !isPlayableYouTubeVideo(activeItem)) return -1;
    return playableVideos.findIndex((item) => item.videoId === activeItem.videoId);
  }, [playableVideos, activeItem]);

  const nextPlayableVideo = useMemo(() => {
    if (playableVideos.length <= 1 || activePlayableIndex < 0) return null;
    return playableVideos[(activePlayableIndex + 1) % playableVideos.length];
  }, [playableVideos, activePlayableIndex]);

  const prevPlayableVideo = useMemo(() => {
    if (playableVideos.length <= 1 || activePlayableIndex < 0) return null;
    return playableVideos[(activePlayableIndex - 1 + playableVideos.length) % playableVideos.length];
  }, [playableVideos, activePlayableIndex]);

  const selectQueueItem = useCallback((item: DiscoverItem, autoplay = true, notice = '') => {
    if (errorSkipTimerRef.current !== null) {
      window.clearTimeout(errorSkipTimerRef.current);
      errorSkipTimerRef.current = null;
    }
    shouldAutoplayNextRef.current = autoplay && isPlayableYouTubeVideo(item);
    setEmbedError('');
    setQueueNotice(notice);
    setSelectedVideoId(item.videoId);
  }, []);

  const advanceToNextVideo = useCallback(
    (reasonNotice = '') => {
      if (playableVideos.length <= 1 || activePlayableIndex < 0) {
        return;
      }
      const nextItem = playableVideos[(activePlayableIndex + 1) % playableVideos.length];
      selectQueueItem(nextItem, true, reasonNotice || `Playing next in queue: ${nextItem.title}`);
    },
    [playableVideos, activePlayableIndex, selectQueueItem]
  );

  const handleVideoEndedRef = useRef<() => void>(() => {});
  handleVideoEndedRef.current = () => {
    if (!autoPlayQueue) {
      setQueueNotice('Video finished. Click Next Video or turn Auto-play on to continue.');
      return;
    }
    if (playableVideos.length <= 1) {
      setQueueNotice('Playback finished. Add or select another video from the queue.');
      return;
    }
    advanceToNextVideo();
  };

  const handleVideoErrorRef = useRef<(code: number) => void>(() => {});
  handleVideoErrorRef.current = (code: number) => {
    const canAdvance = autoPlayQueue && playableVideos.length > 1;
    const reason =
      code === 101 || code === 150
        ? 'The creator disabled embedded playback for this video.'
        : 'This YouTube video could not be played in the embedded player.';
    setEmbedError(
      canAdvance ? `${reason} Advancing to the next queued video...` : `${reason} Click Open on YouTube to watch it.`
    );
    if (canAdvance) {
      if (errorSkipTimerRef.current !== null) {
        window.clearTimeout(errorSkipTimerRef.current);
      }
      errorSkipTimerRef.current = window.setTimeout(() => {
        errorSkipTimerRef.current = null;
        advanceToNextVideo('Skipped unavailable embed — playing next video in queue.');
      }, 2200);
    }
  };

  const latestVideoIdRef = useRef<string | null>(activePlayableVideoId);
  latestVideoIdRef.current = activePlayableVideoId;
  const latestQueueRowIdRef = useRef<number | null>(activeItem?.videoId ?? null);
  latestQueueRowIdRef.current = activeItem?.videoId ?? null;

  const hasVideoPlayer = Boolean(activePlayableVideoId) && !apiLoadFailed;

  // Mount & maintain a single YT.Player instance while switching across queued videos
  // so browser autoplay permission stays intact between consecutive videos.
  useEffect(() => {
    if (!hasVideoPlayer || !playerHostRef.current || !latestVideoIdRef.current) {
      return;
    }

    let cancelled = false;
    const hostEl = playerHostRef.current;
    const initialVideoId = latestVideoIdRef.current;
    const initialQueueRowId = latestQueueRowIdRef.current;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !hostEl || !latestVideoIdRef.current) return;

        hostEl.innerHTML = '';
        const mountDiv = document.createElement('div');
        mountDiv.className = 'w-full h-full';
        hostEl.appendChild(mountDiv);

        playerReadyRef.current = false;
        loadedVideoIdRef.current = initialVideoId;
        loadedQueueRowIdRef.current = initialQueueRowId;

        const player = new YT.Player(mountDiv, {
          width: '100%',
          height: '100%',
          host: 'https://www.youtube-nocookie.com',
          videoId: initialVideoId,
          playerVars: {
            autoplay: shouldAutoplayNextRef.current ? 1 : 0,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              const iframe = event.target.getIframe?.();
              if (iframe) {
                iframe.className = 'w-full h-full border-0';
                iframe.setAttribute(
                  'allow',
                  'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
                );
                iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                iframe.setAttribute('allowfullscreen', 'true');
              }
              playerReadyRef.current = true;
              const targetId = latestVideoIdRef.current;
              const targetRowId = latestQueueRowIdRef.current;
              if (targetId && (targetId !== loadedVideoIdRef.current || targetRowId !== loadedQueueRowIdRef.current)) {
                loadedVideoIdRef.current = targetId;
                loadedQueueRowIdRef.current = targetRowId;
                if (shouldAutoplayNextRef.current) {
                  event.target.loadVideoById(targetId);
                } else {
                  event.target.cueVideoById(targetId);
                }
              } else if (shouldAutoplayNextRef.current) {
                event.target.playVideo();
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              if (event.data === 0) {
                handleVideoEndedRef.current();
              } else if (event.data === 1) {
                setEmbedError('');
              } else if (
                event.data === 5 &&
                shouldAutoplayNextRef.current &&
                latestQueueRowIdRef.current !== null &&
                autoNudgeRowIdRef.current !== latestQueueRowIdRef.current
              ) {
                autoNudgeRowIdRef.current = latestQueueRowIdRef.current;
                event.target.playVideo();
              }
            },
            onError: (event) => {
              if (cancelled) return;
              handleVideoErrorRef.current(Number(event.data));
            },
          },
        });

        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) {
          setApiLoadFailed(true);
        }
      });

    return () => {
      cancelled = true;
      if (errorSkipTimerRef.current !== null) {
        window.clearTimeout(errorSkipTimerRef.current);
        errorSkipTimerRef.current = null;
      }
      playerReadyRef.current = false;
      loadedVideoIdRef.current = null;
      loadedQueueRowIdRef.current = null;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore YouTube player teardown errors
        }
        playerRef.current = null;
      }
      if (hostEl) {
        hostEl.innerHTML = '';
      }
    };
  }, [hasVideoPlayer]);

  // Switch queued video seamlessly inside the existing player instance
  useEffect(() => {
    if (!activePlayableVideoId || !activeItem || !playerRef.current || !playerReadyRef.current) {
      return;
    }
    if (
      loadedVideoIdRef.current === activePlayableVideoId &&
      loadedQueueRowIdRef.current === activeItem.videoId
    ) {
      return;
    }
    loadedVideoIdRef.current = activePlayableVideoId;
    loadedQueueRowIdRef.current = activeItem.videoId;
    autoNudgeRowIdRef.current = null;
    if (shouldAutoplayNextRef.current) {
      playerRef.current.loadVideoById(activePlayableVideoId);
    } else {
      playerRef.current.cueVideoById(activePlayableVideoId);
    }
  }, [activePlayableVideoId, activeItem?.videoId]);

  const loadComments = useCallback(async (videoId: number) => {
    setLoadingComments(true);
    try {
      const res = await api.get<{ comments: DiscoverComment[] }>(`/api/discover/${videoId}/comments`);
      setComments(res.comments || []);
    } catch {
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  }, []);

  useEffect(() => {
    if (activeItem) {
      void loadComments(activeItem.videoId);
    } else {
      setComments([]);
    }
  }, [activeItem?.videoId, loadComments]);

  const handleConnectYouTube = async () => {
    setError('');
    setCommentFeedback('');
    setConnectingYt(true);
    try {
      const { accessToken } = await signInWithGoogleYouTube();
      await api.post('/api/profile/connect-youtube', { accessToken });
      onUserUpdated();
      setCommentFeedback('Your YouTube channel is connected and will appear on your community comments.');
    } catch (err: any) {
      setError(err?.message || 'Unable to connect your YouTube channel right now.');
    } finally {
      setConnectingYt(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const trimmed = commentBody.trim();
    if (trimmed.length < 2) {
      setCommentFeedback('Please write at least 2 characters before posting.');
      return;
    }
    setPostingComment(true);
    setCommentFeedback('');
    setError('');
    try {
      const res = await api.post<{ comment: DiscoverComment | null }>(
        `/api/discover/${activeItem.videoId}/comments`,
        { body: trimmed }
      );
      if (res.comment) {
        setComments((prev) => [res.comment!, ...prev]);
        setItems((prev) =>
          prev.map((item) =>
            item.videoId === activeItem.videoId ? { ...item, commentCount: item.commentCount + 1 } : item
          )
        );
      }
      setCommentBody('');
    } catch (err: any) {
      setError(err.message || 'Could not post comment.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!activeItem) return;
    try {
      await api.delete(`/api/discover/comments/${commentId}`);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setItems((prev) =>
        prev.map((item) =>
          item.videoId === activeItem.videoId
            ? { ...item, commentCount: Math.max(0, item.commentCount - 1) }
            : item
        )
      );
    } catch (err: any) {
      setError(err.message || 'Unable to delete comment.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-8 w-56 rounded-lg bg-slate-100" />
            <div className="h-4 w-80 rounded-lg bg-slate-100" />
          </div>
          <div className="h-11 w-52 rounded-xl bg-slate-100" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            <div className="aspect-video rounded-2xl bg-slate-100" />
            <div className="h-40 rounded-2xl bg-slate-100" />
          </div>
          <div className="lg:col-span-5 space-y-3">
            <div className="h-24 rounded-2xl bg-slate-100" />
            <div className="h-24 rounded-2xl bg-slate-100" />
            <div className="h-24 rounded-2xl bg-slate-100" />
          </div>
        </div>
      </div>
    );
  }

  const fallbackEmbedUrl = activePlayableVideoId
    ? getSafeEmbedUrl(activePlayableVideoId, shouldAutoplayNextRef.current)
    : null;
  const externalVideoHref = activeItem ? safeExternalUrl(activeItem.url) : null;
  const externalChannelHref = activeItem ? safeExternalUrl(activeItem.channelUrl) : null;

  return (
    <div className="space-y-5">
      {/* Header + Optional YouTube Channel Sign-In */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight text-balance">
            Creator Discovery Feed
          </h1>
          <p className="text-[14px] sm:text-[15px] text-slate-600 mt-1 leading-snug max-w-2xl">
            Watch promoted creator videos, connect your YouTube channel, and share voluntary community feedback.
          </p>
        </div>

        <div className="shrink-0">
          {user.youtubeChannel?.verified ? (
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 flex items-center gap-3">
              {user.youtubeChannel.avatar ? (
                <img
                  src={user.youtubeChannel.avatar}
                  alt={user.youtubeChannel.title}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover bg-slate-100 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <Youtube className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1 truncate max-w-[180px]">
                  <span className="truncate">{user.youtubeChannel.title}</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {user.youtubeChannel.handle || 'YouTube Connected'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleConnectYouTube}
                disabled={connectingYt}
                className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[#2563EB] hover:bg-blue-50 whitespace-nowrap"
              >
                {connectingYt ? 'Switching...' : 'Switch'}
              </button>
            </div>
          ) : (
            <GoogleYouTubeButton
              label="Sign in with YouTube"
              loadingLabel="Connecting YouTube..."
              loading={connectingYt}
              onClick={handleConnectYouTube}
            />
          )}
        </div>
      </section>

      {/* Filter Tabs & Search Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter discovery items"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70 w-fit"
        >
          {(
            [
              { id: 'all', label: 'All Showcases' },
              { id: 'videos', label: 'Videos' },
              { id: 'channels', label: 'Channels' },
            ] as Array<{ id: FeedFilter; label: string }>
          ).map((tab) => {
            const isActive = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setFilter(tab.id)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search creators or titles..."
            aria-label="Search promoted creators or titles"
            className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none"
          />
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium text-red-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadFeed()}
            className="min-h-[36px] px-3 rounded-lg bg-white border border-red-200 font-semibold hover:bg-red-100/60 shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {commentFeedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {commentFeedback}
        </div>
      )}

      {items.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#2563EB] mx-auto flex items-center justify-center">
            <Compass className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-lg font-bold text-slate-900">No promoted videos in the feed yet</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Once a creator joins Creator VIP Membership and submits a YouTube video or channel link, it appears here for the community to watch and discuss.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('submit')}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Rocket className="w-4 h-4" />
              <span>Drop Your Link</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('plans')}
              className="min-h-[44px] px-5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold whitespace-nowrap"
            >
              View VIP Membership
            </button>
          </div>
        </section>
      ) : filteredItems.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <p className="text-sm font-bold text-slate-900">No matching creators or videos</p>
          <p className="text-xs text-slate-500">Try clearing your search or switching back to All Showcases.</p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearchQuery('');
            }}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800"
          >
            Reset Filters
          </button>
        </section>
      ) : (
        activeItem && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Primary Column: Player / Showcase + Community Comments */}
            <div className="lg:col-span-7 space-y-4">
              <article className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                {activePlayableVideoId ? (
                  <div>
                    <div className="aspect-video w-full bg-slate-950 relative">
                      {!apiLoadFailed ? (
                        <div ref={playerHostRef} className="w-full h-full" />
                      ) : (
                        fallbackEmbedUrl && (
                          <iframe
                            key={activePlayableVideoId}
                            src={fallbackEmbedUrl}
                            title={activeItem.title}
                            className="w-full h-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            referrerPolicy="strict-origin-when-cross-origin"
                            allowFullScreen
                          />
                        )
                      )}
                    </div>

                    {/* Queue Playback Controls Bar */}
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {playableVideos.length > 1 && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                prevPlayableVideo &&
                                selectQueueItem(prevPlayableVideo, true, `Playing: ${prevPlayableVideo.title}`)
                              }
                              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <SkipBack className="w-3.5 h-3.5" />
                              <span>Prev</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => advanceToNextVideo()}
                              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <span>Next</span>
                              <SkipForward className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <span className="text-xs text-slate-500 tabular-nums truncate">
                          {activePlayableIndex >= 0
                            ? `Video ${activePlayableIndex + 1} of ${playableVideos.length}`
                            : ''}
                          {nextPlayableVideo ? ` · Up next: ${nextPlayableVideo.title}` : ''}
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-pressed={autoPlayQueue}
                        onClick={() => setAutoPlayQueue((prev) => !prev)}
                        className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          autoPlayQueue
                            ? 'border-blue-200 bg-blue-50 text-[#2563EB]'
                            : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <ListVideo className="w-3.5 h-3.5" />
                        <span>{autoPlayQueue ? 'Auto-play On' : 'Auto-play Off'}</span>
                      </button>
                    </div>

                    {(embedError || queueNotice) && (
                      <div
                        className={`px-4 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2 border-b ${
                          embedError
                            ? 'bg-amber-50 text-amber-900 border-amber-200'
                            : 'bg-blue-50/70 text-blue-900 border-blue-100'
                        }`}
                      >
                        <span className="truncate">{embedError || queueNotice}</span>
                        {embedError && playableVideos.length > 1 && (
                          <button
                            type="button"
                            onClick={() => advanceToNextVideo('Skipped to next video in queue.')}
                            className="min-h-[32px] px-2.5 rounded-lg bg-white border border-amber-200 text-amber-900 font-semibold hover:bg-amber-100/60 whitespace-nowrap shrink-0"
                          >
                            Skip to Next
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-6 sm:p-8 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      {activeItem.creatorChannelAvatar ? (
                        <img
                          src={activeItem.creatorChannelAvatar}
                          alt={activeItem.channelName}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                          <Tv className="w-7 h-7" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-500">Featured Creator Channel</p>
                        <h2 className="text-lg font-bold text-slate-900 truncate mt-0.5">
                          {activeItem.channelName}
                        </h2>
                        {activeItem.creatorChannelHandle && (
                          <p className="text-xs text-slate-500 truncate">{activeItem.creatorChannelHandle}</p>
                        )}
                      </div>
                    </div>
                    {externalChannelHref && (
                      <a
                        href={externalChannelHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <span>Visit Channel on YouTube</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}

                <div className="p-4 sm:p-5 space-y-3.5">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                      {activeItem.title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700 inline-flex items-center gap-1">
                        <span>{activeItem.creatorChannelTitle || activeItem.channelName}</span>
                        {activeItem.creatorChannelVerified && (
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-[#2563EB]"
                            aria-label="Verified YouTube Channel"
                          />
                        )}
                      </span>
                      {activeItem.latestViews !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{formatCompact(activeItem.latestViews)} YouTube views</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatStatusLabel(activeItem.campaignStatus)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDate(activeItem.campaignCreatedAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {externalVideoHref && (
                      <a
                        href={externalVideoHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap"
                      >
                        <Youtube className="w-4 h-4 text-red-400" />
                        <span>Open on YouTube to Comment</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {externalChannelHref && externalChannelHref !== externalVideoHref && (
                      <a
                        href={externalChannelHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>Open Channel</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
                    Watching and community feedback are 100% voluntary. Use the form below for community discussion on this platform, or click Open on YouTube to leave an official YouTube comment.
                  </p>
                </div>
              </article>

              {/* In-App Community Comments */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#2563EB]" />
                    <span>Community Comments</span>
                    <span className="text-xs font-semibold text-slate-500 tabular-nums">
                      ({comments.length})
                    </span>
                  </h3>
                  <span className="text-xs text-slate-500">
                    Commenting as{' '}
                    <strong className="text-slate-800">
                      {user.youtubeChannel?.verified
                        ? `${user.youtubeChannel.title} (${user.youtubeChannel.handle || 'Verified'})`
                        : user.fullName || user.email.split('@')[0]}
                    </strong>
                  </span>
                </div>

                {!user.youtubeChannel?.verified && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <p className="text-xs text-slate-600">
                      Want your verified YouTube channel name and avatar shown on your comments?
                    </p>
                    <button
                      type="button"
                      onClick={handleConnectYouTube}
                      disabled={connectingYt}
                      className="min-h-[36px] px-3 rounded-lg bg-white border border-slate-200 hover:border-blue-300 text-xs font-semibold text-[#2563EB] whitespace-nowrap shrink-0"
                    >
                      {connectingYt ? 'Connecting...' : 'Connect YouTube Channel'}
                    </button>
                  </div>
                )}

                <form onSubmit={handlePostComment} className="space-y-2.5">
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Share constructive feedback or encouragement for this creator..."
                    className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#2563EB] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {commentBody.trim().length}/500 characters
                    </span>
                    <button
                      type="submit"
                      disabled={postingComment || commentBody.trim().length < 2}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{postingComment ? 'Posting...' : 'Post Comment'}</span>
                    </button>
                  </div>
                </form>

                {loadingComments ? (
                  <div className="space-y-3 animate-pulse pt-2">
                    <div className="h-14 rounded-xl bg-slate-100" />
                    <div className="h-14 rounded-xl bg-slate-100" />
                  </div>
                ) : comments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border-t border-slate-100">
                    No community comments yet. Be the first creator to leave feedback.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border-t border-slate-100">
                    {comments.map((c) => {
                      const canDelete = c.user_id === user.id || user.isAdmin;
                      const displayAuthor = c.author_channel_title || c.author_name || 'Creator';
                      const channelLink = safeExternalUrl(c.author_channel_url);
                      const initials = displayAuthor.slice(0, 2).toUpperCase();
                      return (
                        <div key={c.id} className="py-3.5 flex items-start gap-3">
                          {c.author_avatar ? (
                            <img
                              src={c.author_avatar}
                              alt={displayAuthor}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover bg-slate-100 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                              {initials}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  {channelLink ? (
                                    <a
                                      href={channelLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-bold text-slate-900 hover:text-[#2563EB] inline-flex items-center gap-1"
                                    >
                                      <span>{displayAuthor}</span>
                                      {Boolean(c.author_verified) && (
                                        <CheckCircle2
                                          className="w-3.5 h-3.5 text-[#2563EB] shrink-0"
                                          aria-label="Verified YouTube Channel"
                                        />
                                      )}
                                    </a>
                                  ) : (
                                    <span className="font-bold text-slate-900 inline-flex items-center gap-1">
                                      <span>{displayAuthor}</span>
                                      {Boolean(c.author_verified) && (
                                        <CheckCircle2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                                      )}
                                    </span>
                                  )}
                                  {c.author_channel_handle && (
                                    <>
                                      <span aria-hidden="true" className="text-slate-400">·</span>
                                      <span className="text-slate-500">{c.author_channel_handle}</span>
                                    </>
                                  )}
                                  <span aria-hidden="true" className="text-slate-400">·</span>
                                  <span className="text-slate-400 tabular-nums">{formatDateTime(c.created_at)}</span>
                                </div>
                              </div>

                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteComment(c.id)}
                                  aria-label="Delete comment"
                                  className="min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <p className="text-sm text-slate-700 mt-1 leading-relaxed whitespace-pre-line break-words">
                              {c.body}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Right Column: Promoted Queue */}
            <aside className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Promoted Queue ({filteredItems.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('submit')}
                  className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
                >
                  Submit Yours
                </button>
              </div>

              <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto -mx-2 px-2">
                {filteredItems.map((item) => {
                  const selected = item.videoId === activeItem.videoId;
                  return (
                    <button
                      key={item.videoId}
                      type="button"
                      onClick={() => selectQueueItem(item, true)}
                      className={`w-full py-3 px-2.5 rounded-xl flex items-start gap-3 text-left transition-colors ${
                        selected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="relative w-28 h-16 rounded-lg overflow-hidden bg-slate-100 border border-slate-200/70 shrink-0">
                        <ThumbnailImage src={item.thumbnailUrl} alt={item.title} />
                        {!item.isChannelOnly && (
                          <span className="absolute bottom-1 right-1 w-5 h-5 rounded-md bg-slate-900/80 text-white flex items-center justify-center">
                            <Play className="w-2.5 h-2.5 fill-current" />
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs sm:text-sm font-bold line-clamp-2 leading-snug ${
                            selected ? 'text-[#2563EB]' : 'text-slate-900'
                          }`}
                        >
                          {item.title}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                          <span className="truncate">{item.creatorChannelTitle || item.channelName}</span>
                          {item.creatorChannelVerified && (
                            <CheckCircle2 className="w-3 h-3 text-[#2563EB] shrink-0" />
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                          <span>{item.isChannelOnly ? 'Channel' : 'Video'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.commentCount} {item.commentCount === 1 ? 'comment' : 'comments'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        )
      )}
    </div>
  );
};
