
import React, { useState, useRef, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, Blob, Type } from '@google/genai';
import { TranscriptionSegment, PipelineStep, AppView, Slide, Presentation, PressRelease, ProjectProposal } from './types';
import { decode, encode, decodeAudioData } from './services/audioUtils';
import { PipelineVisualizer } from './components/PipelineVisualizer';
import { TranscribedText } from './components/TranscribedText';

const SPEAKER_COLORS = [
  'bg-indigo-600',
  'bg-emerald-600',
  'bg-amber-600',
  'bg-rose-600',
  'bg-cyan-600',
  'bg-purple-600',
];

const THEME_COLORS: Record<string, string> = {
  indigo: 'bg-indigo-600',
  emerald: 'bg-emerald-600',
  rose: 'bg-rose-600',
  amber: 'bg-amber-600',
  slate: 'bg-slate-900',
};

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<AppView>('transcript');
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<PipelineStep>(PipelineStep.IDLE);
  
  // Branding Assets
  const [logo, setLogo] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);

  // States for generated content
  const [segments, setSegments] = useState<TranscriptionSegment[]>([]);
  const [generatedImages, setGeneratedImages] = useState<string[]>([]);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [presentation, setPresentation] = useState<Presentation | null>(null);
  const [pressRelease, setPressRelease] = useState<PressRelease | null>(null);
  const [proposal, setProposal] = useState<ProjectProposal | null>(null);
  const [themeColor, setThemeColor] = useState('indigo');
  const [convertedDoc, setConvertedDoc] = useState<{ name: string; content: string; type: 'pdf' | 'docx' } | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastSpeakerRef = useRef<string>('');
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const cleanupLive = useCallback(() => {
    if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
    if (audioContextRef.current) audioContextRef.current.close();
    if (outputAudioContextRef.current) outputAudioContextRef.current.close();
    sourcesRef.current.forEach(source => source.stop());
    sourcesRef.current.clear();
    setIsRecording(false);
    setCurrentStep(PipelineStep.IDLE);
  }, []);

  const handleError = async (err: any) => {
    const msg = err?.message || String(err);
    setError(`Engine Alert: ${msg}`);
    setIsProcessing(false);
  };

  const handleStartLive = async () => {
    try {
      setError(null);
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      audioContextRef.current = inputCtx;
      outputAudioContextRef.current = outputCtx;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: () => {
            setIsRecording(true);
            setCurrentStep(PipelineStep.NEURAL_CAPTURE);
            const source = inputCtx.createMediaStreamSource(stream);
            const scriptProcessor = inputCtx.createScriptProcessor(4096, 1, 1);
            scriptProcessor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const int16 = new Int16Array(inputData.length);
              for (let i = 0; i < inputData.length; i++) int16[i] = inputData[i] * 32768;
              sessionPromise.then(s => s.sendRealtimeInput({ media: { data: encode(new Uint8Array(int16.buffer)), mimeType: 'audio/pcm;rate=16000' } }));
            };
            source.connect(scriptProcessor);
            scriptProcessor.connect(inputCtx.destination);
          },
          onmessage: async (msg: LiveServerMessage) => {
            const base64Audio = msg.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio) {
              const audioBuffer = await decodeAudioData(decode(base64Audio), outputCtx, 24000, 1);
              const source = outputCtx.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(outputCtx.destination);
              source.start();
            }
            if (msg.serverContent?.outputTranscription) {
              const text = msg.serverContent.outputTranscription.text;
              if (text?.trim()) {
                const speakerMatch = text.match(/\[Speaker\s?(\d+)\]/);
                let currentSpeaker = speakerMatch ? `Speaker ${speakerMatch[1]}` : (lastSpeakerRef.current || 'Speaker 1');
                const cleanText = text.replace(/\[Speaker\s?\d+\][:]?\s*/g, '').trim();
                if (cleanText) {
                  setSegments(prev => {
                    const isNew = currentSpeaker !== lastSpeakerRef.current;
                    lastSpeakerRef.current = currentSpeaker;
                    if (!isNew && prev.length > 0) {
                      const updated = [...prev];
                      updated[updated.length-1].text += ' ' + cleanText;
                      return updated;
                    }
                    return [...prev, { id: Math.random().toString(36).substr(2,9), speaker: currentSpeaker, speakerColor: SPEAKER_COLORS[parseInt(currentSpeaker.split(' ')[1]||'1')%6], text: cleanText, timestamp: Date.now() }];
                  });
                }
              }
            }
          },
          onerror: (e) => handleError(e),
          onclose: () => cleanupLive(),
        },
        config: {
          responseModalities: [Modality.AUDIO],
          outputAudioTranscription: {},
          systemInstruction: `Transcribe Khmer with 100% accuracy. Prefix speaker turns with [Speaker N].`
        }
      });
    } catch (e) { handleError(e); }
  };

  const handleGeneratePR = async (prompt: string) => {
    setIsProcessing(true);
    setError(null);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-pro-preview',
        contents: [{ text: `Write a standard professional press release in Khmer about: ${prompt}. Include a catchy headline, subheadline, dateline, detailed body paragraphs, a boilerplate for the company, and contact information placeholder.` }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              subheadline: { type: Type.STRING },
              dateline: { type: Type.STRING },
              body: { type: Type.STRING },
              boilerplate: { type: Type.STRING },
              contactInfo: { type: Type.STRING }
            },
            required: ['headline', 'subheadline', 'dateline', 'body', 'boilerplate', 'contactInfo']
          }
        }
      });
      setPressRelease(JSON.parse(response.text));
    } catch (e) { handleError(e); } finally { setIsProcessing(false); }
  };

  const handleGenerateProposal = async (prompt: string) => {
    setIsProcessing(true);
    setError(null);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-pro-preview',
        contents: [{ text: `Create a professional standard project proposal in Khmer based on: ${prompt}. Include title, client name, executive summary, background, list of objectives, methodology, estimated timeline, and budget overview.` }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              clientName: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              background: { type: Type.STRING },
              objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
              methodology: { type: Type.STRING },
              timeline: { type: Type.STRING },
              budget: { type: Type.STRING }
            },
            required: ['title', 'clientName', 'executiveSummary', 'background', 'objectives', 'methodology', 'timeline', 'budget']
          }
        }
      });
      setProposal(JSON.parse(response.text));
    } catch (e) { handleError(e); } finally { setIsProcessing(false); }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'logo' | 'signature') => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        if (type === 'logo') setLogo(reader.result as string);
        else setSignature(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleArchiveConversion = async (file: File, targetType: 'pdf' | 'docx') => {
    setIsProcessing(true);
    setError(null);
    setCurrentStep(PipelineStep.NEURAL_CAPTURE);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const reader = new FileReader();
      reader.onload = async () => {
        const base64Data = (reader.result as string).split(',')[1];
        const response = await ai.models.generateContent({
          model: 'gemini-3-pro-preview',
          contents: {
            parts: [
              { inlineData: { data: base64Data, mimeType: file.type } },
              { text: `Reconstruct this document exactly in plain text format for ${targetType}. Return ONLY the extracted document content. Maintain all structural layout.` }
            ]
          },
          config: {
            systemInstruction: "High-fidelity document converter. Output ONLY reconstructed text."
          }
        });
        setConvertedDoc({
          name: file.name.replace(/\.[^/.]+$/, "") + `_reconstructed.${targetType}`,
          content: response.text || '',
          type: targetType
        });
        setCurrentStep(PipelineStep.IDLE);
        setIsProcessing(false);
      };
      reader.readAsDataURL(file);
    } catch (e) { handleError(e); }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans">
      <header className="bg-slate-900 text-white p-4 shadow-xl sticky top-0 z-50 no-print">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 p-2 rounded-xl">
               <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tighter uppercase italic">Mizcyl <span className="text-indigo-400">BKD.ai</span></h1>
              <p className="text-[9px] uppercase tracking-[0.3em] text-indigo-300 font-bold opacity-80">Intelligence & Creative BKD Suite</p>
            </div>
          </div>
          <nav className="flex bg-slate-800 p-1 rounded-xl border border-slate-700 overflow-x-auto max-w-full">
            {(['transcript', 'image', 'video', 'presentation', 'archive', 'pr-writer', 'proposal-writer'] as AppView[]).map(v => (
              <button key={v} onClick={() => setCurrentView(v)} className={`px-4 py-2 rounded-lg text-[10px] font-black uppercase transition-all flex-shrink-0 ${currentView === v ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-400 hover:text-slate-200'}`}>
                {v.replace('-', ' ')}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full p-4 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 min-h-0 no-print">
        <aside className="lg:col-span-3 space-y-6">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
             <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6 border-b pb-2">Control Workspace</h3>
             
             <div className="space-y-4 mb-6">
               <label className="block text-[10px] font-black text-slate-400 uppercase mb-2">Assets</label>
               <div className="grid grid-cols-2 gap-2">
                 <label className="flex flex-col items-center p-2 border border-dashed rounded-lg cursor-pointer hover:bg-slate-50">
                    <span className="text-[8px] font-black uppercase">{logo ? 'Logo ✓' : 'Add Logo'}</span>
                    <input type="file" className="hidden" accept="image/*" onChange={(e) => handleFileUpload(e, 'logo')} />
                 </label>
                 <label className="flex flex-col items-center p-2 border border-dashed rounded-lg cursor-pointer hover:bg-slate-50">
                    <span className="text-[8px] font-black uppercase">{signature ? 'Sign ✓' : 'Add Sign'}</span>
                    <input type="file" className="hidden" accept="image/*" onChange={(e) => handleFileUpload(e, 'signature')} />
                 </label>
               </div>
             </div>

             {currentView === 'transcript' && (
                <button onClick={isRecording ? cleanupLive : handleStartLive} className={`w-full py-4 rounded-xl font-bold transition-all shadow-lg ${isRecording ? 'bg-red-50 text-red-600' : 'bg-indigo-600 text-white'}`}>
                  {isRecording ? 'STOP CAPTURE' : 'START LIVE'}
                </button>
             )}
             {currentView === 'pr-writer' && (
               <div className="space-y-4">
                 <textarea id="pr-input" placeholder="What is the press release about?" className="w-full p-3 bg-slate-50 border rounded-xl text-sm h-32" />
                 <button onClick={() => handleGeneratePR((document.getElementById('pr-input') as HTMLTextAreaElement).value)} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold">DRAFT PR</button>
               </div>
             )}
             {currentView === 'proposal-writer' && (
               <div className="space-y-4">
                 <textarea id="prop-input" placeholder="Describe the project/proposal..." className="w-full p-3 bg-slate-50 border rounded-xl text-sm h-32" />
                 <button onClick={() => handleGenerateProposal((document.getElementById('prop-input') as HTMLTextAreaElement).value)} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold">BUILD PROPOSAL</button>
               </div>
             )}
             {currentView === 'archive' && <ArchiveControls onConvert={handleArchiveConversion} isProcessing={isProcessing} />}
             {error && <div className="mt-4 p-3 bg-red-50 text-red-600 text-[10px] font-bold rounded-lg uppercase">{error}</div>}
          </div>
          <PipelineVisualizer currentStep={currentStep} />
        </aside>

        <section className="lg:col-span-9 flex flex-col gap-6 h-full min-h-0">
          {currentView === 'transcript' && <TranscribedText segments={segments} onClear={() => setSegments([])} />}
          {currentView === 'pr-writer' && <PRViewer data={pressRelease} logo={logo} isProcessing={isProcessing} />}
          {currentView === 'proposal-writer' && <ProposalViewer data={proposal} logo={logo} signature={signature} isProcessing={isProcessing} />}
          {currentView === 'archive' && <ArchivePreview converted={convertedDoc} isProcessing={isProcessing} />}
        </section>
      </main>

      {/* Print Overlay for documents */}
      <div className="print-only hidden p-20 bg-white min-h-screen text-slate-900 khmer-font">
          {currentView === 'pr-writer' && pressRelease && (
            <div className="max-w-4xl mx-auto space-y-8">
                {logo && <img src={logo} className="h-24 mx-auto mb-10 object-contain" />}
                <div className="text-center font-bold text-red-700 text-xl tracking-widest mb-10">FOR IMMEDIATE RELEASE</div>
                <h1 className="text-4xl font-black text-center uppercase leading-tight">{pressRelease.headline}</h1>
                <h2 className="text-xl font-bold text-center text-slate-600">{pressRelease.subheadline}</h2>
                <div className="whitespace-pre-wrap leading-relaxed text-lg">
                    <span className="font-bold">{pressRelease.dateline} — </span>
                    {pressRelease.body}
                </div>
                <div className="border-t pt-8 mt-12">
                    <h3 className="font-bold uppercase text-sm mb-2">About Us</h3>
                    <p className="text-slate-700">{pressRelease.boilerplate}</p>
                </div>
                <div className="mt-8">
                    <h3 className="font-bold uppercase text-sm mb-2">Media Contact</h3>
                    <p className="text-slate-700 whitespace-pre-wrap">{pressRelease.contactInfo}</p>
                </div>
                <div className="text-center font-bold mt-10">###</div>
            </div>
          )}
      </div>

      <footer className="bg-white border-t p-6 text-center text-slate-400 text-[10px] font-bold uppercase tracking-widest no-print">
        © 2024 Mizcyl BKD.ai Suite • Strategic Document Generation Protocol
      </footer>
    </div>
  );
};

const ArchiveControls = ({ onConvert, isProcessing }: { onConvert: (f: File, t: 'pdf' | 'docx') => void; isProcessing: boolean }) => {
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState<'pdf' | 'docx'>('pdf');

  return (
    <div className="space-y-4">
      <label className="block w-full h-32 border-2 border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 transition-all overflow-hidden p-2 text-center">
        <input type="file" className="hidden" accept=".docx,.pdf" onChange={e => setFile(e.target.files?.[0] || null)} />
        <svg className="w-8 h-8 text-slate-300 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
        <span className="text-[10px] font-black uppercase text-slate-500 break-all">{file ? file.name : 'Drop Word/PDF Archive'}</span>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setTarget('pdf')} className={`p-2 border rounded-lg text-[10px] font-black uppercase transition-all ${target === 'pdf' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-400'}`}>To PDF</button>
        <button onClick={() => setTarget('docx')} className={`p-2 border rounded-lg text-[10px] font-black uppercase transition-all ${target === 'docx' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-400'}`}>To Word</button>
      </div>
      <button disabled={!file || isProcessing} onClick={() => file && onConvert(file, target)} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold transition-all active:scale-95 shadow-lg">
        {isProcessing ? 'PROCESSING...' : 'CONVERT ARCHIVE'}
      </button>
    </div>
  );
};

const ArchivePreview = ({ converted, isProcessing }: { converted: any; isProcessing: boolean }) => (
  <div className="bg-slate-200 flex-1 p-4 md:p-12 rounded-3xl shadow-inner border overflow-y-auto min-h-0 flex flex-col items-center">
    <div className="w-full max-w-4xl flex justify-between items-center mb-10 border-b border-slate-300 pb-4">
      <h2 className="text-xs font-black uppercase tracking-widest text-slate-500">Document Reconstruction Result</h2>
      {converted && (
        <button onClick={() => window.print()} className="px-5 py-2.5 bg-indigo-600 text-white text-[10px] font-black uppercase rounded-xl shadow-xl active:scale-95 transition-all flex items-center gap-2">
           <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
           Print/Save
        </button>
      )}
    </div>
    <div className="w-full max-w-4xl bg-white shadow-2xl p-12 md:p-20 khmer-font text-slate-900 leading-relaxed min-h-[800px]">
       {isProcessing ? <div className="text-center animate-pulse py-20 uppercase font-black text-slate-300 tracking-widest">Neural Analysis...</div> : converted?.content || "No document loaded"}
    </div>
  </div>
);

const PRViewer = ({ data, logo, isProcessing }: { data: PressRelease | null, logo: string | null, isProcessing: boolean }) => (
  <div className="bg-slate-200 flex-1 p-4 md:p-12 rounded-3xl shadow-inner border overflow-y-auto flex flex-col items-center">
    <div className="w-full max-w-4xl flex justify-between items-center mb-10 border-b border-slate-300 pb-4">
      <h2 className="text-xs font-black uppercase tracking-widest text-slate-500">PR Workspace Draft</h2>
      {data && (
        <button onClick={() => window.print()} className="px-5 py-2.5 bg-indigo-600 text-white text-[10px] font-black uppercase rounded-xl shadow-xl active:scale-95 transition-all flex items-center gap-2">
           <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
           Finalize & Print
        </button>
      )}
    </div>
    <div className="w-full max-w-4xl bg-white shadow-2xl p-12 md:p-20 khmer-font text-slate-900 leading-relaxed min-h-[1000px]">
      {isProcessing ? (
        <div className="h-64 flex flex-col items-center justify-center gap-4 text-slate-300">
           <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
           <span className="font-black uppercase text-[10px] tracking-widest">Generating Professional Draft...</span>
        </div>
      ) : data ? (
        <div className="space-y-8">
           {logo && <img src={logo} className="h-20 mx-auto mb-10 object-contain" alt="Branding" />}
           <div className="text-center font-bold text-red-700 text-lg tracking-widest">FOR IMMEDIATE RELEASE</div>
           <h1 className="text-3xl font-black text-center uppercase leading-tight">{data.headline}</h1>
           <h2 className="text-lg font-bold text-center text-slate-600 italic">{data.subheadline}</h2>
           <div className="whitespace-pre-wrap text-lg">
              <span className="font-bold">{data.dateline} — </span>
              {data.body}
           </div>
           <div className="border-t pt-8 mt-12 bg-slate-50/50 p-6 rounded-xl border">
              <h4 className="font-black uppercase text-xs mb-3 text-slate-400">About the Organization</h4>
              <p className="text-slate-700 text-sm leading-relaxed">{data.boilerplate}</p>
           </div>
           <div className="mt-8">
              <h4 className="font-black uppercase text-xs mb-3 text-slate-400">Contact Point</h4>
              <p className="text-slate-800 font-medium whitespace-pre-wrap">{data.contactInfo}</p>
           </div>
           <div className="text-center font-black mt-16 text-slate-300 tracking-[1em]">###</div>
        </div>
      ) : (
        <div className="h-64 flex items-center justify-center text-slate-300 font-black uppercase text-xs tracking-widest">Awaiting Narrative Input</div>
      )}
    </div>
  </div>
);

const ProposalViewer = ({ data, logo, signature, isProcessing }: { data: ProjectProposal | null, logo: string | null, signature: string | null, isProcessing: boolean }) => (
  <div className="bg-slate-200 flex-1 p-4 md:p-12 rounded-3xl shadow-inner border overflow-y-auto flex flex-col items-center">
    <div className="w-full max-w-4xl flex justify-between items-center mb-10 border-b border-slate-300 pb-4">
      <h2 className="text-xs font-black uppercase tracking-widest text-slate-500">Proposal Architecture Workspace</h2>
      {data && (
        <button onClick={() => window.print()} className="px-5 py-2.5 bg-indigo-600 text-white text-[10px] font-black uppercase rounded-xl shadow-xl active:scale-95 transition-all flex items-center gap-2">
           <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
           Official Export
        </button>
      )}
    </div>
    <div className="w-full max-w-4xl bg-white shadow-2xl min-h-[1400px]">
      {isProcessing ? (
        <div className="p-40 flex flex-col items-center justify-center gap-6 text-slate-300">
           <div className="w-16 h-16 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
           <span className="font-black uppercase text-[10px] tracking-[0.5em] text-center">Constructing Standard Proposal Framework...</span>
        </div>
      ) : data ? (
        <div>
          {/* Cover Page */}
          <div className="h-[1000px] flex flex-col items-center justify-center p-20 text-center space-y-12 border-b">
             {logo && <img src={logo} className="h-32 mb-10 object-contain" alt="Client Logo" />}
             <div className="space-y-4">
                <h3 className="text-indigo-600 font-black uppercase tracking-widest text-sm">Project Proposal</h3>
                <h1 className="text-5xl font-black text-slate-900 leading-tight uppercase underline decoration-indigo-200 underline-offset-8 decoration-4">{data.title}</h1>
             </div>
             <div className="space-y-2">
                <p className="text-slate-400 uppercase font-bold text-xs">Prepared For</p>
                <p className="text-2xl font-black text-slate-700">{data.clientName}</p>
             </div>
             <div className="pt-20 text-slate-300 font-bold uppercase tracking-[0.3em] text-[10px]">Mizcyl BKD.ai Strategic Framework v1.0</div>
          </div>

          {/* Content Pages */}
          <div className="p-20 space-y-16 khmer-font">
             <section className="space-y-4">
                <h3 className="text-xl font-black text-indigo-600 uppercase border-b-2 border-indigo-50 pb-2">1. Executive Summary</h3>
                <p className="text-lg text-slate-700 leading-relaxed">{data.executiveSummary}</p>
             </section>

             <section className="space-y-4">
                <h3 className="text-xl font-black text-indigo-600 uppercase border-b-2 border-indigo-50 pb-2">2. Background & Problem Statement</h3>
                <p className="text-lg text-slate-700 leading-relaxed">{data.background}</p>
             </section>

             <section className="space-y-4">
                <h3 className="text-xl font-black text-indigo-600 uppercase border-b-2 border-indigo-50 pb-2">3. Strategic Objectives</h3>
                <ul className="space-y-3">
                  {data.objectives.map((obj, i) => (
                    <li key={i} className="flex gap-4 items-start text-lg text-slate-700">
                      <span className="w-6 h-6 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center text-xs font-black flex-shrink-0">{i+1}</span>
                      {obj}
                    </li>
                  ))}
                </ul>
             </section>

             <section className="space-y-4">
                <h3 className="text-xl font-black text-indigo-600 uppercase border-b-2 border-indigo-50 pb-2">4. Methodology & Implementation</h3>
                <p className="text-lg text-slate-700 leading-relaxed">{data.methodology}</p>
             </section>

             <div className="grid grid-cols-2 gap-12">
                <section className="space-y-4">
                    <h3 className="text-xl font-black text-indigo-600 uppercase border-b-2 border-indigo-50 pb-2">5. Timeline</h3>
                    <p className="text-lg text-slate-700 leading-relaxed whitespace-pre-wrap">{data.timeline}</p>
                </section>
                <section className="space-y-4">
                    <h3 className="text-xl font-black text-indigo-600 uppercase border-b-2 border-indigo-50 pb-2">6. Investment / Budget</h3>
                    <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 text-lg font-black text-indigo-900">
                       {data.budget}
                    </div>
                </section>
             </div>

             {/* Signature Block */}
             <div className="pt-32 flex justify-between items-end">
                <div className="space-y-8 text-center">
                    <div className="w-64 h-24 border-b border-slate-300 flex items-center justify-center relative">
                        {signature && <img src={signature} className="absolute h-20 bottom-2 object-contain mix-blend-multiply" alt="Signature" />}
                    </div>
                    <div>
                        <p className="font-black text-sm uppercase">Authorized Signature</p>
                        <p className="text-[10px] text-slate-400 uppercase font-bold tracking-widest">Mizcyl BKD.ai Official Execution</p>
                    </div>
                </div>
                <div className="space-y-8 text-center">
                    <div className="w-64 h-24 border-b border-slate-300"></div>
                    <div>
                        <p className="font-black text-sm uppercase">Client Acceptance</p>
                        <p className="text-[10px] text-slate-400 uppercase font-bold tracking-widest">Date of Ratification</p>
                    </div>
                </div>
             </div>
          </div>
        </div>
      ) : (
        <div className="h-64 flex items-center justify-center text-slate-200 font-black uppercase text-xs tracking-widest">Architecture Interface Pending</div>
      )}
    </div>
  </div>
);

export default App;
