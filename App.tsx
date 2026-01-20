
import React, { useState, useEffect, useRef } from 'react';
import { 
  Mic, 
  Zap, 
  PhoneCall,
  ArrowRight,
  ShieldCheck,
  Headphones,
  TrendingUp,
  UserCheck,
  Users,
  FileText,
  RefreshCcw,
  Package,
  CreditCard,
  CalendarDays,
  Play,
  PhoneOff,
  Volume2
} from 'lucide-react';
import { GoogleGenAI, Modality } from "@google/genai";

// --- Audio Helpers (Native implementation as per instructions) ---

function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

function createBlob(data: Float32Array): any {
  const l = data.length;
  const int16 = new Int16Array(l);
  for (let i = 0; i < l; i++) {
    int16[i] = data[i] * 32768;
  }
  return {
    data: encode(new Uint8Array(int16.buffer)),
    mimeType: 'audio/pcm;rate=16000',
  };
}

// --- Components ---

const Navbar = () => {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${isScrolled ? 'bg-white/95 backdrop-blur-md shadow-sm py-3' : 'bg-transparent py-5'}`}>
      <div className="max-w-7xl mx-auto px-6 flex justify-between items-center">
        <div className="flex items-center space-x-2">
          <div className="w-10 h-10 bg-[#6A0DAD] rounded-xl flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-violet-200">Z</div>
          <span className="text-2xl font-bold tracking-tight text-[#6A0DAD]">Ziya<span className="text-slate-800">Voice</span></span>
        </div>

        <!-- Links Removed as Requested -->

        <div className="flex items-center space-x-6">
          <button className="bg-[#6A0DAD] text-white px-6 py-2.5 rounded-full text-sm font-bold shadow-lg shadow-violet-200 hover:bg-[#5a0bbd] transition-all transform hover:scale-105 active:scale-95">
            Get Started
          </button>
        </div>
      </div>
    </nav>
  );
};

interface VoiceCallOverlayProps {
  agent: any;
  onClose: () => void;
}

const VoiceCallOverlay: React.FC<VoiceCallOverlayProps> = ({ agent, onClose }) => {
  const [status, setStatus] = useState('Initializing Line...');
  const [isConnected, setIsConnected] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sessionRef = useRef<any>(null);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);

  useEffect(() => {
    const startCall = async () => {
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        audioContextRef.current = outputCtx;

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        
        const sessionPromise = ai.live.connect({
          model: 'gemini-2.5-flash-native-audio-preview-12-2025',
          callbacks: {
            onopen: () => {
              setStatus('Connected - Speaking to Agent');
              setIsConnected(true);
              const source = inputCtx.createMediaStreamSource(stream);
              const scriptProcessor = inputCtx.createScriptProcessor(4096, 1, 1);
              scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                const pcmBlob = createBlob(inputData);
                sessionPromise.then((session) => {
                  session.sendRealtimeInput({ media: pcmBlob });
                });
              };
              source.connect(scriptProcessor);
              scriptProcessor.connect(inputCtx.destination);
            },
            onmessage: async (message: any) => {
              const base64EncodedAudioString = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
              if (base64EncodedAudioString) {
                nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputCtx.currentTime);
                const audioBuffer = await decodeAudioData(decode(base64EncodedAudioString), outputCtx, 24000, 1);
                const source = outputCtx.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(outputCtx.destination);
                source.addEventListener('ended', () => sourcesRef.current.delete(source));
                source.start(nextStartTimeRef.current);
                nextStartTimeRef.current += audioBuffer.duration;
                sourcesRef.current.add(source);
              }

              if (message.serverContent?.interrupted) {
                for (const source of sourcesRef.current.values()) {
                  source.stop();
                }
                sourcesRef.current.clear();
                nextStartTimeRef.current = 0;
              }
            },
            onerror: (e) => {
              console.error('Live API Error:', e);
              setStatus('Error connecting line.');
            },
            onclose: () => {
              setIsConnected(false);
              setStatus('Call Ended');
            },
          },
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
            },
            systemInstruction: `You are the ${agent.title}. Role description: ${agent.desc}. You are on a professional phone call with a customer. Be polite, helpful, and sound human. Keep responses natural and under 2-3 sentences.`,
          },
        });

        sessionRef.current = await sessionPromise;
      } catch (err) {
        console.error('Failed to start call:', err);
        setStatus('Check microphone access.');
      }
    };

    startCall();

    return () => {
      if (sessionRef.current) sessionRef.current.close();
      if (audioContextRef.current) audioContextRef.current.close();
    };
  }, [agent]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-slate-900/90 backdrop-blur-xl animate-in fade-in duration-500"></div>
      <div className="relative bg-white rounded-[3rem] p-10 max-w-md w-full shadow-2xl space-y-8 text-center animate-in zoom-in duration-300">
        <div className="flex flex-col items-center space-y-6">
          <div className="relative">
            <div className={`w-24 h-24 rounded-full bg-violet-100 flex items-center justify-center text-[#6A0DAD] shadow-xl ${isConnected ? 'animate-pulse scale-110' : ''} transition-all duration-700`}>
              {agent.icon}
            </div>
            {isConnected && (
              <div className="absolute inset-0 rounded-full border-4 border-[#6A0DAD] animate-ping opacity-20"></div>
            )}
          </div>
          
          <div className="space-y-2">
            <h3 className="text-2xl font-bold text-slate-900">{agent.title}</h3>
            <div className="flex items-center justify-center space-x-2">
              <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-amber-500'}`}></span>
              <p className="text-sm font-medium text-slate-500 uppercase tracking-widest">{status}</p>
            </div>
          </div>
        </div>

        {/* Visualizer bars */}
        <div className="flex justify-center h-16 items-center space-x-1">
          {[...Array(15)].map((_, i) => (
            <div 
              key={i} 
              className={`w-1 bg-[#6A0DAD] rounded-full transition-all duration-300 ${isConnected ? 'opacity-100' : 'opacity-10'}`}
              style={{ 
                height: isConnected ? `${30 + Math.random() * 70}%` : '10%',
                animation: isConnected ? `bounce 1s ease-in-out infinite ${i * 0.05}s` : 'none'
              }}
            ></div>
          ))}
        </div>

        <div className="space-y-4">
          <button 
            onClick={onClose}
            className="w-full bg-red-500 hover:bg-red-600 text-white py-4 rounded-2xl font-bold flex items-center justify-center space-x-3 shadow-xl shadow-red-200 transition-all transform active:scale-95"
          >
            <PhoneOff size={20} />
            <span>End Call</span>
          </button>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest flex items-center justify-center space-x-2">
            <ShieldCheck size={12} className="text-green-500" />
            <span>Encrypted Connection</span>
          </p>
        </div>
      </div>
      <style>{`
        @keyframes bounce {
          0%, 100% { transform: scaleY(0.4); }
          50% { transform: scaleY(1.2); }
        }
      `}</style>
    </div>
  );
};

