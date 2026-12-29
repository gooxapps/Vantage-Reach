import React, { useState } from 'react';
import { Award, CheckCircle2, Copy, Download, ExternalLink, MessageSquare, Sparkles, Wand2 } from 'lucide-react';
import type { UserSession } from '../types';

interface VantageBuilderViewProps {
  user: UserSession;
  onNavigate: (tab: string) => void;
}

interface TemplateItem {
  id: string;
  title: string;
  category: string;
  imagePath: string;
  description: string;
  badgeLabel: string;
}

const TEMPLATES: TemplateItem[] = [
  {
    id: 'growth-challenge',
    title: '30-Day YouTube Growth Challenge',
    category: 'Challenge Flyer',
    imagePath: '/assets/aistudio/Vantage_30-Day_YouTube_Growth_Challenge_97ff573f.png',
    description: 'Official 2027 30-Day YouTube Growth Challenge roadmap for churches, ministries, and content creators.',
    badgeLabel: 'CHALLENGER 2027',
  },
  {
    id: 'creators-network',
    title: 'Vantage Creators Network Badge',
    category: 'Network Badge',
    imagePath: '/assets/aistudio/Vantage_Creators_Network_Badge_aaf5474f.png',
    description: 'Connect, Collaborate, Grow, Succeed. Official Vantage Talent Search Global creators badge.',
    badgeLabel: 'CREATOR VIP',
  },
  {
    id: 'youtube-community',
    title: 'YouTube General Community Badge',
    category: 'Community',
    imagePath: '/assets/aistudio/Vantage_YouTube_Community_Badge_d32c536f.png',
    description: 'Learn, Connect, Grow, Create. Official community badge for all aspiring and growing YouTubers.',
    badgeLabel: 'COMMUNITY MEMBER',
  },
  {
    id: 'monetization-hub',
    title: 'Creator Monetization Hub Badge',
    category: 'Monetization',
    imagePath: '/assets/aistudio/Vantage_Creator_Monetization_Badge_e76df7df.png',
    description: 'Learn, Grow, Monetize, Succeed. For creators working towards monetization and increased RPM.',
    badgeLabel: 'MONETIZED ELITE',
  },
  {
    id: 'silver-network',
    title: 'Silver Creators Network Badge',
    category: 'Elite Badge',
    imagePath: '/assets/aistudio/Vantage_Silver_Creators_Network_Badge_d41396b3.png',
    description: 'Advanced silver-tier badge for established creators scaling audience retention and revenue.',
    badgeLabel: 'SILVER CREATOR',
  },
];

