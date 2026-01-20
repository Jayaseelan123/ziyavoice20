
import { 
  createIcons, 
  Mic, 
  Zap, 
  PhoneCall, 
  Shield, 
  Globe, 
  Cpu, 
  BarChart3, 
  Layers, 
  CheckCircle2, 
  Mail, 
  MessageSquare, 
  ArrowRight,
  Headphones,
  TrendingUp,
  Calendar,
  Building2,
  Stethoscope,
  ShoppingCart,
  Database,
  Cloud,
  Code2,
  Waves,
  UserCheck,
  Users,
  FileText,
  RefreshCcw,
  Package,
  CreditCard,
  Play,
  PhoneOff,
  ShieldCheck
} from 'lucide';
import { GoogleGenAI, Modality } from "@google/genai";

// --- Audio Helper Functions ---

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

// --- Application Logic ---

let currentSession: any = null;
let currentAudioContext: AudioContext | null = null;
let currentSources = new Set<AudioBufferSourceNode>();

const agentsData = [
  {
    id: "support",
    title: "Customer Support Agent",
    desc: "Resolve repetitive customer queries to complex issues in seconds with AI-driven human-like support 24/7.",
    img: "https://images.unsplash.com/photo-1549923746-c502d488b3ea?auto=format&fit=crop&q=80&w=600",
    icon: "headphones",
    tag: "Support",
    instruction: "You are Ziya Support. Your goal is to resolve customer issues politely and efficiently. Use a professional, calm, and helpful tone."
  },
  {
    id: "sales",
    title: "Sales Voice Agent",
    desc: "Deliver instant, human-like conversations that qualify leads, handle objections, and boost more sales 24/7.",
    img: "https://images.unsplash.com/photo-1552581234-26160f608093?auto=format&fit=crop&q=80&w=600",
    icon: "trending-up",
    tag: "Sales",
    instruction: "You are a top-tier Sales Executive. Be persuasive but friendly. Focus on understanding the customer's needs and proposing solutions."
  },
  {
    id: "lead",
    title: "Lead Qualification Voice Agent",
    desc: "Automate lead qualification through autonomous voice calls that spot high-intent prospects.",
    img: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&q=80&w=600",
    icon: "user-check",
    tag: "Marketing",
    instruction: "You are a Lead Specialist. Ask qualifying questions to determine if the caller is a good fit for our enterprise services."
  },
  {
    id: "hr",
    title: "HR Voice Agent",
    desc: "Speed up the hiring process with automated pre-screening and candidate calling that sounds natural.",
    img: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=600",
    icon: "users",
    tag: "Recruitment",
    instruction: "You are an HR Pre-screening Assistant. Be welcoming and professional. Ask about candidate experience and availability."
  },
  {
    id: "invoice",
    title: "Invoice Reminder Voice Agent",
    desc: "Deliver human-like reminder calls to clients that prevent payment delays and improve on-time payments.",
    img: "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&q=80&w=600",
    icon: "file-text",
    tag: "Finance",
    instruction: "You are an Accounts Receivable assistant. Be firm but extremely polite and professional about payment reminders."
  },
  {
    id: "renewal",
    title: "Renewal Reminder Agent",
    desc: "Develop next-gen media applications that is innovative, interactive and customizable to the core.",
    img: "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&q=80&w=600",
    icon: "refresh-ccw",
    tag: "Retention",
    instruction: "You are a Customer Success Manager. Discuss subscription renewals and highlight new features the customer might enjoy."
  },
  {
    id: "order",
    title: "Order Status Voice Agent",
    desc: "Deliver instant order confirmations and real-time order updates with natural, human-like conversations 24/7.",
    img: "https://images.unsplash.com/photo-1566576721346-d4a3b4eaad5b?auto=format&fit=crop&q=80&w=600",
    icon: "package",
    tag: "Logistics",
    instruction: "You are a Logistics Assistant. Provide tracking information and delivery estimates based on user requests."
  },
  {
    id: "payment",
    title: "Payment Reminder Agent",
    desc: "Send timely payment reminders through AI voice interactions that reduce delays & clear dues on time.",
    img: "https://images.unsplash.com/photo-1556742044-3c52d6e88c62?auto=format&fit=crop&q=80&w=600",
    icon: "credit-card",
    tag: "Billing",
    instruction: "You are a Billing Specialist. Help users understand their bills and provide options for immediate payment."
  },
  {
    id: "appointment",
    title: "Appointment Booking Agent",
    desc: "Handle appointment scheduling, confirmations, & follow-ups with natural voice interactions 24/7.",
    img: "https://images.unsplash.com/photo-1505751172107-573525a7e9df?auto=format&fit=crop&q=80&w=600",
    icon: "calendar",
    tag: "Healthcare",
    instruction: "You are a Medical Receptionist. Help patients schedule or reschedule appointments with their doctors."
  }
];