const Hero = () => (
  <section className="relative pt-32 pb-20 md:pt-48 md:pb-32 overflow-hidden">
    <div className="absolute top-0 right-0 -z-10 w-1/2 h-full bg-gradient-to-l from-violet-50 to-transparent"></div>
    <div className="absolute -top-24 -left-24 -z-10 w-96 h-96 bg-violet-100/50 rounded-full blur-3xl"></div>
    
    <div className="max-w-7xl mx-auto px-6 grid md:grid-cols-2 gap-12 items-center">
      <div className="space-y-8 text-center md:text-left">
        <div className="inline-flex items-center space-x-2 bg-violet-100 text-[#6A0DAD] px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider mx-auto md:mx-0">
          <Zap size={14} />
          <span>The Future of Voice Automation</span>
        </div>
        <h1 className="text-5xl md:text-7xl font-extrabold text-slate-900 leading-[1.1]">
          Human-like <span className="gradient-text">Voice AI</span> for Enterprise.
        </h1>
        <p className="text-lg text-slate-600 leading-relaxed max-w-lg mx-auto md:mx-0">
          Automate customer engagement with hyper-realistic AI voice agents that understand context, intent, and emotion. Deploy across 60+ languages in minutes.
        </p>
        <div className="flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4 justify-center md:justify-start">
          <button className="bg-[#6A0DAD] text-white px-8 py-4 rounded-full font-bold text-lg shadow-xl shadow-violet-200 hover:bg-[#5a0bbd] transition-all transform hover:-translate-y-1">
            Request Demo
          </button>
          <button className="bg-white border-2 border-slate-200 text-slate-700 px-8 py-4 rounded-full font-bold text-lg hover:border-[#6A0DAD] hover:text-[#6A0DAD] transition-all flex items-center justify-center space-x-2 group">
            <PhoneCall size={20} className="group-hover:rotate-12 transition-transform" />
            <span>Contact Sales</span>
          </button>
        </div>
      </div>
      
      <div className="relative hidden md:block">
        <div className="relative bg-white rounded-[3rem] shadow-2xl p-4 md:p-8 transform rotate-1">
          <img src="https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&q=80&w=800" className="rounded-[2rem] w-full" alt="AI Dashboard" />
          <div className="absolute -bottom-6 -left-6 glass-card p-6 rounded-2xl shadow-xl space-y-3 animate-bounce shadow-violet-200">
             <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center text-white">
                  <Mic size={20} />
                </div>
                <div>
                   <p className="text-xs text-slate-400 font-bold uppercase tracking-tighter">Live Response</p>
                   <p className="text-sm font-semibold text-slate-800">"Connected. How can I help?"</p>
                </div>
             </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);

