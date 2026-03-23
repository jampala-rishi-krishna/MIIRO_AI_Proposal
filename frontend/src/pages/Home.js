import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, FileText, History, FilePlus, Lock, Users, ArrowRight } from 'lucide-react';
import MIIROLogo from '../assets/MIIRO_logo.png';
import HeroImage from '../assets/hero_miiro.jpg';
import BarcelonaImg from '../assets/miiro_barcelona.jpg';
import LondonImg from '../assets/miiro_london.jpg';
import ParisImg from '../assets/miiro_paris.jpg';
import GstaadImg from '../assets/miiro_gstaad.jpg';
// AOS will be imported dynamically inside useEffect to avoid build errors when
// the dependency is not installed locally. To enable animations run: `npm install aos`

function Home() {
  const navigate = useNavigate();
  const [navScrolled, setNavScrolled] = useState(false);

  const isAuthed = () => {
    try { return sessionStorage.getItem('aionos_auth') === '1'; } catch (err) { return false; }
  };

  const handleCTA = () => {
    navigate('/login');
  };

  const openContact = () => window.location.href = 'https://www.miirohotels.com/';
  const scrollToUpload = () => navigate('/proposal');

  useEffect(() => {
    // Dynamically import AOS so the app still builds when AOS isn't installed.
    (async () => {
      try {
        const mod = await import('aos');
        const css = await import('aos/dist/aos.css');
        const AOS = mod && (mod.default || mod);
        if (AOS && typeof AOS.init === 'function') {
          AOS.init({ duration: 700, easing: 'ease-out-back', once: true });
        }
      } catch (e) {
        // AOS not available — animations disabled silently
      }
    })();

    const onScroll = () => setNavScrolled(window.scrollY > 80);
    window.addEventListener('scroll', onScroll);
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans text-gray-900">

      {/* Navigation */}
      <nav className={`absolute top-0 left-0 w-full z-50 transition-colors ${navScrolled ? 'bg-white shadow-md' : 'bg-transparent'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center py-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg overflow-hidden">
                <img src={MIIROLogo} alt="MIIRO" className="w-full h-full object-contain" />
              </div>
              <span className={`tracking-wide ${navScrolled ? 'text-gray-900' : 'text-white'} text-sm font-light`}>MIIRO Hotel Proposal</span>
            </div>
            <div className="flex items-center gap-4">
              <button onClick={openContact} className={`text-sm font-medium transition-colors ${navScrolled ? 'text-gray-700' : 'text-white'}`}>Contact</button>
            </div>
          </div>
        </div>
      </nav>

      {/* Hero Section (full-screen banner) */}
      <header className="relative w-full h-screen flex items-center">
        {/* Use object-cover for full-bleed hero (MIIRO style) */}
        <img src={HeroImage} alt="MIIRO Hero" className="absolute inset-0 w-full h-full object-cover object-center" />
        <div className="absolute inset-0 bg-black/40"></div>
        <div className="relative z-20 max-w-6xl mx-auto px-6 lg:px-8 h-full flex flex-col justify-center items-start">
          <div data-aos="fade-up" className="max-w-3xl">
            <h1 className="text-5xl md:text-6xl lg:text-7xl font-light tracking-wide text-white leading-tight mb-6">AI-Driven Proposals for Every MIIRO Hotel Experience</h1>
            <p className="text-lg md:text-xl text-[#faf7f2] mb-8">Generate complete room blocks, meeting packages, F&B details, and corporate RFP responses in seconds.</p>
            <div className="flex gap-4">
              <button onClick={handleCTA} className="px-8 py-4 bg-black text-white rounded-full hover:bg-[#222] transition-all font-medium">Start New Proposal</button>
            </div>
          </div>
        </div>
      </header>

      {/* Discover Destinations – MIIRO Style */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-24 mb-10" data-aos="fade-up">

        <h2 className="text-5xl font-light tracking-wide text-[#222] mb-4">Discover MIIRO Destinations</h2>

        <p className="text-lg text-gray-600 font-light max-w-2xl mb-12">
          Carefully restored properties across Europe where contemporary design meets local culture — choose a destination and create bespoke AI-generated group proposals instantly.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          <EnhancedHotelCard image={BarcelonaImg} title="Barcelona" />
          <EnhancedHotelCard image={LondonImg} title="London" />
          <EnhancedHotelCard image={ParisImg} title="Paris" />
        </div>

      </section>

      {/* Features Grid */}
      <section className="py-20 bg-gray-50 border-t border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold text-gray-900 mb-4">Enterprise-grade capabilities</h2>
            <p className="text-gray-600 max-w-2xl mx-auto">Everything you need to manage the RFP lifecycle securely and efficiently.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            <FeatureCard
              icon={<Upload className="w-6 h-6 text-[#222]" />}
              title="Smart RFP Parsing"
              desc="Upload hotel group RFPs in PDF or DOCX format. AI extracts dates, delegate count, event type, and special requirements automatically."
            />
            <FeatureCard
              icon={<FileText className="w-6 h-6 text-[#222]" />}
              title="Quick Proposal Generation"
              desc="Paste group inquiry details or email threads. Generate complete hotel proposals with pricing, facilities, and terms in seconds."
            />
            <FeatureCard
              icon={<History className="w-6 h-6 text-[#222]" />}
              title="Proposal History"
              desc="Track all generated hotel proposals. Access, revise, and reuse past proposals as templates for future group bookings."
            />
            <FeatureCard
              icon={<Lock className="w-6 h-6 text-[#222]" />}
              title="Secure & Compliant"
              desc="Enterprise-grade security with role-based access. Keep confidential pricing and guest information protected."
            />
            <FeatureCard
              icon={<FilePlus className="w-6 h-6 text-[#222]" />}
              title="MIIRO Branding"
              desc="Automatically branded with MIIRO Hotels & Resorts logo, colors, and messaging. Professional, ready-to-send documents."
            />
            <FeatureCard
              icon={<Users className="w-6 h-6 text-[#222]" />}
              title="Team Collaboration"
              desc="Manage permissions for sales teams, technical architects, and management reviewers."
            />
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#faf7f2] mt-auto py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left text-sm text-[#222]">
          <p className="font-light">© MIIRO Hotels — Crafted for Modern Travel</p>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({ title, desc, icon }) {
  return (
    <div data-aos="fade-up" className="p-10 bg-white border border-gray-100 rounded-3xl shadow-sm hover:shadow-lg transition-colors">
      <div className="w-12 h-12 rounded-lg flex items-center justify-center mb-6 text-[#222]">
        {icon}
      </div>
      <h3 className="text-xl font-light text-[#222] mb-3 tracking-wide">{title}</h3>
      <p className="text-[#666] leading-relaxed font-medium text-sm">{desc}</p>
    </div>
  );
}

function HotelCard({ image, title }) {
  return (
    <div data-aos="fade-up" className="relative rounded-2xl overflow-hidden shadow-lg">
      <img src={image} alt={title} className="w-full h-64 object-cover" />
      <div className="absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black/60 to-transparent">
        <h3 className="text-white text-2xl font-light tracking-wide">{title}</h3>
      </div>
    </div>
  );
}

function EnhancedHotelCard({ image, title }) {
  return (
    <div
      data-aos="fade-up"
      className="relative rounded-[28px] overflow-hidden shadow-lg group cursor-pointer"
    >
      {/* Background Image */}
      <div className="overflow-hidden">
        <img
          src={image}
          alt={title}
          className="w-full h-80 object-cover transition-transform duration-[1600ms] ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-110"
        />
      </div>

      {/* Gradient Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent"></div>

      {/* Text Content */}
      <div className="absolute bottom-0 left-0 px-8 py-10">
        <h3 className="text-white text-4xl font-light tracking-wide mb-2 drop-shadow-lg">{title}</h3>

        <button className="text-white/90 text-sm mt-2 underline underline-offset-4 hover:text-white transition-all" onClick={() => window.location.href = '/proposal'}>
          Generate Proposal →
        </button>
      </div>
    </div>
  );
}

export default Home;