export function VantageBuilderView({ user, onNavigate }: VantageBuilderViewProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateItem>(TEMPLATES[0]);
  const [creatorName, setCreatorName] = useState(user.fullName || 'Vantage Creator');
  const [channelHandle, setChannelHandle] = useState('@yourchannel');
  const [customRole, setCustomRole] = useState('30-Day Growth Challenger');
  const [copied, setCopied] = useState(false);
  const [builderMode, setBuilderMode] = useState<'gallery' | 'customize'>('gallery');

  const handleCopyLink = () => {
    const text = `Check out my Vantage YouTube Growth Badge & 30-Day Challenge (${customRole}) for ${channelHandle}! Join Vantage Creators Network: https://chat.whatsapp.com/FGBOjSo74zSDU3kC7jIaIY?s=cl&p=a&iam=2`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-blue-950 text-white p-6 sm:p-8 shadow-xl relative overflow-hidden border border-blue-900/50">
        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl pointer-events-none -translate-y-20 translate-x-20" />
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-300 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Official Vantage Builder & Badges</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight leading-tight">
            Vantage Creator Challenge & Badge Studio
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Generate, customize, and showcase your official Vantage 30-Day Growth Challenge flyers, network badges, and monetization hub certificates.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setBuilderMode('gallery')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-all ${
                builderMode === 'gallery'
                  ? 'bg-[#2563EB] text-white shadow-md shadow-blue-500/25'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              Explore Assets ({TEMPLATES.length})
            </button>
            <button
              type="button"
              onClick={() => setBuilderMode('customize')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-all ${
                builderMode === 'customize'
                  ? 'bg-[#2563EB] text-white shadow-md shadow-blue-500/25'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 inline mr-1.5" />
              Customize My Badge
            </button>
            <a
              href="https://chat.whatsapp.com/FGBOjSo74zSDU3kC7jIaIY?s=cl&p=a&iam=2"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md transition-all"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Join WhatsApp Group</span>
            </a>
          </div>
        </div>
      </div>

      {builderMode === 'gallery' ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 font-display">Official Vantage Assets & Templates</h2>
            <span className="text-xs font-medium text-slate-500">Tap any template to customize or download</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {TEMPLATES.map((tmpl) => (
              <div
                key={tmpl.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col group"
              >
                <div className="relative aspect-square bg-slate-950 overflow-hidden">
                  <img
                    src={tmpl.imagePath}
                    alt={tmpl.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-3 py-1 rounded-lg text-[11px] font-bold text-white tracking-wide border border-white/10">
                    {tmpl.category}
                  </div>
                  <div className="absolute bottom-3 right-3 bg-blue-600 text-white text-[10px] font-extrabold px-2.5 py-1 rounded-md shadow-md">
                    {tmpl.badgeLabel}
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-slate-900 leading-snug">{tmpl.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{tmpl.description}</p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTemplate(tmpl);
                        setBuilderMode('customize');
                      }}
                      className="flex-1 min-h-[40px] bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-xs font-bold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Customize Badge</span>
                    </button>
                    <a
                      href={tmpl.imagePath}
                      download={`${tmpl.id}.png`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Download Full Image"
                      className="min-h-[40px] px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors inline-flex items-center justify-center"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Customizer Form */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Customize Your Badge</h2>
                <p className="text-xs text-slate-500">Personalize with your creator name and channel</p>
              </div>
              <button
                type="button"
                onClick={() => setBuilderMode('gallery')}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                ← Back to Gallery
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Select Template</label>
                <select
                  value={selectedTemplate.id}
                  onChange={(e) => {
                    const found = TEMPLATES.find((t) => t.id === e.target.value);
                    if (found) setSelectedTemplate(found);
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Creator Full Name</label>
                <input
                  type="text"
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder="e.g. Samuel Adekunle"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">YouTube Channel Handle</label>
                <input
                  type="text"
                  value={channelHandle}
                  onChange={(e) => setChannelHandle(e.target.value)}
                  placeholder="e.g. @VantageTalentGlobal"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Badge Title / Challenge Tier</label>
                <input
                  type="text"
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  placeholder="e.g. 30-Day Growth Challenger"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full min-h-[44px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold rounded-xl shadow-md inline-flex items-center justify-center gap-2 transition-all"
              >
                {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Badge Details Copied!' : 'Copy Shareable Badge Details'}</span>
              </button>
              <a
                href={selectedTemplate.imagePath}
                download={`${selectedTemplate.id}-custom.png`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-all"
              >
                <Download className="w-4 h-4" />
                <span>Download High-Res Badge Image</span>
              </a>
            </div>
          </div>

          {/* Right: Live Preview Card */}
          <div className="lg:col-span-6 bg-slate-900 rounded-2xl border border-slate-800 p-6 text-white shadow-xl space-y-5 sticky top-20">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Live Preview Card</span>
              <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-950/60 px-2.5 py-0.5 rounded-full border border-emerald-800">
                Verified Creator
              </span>
            </div>

            <div className="rounded-xl overflow-hidden bg-black border border-slate-800 aspect-square relative shadow-2xl">
              <img
                src={selectedTemplate.imagePath}
                alt={selectedTemplate.title}
                className="w-full h-full object-cover opacity-90"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent p-5 space-y-2">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-xs font-extrabold text-amber-300 tracking-wide uppercase">{customRole}</span>
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-white font-display truncate">{creatorName}</h3>
                  <p className="text-xs font-semibold text-blue-400">{channelHandle}</p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-800/80 border border-slate-700/60 p-4 space-y-2 text-xs">
              <p className="font-semibold text-slate-200">Ready to activate your channel promotion?</p>
              <p className="text-slate-400 leading-relaxed">
                Join the official WhatsApp community group to connect with other creators participating in the {selectedTemplate.title}.
              </p>
              <a
                href="https://chat.whatsapp.com/FGBOjSo74zSDU3kC7jIaIY?s=cl&p=a&iam=2"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-emerald-400 font-bold hover:underline pt-1"
              >
                <span>Open WhatsApp General Group</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