const TrustStrip = () => (
  <div className="bg-slate-50 py-12 border-y border-slate-100">
    <div className="max-w-7xl mx-auto px-6 text-center space-y-8">
      <p className="text-sm font-bold text-slate-400 uppercase tracking-[0.2em]">Pioneering Voice Automation for Global Leaders</p>
      <div className="flex flex-wrap justify-center items-center gap-12 opacity-40 grayscale">
        {['GOOGLE', 'AMAZON', 'NETFLIX', 'SALESFORCE', 'ZENDESK'].map(name => (
          <span key={name} className="text-2xl font-black text-slate-800 tracking-tighter">{name}</span>
        ))}
      </div>
    </div>
  </div>
);

const Demos = () => {
  const [activeAgent, setActiveAgent] = useState<any>(null);

  const demos = [
    {
      title: "Customer Support Agent",
      desc: "Resolve repetitive customer queries to complex issues in seconds with AI-driven human-like support 24/7.",
      icon: <Headphones size={24} />,
      img: "https://images.unsplash.com/photo-1549923746-c502d488b3ea?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "Support"
    },
    {
      title: "Sales Voice Agent",
      desc: "Deliver instant, human-like conversations that qualify leads, handle objections, and boost more sales 24/7.",
      icon: <TrendingUp size={24} />,
      img: "https://images.unsplash.com/photo-1552581234-26160f608093?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "Sales"
    },
    {
      title: "Lead Qualification Voice Agent",
      desc: "Automate lead qualification through autonomous voice calls that spot high-intent prospects.",
      icon: <UserCheck size={24} />,
      img: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "Marketing"
    },
    {
      title: "HR Voice Agent",
      desc: "Speed up the hiring process with automated pre-screening and candidate calling that sounds natural.",
      icon: <Users size={24} />,
      img: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "Human Resources"
    },
    {
      title: "Invoice Reminder Voice Agent",
      desc: "Deliver human-like reminder calls to clients that prevent payment delays and improve on-time payments.",
      icon: <FileText size={24} />,
      img: "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "Finance"
    },
    {
      title: "Renewal Reminder Agent",
      desc: "Develop next-gen media applications that is innovative, interactive and customizable to the core.",
      icon: <RefreshCcw size={24} />,
      img: "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "Operations"
    },
    {
      title: "Order Status Voice Agent",
      desc: "Deliver instant order confirmations and real-time order updates with natural, human-like conversations 24/7.",
      icon: <Package size={24} />,
      img: "https://images.unsplash.com/photo-1566576721346-d4a3b4eaad5b?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "E-commerce"
    },
    {
      title: "Payment Reminder Agent",
      desc: "Send timely payment reminders through AI voice interactions that reduce delays & clear dues on time.",
      icon: <CreditCard size={24} />,
      img: "https://images.unsplash.com/photo-1556742044-3c52d6e88c62?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "Billing"
    },
    {
      title: "Appointment Booking Agent",
      desc: "Handle appointment scheduling, confirmations, & follow-ups with natural voice interactions 24/7.",
      icon: <CalendarDays size={24} />,
      img: "https://images.unsplash.com/photo-1505751172107-573525a7e9df?auto=format&fit=crop&q=80&w=600&h=400",
      tag: "Healthcare"
    }
  ];

  return (
    <section id="demos" className="py-24 bg-white relative overflow-hidden">
      <div className="absolute top-0 right-0 w-1/3 h-1/3 bg-violet-50/50 rounded-full blur-[120px] -z-10 translate-x-1/2 -translate-y-1/2"></div>
      
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center max-w-4xl mx-auto mb-20 space-y-5">
          <div className="inline-block px-4 py-1.5 rounded-full bg-violet-100 text-[#6A0DAD] font-bold text-xs uppercase tracking-widest shadow-sm">Live Platform Showcase</div>
          <h2 className="text-4xl md:text-5xl lg:text-6xl font-extrabold text-slate-900 leading-tight">
            Experience Live AI Voice Agent Demos <br/> <span className="text-[#6A0DAD]/70">Across All Domains & Use-Cases</span>
          </h2>
          <p className="text-slate-500 text-lg max-w-2xl mx-auto">
            Witness the power of conversational intelligence first-hand. Select a domain below and start a live conversation with our specialized agents.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10">
          {demos.map((demo, i) => (
            <div key={i} className="group bg-white rounded-[2rem] overflow-hidden border border-slate-100 shadow-sm hover:shadow-2xl hover:shadow-violet-100/40 transition-all duration-500 transform hover:-translate-y-2 flex flex-col border-b-4 border-b-transparent hover:border-b-[#6A0DAD]">
              <div className="relative h-64 overflow-hidden">
                <img src={demo.img} alt={demo.title} className="w-full h-full object-cover group-hover:scale-110 transition-all duration-700" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>
                
                <div className="absolute top-6 right-6">
                  <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-white text-[10px] font-black uppercase tracking-wider border border-white/30">
                    {demo.tag}
                  </span>
                </div>

                <div className="absolute -bottom-6 left-8 w-14 h-14 bg-white rounded-2xl flex items-center justify-center text-[#6A0DAD] shadow-xl z-10 border border-slate-50 transform group-hover:scale-110 transition-transform">
                  {demo.icon}
                </div>
              </div>

              <div className="p-8 pt-10 flex-grow flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <h3 className="text-2xl font-bold text-slate-900 leading-snug group-hover:text-[#6A0DAD] transition-colors">
                    {demo.title}
                  </h3>
                  <p className="text-slate-500 text-sm leading-relaxed line-clamp-3">
                    {demo.desc}
                  </p>
                </div>
                
                <div className="pt-4 border-t border-slate-50 flex items-center justify-between">
                  <button 
                    onClick={() => setActiveAgent(demo)}
                    className="flex items-center space-x-3 text-[#6A0DAD] font-bold group/btn hover:opacity-80 transition-opacity"
                  >
                    <div className="w-10 h-10 rounded-full bg-violet-100 flex items-center justify-center group-hover/btn:bg-[#6A0DAD] group-hover/btn:text-white transition-all">
                      <Play size={16} fill="currentColor" />
                    </div>
                    <span className="text-sm">Start a Call</span>
                  </button>
                  <div className="flex items-center space-x-1 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <ShieldCheck size={12} className="text-green-500" />
                    <span>Live Demo</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        
        <div className="mt-20 text-center bg-slate-50 rounded-[3rem] p-12 border border-slate-100 shadow-inner">
          <p className="text-slate-500 text-lg mb-8 max-w-xl mx-auto">
            Need a custom solution tailored to your unique enterprise requirements? Our expert developers are ready to assist.
          </p>
          <button 
            className="bg-slate-900 text-white px-12 py-5 rounded-full font-bold text-lg hover:bg-[#6A0DAD] transition-all transform hover:scale-105 active:scale-95 shadow-xl shadow-slate-200 flex items-center justify-center mx-auto space-x-3 group"
          >
            <span>Hire full stack developer</span>
            <ArrowRight size={20} className="group-hover:translate-x-2 transition-transform" />
          </button>
        </div>
      </div>

      {activeAgent && (
        <VoiceCallOverlay agent={activeAgent} onClose={() => setActiveAgent(null)} />
      )}
    </section>
  );
};

const CTA = () => (
  <section className="py-24">
    <div className="max-w-5xl mx-auto px-6">
      <div className="bg-[#6A0DAD] rounded-[3rem] p-12 md:p-20 text-center space-y-8 relative overflow-hidden shadow-2xl shadow-violet-200">
        <div className="absolute top-0 left-0 w-full h-full bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10"></div>
        <div className="relative z-10">
          <h2 className="text-4xl md:text-5xl font-extrabold text-white leading-tight">Scale your customer support <br/> with Ziya Voice today.</h2>
          <p className="text-violet-100 text-lg max-w-2xl mx-auto mt-6">Enterprise-grade voice agents that sound human, behave professionally, and never sleep.</p>
          <div className="flex flex-col sm:flex-row justify-center mt-10 space-y-4 sm:space-y-0 sm:space-x-4">
            <button className="bg-white text-[#6A0DAD] px-10 py-5 rounded-full font-black text-lg hover:bg-violet-50 transition-all shadow-xl transform hover:-translate-y-1">
              Start Your Free Trial
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
);

const Footer = () => (
  <footer className="bg-white pt-24 pb-12 border-t border-slate-100">
    <div className="max-w-7xl mx-auto px-6">
      <div className="flex flex-col md:flex-row justify-between items-center gap-12 mb-16">
        <div className="space-y-6 text-center md:text-left">
          <div className="flex items-center justify-center md:justify-start space-x-2">
            <div className="w-8 h-8 bg-[#6A0DAD] rounded-lg flex items-center justify-center text-white font-bold">Z</div>
            <span className="text-xl font-bold tracking-tight text-[#6A0DAD]">Ziya<span className="text-slate-800">Voice</span></span>
          </div>
          <p className="text-slate-500 text-sm leading-relaxed max-w-xs">
            Empowering the next generation of voice-first customer experiences. Secure, scalable, and intelligent.
          </p>
        </div>
        
        <div className="flex flex-wrap justify-center gap-12 text-center md:text-left">
          <div className="space-y-4">
            <h4 className="font-bold text-slate-900 uppercase text-[10px] tracking-widest">Platform</h4>
            <ul className="space-y-2 text-xs text-slate-500">
              <li className="hover:text-[#6A0DAD] cursor-pointer">Voice Agents</li>
              <li className="hover:text-[#6A0DAD] cursor-pointer">Security</li>
            </ul>
          </div>
          <div className="space-y-4">
            <h4 className="font-bold text-slate-900 uppercase text-[10px] tracking-widest">Legal</h4>
            <ul className="space-y-2 text-xs text-slate-500">
              <li className="hover:text-[#6A0DAD] cursor-pointer">Privacy</li>
              <li className="hover:text-[#6A0DAD] cursor-pointer">Terms</li>
            </ul>
          </div>
        </div>
      </div>
      
      <div className="pt-12 border-t border-slate-100 flex flex-col md:flex-row justify-between items-center gap-6">
        <p className="text-xs text-slate-400">© 2025 Ziya Voice AI. Built for the future of communication.</p>
        <div className="flex items-center space-x-8 text-xs text-slate-400">
           <span className="hover:text-[#6A0DAD] cursor-pointer transition-colors">Contact Support</span>
        </div>
      </div>
    </div>
  </footer>
);

export default function App() {
  return (
    <div className="min-h-screen bg-white">
      <Navbar />
      <Hero />
      <TrustStrip />
      <Demos />
      <CTA />
      <Footer />
    </div>
  );
}