const endCall = () => {
  if (currentSession) {
    currentSession.close();
    currentSession = null;
  }
  if (currentAudioContext) {
    currentAudioContext.close();
    currentAudioContext = null;
  }
  currentSources.forEach(s => s.stop());
  currentSources.clear();
  
  const overlay = document.getElementById('call-overlay');
  if (overlay) overlay.classList.add('hidden');
};

const startCall = async (agentId: string) => {
  const agent = agentsData.find(a => a.id === agentId);
  if (!agent) return;

  const overlay = document.getElementById('call-overlay');
  if (overlay) {
    overlay.classList.remove('hidden');
    document.getElementById('call-agent-title')!.innerText = agent.title;
    document.getElementById('call-status')!.innerText = 'Connecting Line...';
    document.getElementById('call-agent-icon-container')!.innerHTML = `<i data-lucide="${agent.icon}" class="w-10 h-10"></i>`;
    createIcons();
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
    const outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    currentAudioContext = outputAudioContext;
    
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    let nextStartTime = 0;

    const sessionPromise = ai.live.connect({
      model: 'gemini-2.5-flash-native-audio-preview-12-2025',
      callbacks: {
        onopen: () => {
          document.getElementById('call-status')!.innerText = 'Connected - Listening...';
          const source = inputAudioContext.createMediaStreamSource(stream);
          const scriptProcessor = inputAudioContext.createScriptProcessor(4096, 1, 1);
          scriptProcessor.onaudioprocess = (e) => {
            const inputData = e.inputBuffer.getChannelData(0);
            const pcmBlob = createBlob(inputData);
            sessionPromise.then(session => session.sendRealtimeInput({ media: pcmBlob }));
          };
          source.connect(scriptProcessor);
          scriptProcessor.connect(inputAudioContext.destination);
        },
        onmessage: async (message) => {
          const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
          if (base64Audio) {
            document.getElementById('call-status')!.innerText = 'Agent Speaking...';
            nextStartTime = Math.max(nextStartTime, outputAudioContext.currentTime);
            const audioBuffer = await decodeAudioData(decode(base64Audio), outputAudioContext, 24000, 1);
            const source = outputAudioContext.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(outputAudioContext.destination);
            source.addEventListener('ended', () => {
              currentSources.delete(source);
              if (currentSources.size === 0) {
                 document.getElementById('call-status')!.innerText = 'Listening...';
              }
            });
            source.start(nextStartTime);
            nextStartTime += audioBuffer.duration;
            currentSources.add(source);
          }

          if (message.serverContent?.interrupted) {
            currentSources.forEach(s => s.stop());
            currentSources.clear();
            nextStartTime = 0;
          }
        },
        onerror: (e) => {
          console.error(e);
          document.getElementById('call-status')!.innerText = 'Connection Error';
        },
        onclose: () => {
          document.getElementById('call-status')!.innerText = 'Call Ended';
          setTimeout(endCall, 1500);
        }
      },
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }
        },
        systemInstruction: `${agent.instruction}. This is a real-time phone call. Be human, responsive, and brief.`
      }
    });

    currentSession = await sessionPromise;
  } catch (err) {
    console.error(err);
    document.getElementById('call-status')!.innerText = 'Microphone Required';
  }
};

