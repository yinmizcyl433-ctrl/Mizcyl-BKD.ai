
import React, { useRef, useEffect } from 'react';
import { TranscriptionSegment } from '../types';

interface TranscribedTextProps {
  segments: TranscriptionSegment[];
  onClear: () => void;
}

export const TranscribedText: React.FC<TranscribedTextProps> = ({ segments, onClear }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [segments]);

  const fullText = segments.map(s => `${s.speaker}: ${s.text}`).join('\n');

  const copyToClipboard = () => {
    navigator.clipboard.writeText(fullText);
    alert('Full transcript copied to clipboard');
  };

  return (
    <div className="bg-white flex-1 flex flex-col rounded-2xl shadow-sm border border-slate-200 overflow-hidden min-h-0">
      <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wide">Diarized Transcript</h2>
          <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 text-[10px] font-bold rounded">LIVE</span>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={copyToClipboard}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Copy All
          </button>
          <button 
            onClick={onClear}
            className="px-3 py-1.5 text-xs font-medium text-red-600 hover:text-red-700 bg-white border border-red-100 rounded-lg hover:bg-red-50 transition-colors"
          >
            Clear
          </button>
        </div>
      </div>
      
      <div 
        ref={scrollRef}
        className="flex-1 p-6 overflow-y-auto space-y-6 bg-slate-50/30 scroll-smooth"
      >
        {segments.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-300 space-y-4 py-20">
            <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center">
              <svg className="w-8 h-8 opacity-40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <p className="font-medium text-slate-400">Waiting for audio input to identify speakers...</p>
          </div>
        ) : (
          segments.map((segment, idx) => (
            <div key={segment.id} className="flex gap-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex-shrink-0 mt-1">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold shadow-sm ${segment.speakerColor}`}>
                  {segment.speaker.charAt(segment.speaker.length - 1)}
                </div>
              </div>
              <div className="flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900">{segment.speaker}</span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {new Date(segment.timestamp).toLocaleTimeString([], { hour12: false, minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                <div className="khmer-font text-lg text-slate-800 leading-relaxed bg-white p-4 rounded-2xl rounded-tl-none border border-slate-100 shadow-sm">
                  {segment.text}
                  {idx === segments.length - 1 && (
                    <span className="inline-block w-1.5 h-5 ml-1 bg-indigo-500 animate-pulse align-middle"></span>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
      
      <div className="p-4 bg-white border-t border-slate-100 flex justify-between items-center">
        <div className="flex gap-4">
          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-tighter">Total Speakers: {new Set(segments.map(s => s.speaker)).size}</span>
          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-tighter">Turn Count: {segments.length}</span>
        </div>
        <div className="flex items-center gap-4 text-[10px] font-bold text-slate-400 uppercase">
           <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
              <span>Diarization Active</span>
           </div>
           <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
              <span>KWS Sync</span>
           </div>
        </div>
      </div>
    </div>
  );
};