const renderApp = () => {
  const app = document.getElementById('app');
  if (!app) return;

  app.innerHTML = `
    <!-- Navbar -->
    <nav class="fixed top-0 w-full z-50 bg-white/90 backdrop-blur-xl border-b border-slate-100 transition-all duration-300 shadow-sm" id="main-nav">
      <div class="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
        <div class="flex items-center space-x-2 group cursor-pointer">
          <div class="w-10 h-10 bg-[#6A0DAD] rounded-xl flex items-center justify-center text-white shadow-lg group-hover:rotate-6 transition-transform">
            <i data-lucide="mic" class="w-6 h-6"></i>
          </div>
          <span class="text-2xl font-extrabold tracking-tight text-slate-900">Ziya<span class="text-[#6A0DAD]">Voice</span></span>
        </div>
        
        <div class="flex items-center space-x-4">
          <button class="bg-[#6A0DAD] text-white px-7 py-3 rounded-full text-sm font-bold hover:bg-[#5a0bbd] transition-all transform hover:scale-105 active:scale-95 shadow-lg shadow-violet-200">
            Request Demo
          </button>
        </div>
      </div>
    </nav>

    <!-- Hero Section -->
    <section id="hero" class="pt-48 pb-20 relative overflow-hidden bg-white">
      <div class="absolute top-0 right-0 w-[40%] h-full bg-gradient-to-l from-violet-50/50 to-transparent -z-10"></div>
      <div class="max-w-7xl mx-auto px-6 text-center lg:text-left grid lg:grid-cols-2 gap-20 items-center">
        <div class="space-y-10">
          <div class="inline-flex items-center space-x-3 bg-violet-50 text-[#6A0DAD] px-5 py-2.5 rounded-full text-xs font-bold uppercase tracking-[0.2em] border border-violet-100">
            <i data-lucide="zap" class="w-4 h-4"></i>
            <span>Human-Grade AI Intelligence</span>
          </div>
          <h1 class="text-6xl lg:text-8xl font-[800] text-slate-900 leading-[1.05] tracking-tight">
            Next-Gen <br/> <span class="text-gradient">Voice Support</span>.
          </h1>
          <p class="text-xl text-slate-500 leading-relaxed max-w-lg mx-auto lg:mx-0">
            Automate phone-based interactions with AI agents that sound human, understand context, and resolve complex issues instantly.
          </p>
          <div class="flex flex-col sm:flex-row gap-5 justify-center lg:justify-start">
            <button class="bg-[#6A0DAD] text-white px-12 py-5 rounded-full font-extrabold text-lg hover:bg-[#5a0bbd] transition-all shadow-2xl shadow-violet-200 transform hover:-translate-y-1">
              Request Full Demo
            </button>
            <button class="bg-white border-2 border-slate-200 text-slate-700 px-12 py-5 rounded-full font-extrabold text-lg hover:border-[#6A0DAD] hover:text-[#6A0DAD] transition-all flex items-center justify-center space-x-3 group">
              <i data-lucide="phone-call" class="w-5 h-5"></i>
              <span>Talk to Expert</span>
            </button>
          </div>
        </div>
        <div class="relative hidden lg:block">
           <img src="https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&q=80&w=800" class="rounded-[3rem] shadow-2xl border-4 border-slate-100" />
        </div>
      </div>
    </section>

    <!-- Experience Live AI Voice Agent Demos Section -->
    <section id="demos" class="py-32 bg-slate-50 relative overflow-hidden">
      <div class="absolute -top-24 -right-24 w-96 h-96 bg-[#6A0DAD]/5 rounded-full blur-3xl -z-10"></div>
      
      <div class="max-w-7xl mx-auto px-6">
        <div class="text-center max-w-4xl mx-auto mb-20 space-y-6">
          <div class="inline-block px-4 py-1.5 rounded-full bg-violet-100 text-[#6A0DAD] font-bold text-xs uppercase tracking-widest shadow-sm">Interactive Showcase</div>
          <h2 class="text-4xl md:text-5xl lg:text-6xl font-extrabold text-slate-900 leading-tight">
            Experience Live AI Voice Agent Demos <br/> 
            <span class="text-[#6A0DAD]">Across All Domains & Use-Cases</span>
          </h2>
          <p class="text-slate-500 text-lg max-w-2xl mx-auto font-medium">
            Deploy specialized voice agents tailored to your business needs in minutes. Hear the difference of native conversational intelligence.
          </p>
        </div>

        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-10">
          ${agentsData.map((agent, i) => `
            <div class="group bg-white rounded-[2.5rem] overflow-hidden border border-slate-100 shadow-sm hover:shadow-2xl hover:shadow-violet-100/30 transition-all duration-500 flex flex-col relative">
              <div class="relative h-60 overflow-hidden">
                <img src="${agent.img}" alt="${agent.title}" class="w-full h-full object-cover grayscale group-hover:grayscale-0 transition-all duration-700 group-hover:scale-105" />
                <div class="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-transparent to-transparent"></div>
                <div class="absolute top-6 left-6">
                  <span class="px-4 py-1.5 rounded-full bg-white/20 backdrop-blur-md text-white text-[10px] font-black uppercase tracking-widest border border-white/20">${agent.tag}</span>
                </div>
              </div>
              <div class="p-10 flex-grow flex flex-col justify-between">
                <div class="space-y-4">
                  <div class="w-14 h-14 bg-violet-50 text-[#6A0DAD] rounded-2xl flex items-center justify-center -mt-20 relative z-10 shadow-xl group-hover:bg-[#6A0DAD] group-hover:text-white transition-colors">
                    <i data-lucide="${agent.icon}" class="w-7 h-7"></i>
                  </div>
                  <h3 class="text-2xl font-extrabold text-slate-900 leading-tight group-hover:text-[#6A0DAD] transition-colors">${agent.title}</h3>
                  <p class="text-slate-500 text-sm leading-relaxed">${agent.desc}</p>
                </div>
                
                <div class="mt-8 pt-8 border-t border-slate-50 space-y-4">
                  <a href="#" class="text-[#6A0DAD] text-sm font-bold flex items-center space-x-2 hover:underline">
                    <span>Hire full stack developer</span>
                    <i data-lucide="arrow-right" class="w-4 h-4"></i>
                  </a>
                  <button data-agent-id="${agent.id}" class="start-call-btn w-full bg-slate-900 text-white py-4 rounded-2xl font-bold flex items-center justify-center space-x-3 hover:bg-[#6A0DAD] transition-all transform active:scale-95 shadow-lg shadow-slate-100">
                    <i data-lucide="play" class="w-4 h-4 fill-current"></i>
                    <span>Start a Call</span>
                  </button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </section>

    <!-- Call Overlay UI -->
    <div id="call-overlay" class="fixed inset-0 z-[100] flex items-center justify-center p-6 hidden">
      <div class="absolute inset-0 bg-slate-900/90 backdrop-blur-xl animate-in fade-in duration-500"></div>
      <div class="relative bg-white rounded-[3rem] p-10 max-w-md w-full shadow-2xl space-y-8 text-center animate-in zoom-in duration-300">
        <div class="flex flex-col items-center space-y-6">
          <div class="relative">
            <div id="call-agent-icon-container" class="w-24 h-24 rounded-full bg-violet-100 flex items-center justify-center text-[#6A0DAD] shadow-xl animate-pulse scale-110 transition-all duration-700">
              <!-- Dynamic Icon -->
            </div>
            <div class="absolute inset-0 rounded-full border-4 border-[#6A0DAD] animate-ping opacity-20"></div>
          </div>
          
          <div class="space-y-2">
            <h3 id="call-agent-title" class="text-2xl font-bold text-slate-900">Agent Title</h3>
            <div class="flex items-center justify-center space-x-2">
              <span class="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
              <p id="call-status" class="text-sm font-medium text-slate-500 uppercase tracking-widest">Connected</p>
            </div>
          </div>
        </div>

        <div class="flex justify-center h-16 items-center space-x-1">
          ${[...Array(15)].map((_, i) => `
            <div class="w-1 bg-[#6A0DAD] rounded-full animate-bounce" style="height: ${30 + Math.random() * 70}%; animation-delay: ${i * 0.05}s"></div>
          `).join('')}
        </div>

        <div class="space-y-4">
          <button id="end-call-btn" class="w-full bg-red-500 hover:bg-red-600 text-white py-4 rounded-2xl font-bold flex items-center justify-center space-x-3 shadow-xl shadow-red-200 transition-all transform active:scale-95">
            <i data-lucide="phone-off" class="w-5 h-5"></i>
            <span>End Call</span>
          </button>
          <p class="text-[10px] text-slate-400 font-bold uppercase tracking-widest flex items-center justify-center space-x-2">
            <i data-lucide="shield-check" class="w-3 h-3 text-green-500"></i>
            <span>Encrypted AI Connection</span>
          </p>
        </div>
      </div>
    </div>

    <!-- Footer -->
    <footer class="bg-white pt-32 pb-16 border-t border-slate-100">
      <div class="max-w-7xl mx-auto px-6 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-16 mb-24">
        <div class="col-span-2 space-y-8">
          <div class="flex items-center space-x-3">
            <div class="w-10 h-10 bg-[#6A0DAD] rounded-xl flex items-center justify-center text-white font-bold text-xl">Z</div>
            <span class="text-2xl font-bold tracking-tight text-slate-900">Ziya<span class="text-[#6A0DAD]">Voice</span></span>
          </div>
          <p class="text-slate-500 leading-relaxed text-sm max-w-xs font-medium">Redefining conversational excellence for the modern enterprise.</p>
        </div>
        <!-- Simplified Footer Links -->
        <div class="space-y-6">
          <h5 class="font-black text-slate-900 text-xs uppercase tracking-widest">Platform</h5>
          <ul class="space-y-4 text-sm text-slate-400 font-bold">
            <li>Voice Agents</li>
            <li>Pricing</li>
          </ul>
        </div>
      </div>
      <div class="max-w-7xl mx-auto px-6 pt-12 border-t border-slate-100 flex flex-col md:flex-row justify-between items-center gap-8 text-slate-400 text-xs font-bold uppercase tracking-widest">
        <p>© 2025 ZIYA VOICE AI PLATFORMS INC. ALL RIGHTS RESERVED.</p>
        <div class="flex items-center space-x-3">
          <span class="w-2.5 h-2.5 rounded-full bg-green-500"></span>
          <span>ALL SYSTEMS OPERATIONAL</span>
        </div>
      </div>
    </footer>
  `;

  // Attach Event Listeners
  document.querySelectorAll('.start-call-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const agentId = (e.currentTarget as HTMLElement).getAttribute('data-agent-id');
      if (agentId) startCall(agentId);
    });
  });

  document.getElementById('end-call-btn')?.addEventListener('click', endCall);

  createIcons({
    icons: {
      Mic, Zap, PhoneCall, Shield, Globe, Cpu, BarChart3, Layers, CheckCircle2, 
      Mail, MessageSquare, ArrowRight, Headphones, TrendingUp, Calendar, 
      Building2, Stethoscope, ShoppingCart, Database, Cloud, Code2, Waves,
      UserCheck, Users, FileText, RefreshCcw, Package, CreditCard, Play, 
      PhoneOff, ShieldCheck
    }
  });
};

renderApp();

window.addEventListener('scroll', () => {
  const nav = document.getElementById('main-nav');
  if (window.scrollY > 40) {
    nav?.classList.add('shadow-xl', 'bg-white/95');
  } else {
    nav?.classList.remove('shadow-xl', 'bg-white/95');
  }
});
